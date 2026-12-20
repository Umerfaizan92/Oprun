import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startServer } from './test-server.mjs';

const viewports = [
  { width: 1440, height: 900 },
  { width: 768, height: 1024 },
  { width: 390, height: 844 }
];

async function verifyAppearance(page, choice, theme) {
  await page.waitForFunction(
    ({ choice, theme }) =>
      document.documentElement.dataset.appearance === choice &&
      document.documentElement.dataset.theme === theme,
    { choice, theme },
    { timeout: 5000 }
  );

  const controls = await page
    .locator('[data-appearance-toggle]')
    .evaluateAll(elements => elements.map(element => ({
      choice: element.dataset.choice,
      label: element.getAttribute('aria-label')
    })));

  assert.ok(controls.length > 0);

  const label =
    choice.charAt(0).toUpperCase() + choice.slice(1);

  for (const control of controls) {
    assert.equal(control.choice, choice);
    assert.equal(
      control.label,
      `Appearance: ${label}. Change appearance`
    );
  }
}

async function toggle(page) {
  await page
    .locator('[data-appearance-toggle]:visible')
    .first()
    .click();
}

test('Public appearance policy and preference persistence',
  { timeout: 180000 }, async t => {
    const server = await startServer();
    t.after(() => server.stop());

    const browser = await chromium.launch({ headless: true });
    t.after(() => browser.close());

    for (const viewport of viewports) {
      await t.test(`${viewport.width}px appearance`, async () => {
        const context = await browser.newContext({
          viewport,
          colorScheme: 'light',
          serviceWorkers: 'block',
          reducedMotion: 'reduce'
        });

        try {
          const page = await context.newPage();
          const errors = [];

          page.on('pageerror', error =>
            errors.push(error.message));

          await page.goto(server.base + '/');

          await verifyAppearance(page, 'dark', 'dark');

          await toggle(page);
          await verifyAppearance(page, 'system', 'light');

          await page.emulateMedia({ colorScheme: 'dark' });
          await verifyAppearance(page, 'system', 'dark');

          await page.emulateMedia({ colorScheme: 'light' });
          await verifyAppearance(page, 'system', 'light');

          await page.reload();
          await verifyAppearance(page, 'system', 'light');

          await toggle(page);
          await verifyAppearance(page, 'light', 'light');

          await page.emulateMedia({ colorScheme: 'dark' });
          await verifyAppearance(page, 'light', 'light');

          await page.goto(server.base + '/pricing');
          await verifyAppearance(page, 'light', 'light');

          await toggle(page);
          await verifyAppearance(page, 'dark', 'dark');

          await page.reload();
          await verifyAppearance(page, 'dark', 'dark');

          await page.emulateMedia({ colorScheme: 'light' });
          await verifyAppearance(page, 'dark', 'dark');

          assert.deepEqual(errors, []);
        } finally {
          await context.close();
        }
      });
    }

    for (const blockReads of [false, true]) {
      await t.test(
        `Storage fallback: ${blockReads ? 'read/write' : 'write'} blocked`,
        async () => {
          const context = await browser.newContext({
            viewport: viewports[0],
            colorScheme: 'light',
            serviceWorkers: 'block'
          });

          try {
            await context.addInitScript(({ blockReads }) => {
              localStorage.setItem('oprun-appearance', 'dark');

              Storage.prototype.setItem = function () {
                throw new Error('Synthetic storage write refusal');
              };

              if (blockReads) {
                Storage.prototype.getItem = function () {
                  throw new Error('Synthetic storage read refusal');
                };
              }
            }, { blockReads });

            const page = await context.newPage();

            await page.goto(server.base + '/');
            await verifyAppearance(page, 'dark', 'dark');

            await toggle(page);
            await verifyAppearance(page, 'system', 'light');

            await toggle(page);
            await verifyAppearance(page, 'light', 'light');

            await toggle(page);
            await verifyAppearance(page, 'dark', 'dark');
          } finally {
            await context.close();
          }
        }
      );
    }
  }
);