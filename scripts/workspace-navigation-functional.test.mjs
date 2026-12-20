import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { startServer } from './test-server.mjs';
import { seedOwner, ownerContext } from './visual/session.mjs';

const widths = [
  320, 390, 640, 760, 761, 1024,
  1179, 1180, 1280, 1440, 1920
];

const modules = [
  {
    name: 'Email',
    path: 'communications/email',
    view: 'mail',
    nav: '[aria-label="Email folders"]',
    control: '[role="tab"]'
  },
  {
    name: 'Reports',
    path: 'money/reports',
    view: 'finreports',
    nav: '[data-section-index]',
    control: '[data-section-link]'
  }
];

test('AUD-14: workspace navigation functionality', {
  timeout: 1800000
}, async () => {
  const server = await startServer({ API_RATE_LIMIT_TEST: '50000' });
  let browser;
  const results = [];
  const failures = [];

  try {
    browser = await chromium.launch({ headless: true });

    const owner = await seedOwner(server, {
      business: 'Synthetic Navigation Test Pty Ltd',
      name: 'Alex Morgan',
      email: 'navigation-test@example.test'
    });

    for (const module of modules) {
      for (const width of widths) {
        for (const theme of ['dark', 'light']) {
          const label = `${module.name} / ${width}px / ${theme}`;

          const context = await ownerContext(
            browser, server, owner, {
              viewport: { width, height: 900 },
              colorScheme: theme,
              reducedMotion: 'reduce',
              deviceScaleFactor: 1,
              hasTouch: width <= 760
            }
          );

          try {
            const page = await context.newPage();
            page.setDefaultTimeout(5000);

            const errors = [];
            page.on('pageerror', e => errors.push(e.message));

            const response = await page.goto(
              `${server.base}/saas/workspace.html#${module.path}`,
              { waitUntil: 'load' }
            );

            assert.equal(response.status(), 200);

            const view = page.locator(`#${module.view}-view`);
            await view.waitFor({ state: 'visible' });

            const mobile = width <= 760;
            const group = module.name === 'Email'
              ? 'Email folders' : 'Content sections';

            const nav = mobile
              ? page.locator(
                  `#mobile-workspace-dock [role="group"][aria-label="${group}"]`
                ).first()
              : view.locator(module.nav).first();
            await nav.waitFor({ state: 'visible' });

            await page.evaluate(() => document.fonts.ready);

            await page.waitForFunction(expected =>
              document.documentElement.dataset.theme === expected,
              theme
            );

            const controls = nav.locator(
              mobile ? '[data-dock-key^="section-"]' : module.control
            );
            const count = await controls.count();

            assert.ok(count >= 2, 'Navigation controls missing');

            const geometry = await nav.evaluate(el => {
              const r = el.getBoundingClientRect();
              const s = getComputedStyle(el);
              return {
                width: r.width,
                clientWidth: el.clientWidth,
                scrollWidth: el.scrollWidth,
                overflowX: s.overflowX,
                scrollable: el.scrollWidth > el.clientWidth + 1,
                pageOverflow:
                  document.documentElement.scrollWidth >
                  window.innerWidth + 1
              };
            });

            const checked = [];
            const controlFailures = [];

            for (let i = 0; i < count; i++) {
              const control = controls.nth(i);
              const text = (await control.innerText()).trim();

              try {
                await control.scrollIntoViewIfNeeded();
                await control.click({ trial: true });

                const metrics = await control.evaluate(el => {
                  const r = el.getBoundingClientRect();
                  const parent = el.closest(
                    '.mobile-workspace-sections,.context-section-tabs'
                  );
                  const p = parent.getBoundingClientRect();

                  return {
                    width: r.width,
                    height: r.height,
                    clipped:
                      r.left < Math.max(0, p.left) - 2 ||
                      r.right > Math.min(innerWidth, p.right) + 2,
                    textClipped:
                      el.scrollWidth > el.clientWidth + 2
                  };
                });

                assert.equal(metrics.clipped, false,
                  'Control clipped after scrolling');
                assert.equal(metrics.textClipped, false,
                  'Control label clipped');

                if (module.name === 'Email') {
                  const original = view.locator(
                    '[aria-label="Email folders"] [role="tab"]'
                  ).nth(i);

                  const key = await original.getAttribute(
                    'data-section-key'
                  );

                  assert.ok(key, 'Missing folder key');

                  const responsePromise = page.waitForResponse(r => {
                    const url = new URL(r.url());
                    return url.pathname === '/api/saas/mail'
                      && url.searchParams.get('folder') === key
                      && r.request().method() === 'GET';
                  });

                  const [mailResponse] = await Promise.all([
                    responsePromise,
                    control.click()
                  ]);

                  assert.equal(mailResponse.status(), 200);

                  await page.waitForFunction(expected => {
                    const tab = document.querySelector(
                      '#mail-view [role="tab"][aria-selected="true"]'
                    );
                    return tab?.dataset.sectionKey === expected;
                  }, key);

                  await view.locator('.portal-mail-list')
                    .waitFor({ state: 'visible' });

                  if (mobile) {
                    await page.waitForFunction(label =>
                      [...document.querySelectorAll(
                        '#mobile-workspace-dock [aria-current="location"]'
                      )].some(b => b.getAttribute('aria-label') === label),
                      text
                    );
                  }
                } else {
                  const target = await control.getAttribute(
                    'aria-controls'
                  );

                  assert.ok(target, 'Missing report target');

                  await control.click();

                  await page.waitForFunction(id => {
                    const panel = document.getElementById(id);
                    const active = [...document.querySelectorAll(
                      '#finreports-view [data-section-link]'
                    )].find(b => b.dataset.sectionLink === id);

                    if (!panel || !active) return false;

                    const r = panel.getBoundingClientRect();

                    return active.getAttribute('aria-current') === 'location'
                      && r.bottom > 0
                      && r.top < innerHeight;
                  }, target);
                }

                checked.push({
                  text, ...metrics, activated: true
                });
              } catch (e) {
                controlFailures.push({ text, error: e.message });
              }
            }

            results.push({
              label, count, geometry, checked,
              controlFailures, errors
            });

            assert.equal(controlFailures.length, 0,
              JSON.stringify(controlFailures));
            assert.equal(geometry.pageOverflow, false);
            assert.equal(errors.length, 0);

            console.log('PASS:', label);
          } catch (e) {
            failures.push({ label, error: e.message });
            console.log('FAIL:', label, e.message);
          } finally {
            await context.close();
          }
        }
      }
    }
  } finally {
    await browser?.close();
    await server.stop();
  }

  console.log(JSON.stringify({
    expected: modules.length * widths.length * 2,
    completed: results.length,
    passed: modules.length * widths.length * 2 - failures.length,
    controlsChecked: results.reduce(
      (n, r) => n + r.checked.length, 0
    ),
    results,
    failures
  }, null, 2));

  assert.equal(results.length, modules.length * widths.length * 2);
  assert.equal(failures.length, 0);
});
