import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { startServer } from './test-server.mjs';
import { seedOwner, ownerContext } from './visual/session.mjs';

const widths = [
  320, 390, 640, 760, 761, 1024,
  1179, 1180, 1280, 1440, 1920
];

test('AUD-11: workspace assistance layout diagnostic', {
  timeout: 300000
}, async () => {
  const server = await startServer();
  let browser;
  const results = [];
  const failures = [];

  try {
    browser = await chromium.launch({ headless: true });

    const owner = await seedOwner(server, {
      business: 'Synthetic Chat Test Pty Ltd',
      name: 'Alex Morgan',
      email: 'chat-layout@example.test'
    });

    for (const width of widths) {
      for (const theme of ['dark', 'light']) {
        const label = `${width}px / ${theme}`;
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
            `${server.base}/saas/workspace.html#today/home`,
            { waitUntil: 'load' }
          );

          assert.equal(response.status(), 200);

          await page.locator(
            '#lx-command-deck .cc3-mast'
          ).waitFor({ state: 'visible' });

          await page.locator('#gds-staff-chat')
            .waitFor({ state: 'attached' });

          await page.evaluate(() => document.fonts.ready);

          await page.waitForFunction(expected =>
            document.documentElement.dataset.theme === expected,
            theme
          );

          const layout = await page.evaluate(() => {
            function inspect(selector) {
              const element = document.querySelector(selector);
              if (!element) return null;

              const r = element.getBoundingClientRect();
              const s = getComputedStyle(element);
              const visible = r.width > 0 && r.height > 0
                && s.visibility !== 'hidden'
                && s.display !== 'none';

              const hit = visible
                ? document.elementFromPoint(
                    r.left + r.width / 2,
                    r.top + r.height / 2
                  )
                : null;

              return {
                visible,
                x: r.x, y: r.y,
                width: r.width, height: r.height,
                right: r.right, bottom: r.bottom,
                position: s.position,
                hit: !!hit && element.contains(hit)
              };
            }

            const staff = inspect('.sc-launch');
            const ask = inspect('.copilot-launch');

            const overlap = !!(
              staff?.visible && ask?.visible &&
              staff.x < ask.right &&
              staff.right > ask.x &&
              staff.y < ask.bottom &&
              staff.bottom > ask.y
            );

            return {
              staff, ask, overlap,
              assistance: inspect('#workspace-assistance'),
              dock: inspect('#mobile-workspace-dock'),
              menu: inspect('.mobile-workspace-menu'),
              overflow: document.documentElement.scrollWidth
                > innerWidth + 2
            };
          });

          const open = async type => {
            if (width <= 760) {
              await page.locator(
                '.mobile-workspace-menu'
              ).click();

              await page.locator(
                `.mobile-workspace-actions [data-dock-key="${type}"]`
              ).click();
            } else {
              await page.locator(
                type === 'ask'
                  ? '.copilot-launch'
                  : '.sc-launch'
              ).click();
            }
          };

          const askPanel = page.locator('.copilot-panel');
          const staffPanel = page.locator('.sc-panel');

          await open('ask');
          await askPanel.waitFor({ state: 'visible' });
          assert.equal(await staffPanel.isVisible(), false);

          await askPanel.locator('textarea')
            .click({ trial: true });

          await askPanel.locator('[data-copilot-close]')
            .click();

          await askPanel.waitFor({ state: 'hidden' });

          await open('chat');
          await staffPanel.waitFor({ state: 'visible' });
          assert.equal(await askPanel.isVisible(), false);

          await staffPanel.locator('textarea')
            .click({ trial: true });

          await staffPanel.locator('[data-sc="min"]').click();

          assert.equal(
            await page.locator('#gds-staff-chat')
              .getAttribute('data-state'),
            'min'
          );

          await staffPanel.locator('[data-sc="min"]').click();
          await staffPanel.locator('[data-sc="max"]').click();

          assert.equal(
            await page.locator('#gds-staff-chat')
              .getAttribute('data-state'),
            'max'
          );

          await staffPanel.locator('[data-sc="max"]').click();
          await staffPanel.locator('[data-sc="close"]').click();
          await staffPanel.waitFor({ state: 'hidden' });

          results.push({
            label, layout, interactions: 'passed', errors
          });

        } catch (error) {
          failures.push({ label, error: error.message });
        } finally {
          await context.close();
        }
      }
    }
  } finally {
    await browser?.close();
    await server.stop();
  }

  console.log(JSON.stringify({
    completed: results.length,
    expected: widths.length * 2,
    overlaps: results.filter(r => r.layout.overlap),
    overflow: results.filter(r => r.layout.overflow),
    obstructed: results.filter(r =>
      [r.layout.staff, r.layout.ask]
        .some(x => x?.visible && !x.hit)
    ),
    pageErrors: results.filter(r => r.errors.length),
    results,
    failures
  }, null, 2));

  assert.equal(results.length + failures.length, widths.length * 2);
  assert.equal(failures.length, 0);
});
