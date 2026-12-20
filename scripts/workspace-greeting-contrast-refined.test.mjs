import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { startServer } from './test-server.mjs';
import { seedOwner, ownerContext } from './visual/session.mjs';

const widths = [320, 390, 640, 768, 1440];
const themes = ['dark', 'light'];
const names = ['Alex Morgan', 'Alexandertheodore Morgan'];

function luminance(rgb) {
  const channels = rgb.map(value => {
    const v = value / 255;
    return v <= 0.04045
      ? v / 12.92
      : ((v + 0.055) / 1.055) ** 2.4;
  });

  return channels[0] * 0.2126
    + channels[1] * 0.7152
    + channels[2] * 0.0722;
}

function contrast(a, b) {
  const x = luminance(a);
  const y = luminance(b);

  return (Math.max(x, y) + 0.05)
    / (Math.min(x, y) + 0.05);
}

function percentile(values, p) {
  const sorted = [...values].sort((a, b) => a - b);

  return sorted[
    Math.floor((sorted.length - 1) * p)
  ];
}

test('NEW-05: computed foreground contrast screening', {
  timeout: 300000
}, async () => {
  const server = await startServer();
  let browser;

  const results = [];
  const findings = [];
  const unresolved = [];
  const failures = [];

  let completed = 0;

  try {
    browser = await chromium.launch({ headless: true });

    for (const [index, name] of names.entries()) {
      const owner = await seedOwner(server, {
        business: 'Synthetic Transport Logistics Pty Ltd',
        name,
        email: `contrast-${index}@example.test`
      });

      for (const width of widths) {
        for (const theme of themes) {
          const label = `${width}px / ${theme} / ${name}`;

          const context = await ownerContext(
            browser,
            server,
            owner,
            {
              viewport: { width, height: 900 },
              colorScheme: theme,
              reducedMotion: 'reduce',
              deviceScaleFactor: 1,
              hasTouch: width <= 640
            }
          );

          try {
            const page = await context.newPage();

            const response = await page.goto(
              `${server.base}/saas/workspace.html#today/home`,
              { waitUntil: 'load' }
            );

            assert.equal(response.status(), 200);

            const hero = page.locator(
              '#lx-command-deck .cc3-mast'
            );

            await hero.waitFor({ state: 'visible' });

            await page.waitForFunction(expected =>
              document.documentElement.dataset.theme
                === expected, theme);

            await page.waitForFunction(() => {
              const image = document.querySelector(
                '#lx-command-deck .cc3-mast-art'
              );

              return image?.complete
                && image.naturalWidth > 0;
            });

            await page.evaluate(() => document.fonts.ready);

            assert.equal(
              await hero.getAttribute('data-scene'),
              'transport'
            );

            const selectors = [
              'h2',
              'h2 em',
              '.cc3-org',
              '.cc3-kicker > span:first-child',
              '.cc3-date'
            ];

            for (const selector of selectors) {
              const target = hero.locator(selector).first();

              await target.scrollIntoViewIfNeeded();

              const info = await target.evaluate(el => {
                const style = getComputedStyle(el);

                return {
                  text: el.textContent.trim(),
                  size: parseFloat(style.fontSize),
                  weight: parseFloat(style.fontWeight),
                  foreground: style.webkitTextFillColor || style.color,
                  originalStyle: el.getAttribute('style')
                };
              });

              const threshold =
                info.size >= 24 ||
                (info.size >= 18.66 && info.weight >= 700)
                  ? 3
                  : 4.5;

              // Capture the original rendered text.
              const original = PNG.sync.read(
                await target.screenshot()
              );

              let background;

              try {
                // Hide text without changing its layout.
                await target.evaluate(el => {
                  el.style.setProperty(
                    '-webkit-text-fill-color',
                    'transparent',
                    'important'
                  );

                  el.style.setProperty(
                    'text-shadow',
                    'none',
                    'important'
                  );

                  if (el.matches('em')) {
                    el.style.setProperty(
                      'background-image',
                      'none',
                      'important'
                    );

                    el.style.setProperty(
                      'filter',
                      'none',
                      'important'
                    );
                  }
                });

                background = PNG.sync.read(
                  await target.screenshot()
                );

              } finally {
                await target.evaluate((el, previous) => {
                  if (previous === null) {
                    el.removeAttribute('style');
                  } else {
                    el.setAttribute('style', previous);
                  }
                }, info.originalStyle);
              }

              if (
                original.width !== background.width ||
                original.height !== background.height
              ) {
                unresolved.push({
                  label,
                  selector,
                  reason: 'Screenshot dimensions changed'
                });

                continue;
              }

              const match = info.foreground.match(
                /^rgb\(\s*(\d+),\s*(\d+),\s*(\d+)\s*\)$/
              );

              if (!match) {
                unresolved.push({
                  label,
                  selector,
                  reason: 'Unsupported foreground colour',
                  colour: info.foreground
                });
                continue;
              }

              const intendedForeground = match.slice(1).map(Number);
              const ratios = [];

              for (let i = 0; i < original.data.length; i += 4) {
                if (
                  original.data[i + 3] !== 255 ||
                  background.data[i + 3] !== 255
                ) continue;

                const foreground = [
                  original.data[i],
                  original.data[i + 1],
                  original.data[i + 2]
                ];

                const behind = [
                  background.data[i],
                  background.data[i + 1],
                  background.data[i + 2]
                ];

                const difference = Math.max(
                  ...foreground.map(
                    (v, n) => Math.abs(v - behind[n])
                  )
                );

                // Ignore unchanged and very faint edge pixels.
                if (difference < 60) continue;

                ratios.push(contrast(intendedForeground, behind));
              }

              if (ratios.length < 20) {
                unresolved.push({
                  label,
                  selector,
                  reason: 'Insufficient distinguishable pixels',
                  pixels: ratios.length
                });

                continue;
              }

              const result = {
                label,
                selector,
                text: info.text,
                threshold,
                pixels: ratios.length,
                p10: Number(percentile(ratios, 0.10).toFixed(2)),
                median: Number(percentile(ratios, 0.50).toFixed(2)),
                p90: Number(percentile(ratios, 0.90).toFixed(2))
              };

              results.push(result);

              if (result.p10 < threshold) {
                findings.push(result);
              }
            }

            completed++;

            console.log('MEASURED:', label);

          } catch (error) {
            failures.push({
              label,
              error: error.message
            });

            console.log('ERROR:', label, error.message);

          } finally {
            await context.close();
          }
        }
      }
    }

  } finally {
    if (browser) await browser.close();
    await server.stop();
  }

  console.log(JSON.stringify({
    plannedCases: 20,
    completedCases: completed,
    measuredElements: results.length,
    potentialContrastFindings: findings.length,
    unresolvedElements: unresolved.length,
    executionFailures: failures.length,
    findings,
    unresolved,
    failures
  }, null, 2));

  assert.equal(completed, 20);
  assert.equal(failures.length, 0);
  assert.ok(results.length > 0);
});