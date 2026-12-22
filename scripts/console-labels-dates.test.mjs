
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { startServer } from './test-server.mjs';

test('AUD-16: inventory labels and consistent timestamps', async () => {
  const s = await startServer();
  let browser;

  const timestamp = '2026-12-22T02:30:45.000Z';

  const scenarios = [
    { width: 390, locale: 'en-AU', timezoneId: 'Australia/Perth' },
    { width: 1440, locale: 'en-AU', timezoneId: 'Australia/Perth' },
    { width: 390, locale: 'en-US', timezoneId: 'America/New_York' },
    { width: 1440, locale: 'en-US', timezoneId: 'America/New_York' },
    { width: 390, locale: 'de-DE', timezoneId: 'Europe/Berlin' },
    { width: 1440, locale: 'de-DE', timezoneId: 'Europe/Berlin' }
  ];

  let passed = 0;

  try {
    browser = await chromium.launch();

    for (const scenario of scenarios) {
      const ctx = await browser.newContext({
        viewport: { width: scenario.width, height: 900 },
        locale: scenario.locale,
        timezoneId: scenario.timezoneId,
        reducedMotion: 'reduce'
      });

      try {
        const p = await ctx.newPage();
        const errors = [];

        p.on('pageerror', e => errors.push(e.message));

        await p.goto(s.base + '/saas/operator-sign-in.html');

        await p.locator('#operator-form input[name=key]')
          .fill(s.adminKey);

        await Promise.all([
          p.waitForURL(s.base + '/office/'),
          p.locator('#operator-form button[type=submit]').click()
        ]);

        await p.route('**/api/operator/legacy-inventory', route =>
          route.fulfill({
            json: {
              ok: true,
              inventory: [
                { table: 'synthetic_empty', count: 0 },
                { table: 'synthetic_single', count: 1 },
                { table: 'synthetic_multiple', count: 2 }
              ]
            }
          })
        );

        await p.evaluate(() => {
          location.hash = 'f09/legacy-inventory';
        });

        const host = p.locator('#console-content');

        await host.getByText('0 records retained', {
          exact: true
        }).waitFor();

        for (const label of [
          '0 records retained',
          '1 record retained',
          '2 records retained'
        ]) {
          assert.equal(
            await host.getByText(label, { exact: true }).count(),
            1,
            'Incorrect inventory label: ' + label
          );
        }

        assert.equal(
          await host.getByText('1 records retained', {
            exact: true
          }).count(),
          0
        );

        assert.ok(await p.evaluate(() =>
          document.documentElement.scrollWidth <= innerWidth + 1
        ), 'Inventory horizontal overflow');

        const event = {
          id: 'synthetic-audit-event',
          action: 'Synthetic audit event',
          actor: 'Synthetic Founder',
          section: 'founder',
          created_at: timestamp,
          read_at: null
        };

        await p.route('**/api/operator/audit', route =>
          route.fulfill({
            json: { ok: true, events: [event] }
          })
        );

        await p.evaluate(() => {
          location.hash = 'f08/audit';
        });

        const time = host.locator('time');
        await time.waitFor();

        const expected = new Intl.DateTimeFormat('en-AU', {
          dateStyle: 'medium',
          timeStyle: 'medium',
          timeZone: scenario.timezoneId
        }).format(new Date(timestamp));

        assert.equal(await time.innerText(), expected);
        assert.equal(await time.getAttribute('datetime'), timestamp);

        await p.route('**/api/operator/notifications', route =>
          route.fulfill({
            json: { ok: true, events: [event] }
          })
        );

        await p.route('**/api/operator/notifications/read', route =>
          route.fulfill({
            json: { ok: true }
          })
        );

        await p.locator('#console-notifications').click();

        const dialog = p.locator('dialog.portal-modal[open]');
        await dialog.waitFor();

        const notificationText = await dialog.innerText();

        assert.ok(
          notificationText.includes(expected),
          'Notification timestamp differs from Activity Log'
        );

        assert.ok(await dialog.evaluate(d =>
          d.scrollWidth <= d.clientWidth + 1
        ), 'Notification horizontal overflow');

        await dialog.getByRole('button', {
          name: 'Close',
          exact: true
        }).click();

        assert.deepEqual(errors, []);

        passed++;

        console.log(
          'PASS',
          scenario.width,
          scenario.locale,
          scenario.timezoneId,
          expected
        );
      } finally {
        await ctx.close();
      }
    }

    assert.equal(passed, scenarios.length);
    console.log('AUD-16 scenarios passed:', passed);
  } finally {
    if (browser) await browser.close();
    await s.stop();
  }
});
