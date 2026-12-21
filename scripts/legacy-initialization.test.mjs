import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import Database from "better-sqlite3";
import { seedOwner } from "./visual/session.mjs";
import { startServer } from './test-server.mjs';

test('Legacy console: automatic module initialization', {
  timeout: 300000
}, async () => {
  const server = await startServer({
    API_RATE_LIMIT_TEST: '50000'
  });

  let browser;

  const modules = [
    ['subscribers', '/api/admin/attention', '#attention-panel'],
    ['subpay', '/api/admin/platform-pay', '.subpay-card'],
    ['connections', '/api/admin/integration-readiness', '#connection-readiness .approval-card'],
    ['searchvisibility', '/api/admin/search-visibility', '#search-visibility-summary .approval-item'],
    ['aiquality', '/api/admin/ai-quality/runs', '#ai-quality-runs table'],
    ['help', null, '#help-view h2']
  ];

  const results = [];

  try {
    const owner = await seedOwner(server);
    const db = new Database(server.dbPath);
    try {
      const now = new Date().toISOString();

      const addon = db.prepare(`
        INSERT INTO organisation_addons
        (id,organisation_id,addon_id,quantity,status,price_cents,requested_at)
        VALUES (?,?,'storage_1gb',1,?,75,?)
      `);
      addon.run('fixture-requested',owner.org,'requested',now);
      addon.run('fixture-active',owner.org,'active',now);

      db.prepare(`
        INSERT INTO operator_reminders
        (id,organisation_id,title,due_at,created_at)
        VALUES (?,?,?,?,?)
      `).run('fixture-reminder',owner.org,'Synthetic reminder',now,now);

      const invoice = db.prepare(`
        INSERT INTO platform_invoices
        (id,organisation_id,number,period_start,period_end,
        lines_json,subtotal_cents,gst_cents,total_cents,
        status,due_at,created_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?)
      `);

      for (const [i,status] of ['draft','approved','sent'].entries()) {
        const start = new Date(Date.UTC(2025,i,1)).toISOString();
        const end = new Date(Date.UTC(2025,i+1,1)-1000).toISOString();
        invoice.run(
          'fixture-invoice-'+status,owner.org,'TEST-INV-'+i,
          start,end,JSON.stringify([{description:'Synthetic service',cents:1000}]),
          1000,100,1100,status,now,now
        );
      }
    } finally {
      db.close();
    }
    browser = await chromium.launch({ headless: true });

    for (const width of [390, 1440]) {
      for (const [view, endpoint, selector] of modules) {
        const ctx = await browser.newContext({
          viewport: { width, height: 900 },
          reducedMotion: 'reduce'
        });

        const label = `${view} ${width}px`;
        const errors = [];
        const writes = [];

        try {
          await ctx.addInitScript(key => {
            sessionStorage.setItem('fp-admin-key', key);
          }, server.adminKey);

          const page = await ctx.newPage();

          page.on('pageerror', e => errors.push(e.message));

          await page.route('**/api/**', async route => {
            const method = route.request().method();

            if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
              writes.push(method + ' ' + route.request().url());
              await route.abort();
            } else {
              await route.continue();
            }
          });

          const response = endpoint
            ? page.waitForResponse(r =>
                new URL(r.url()).pathname === endpoint,
                { timeout: 15000 })
            : Promise.resolve(null);

          const [, apiResponse] = await Promise.all([
            page.goto(
              `${server.base}/office/legacy.html?view=${view}`
            ),
            response
          ]);

          if (apiResponse) {
            assert.equal(apiResponse.status(), 200);
          }

          await page.locator(`#${view}-view`).waitFor({
            state: 'visible'
          });

          await page.locator(selector).first().waitFor({
            state: 'visible',
            timeout: 15000
          });

          if (view === 'subscribers') {
            await page.locator('.sub-row').first().click();
            for (const control of ["[data-plan]","[data-apply-plan]","[data-pay]","#rem-form button","#inv-prepare"]) {
              const controls = page.locator(control);
              await controls.first().waitFor({state:'visible'});
              assert.ok(await controls.count() > 0, control);
              for (const el of await controls.all()) {
                assert.ok(await el.isEnabled(), control);
              }
            }
            for (const control of [
              '[data-addon="activate"][data-id="fixture-requested"]',
              '[data-addon="decline"][data-id="fixture-requested"]',
              '[data-addon="cancel"][data-id="fixture-active"]',
              '[data-rem-done="fixture-reminder"]',
              '#rem-form input[name="title"]',
              '#rem-form input[name="due"]',
              '[data-inv="approve"][data-id="fixture-invoice-draft"]',
              '[data-inv="adjust"][data-id="fixture-invoice-draft"]',
              '[data-inv="void"][data-id="fixture-invoice-draft"]',
              '[data-inv="paid"][data-id="fixture-invoice-approved"]',
              '[data-inv="void"][data-id="fixture-invoice-approved"]',
              '[data-inv="paid"][data-id="fixture-invoice-sent"]',
              '[data-inv="void"][data-id="fixture-invoice-sent"]',
              '#invoice-panel [data-ref]',
              '#invoice-panel [data-send-at]'
            ]) {
              const controls = page.locator(control);
              await controls.first().waitFor({state:'visible'});
              assert.ok(await controls.count() > 0, control);
              for (const el of await controls.all()) {
                assert.ok(await el.isEnabled(), control);
              }
            }
            console.log('PASS historical commercial controls', width);
          }

          console.log("LAYOUT", label, JSON.stringify(await page.evaluate(() => ({ viewport: innerWidth, document: document.documentElement.scrollWidth, overflowing: [...document.querySelectorAll("main *")].filter(e => e.getBoundingClientRect().right > innerWidth + 1).map(e => ({ tag: e.tagName, id: e.id, class: String(e.className), width: Math.round(e.getBoundingClientRect().width), right: Math.round(e.getBoundingClientRect().right) })).slice(0, 20) }))));
          assert.equal(await page.evaluate(() =>
            document.documentElement.scrollWidth > innerWidth + 1
          ), false, 'page horizontal overflow');

          const tables = await page.locator(`#${view}-view .table-wrap`).evaluateAll(items => items.filter(e => e.getClientRects().length && e.scrollWidth > e.clientWidth + 1).map(e => { const max = e.scrollWidth - e.clientWidth; e.scrollLeft = max; const reached = Math.abs(e.scrollLeft - max) <= 1; e.scrollLeft = 0; return { max, reached }; }));
          console.log("TABLE SCROLL", label, JSON.stringify(tables));
          assert.ok(tables.every(t => t.reached), "table right edge must be reachable");
          assert.deepEqual(errors, []);
          assert.deepEqual(writes, []);

          results.push({ label, passed: true });
          console.log('PASS', label);
        } catch (e) {
          results.push({
            label,
            passed: false,
            error: e.message
          });
          console.log('FAIL', label, e.message);
        } finally {
          await ctx.close();
        }
      }
    }

    console.log(JSON.stringify(results, null, 2));
    assert.equal(results.length, 12);
    assert.deepEqual(results.filter(r => !r.passed), []);
  } finally {
    await browser?.close();
    await server.stop();
  }
});

test('Legacy console: authentication and route fallback', {
  timeout: 120000
}, async () => {
  const server = await startServer({ API_RATE_LIMIT_TEST: '50000' });
  let browser;

  try {
    browser = await chromium.launch({ headless: true });

    for (const key of [null, 'invalid-synthetic-key']) {
      const ctx = await browser.newContext();
      try {
        if (key) {
          await ctx.addInitScript(k => {
            if (location.pathname === '/office/legacy.html') sessionStorage.setItem('fp-admin-key', k);
          }, key);
        }

        const page = await ctx.newPage();
        await page.goto(`${server.base}/office/legacy.html`);
        await page.waitForURL('**/saas/operator-sign-in.html');
        assert.equal(await page.evaluate(() =>
          sessionStorage.getItem('fp-admin-key')
        ), null);

        console.log('PASS authentication refusal', key ? 'invalid key' : 'missing key');
      } finally {
        await ctx.close();
      }
    }

    for (const suffix of ['', '?view=dashboard', '?view=unknown']) {
      const ctx = await browser.newContext();
      try {
        await ctx.addInitScript(key => {
          sessionStorage.setItem('fp-admin-key', key);
        }, server.adminKey);

        const page = await ctx.newPage();
        await page.goto(`${server.base}/office/legacy.html${suffix}`);
        await page.locator('#subscribers-view').waitFor({ state: 'visible' });
        await page.locator('#attention-panel').waitFor({ state: 'visible' });

        console.log('PASS route fallback', suffix || 'default');
      } finally {
        await ctx.close();
      }
    }
  } finally {
    await browser?.close();
    await server.stop();
  }
});
