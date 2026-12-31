import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { startServer } from './test-server.mjs';

const routes = [
  '/',
  '/features',
  '/features/customers',
  '/features/money',
  '/features/communications',
  '/features/growth',
  '/features/people',
  '/features/ai',
  '/for',
  '/for/trades',
  '/for/clinics',
  '/for/retail',
  '/for/agencies',
  '/for/cleaning',
  '/pricing',
  '/receptionist',
  '/integrations',
  '/security',
  '/stories',
  '/help',
  '/contact',
  '/install',
  '/account-deletion'
];

const viewports = [
  { width: 1440, height: 900 },
  { width: 768, height: 1024 },
  { width: 390, height: 844 }
];

const themes = ['dark', 'light'];

const modes = [
  'normal',
  'observer-failure',
  'reduced-motion'
];

test('AUD-09: comprehensive public section visibility', async () => {
  const server = await startServer();
  let browser;

  const failures = [];
  let passed = 0;
  let total = 0;
  let inspected = 0;

  try {
    browser = await chromium.launch({ headless: true });

    for (const viewport of viewports) {
      for (const theme of themes) {
        for (const mode of modes) {
          const context = await browser.newContext({
            viewport,
            colorScheme: theme,
            reducedMotion:
              mode === 'reduced-motion'
                ? 'reduce'
                : 'no-preference',
            serviceWorkers: 'block'
          });

          try {
            await context.addInitScript(({ theme, mode }) => {
              localStorage.setItem('oprun-appearance', theme);

              if (mode === 'observer-failure') {
                window.IntersectionObserver = class {
                  observe() {}
                  unobserve() {}
                  disconnect() {}
                  takeRecords() {
                    return [];
                  }
                };
              }
            }, { theme, mode });

            for (const route of routes) {
              total++;

              const page = await context.newPage();
              const errors = [];

              page.on('pageerror', error => {
                errors.push(error.message);
              });

              try {
                const response = await page.goto(
                  server.base + route,
                  {
                    waitUntil: 'load',
                    timeout: 30000
                  }
                );

                assert.equal(response?.status(), 200);

                const result = await page.evaluate(() => {
                  const elements = [
                    ...document.querySelectorAll(
                      'main [data-reveal]'
                    )
                  ];

                  const hidden = [];
                  let checked = 0;

                  for (const element of elements) {
                    let opacity = 1;
                    let intentionallyHidden = false;

                    for (
                      let node = element;
                      node;
                      node = node.parentElement
                    ) {
                      const style = getComputedStyle(node);

                      if (
                        node.hidden ||
                        style.display === 'none'
                      ) {
                        intentionallyHidden = true;
                        break;
                      }

                      if (
                        style.visibility === 'hidden' ||
                        style.visibility === 'collapse'
                      ) {
                        opacity = 0;
                      }

                      opacity *= Number(style.opacity);
                    }

                    if (intentionallyHidden) continue;

                    checked++;

                    if (opacity < 0.99) {
                      hidden.push({
                        tag: element.tagName,
                        className:
                          element.getAttribute('class'),
                        text:
                          element.textContent.trim().slice(0, 100),
                        opacity
                      });
                    }
                  }

                  return {
                    theme:
                      document.documentElement.dataset.theme,
                    motion:
                      document.documentElement.classList
                        .contains('sp-motion'),
                    headings:
                      document.querySelectorAll('main h1').length,
                    checked,
                    hidden,
                    overflow:
                      document.documentElement.scrollWidth >
                      innerWidth + 1
                  };
                });

                inspected += result.checked;

                assert.equal(result.theme, theme);
                assert.equal(
                  result.motion,
                  mode !== 'reduced-motion'
                );
                assert.ok(result.headings > 0, 'Missing H1');
                assert.equal(result.overflow, false);
                assert.deepEqual(result.hidden, []);

                // AUD-15: rendered official slogan consistency.
                const branding = await page.evaluate(() => {
                  const selectors = [
                    '.sp-brand__slogan',
                    '.sp-footer__slogan'
                  ];

                  if (location.pathname === '/') {
                    selectors.push('#hero-title');
                  }

                  return selectors.map(selector => {
                    const element =
                      document.querySelector(selector);

                    if (!element) {
                      return { selector, missing: true };
                    }

                    const rect =
                      element.getBoundingClientRect();

                    const visible =
                      element.getClientRects().length > 0 &&
                      getComputedStyle(element).visibility !==
                        'hidden' &&
                      rect.width > 0 &&
                      rect.height > 0;

                    return {
                      selector,
                      text: element.textContent.trim(),
                      visible,
                      clipped: visible && (
                        rect.left < -1 ||
                        rect.right > innerWidth + 1 ||
                        element.scrollWidth >
                          element.clientWidth + 1
                      )
                    };
                  });
                });

                for (const item of branding) {
                  assert.ok(
                    !item.missing,
                    `Missing slogan: ${item.selector}`
                  );

                  assert.equal(
                    item.text,
                    item.selector === '.sp-footer__slogan'
                      ? 'Oprun — RUN THE WORLD.'
                      : 'RUN THE WORLD.'
                  );

                  assert.equal(
                    item.clipped,
                    false,
                    `Clipped slogan: ${item.selector}`
                  );

                  if (item.selector !== '.sp-brand__slogan') {
                    assert.equal(
                      item.visible,
                      true,
                      `Hidden slogan: ${item.selector}`
                    );
                  }
                }

                assert.deepEqual(errors, []);

                passed++;
              } catch (error) {
                failures.push({
                  route,
                  width: viewport.width,
                  theme,
                  mode,
                  error: error.message,
                  pageErrors: errors
                });
              } finally {
                await page.close();
              }
            }

            console.log(JSON.stringify({
              width: viewport.width,
              theme,
              mode,
              completed: total,
              passed,
              failed: failures.length
            }));
          } finally {
            await context.close();
          }
        }
      }
    }

    console.log(JSON.stringify({
      total,
      passed,
      failed: failures.length,
      inspectedRevealElements: inspected,
      failures
    }, null, 2));

    assert.equal(total, 414);
    assert.equal(failures.length, 0);
  } finally {
    await browser?.close();
    await server.stop();
  }
});