import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { startServer } from './test-server.mjs';
import { seedOwner } from './visual/session.mjs';

test('AUD-04: subscriber summary renders structured data safely', async () => {
  const s = await startServer();
  let browser;
  try {
    await seedOwner(s);
    browser = await chromium.launch();
    for (const width of [390, 768, 1440]) {
      const ctx = await browser.newContext({
        viewport: { width, height: 900 },
        reducedMotion: 'reduce'
      });
      const p = await ctx.newPage();
      const errors = [];
      p.on('pageerror', e => errors.push(e.message));
      await p.goto(s.base + '/saas/operator-sign-in.html');
      await p.locator('#operator-form input[name=key]').fill(s.adminKey);
      await Promise.all([
        p.waitForURL(s.base + '/office/'),
        p.locator('#operator-form button[type=submit]').click()
      ]);
      await p.route('**/api/operator/subscribers/*', route =>
        route.fulfill({
          json: {
            ok: true,
            organisation: { name: 'Synthetic business' },
            usage: [
              { category: 'Email', count: 0 },
              { category: 'Voice', count: 12 }
            ],
            empty: [],
            empty_object: {},
            optional: null,
            enabled: false,
            nested: { items: [{ name: 'Nested record' }] },
            literal: '<img src=x onerror=alert(1)>'
          }
        })
      );
      await p.evaluate(() => {
        location.hash = 'f02/subscribers';
      });
      await p.getByRole('button', {
        name: 'Account details', exact: true
      }).first().click();
      const dialog = p.locator('dialog.portal-modal[open]');
      await dialog.waitFor();
      const text = await dialog.innerText();
      assert.ok(!text.includes('[object Object]'), 'Raw object placeholder');
      for (const expected of [
        'Synthetic business', 'category: Email', 'category: Voice', 'count: 0', 'count: 12', 'None',
        'Nested record', 'Not set', 'Setup required',
        '<img src=x onerror=alert(1)>'
      ]) {
        assert.ok(text.includes(expected), 'Missing: ' + expected);
      }
      for (const label of ['empty', 'empty object']) {
        const field = dialog.locator('dt').filter({
          hasText: new RegExp('^' + label + '$')
        });
        assert.equal(await field.count(), 1);
        assert.equal(await field.locator('xpath=following-sibling::dd[1]').innerText(), 'None');
      }
      assert.equal(await dialog.locator('img').count(), 0);
      assert.deepEqual(errors, []);
      assert.ok(await p.evaluate(() =>
        document.documentElement.scrollWidth <= innerWidth + 1
      ), 'Page horizontal overflow');
      assert.ok(await dialog.evaluate(d =>
        d.scrollWidth <= d.clientWidth + 1
      ), 'Dialog horizontal overflow');
      await dialog.getByRole('button', {
        name: 'Close', exact: true
      }).click();
      await p.route('**/api/operator/staff', route =>
        route.fulfill({
          json: {
            ok: true,
            roles: { support: ['overview', 'support'] },
            sections: ['overview', 'support', 'founder'],
            actions: ['read', 'create'],
            users: []
          }
        })
      );
      await p.evaluate(() => {
        location.hash = 'f09/staff';
      });
      await p.getByText('Permission reference', { exact: true }).waitFor();
      const reference = await p.getByRole('heading', {
        name: 'Permission reference', exact: true
      }).locator('xpath=..').locator(':scope > dl.portal-facts').innerText();
      assert.ok(reference.includes('overview; support'));
      assert.ok(reference.includes('read; create'));
      assert.ok(!reference.includes('[object Object]'));

      await p.route('**/api/operator/support-access', route =>
        route.fulfill({
          json: {
            ok: true,
            requests: [{
              id: 'synthetic-request',
              purpose: 'Synthetic rendering verification',
              status: 'approved',
              scope_json: '["customers"]'
            }]
          }
        })
      );
      await p.route('**/api/operator/support-access/synthetic-request/records/customers', route =>
        route.fulfill({
          json: {
            ok: true,
            records: [{
              name: 'Synthetic customer',
              details: [{ count: 0 }],
              empty: {}
            }]
          }
        })
      );
      await p.evaluate(() => {
        location.hash = 'f04/support-access';
      });
      await p.getByRole('button', {
        name: 'Read approved customers', exact: true
      }).click();
      await p.getByText('Read-only support view', { exact: true }).waitFor();
      const support = await p.getByRole('heading', {
        name: 'Read-only support view', exact: true
      }).locator('xpath=..').locator(':scope > dl.portal-facts').innerText();
      assert.ok(support.includes('Synthetic customer'));
      assert.ok(support.includes('count: 0'));
      assert.ok(support.includes('None'));
      assert.ok(!support.includes('[object Object]'));
      assert.deepEqual(errors, []);
      assert.ok(await p.evaluate(() =>
        document.documentElement.scrollWidth <= innerWidth + 1
      ), 'Support page horizontal overflow');
      console.log(`PASS permission and support rendering at ${width}px`);
      await ctx.close();
      console.log(`PASS structured rendering at ${width}px`);
    }
  } finally {
    await browser?.close();
    await s.stop();
  }
});
