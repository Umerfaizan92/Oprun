// CENTRAL-263/264: individual Founder authentication, recovery and the safe retirement of shared-key human sign-in.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { chromium } from 'playwright';
import Database from "better-sqlite3";
import { startServer } from './test-server.mjs';
import { seedOwner } from './visual/session.mjs';

function totp(secret, at = Date.now()) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; let bits = '';
  for (const c of secret) bits += alphabet.indexOf(c).toString(2).padStart(5, '0');
  const key = Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8); counter.writeBigUInt64BE(BigInt(Math.floor(at / 30000)));
  const h = crypto.createHmac('sha1', key).update(counter).digest(), o = h[h.length - 1] & 15;
  return String(((h.readUInt32BE(o) & 0x7fffffff) % 1000000)).padStart(6, '0');
}

// A code from a time step the server still accepts (current ±1) that this test has not used yet.
function unusedCode(secret, used) {
  const now = Math.floor(Date.now() / 30000);
  for (const step of [now, now + 1, now - 1]) if (!used.has(step)) { used.add(step); return totp(secret, step * 30000 + 1000); }
  throw new Error('no unused step');
}
async function enrolled(s) {
  const key = { 'x-admin-key': s.adminKey };
  const en = await s.call('POST', '/api/operator/founder-identity/enrol', { headers: key, body: { email: 'founder@oprun.example', name: 'Faizan Sabir', password: 'a-long-founder-passphrase' } });
  const conf = await s.call('POST', '/api/operator/founder-identity/confirm', { headers: key, body: { code: totp(en.json.secret) } });
  return { key, en, conf };
}
const login = (s, code) => fetch(s.base + '/api/operator/staff/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'founder@oprun.example', password: 'a-long-founder-passphrase', code }) });
const sessionOf = (r) => ({ 'x-platform-session': /sp_operator=([^;]+)/.exec(r.headers.get('set-cookie'))[1] });


test('Individual Founder: legacy browser initialization', {
  timeout: 300000
}, async () => {
  const server = await startServer({
    API_RATE_LIMIT_TEST: '50000'
  });

  let browser;

  const modules = [
    ['subscribers', '/api/operator/legacy/attention', '#attention-panel'],
    ['subpay', '/api/operator/legacy/platform-pay', '.subpay-card'],
    ['connections', '/api/operator/legacy/integration-readiness', '#connection-readiness .approval-card'],
    ['searchvisibility', '/api/operator/legacy/search-visibility', '#search-visibility-summary .approval-item'],
    ['aiquality', '/api/operator/legacy/ai-quality/runs', '#ai-quality-runs table'],
    ['help', null, '#help-view h2']
  ];

  const results = [];
  async function assertDisabled(page, selector) {
    const controls = page.locator(selector);
    await controls.first().waitFor({state:"visible"});
    assert.ok(await controls.count() > 0, selector + ": missing controls");
    const enabled = await controls.evaluateAll(items => items.filter(el => !el.disabled).map(el => el.outerHTML)); assert.deepEqual(enabled, [], selector + ": enabled controls found");
  }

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
    const { en, conf } = await enrolled(server);
    assert.equal(en.status, 201);
    assert.equal(conf.status, 200);

    const li = await login(server, totp(en.json.secret, Date.now() - 30000));
    assert.equal(li.status, 200);

    const token = sessionOf(li)['x-platform-session'];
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
        const adminRequests = [];

        try {
          await ctx.addCookies([{
            name: 'sp_operator',
            value: token,
            domain: new URL(server.base).hostname,
            path: '/api/operator',
            httpOnly: true,
            sameSite: 'Strict'
          }]);

          const page = await ctx.newPage();

          page.on('pageerror', e => errors.push(e.message));

          await page.route('**/api/**', async route => {
            const method = route.request().method();
            if (new URL(route.request().url()).pathname.startsWith('/api/admin/') || route.request().headers()['x-admin-key']) {
              adminRequests.push(route.request().url());
              await route.abort();
              return;
            }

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

          if (view === "subscribers") {
            await page.locator(".sub-row").first().click();
            for (const control of ["[data-plan]","[data-apply-plan]","[data-pay]","#rem-form button","#inv-prepare"]) await assertDisabled(page, control);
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
            ]) await assertDisabled(page, control);
            console.log("PASS populated commercial restrictions", width);
            await page.getByText("Commercial changes are temporarily unavailable pending safety qualification.", {exact:false}).waitFor({state:"visible"});
          }
          if (view === "subpay") {
            for (const control of [".subpay-card form input",".subpay-card form button",".subpay-card button[aria-label]"]) await assertDisabled(page, control);
            await page.getByText("Payment configuration and testing are temporarily unavailable pending safety qualification.", {exact:true}).first().waitFor({state:"visible"});
          }
          if (view === "aiquality" || view === "searchvisibility") {
            await assertDisabled(page, view === "aiquality" ? "#ai-quality-form button" : "#indexnow-submit");
            await page.locator("#" + view + "-view").getByText("External execution is temporarily unavailable pending safety qualification.", {exact:true}).first().waitFor({state:"visible"});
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
          assert.deepEqual(adminRequests, []);
          assert.equal(await page.evaluate(() => sessionStorage.getItem('fp-admin-key')), null);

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
