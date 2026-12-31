import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { startServer } from './test-server.mjs';

const viewports = [
  { width: 1440, height: 900 },
  { width: 768, height: 1024 },
  { width: 390, height: 844 }
];

const modes = [
  'normal',
  'observer-failure',
  'reduced-motion'
];

test('AUD-09: public pricing visibility', async (t) => {
  const server = await startServer();
  let browser;

  try {
    browser = await chromium.launch({ headless: true });

    for (const viewport of viewports) {
      for (const mode of modes) {
        await t.test(`${viewport.width}px — ${mode}`, async () => {
          const context = await browser.newContext({
            viewport,
            colorScheme: 'dark',
            reducedMotion:
              mode === 'reduced-motion'
                ? 'reduce'
                : 'no-preference',
            serviceWorkers: 'block'
          });

          try {
            const page = await context.newPage();
            const errors = [];

            page.on('pageerror', error => {
              errors.push(error.message);
            });

            if (mode === 'observer-failure') {
              await page.addInitScript(() => {
                window.IntersectionObserver = class {
                  observe() {}
                  unobserve() {}
                  disconnect() {}
                  takeRecords() {
                    return [];
                  }
                };
              });
            }

            const response = await page.goto(
              server.base + '/pricing',
              { waitUntil: 'load' }
            );

            assert.equal(response.status(), 200);

            const result = await page.evaluate(() => {
              function effectiveOpacity(element) {
                let opacity = 1;

                for (
                  let node = element;
                  node;
                  node = node.parentElement
                ) {
                  const style = getComputedStyle(node);

                  if (
                    style.display === 'none' ||
                    style.visibility === 'hidden'
                  ) {
                    return 0;
                  }

                  opacity *= Number(style.opacity);
                }

                return opacity;
              }

              const plans = [
                ...document.querySelectorAll('.sp-plan')
              ].map(element => {
                const rect = element.getBoundingClientRect();

                return {
                  plan: element.dataset.plan,
                  opacity: effectiveOpacity(element),
                  inViewport:
                    rect.bottom > 0 &&
                    rect.top < innerHeight,
                  revealed:
                    element.classList.contains('is-in')
                };
              });

              return {
                width: innerWidth,
                plans,
                horizontalOverflow:
                  document.documentElement.scrollWidth >
                  innerWidth + 1
              };
            });

            console.log(JSON.stringify({
              mode,
              ...result
            }));

            assert.ok(
              result.plans.length > 0,
              'Pricing cards must exist'
            );

            assert.equal(
              result.horizontalOverflow,
              false,
              'Unexpected horizontal overflow'
            );

            for (const plan of result.plans) {
              assert.ok(
                plan.opacity >= 0.99,
                `Pricing card ${plan.plan} is hidden or faded`
              );
            }

            assert.deepEqual(errors, []);
          } finally {
            await context.close();
          }
        });
      }
    }
  } finally {
    await browser?.close();
    await server.stop();
  }
});