// SEC-02 narrow independent probes (Claude-owned) for C-1, C-3 and C-4 cases not exercised by scripts/eng05-corrections.test.mjs.
// Synthetic data only. Run from the repository root of the tree under test.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import Database from 'better-sqlite3';
import { createTenantTransports } from '../../../../src/integration-transports.js';
import { createPlatformPay } from '../../../../src/platform-pay.js';
import { startServer } from '../../../../scripts/test-server.mjs';

const R = {}; const note = (k, v) => { R[k] = v; };
test.after(() => { if (process.env.SEC02_RESULTS) writeFileSync(process.env.SEC02_RESULTS, JSON.stringify({ node: process.version, results: R }, null, 1)); });
const nodeEnvOf = dbPath => { for (const p of readdirSync('/proc').filter(x => /^\d+$/.test(x))) { try { const e = readFileSync(`/proc/${p}/environ`, 'utf8').split('\0'); if (e.includes('DATABASE_PATH=' + dbPath)) return e.find(x => x.startsWith('NODE_ENV=')); } catch {} } return null; };

test('C-1: requested NODE_ENV is honoured, default stays test; an explicit free port cannot satisfy harness readiness', async t => {
  const out = {};
  for (const [label, extra] of [['production', { NODE_ENV: 'production' }], ['default', {}]]) {
    const s = await startServer(extra); try { out[label] = nodeEnvOf(s.dbPath); } finally { await s.stop(); }
  }
  // Observation: the harness helper still accepts an explicit PORT, but readiness now requires PORT=0.
  const free = await new Promise(r => { const n = createServer().listen(0, '127.0.0.1', () => { const p = n.address().port; n.close(() => r(p)); }); });
  const t0 = Date.now();
  out.explicitFreePort = await startServer({ PORT: String(free) }).then(async s => { await s.stop(); return 'ready'; }, e => e.message.split(':')[0]);
  out.explicitFreePortMs = Date.now() - t0;
  note('c1', out);
  assert.equal(out.production, 'NODE_ENV=production'); assert.equal(out.default, 'NODE_ENV=test');
});

test('C-3: operator settlement then provider payment, redelivery of a review, async failure, wrong amount and empty Square id', async t => {
  const db = new Database(':memory:'); t.after(() => db.close());
  db.exec("CREATE TABLE platform_invoices(id TEXT PRIMARY KEY, organisation_id TEXT, number TEXT, total_cents INTEGER, status TEXT, payment_ref TEXT)");
  let settles = 0;
  const settle = async (id, { reference }) => { settles += db.prepare("UPDATE platform_invoices SET status='paid',payment_ref=? WHERE id=? AND status IN ('sent','approved')").run(String(reference).slice(0, 80), id).changes; };
  const pay = createPlatformPay({ db, env: { PUBLIC_BASE_URL: 'https://billing.example.test' }, settle, runtime: { decryptBundle: JSON.parse } });
  for (const [p, c] of [['stripe', { secret_key: 'sk_test_fixture', webhook_secret: 'sk-sig' }], ['square', { location_id: 'LOC', signature_key: 'sq-sig' }]]) db.prepare("INSERT INTO platform_pay_providers(provider,enabled,config_enc,updated_at) VALUES (?,1,?,'now')").run(p, JSON.stringify({ v: c }));
  const posts = {}; pay.install({ get() {}, put() {}, post(r, ...h) { posts[r] = h.at(-1); } }, { requireAdmin() {} });
  const call = async (path, body, header) => { const res = { code: 200, status(c) { this.code = c; return this; }, json() {} }; await posts[path]({ body, rawBody: typeof body === 'string' ? body : JSON.stringify(body), get: header }, res); return res.code; };
  const stripe = (id, inv, amount = 1000, type = 'checkout.session.completed') => { const body = { livemode: false, type, data: { object: { id, client_reference_id: inv, payment_intent: 'pi-' + id, payment_status: 'paid', currency: 'aud', amount_total: amount } } }; const raw = JSON.stringify(body), ts = Math.floor(Date.now() / 1000); const sig = createHmac('sha256', 'sk-sig').update(`${ts}.${raw}`).digest('hex'); return call('/api/webhooks/payments/platform-stripe', body, () => `t=${ts},v1=${sig}`); };
  const square = payment => { const body = { data: { object: { payment } } }; const raw = JSON.stringify(body); const sig = createHmac('sha256', 'sq-sig').update('https://billing.example.test/api/webhooks/payments/platform-square' + raw).digest('base64'); return call('/api/webhooks/payments/platform-square', body, () => sig); };
  const inv = (id, status = 'sent', ref = null) => db.prepare("INSERT INTO platform_invoices(id,organisation_id,number,total_cents,status,payment_ref) VALUES (?,'org',?,1000,?,?)").run(id, 'N-' + id, status, ref);
  const att = (id, invoice, provider, ext) => db.prepare("INSERT INTO platform_pay_attempts VALUES (?,?,?,?,'created',NULL,'now')").run(id, invoice, provider, ext);
  const attempt = id => db.prepare('SELECT status,error FROM platform_pay_attempts WHERE id=?').get(id);
  const invoice = id => db.prepare('SELECT status,payment_ref,total_cents FROM platform_invoices WHERE id=?').get(id);
  const out = {};
  // Operator already settled by bank transfer; the original Stripe checkout then completes.
  inv('i-op', 'paid', 'Bank transfer 42'); att('a-op', 'i-op', 'stripe', 'cs_op');
  await stripe('cs_op', 'i-op'); out.operatorThenStripe = { attempt: attempt('a-op'), invoice: invoice('i-op') };
  // Redelivery and a later async failure of the same review attempt leave the review state intact.
  await stripe('cs_op', 'i-op'); await stripe('cs_op', 'i-op', 1000, 'checkout.session.async_payment_failed');
  out.reviewAfterRedeliveryAndAsyncFailure = attempt('a-op');
  // A second Stripe payment of a different amount on a paid invoice is refused by the amount binding (no review either).
  inv('i-amt'); att('a1', 'i-amt', 'stripe', 'cs_1'); att('a2', 'i-amt', 'stripe', 'cs_2');
  await stripe('cs_1', 'i-amt'); await stripe('cs_2', 'i-amt', 999); out.secondPaymentWrongAmount = { a1: attempt('a1'), a2: attempt('a2') };
  // Square: an empty payment identity is refused; a valid one settles.
  inv('i-sq'); att('s1', 'i-sq', 'square', 'ord-1');
  await square({ id: '  ', status: 'COMPLETED', order_id: 'ord-1', location_id: 'LOC', amount_money: { currency: 'AUD', amount: 1000 } }); out.squareEmptyId = invoice('i-sq').status;
  await square({ id: 'sq-1', status: 'COMPLETED', order_id: 'ord-1', location_id: 'LOC', amount_money: { currency: 'AUD', amount: 1000 } }); out.squareValid = invoice('i-sq').status;
  out.settlements = settles; out.attention = pay.attentionItems().map(i => [i.invoice_id, i.attempt_id, i.kind, i.level]);
  note('c3', out);
  assert.deepEqual(out.operatorThenStripe.attempt, { status: 'review', error: 'Additional verified payment requires reconciliation' });
  assert.deepEqual(out.operatorThenStripe.invoice, { status: 'paid', payment_ref: 'Bank transfer 42', total_cents: 1000 });
  assert.equal(out.reviewAfterRedeliveryAndAsyncFailure.status, 'review');
  assert.equal(out.squareEmptyId, 'sent'); assert.equal(out.squareValid, 'paid'); assert.equal(out.settlements, 2);
  assert.deepEqual(out.attention, [['i-op', 'a-op', 'platform_payment_review', 'action']]);
});

test('C-4: email-only owned transport inherits no platform Telnyx or enquiry identifiers; legacy transport unchanged', () => {
  const rows = { emailonly: { status: 'connected', settings_json: JSON.stringify({ tenant_transport: true, token_bundle: 'b1' }) }, legacy: { status: 'connected', settings_json: '{}' } };
  const bundles = { b1: { email: { api_key: 'owner-resend', sender: 'hello@owner.example.test' } } };
  const db = { prepare: () => ({ get: org => rows[org] }) };
  const svc = createTenantTransports({ db, runtime: { decryptBundle: k => bundles[k] } });
  const base = { TELNYX_API_KEY: 'platform', TELNYX_FROM_NUMBER: '+61400000001', TELNYX_VERIFY_PROFILE_ID: 'pv', TELNYX_CONNECTION_ID: 'pc', TELNYX_MESSAGING_PROFILE_ID: 'pm', TELNYX_TTS_VOICE: 'pt', ENQUIRY_SMS_FROM: 'pe', RESEND_API_KEY: 'platform-resend', SUPPORT_ESCALATION_PHONE: '+61400000002' };
  const own = svc.environment('emailonly', base);
  const leaked = Object.entries(own).filter(([k, v]) => /^(TELNYX_|ENQUIRY_SMS_)/.test(k) && v && !['TELNYX_API_BASE_URL'].includes(k));
  note('c4', { leaked, resend: own.RESEND_API_KEY, platformContactRetained: own.SUPPORT_ESCALATION_PHONE, legacyIsBase: svc.environment('legacy', base) === base });
  assert.deepEqual(leaked, []); assert.equal(own.RESEND_API_KEY, 'owner-resend'); assert.equal(svc.environment('legacy', base), base);
});
