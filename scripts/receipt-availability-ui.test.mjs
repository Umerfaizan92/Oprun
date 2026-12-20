import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startServer } from './test-server.mjs';

test('AUD-05: receipt availability messages and request boundaries', async () => {
  let s;
  let browser;
  try {
    browser = await chromium.launch();

    const cases = [
      ['disabled', 200, { ok: true, enabled: false },
        'Receipt recovery is not enabled.', 0],
      ['denied', 200, { ok: true, enabled: true },
        'Receipt recovery is unavailable for this account.', 1],
      ['failure', 503, { ok: false, error: 'Service unavailable.' },
        'Could not load receipt recovery.', 0],
      ['unknown', 200, { ok: true },
        'Could not load receipt recovery.', 0],
      ['empty', 200, { ok: true, enabled: true },
        'No receipt recovery access.', 1],
      ['authorized', 200, { ok: true, enabled: true },
        'No receipts need attention.', 1]
    ];

    for (const width of [390, 768, 1440]) {
      if (s) await s.stop();
      s = undefined;
      s = await startServer({
        PLATFORM_RECEIPT_CAPTURE: '0',
        PLATFORM_RECEIPT_DISPATCH: '0'
      });
      for (const [name, status, data, message, expected] of cases) {
        const ctx = await browser.newContext({
          viewport: { width, height: 900 },
          reducedMotion: 'reduce'
        });
        try {
          const p = await ctx.newPage();
          const errors = [];
          let scopes = 0;
          const attention = [];
          p.on('pageerror', e => errors.push(e.message));

          await p.route('**/api/operator/billing/receipt-availability',
            r => r.fulfill({ status, json: data }));

          await p.route('**/api/operator/billing/receipt-scopes', r => {
            scopes++;
            if (name === 'authorized') {
              return r.fulfill({
                status: 200,
                json: { ok: true, organisations: [
                  { id: 'test-a', label: 'Test Business A' },
                  { id: 'test-b', label: 'Test Business B' }
                ] }
              });
            }
            return name === 'empty'
              ? r.fulfill({
                  status: 200,
                  json: { ok: true, organisations: [] }
                })
              : r.fulfill({
                  status: 403,
                  json: { ok: false, error: 'Receipt action unavailable.' }
                });
          });

          await p.route('**/api/operator/billing/receipt-attention/*', r => {
            attention.push(new URL(r.request().url()).pathname.split('/').pop());
            return r.fulfill({
              status: 200,
              json: { ok: true, cases: [], nextCursor: null }
            });
          });

          await p.goto(s.base + '/saas/operator-sign-in.html');
          await p.locator('#operator-form input[name=key]').fill(s.adminKey);
          await Promise.all([
            p.waitForURL(s.base + '/office/'),
            p.locator('#operator-form button[type=submit]').click()
          ]);

          await p.evaluate(() => {
            location.hash = 'f03/platform/finance';
          });

          await p.getByText(message, { exact: true }).waitFor();
          assert.equal(scopes, expected, `${name}: scope requests`);
          const picker = p.locator('#receipt-organisation');
          if (name === 'authorized') {
            assert.equal(await picker.count(), 1);
            assert.equal(await picker.locator('option').count(), 2);
            assert.deepEqual(attention, ['test-a']);
            await picker.selectOption('test-b');
            await p.getByText(message, { exact: true }).waitFor();
            assert.deepEqual(attention, ['test-a', 'test-b']);
          } else {
            assert.equal(await picker.count(), 0);
            assert.deepEqual(attention, []);
          }
          assert.deepEqual(errors, []);
          assert.ok(await p.evaluate(() =>
            document.documentElement.scrollWidth <= innerWidth + 1
          ));

          console.log(`PASS ${width}px ${name}`);
        } finally {
          await ctx.close();
        }
      }
    }
  } finally {
    await browser?.close();
    await s?.stop();
  }
});
