// CENTRAL-277 F02: platform Stripe and Square events never intake, settle or change failure state for an invoice whose target
// workspace is synthetic, unknown or unreadable. A genuine workspace still settles, and signatures are still required.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import Database from 'better-sqlite3';
import { createPlatformPay } from '../src/platform-pay.js';
import { ensureTestModeTable } from '../src/workspace-class.js';

test('synthetic, unknown and reclassified targets take no intake, settlement or failure-state change; genuine ones settle', async () => {
  const db = new Database(':memory:');
  try {
    db.exec(`CREATE TABLE platform_invoices (id TEXT PRIMARY KEY, organisation_id TEXT, number TEXT, total_cents INTEGER, status TEXT, payment_ref TEXT);
      CREATE TABLE users(id TEXT,email TEXT); CREATE TABLE memberships(organisation_id TEXT,user_id TEXT,role TEXT);
      CREATE TABLE organisations(id TEXT PRIMARY KEY); INSERT INTO organisations VALUES ('org-real'),('org-test'),('org-late');`);
    ensureTestModeTable(db);
    const markTest = (org) => db.prepare(`INSERT OR IGNORE INTO organisation_test_mode(organisation_id,created_by,purpose,created_at) VALUES (?,'test','fixture',?)`).run(org, new Date().toISOString());
    markTest('org-test');
    let external, settlements = 0;
    const base = 'https://billing.example.test', stripeConfig = { secret_key: 'sk_test_fixture', webhook_secret: 'fixture-stripe-signing' }, squareConfig = { access_token: 'fixture', location_id: 'LOCATION', signature_key: 'fixture-square-signing' };
    const pay = createPlatformPay({ db, env: { PUBLIC_BASE_URL: base }, runtime: { decryptBundle: JSON.parse },
      async settle(id, { reference, authorizeSettlement }) { if (authorizeSettlement && authorizeSettlement() !== true) throw Object.assign(new Error('x'), { code: 'PAYMENT_AUTHORITY_CHANGED' }); settlements += db.prepare("UPDATE platform_invoices SET status='paid',payment_ref=? WHERE id=? AND status='sent'").run(reference, id).changes; },
      async fetchImpl() { return { ok: true, json: async () => ({ id: external, url: base, payment_link: { url: base, order_id: external } }) }; } });
    const cfg = db.prepare("INSERT INTO platform_pay_providers(provider,enabled,config_enc,updated_at) VALUES (?,1,?,'now')");
    cfg.run('stripe', JSON.stringify({ v: stripeConfig })); cfg.run('square', JSON.stringify({ v: squareConfig }));
    const handlers = new Map(); pay.install({ get() {}, put() {}, post(url, ...fns) { handlers.set(url, fns.at(-1)); } }, {});
    const hook = async (provider, invId, ext, payId, amount, { type = 'checkout.session.completed', status = 'paid', sign = true } = {}) => {
      const stripe = provider === 'stripe', url = '/api/webhooks/payments/platform-' + provider;
      const body = stripe ? { livemode: false, type, data: { object: { id: ext, payment_intent: payId, client_reference_id: invId, currency: 'aud', amount_total: amount, payment_status: status } } }
        : { data: { object: { payment: { id: payId, order_id: ext, status: 'COMPLETED', location_id: 'LOCATION', amount_money: { currency: 'AUD', amount } } } } };
      const rawBody = JSON.stringify(body), ts = Math.floor(Date.now() / 1000);
      const sig = stripe ? 't=' + ts + ',v1=' + createHmac('sha256', stripeConfig.webhook_secret).update(ts + '.' + rawBody).digest('hex') : createHmac('sha256', squareConfig.signature_key).update(base + url + rawBody).digest('base64');
      const res = { code: 200, status(c) { this.code = c; return this; }, json() {} };
      await handlers.get(url)({ body, rawBody, get: () => (sign ? sig : 'bad') }, res); return res.code;
    };
    const intakeTables = () => db.prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name LIKE 'platform_payment%'`).all().map((t) => t.name);
    const snapshot = (id) => JSON.stringify([db.prepare('SELECT * FROM platform_invoices WHERE id=?').get(id), db.prepare('SELECT status,error FROM platform_pay_attempts WHERE invoice_id=? ORDER BY id').all(id), intakeTables().map((t) => db.prepare(`SELECT COUNT(*) n FROM ${t}`).get().n)]);
    for (const provider of ['stripe', 'square']) {
      for (const org of ['org-test', 'org-ghost', 'org-late', 'org-real']) {
        const id = `${provider}-${org}`, inv = { id, organisation_id: org, number: id, total_cents: 1000 };
        db.prepare("INSERT INTO platform_invoices (id,organisation_id,number,total_cents,status,payment_ref) VALUES (?,?,?,?,'sent',NULL)").run(id, org, id, 1000);
        external = `${id}-co`; assert.equal((await pay.start(inv, 'synthetic', provider)).ok, true, 'attempt exists (created before reclassification)');
        if (org === 'org-late') markTest('org-late'); // the workspace becomes synthetic after the checkout was created
        const before = snapshot(id);
        if (provider === 'stripe') assert.equal(await hook(provider, id, external, `${id}-pi`, 1000, { type: 'checkout.session.async_payment_failed', status: 'unpaid' }), 200);
        assert.equal(await hook(provider, id, external, `${id}-pay`, 1000), 200);
        const after = db.prepare('SELECT status FROM platform_invoices WHERE id=?').get(id).status;
        if (org === 'org-real') { assert.equal(after, 'paid', 'a genuine workspace still settles'); continue; }
        assert.equal(after, 'sent'); assert.equal(snapshot(id), before, `${org}: no intake, settlement or failure-state change`);
      }
      assert.equal(await hook(provider, `${provider}-org-real`, 'x', 'y', 1000, { sign: false }), 400, 'a bad signature is still refused');
    }
    assert.equal(settlements, 2, 'only the two genuine invoices settled');
  } finally { db.close(); }
});
