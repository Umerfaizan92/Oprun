import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { startServer } from './test-server.mjs';
import { seedOwner, ownerContext } from './visual/session.mjs';

const widths = [390, 1180, 1440];
const mapping = JSON.parse(readFileSync(
  new URL('../docs/navigation/MAPPING.json', import.meta.url),
  'utf8'
));
const routes = mapping.business.flatMap(g => g.items)
  .filter(i => !i.merged && !i.href && i.path !== 'today/home');
const failedCases = new Set(["today/assistant / 1180px / dark", "today/assistant / 1180px / light", "today/automations / 1180px / dark", "today/automations / 1180px / light", "website/home / 1440px / dark", "website/home / 1440px / light", "website/search-readiness / 1440px / dark", "website/search-readiness / 1440px / light", "money/ledger / 1180px / dark", "money/ledger / 1180px / light", "setup/connections / 1180px / dark", "setup/connections / 1180px / light", "setup/plans / 1180px / dark", "setup/plans / 1180px / light", "setup/trust / 1180px / dark", "setup/trust / 1180px / light", "setup/help / 1180px / dark", "setup/help / 1180px / light", "setup/manual / 1180px / dark", "setup/manual / 1180px / light", "setup/export / 1180px / dark", "setup/export / 1180px / light"]);
const expected = failedCases.size;

test('AUD-11: modal priority regression', {
  timeout: 3600000
}, async () => {
  const server = await startServer({ API_RATE_LIMIT_TEST: '50000' });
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

    for (const route of routes) {
    for (const width of widths) {
      for (const theme of ['dark', 'light']) {
        const label = `${route.path} / ${width}px / ${theme}`;
        if (!failedCases.has(label)) continue;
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
            `${server.base}/saas/workspace.html#${route.path}`,
            { waitUntil: 'load' }
          );

          assert.equal(response.status(), 200);

          await page.locator(
            `#${route.view}-view`
          ).waitFor({ state: 'visible' });

          await page.locator('#gds-staff-chat')
            .waitFor({ state: 'attached' });

          await page.evaluate(() => document.fonts.ready);

          await page.waitForFunction(expected =>
            document.documentElement.dataset.theme === expected,
            theme
          );

          if (width <= 760) {
            await page.locator('.mobile-workspace-menu')
              .waitFor({ state: 'visible' });
          }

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


          const verifyModal = async panel => {
            await page.keyboard.press('Control+k');

            const modal = page.locator('dialog:modal');
            await modal.waitFor({ state: 'visible' });

            const input = modal.locator('input').first();
            await input.click({ trial: true });
            await input.click();

            for (let i = 0; i < 6; i++) {
              await page.keyboard.press('Tab');
              assert.equal(await page.evaluate(() =>
                !!document.activeElement.closest('dialog:modal')
                || document.activeElement === document.body
              ), true);
            }

            await page.keyboard.press('Escape');
            await modal.waitFor({ state: 'hidden' });
            await panel.waitFor({ state: 'visible' });
            await panel.locator('textarea').click({ trial: true });
          };

          await open('ask');
          await askPanel.waitFor({ state: 'visible' });
          assert.equal(await staffPanel.isVisible(), false);

          await askPanel.locator('textarea')
            .click({ trial: true });
          await verifyModal(askPanel);

          await askPanel.locator('[data-copilot-close]')
            .click();

          await askPanel.waitFor({ state: 'hidden' });

          await open('chat');
          await staffPanel.waitFor({ state: 'visible' });
          assert.equal(await askPanel.isVisible(), false);

          await staffPanel.locator('textarea')
            .click({ trial: true });
          await verifyModal(staffPanel);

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
    }
  } finally {
    await browser?.close();
    await server.stop();
  }

  console.log(JSON.stringify({
    completed: results.length,
    expected,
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

  assert.equal(results.length + failures.length, expected);
  assert.equal(failures.length, 0);
  assert.equal(results.filter(r => r.layout.overlap).length, 0);
  assert.equal(results.filter(r => r.layout.overflow).length, 0);
  assert.equal(results.filter(r =>
    [r.layout.staff, r.layout.ask]
      .some(x => x?.visible && !x.hit)
  ).length, 0);
  assert.equal(results.filter(r => r.errors.length).length, 0);
});
