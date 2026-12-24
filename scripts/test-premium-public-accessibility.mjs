import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';
import { startServer } from './test-server.mjs';

process.env.JOBS_DISABLED = '1';
process.env.PLATFORM_RECEIPT_DISPATCH = '0';

const require = createRequire(import.meta.url);
const axePath = require.resolve('axe-core/axe.min.js');
const axeSource = fs.readFileSync(axePath, 'utf8');
const preflight = process.env.OPRUN_PREFLIGHT === '1';
const homepageOnly = process.env.OPRUN_HOMEPAGE_ONLY === '1';

const evidence = process.env.OPRUN_EVIDENCE;
assert.ok(evidence);

const pages = fs.readdirSync('saas/site')
  .filter(name => name.endsWith('.html'))
  .sort();

assert.equal(pages.length, 23);

const devices = [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'mobile', width: 390, height: 844 }
];

const themes = ['dark', 'light'];

const tags = [
  'wcag2a',
  'wcag2aa',
  'wcag21a',
  'wcag21aa',
  'wcag22a',
  'wcag22aa'
];

const results = [];
const server = await startServer();
let browser;

function routeFor(file) {
  const name = file.replace(/\.html$/, '');

  if (name === 'home') return '/';
  if (name === 'industries') return '/for';
  if (name.startsWith('features-')) {
    return '/features/' + name.slice(9);
  }
  if (name.startsWith('for-')) {
    return '/for/' + name.slice(4);
  }

  return '/' + name;
}

try {
  browser = await chromium.launch({
    headless: true
  });

  for (const device of (preflight ? devices.slice(0, 1) : devices)) {
    for (const theme of (preflight ? ['dark'] : themes)) {
      const context = await browser.newContext({
        viewport: {
          width: device.width,
          height: device.height
        },
        colorScheme: 'light',
        reducedMotion: 'reduce',
        serviceWorkers: 'block',
        isMobile: device.name === 'mobile',
        hasTouch: device.name === 'mobile'
      });

      try {
        const page = await context.newPage();

        for (const file of (preflight ? ['home.html', 'industries.html'] : homepageOnly ? ['home.html'] : pages)) {
          const route = routeFor(file);

          try {
            const response = await page.goto(
              server.base + route,
              { waitUntil: 'domcontentloaded' }
            );

            assert.ok(response?.ok(), `HTTP failure: ${route}`);

            await page.evaluate(
              () => document.fonts.ready
            );

            for (let attempt = 0; attempt < 4; attempt++) {
              const current = await page.evaluate(
                () => document.documentElement.dataset.theme
              );

              if (current === theme) break;

              await page.locator(
                '[data-appearance-toggle]:visible'
              ).first().click();

              await page.waitForTimeout(150);
            }

            assert.equal(
              await page.evaluate(
                () => document.documentElement.dataset.theme
              ),
              theme
            );

            await page.evaluate(async () => {
              const height = document.documentElement.scrollHeight;

              for (let y = 0; y < height; y += 650) {
                window.scrollTo(0, y);
                await new Promise(r => setTimeout(r, 40));
              }

              window.scrollTo(0, 0);
            });

            await page.waitForTimeout(150);

            await page.evaluate(axeSource);
            assert.equal(await page.evaluate(
              () => typeof window.axe?.run
            ), 'function');

            const audit = await page.evaluate(
              async tags => window.axe.run(document, {
                runOnly: {
                  type: 'tag',
                  values: tags
                }
              }),
              tags
            );

            const result = {
              file,
              route,
              device: device.name,
              theme,
              url: page.url(),
              title: await page.title(),
              violations: audit.violations,
              incomplete: audit.incomplete,
              passedRules: audit.passes.length,
              inapplicableRules: audit.inapplicable.length
            };

            results.push(result);

            console.log(JSON.stringify({
              route,
              device: device.name,
              theme,
              violations: audit.violations.length,
              affectedNodes: audit.violations.reduce(
                (n, v) => n + v.nodes.length, 0
              ),
              incomplete: audit.incomplete.length,
              passedRules: audit.passes.length
            }));

          } catch (error) {
            results.push({
              file,
              route,
              device: device.name,
              theme,
              error: String(error)
            });

            console.log(
              'SCREENING ERROR:',
              route,
              device.name,
              theme,
              String(error)
            );
          }

          fs.writeFileSync(
            path.join(evidence, 'accessibility-results.json'),
            JSON.stringify(results, null, 2)
          );
        }
      } finally {
        await context.close();
      }
    }
  }

  const groups = new Map();

  for (const result of results) {
    for (const violation of result.violations || []) {
      if (!groups.has(violation.id)) {
        groups.set(violation.id, {
          rule: violation.id,
          impact: violation.impact,
          description: violation.description,
          help: violation.help,
          configurations: 0,
          affectedNodes: 0,
          routes: new Set(),
          examples: []
        });
      }

      const group = groups.get(violation.id);

      group.configurations++;
      group.affectedNodes += violation.nodes.length;
      group.routes.add(result.route);

      for (const node of violation.nodes) {
        if (group.examples.length >= 8) break;

        group.examples.push({
          route: result.route,
          device: result.device,
          theme: result.theme,
          target: node.target,
          html: node.html,
          failureSummary: node.failureSummary
        });
      }
    }
  }

  const register = [...groups.values()].map(group => ({
    ...group,
    routes: [...group.routes].sort()
  }));

  fs.writeFileSync(
    path.join(evidence, 'correction-register.json'),
    JSON.stringify(register, null, 2)
  );

  const summary = {
    expected: preflight ? 2 : homepageOnly ? 6 : 138,
    recorded: results.length,
    completed: results.filter(r => !r.error).length,
    errors: results.filter(r => r.error).length,
    cleanConfigurations: results.filter(
      r => !r.error && r.violations.length === 0
    ).length,
    configurationsWithViolations: results.filter(
      r => r.violations?.length > 0
    ).length,
    distinctViolationRules: register.length,
    manualReviewConfigurations: results.filter(
      r => r.incomplete?.length > 0
    ).length
  };

  fs.writeFileSync(
    path.join(evidence, 'summary.json'),
    JSON.stringify(summary, null, 2)
  );

  console.log('=== ACCESSIBILITY SUMMARY ===');
  console.log(JSON.stringify(summary, null, 2));

  console.log('=== CONSOLIDATED CORRECTION REGISTER ===');
  console.log(JSON.stringify(register, null, 2));

  assert.equal(results.length, summary.expected);
  assert.equal(summary.errors, 0);

  console.log('SCREENING COMPLETE');

} finally {
  if (browser) await browser.close();
  await server.stop();
}
