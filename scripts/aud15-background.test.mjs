
import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startServer } from './test-server.mjs';

const routes = [
  'answers',
  'apply',
  'complaints',
  'join-team',
  'meet',
  'pay',
  'payment-thanks',
  'policy-center',
  'privacy',
  'subprocessors',
  'terms',
  'trust-center',
  'worker-onboarding'
];

const viewports = [
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
  { width: 1440, height: 900 }
];

const selector =
  'body:is(.legal-page,.mg-body,:has(> :is(.ap-shell,.onboard-shell,.pay-wrap,.team-join)))';

test('AUD-15 shared graphical background baseline',
  { timeout: 300000 }, async t => {

    const server = await startServer();
    t.after(() => server.stop());

    const browser = await chromium.launch({
      headless: true
    });
    t.after(() => browser.close());

    const results = [];

    for (const viewport of viewports) {
      for (const theme of ['dark', 'light']) {

        const context = await browser.newContext({
          viewport,
          colorScheme: theme,
          reducedMotion: 'reduce',
          serviceWorkers: 'block'
        });

        try {
          await context.addInitScript(theme => {
            localStorage.setItem(
              'oprun-appearance', theme
            );
          }, theme);

          for (const route of routes) {
            const page = await context.newPage();
            const errors = [];

            page.on('pageerror', error => {
              errors.push(error.message);
            });

            try {
              const response = await page.goto(
                `${server.base}/saas/${route}.html`,
                {
                  waitUntil: 'load',
                  timeout: 15000
                }
              );

              const diagnostic = await page.evaluate(
                selector => {
                  const body = document.body;
                  const style = getComputedStyle(body);

                  return {
                    actualTheme:
                      document.documentElement.dataset.theme
                      || 'unset',
                    bodyClass: body.className,
                    selectorMatches:
                      body.matches(selector),
                    backgroundImage:
                      style.backgroundImage,
                    backgroundRepeat:
                      style.backgroundRepeat,
                    backgroundSize:
                      style.backgroundSize,
                    backgroundPosition:
                      style.backgroundPosition,
                    backgroundColor:
                      style.backgroundColor,
                    overflow:
                      Math.max(
                        document.documentElement.scrollWidth,
                        body.scrollWidth
                      ) - innerWidth
                  };
                }, selector
              );


              if (
                process.env.AUD15_SCREENSHOTS === '1' &&

(
  route === 'meet' ||
  (
    theme === 'light' &&
    [
      'answers',
      'complaints',
      'payment-thanks',
      'policy-center',
      'privacy',
      'subprocessors',
      'terms',
      'trust-center'
    ].includes(route)
  )
)

              ) {
                await page.screenshot({
                  path: `/app/qa/${route}-${viewport.width}-${theme}.png`,
                  fullPage: false,
                  animations: 'disabled'
                });
              }
results.push({
                route,
                width: viewport.width,
                requestedTheme: theme,
                status: response?.status() ?? null,
                finalPath: new URL(page.url()).pathname,
                ...diagnostic,
                errors
              });

            } catch (error) {


              results.push({
                route,
                width: viewport.width,
                requestedTheme: theme,
                failure: error.message,
                errors
              });
            } finally {
              await page.close();
            }
          }
        } finally {
          await context.close();
        }
      }
    }

    for (const result of results) {
      console.log('AUD15', JSON.stringify(result));
    }

    const matched = results.filter(
      r => r.selectorMatches
    );

    const repeated = matched.filter(
      r => r.backgroundRepeat?.includes('repeat-x')
    );

    console.log('AUD15 SUMMARY', JSON.stringify({
      planned: 78,
      recorded: results.length,
      selectorMatches: matched.length,
      repeatedBackgrounds: repeated.length,
      non200: results.filter(
        r => r.status !== 200
      ).length,
      themeMismatches: results.filter(
        r => r.actualTheme !== r.requestedTheme
      ).length,
      horizontalOverflow: results.filter(
        r => r.overflow > 2
      ).length,
      browserErrors: results.filter(
        r => r.errors?.length
      ).length,
      executionFailures: results.filter(
        r => r.failure
      ).length
    }));

    assert.equal(results.length, 78);
assert.equal(matched.length, 78);
assert.equal(repeated.length, 0);
assert.equal(results.filter(r => r.status !== 200).length, 0);
assert.equal(results.filter(r => r.overflow > 2).length, 0);
assert.equal(results.filter(r => r.errors?.length).length, 0);
assert.equal(results.filter(r => r.failure).length, 0);
  }
);
