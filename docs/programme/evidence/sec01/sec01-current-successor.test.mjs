// Current qualification successor; original SEC01 evidence preserved.
import { createHash as successorHash } from 'node:crypto';
// SEC-01 independent negative selection (Claude-owned) for gaps left by scripts/eng02-integration-boundaries.test.mjs.
// Synthetic data only: local SQLite, stub provider verification, no real credentials and no provider calls.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import Database from 'better-sqlite3';
import { createDb } from '../../../../src/db.js';
import { createTenantTransports } from '../../../../src/integration-transports.js';
import { backupCredentials, applyBackupEnv } from '../../../../src/backup-env.js';
import { storageConfig } from '../../../../src/object-storage.js';
import { installPayments } from '../../../../src/payments.js';
import { createPlatformPay } from '../../../../src/platform-pay.js';
import { installTenantIntegrationWebhooks } from '../../../../src/integration-webhooks.js';
import { startServer } from '../../../../scripts/test-server.mjs';
import { seedOwner } from '../../../../scripts/visual/session.mjs';

const R = {}; const note = (k, v) => { R[k] = v; };
test.after(() => { if (process.env.SEC01_RESULTS) writeFileSync(process.env.SEC01_RESULTS, JSON.stringify({ node: process.version, results: R }, null, 1)); });
const dbFor = t => { const db = new Database(':memory:'); t.after(() => db.close()); return db; };
const identityRuntime = { encryptBundle: x => x, decryptBundle: x => typeof x === 'string' ? JSON.parse(x) : x };
const routes = () => {
  const posts = new Map();
  const app = { post: (p, ...h) => posts.set(p, h.at(-1)), get() {}, put() {}, patch() {}, delete() {} };
  const post = async (p, req) => { const res = { code: 200, status(c) { this.code = c; return this; }, json(v) { this.body = v; return this; } }; await posts.get(p)({ get: () => undefined, ...req }, res); return res; };
  return { app, post };
};

test('OAuth (live server): app rotation, app removal and owner demotion between authorise and callback stop before any token exchange', async t => {
  const server = await startServer({}); t.after(() => server.stop());
  const owner = await seedOwner(server, { email: 'owner@sec01.example.test' });
  const cookie = 'fp_session=' + owner.token;
  const db = new Database(server.dbPath); t.after(() => db.close());
  const keys = secret => server.call('PUT', '/api/saas/integrations/self-service/youtube/app-keys', { cookie, body: { client_id: 'sec01-workspace.apps.googleusercontent.com', client_secret: secret } });
  const out = {};
  out.list = (await server.call('GET', '/api/saas/integrations/self-service', { cookie })).status; // creates the provider rows
  out.save = (await keys('sec01-synthetic-secret-version-a')).status;
  const begin = async () => {
    const r = await fetch(server.base + '/api/saas/integrations/self-service/youtube/authorise', { method: 'POST', redirect: 'manual', headers: { origin: server.base, cookie, 'content-type': 'application/json' }, body: '{}' });
    const j = await r.json().catch(() => ({}));
    const state = j.authorize_url ? new URL(j.authorize_url).searchParams.get('state') : (j.url ? new URL(j.url).searchParams.get('state') : null);
    const flow = (r.headers.getSetCookie?.() || []).find(c => c.startsWith('sp_connect_youtube='))?.split(';')[0];
    return { status: r.status, state, flow, keys: Object.keys(j) };
  };
  const callback = async (f, authenticated = false, flow = f.flow) => {
    const r = await fetch(server.base + `/api/saas/integrations/oauth/youtube/callback?state=${encodeURIComponent(f.state)}&code=synthetic-code`, { redirect: 'manual', headers: { cookie: authenticated ? cookie + '; ' + flow : flow } });
    return decodeURIComponent(new URL(r.headers.get('location'), server.base).searchParams.get('integration_error') || 'connected');
  };
  // Control: an unchanged configuration proceeds to the (unreachable) provider exchange, so its failure differs.
  const control = await begin(); out.authorise = { status: control.status, hasState: !!control.state, hasFlowCookie: !!control.flow, responseKeys: control.keys };
  assert.equal(control.status, 200); assert.ok(control.state && control.flow);
  out.control = await callback(control);


  // A legitimate cross-site callback carries the Lax flow
  // cookie, while its original server-side session stays active.
  assert.match(out.control, /Provider could not be reached/);

  const missingFlow = await begin();
  assert.equal(missingFlow.status, 200);
  out.missingFlow = await callback(missingFlow, true, '');
  assert.match(out.missingFlow, /invalid, expired or belongs to another browser/);

  const wrongBrowser = await begin();
  assert.equal(wrongBrowser.status, 200);
  out.wrongBrowser = await callback(
    wrongBrowser, false, 'sp_connect_youtube=incorrect-browser'
  );
  assert.match(out.wrongBrowser, /invalid, expired or belongs to another browser/);

  const replay = await begin();
  assert.equal(replay.status, 200);
  out.firstExchange = await callback(replay);
  assert.match(out.firstExchange, /Provider could not be reached/);
  out.replayedFlow = await callback(replay);
  assert.match(out.replayedFlow, /invalid, expired or belongs to another browser/);

  const rotated = await begin(); assert.equal((await keys('sec01-synthetic-secret-version-b')).status, 200); out.rotatedSecret = await callback(rotated);
  const removed = await begin(); assert.equal((await server.call('DELETE', '/api/saas/integrations/self-service/youtube/app-keys', { cookie })).status, 200); out.removedApp = await callback(removed);
  await keys('sec01-synthetic-secret-version-c');
  const demoted = await begin(); db.prepare("UPDATE memberships SET role='manager' WHERE organisation_id=? AND user_id=?").run(owner.org, owner.uid); out.demotedOwner = await callback(demoted);
  db.prepare("UPDATE memberships SET role='owner' WHERE organisation_id=? AND user_id=?").run(owner.org, owner.uid);
  const superseded = await begin(); await begin(); out.supersededFlow = await callback(superseded);

  const revoked = await begin();
  assert.equal(revoked.status, 200);

  const session = db.prepare(
    'SELECT session_id FROM integration_oauth_sessions WHERE state_hash=?'
  ).get(successorHash('sha256').update(revoked.state).digest('hex'));

  assert.ok(session?.session_id);

  assert.equal(
    db.prepare('DELETE FROM user_sessions WHERE id=?')
      .run(session.session_id).changes,
    1
  );

  out.revokedSession = await callback(revoked);
  assert.match(out.revokedSession, /invalid, expired or belongs to another browser/);

  out.connectedRows = db.prepare("SELECT count(*) FROM organisation_integrations WHERE organisation_id=? AND provider='youtube' AND status='connected'").pluck().get(owner.org);
  out.secretInLog = /sec01-synthetic-secret/.test(server.log());
  note('oauth', out);
  assert.doesNotMatch(out.control, /configuration changed/);

  assert.doesNotMatch(
    out.control,
    /invalid, expired or belongs to another browser/
  );
  assert.notEqual(out.control, 'connected');

  // Saving or removing developer app keys invalidates
  // outstanding OAuth flows before configuration comparison.
  assert.match(out.rotatedSecret, /invalid, expired or belongs to another browser/);
  assert.match(out.removedApp, /invalid, expired or belongs to another browser/);
  assert.match(out.demotedOwner, /invalid, expired or belongs to another browser/); assert.match(out.supersededFlow, /invalid, expired or belongs to another browser/);
  console.log('PASS: OAuth rotation, removal, demotion, supersession and session revocation refused');
  assert.equal(out.connectedRows, 0); assert.equal(out.secretInLog, false);
});

test('Backup pairs and primary-storage isolation: identical copies, conflicts, partial pairs, diagnostics without a destination', () => {
  const out = {};
  const B = { BACKUP_S3_BUCKET: 'backup' };
  out.identicalAcrossFamilies = backupCredentials({ ...B, AWS_ACCESS_KEY_ID: 'id', AWS_SECRET_ACCESS_KEY: 'sec', BACKUP_S3_ACCESS_KEY_ID: 'id', BACKUP_S3_SECRET_ACCESS_KEY: 'sec' }).id?.value ?? null;
  out.conflictingSecretSameId = backupCredentials({ ...B, AWS_ACCESS_KEY_ID: 'id', AWS_SECRET_ACCESS_KEY: 'a', BACKUP_S3_ACCESS_KEY_ID: 'id', BACKUP_S3_SECRET_ACCESS_KEY: 'b' }).id;
  out.conflictWithinFamily = backupCredentials({ ...B, S3_ACCESS_KEY_ID: 'id', S3_ACCESS_KEY: 'other', S3_SECRET_KEY: 'sec' }).id;
  out.secretOnly = backupCredentials({ ...B, AWS_SECRET_ACCESS_KEY: 'sec' }).secret;
  out.fuzzyWithBucket = backupCredentials({ ...B, MY_AWS_ACCESS_THING: 'id', MY_AWS_SECRET_THING: 'sec' }).id;
  const diag = { MY_AWS_ACCESS_THING: 'id', MY_AWS_SECRET_THING: 'sec' };
  const before = { ...diag }; const applied = applyBackupEnv(diag);
  out.fuzzyWithoutBucket = { diagnosticName: applied.id?.name ?? null, destination: applied.bucket ?? null, envWritten: JSON.stringify(diag) !== JSON.stringify(before) };
  const primary = { ...B, BACKUP_S3_ACCESS_KEY_ID: 'bid', BACKUP_S3_SECRET_ACCESS_KEY: 'bsec', OBJECT_STORAGE_MODE: 's3', OBJECT_STORAGE_BUCKET: 'primary' };
  out.primarySharesBackupId = storageConfig({ ...primary, OBJECT_STORAGE_ACCESS_KEY_ID: 'bid', OBJECT_STORAGE_SECRET_ACCESS_KEY: 'own' }).ready;
  out.primarySharesBackupSecret = storageConfig({ ...primary, OBJECT_STORAGE_ACCESS_KEY_ID: 'own', OBJECT_STORAGE_SECRET_ACCESS_KEY: 'bsec' }).ready;
  out.primaryWithAmbiguousBackup = storageConfig({ ...primary, AWS_ACCESS_KEY_ID: 'x', AWS_SECRET_ACCESS_KEY: 'y', OBJECT_STORAGE_ACCESS_KEY_ID: 'own', OBJECT_STORAGE_SECRET_ACCESS_KEY: 'own-secret' }).ready;
  out.primaryIndependent = storageConfig({ ...primary, OBJECT_STORAGE_ACCESS_KEY_ID: 'own', OBJECT_STORAGE_SECRET_ACCESS_KEY: 'own-secret' }).ready;
  note('backup', out);
  assert.equal(out.identicalAcrossFamilies, 'id'); assert.equal(out.conflictingSecretSameId, null); assert.equal(out.conflictWithinFamily, null);
  assert.equal(out.secretOnly, null); assert.equal(out.fuzzyWithBucket, null);
  assert.ok(!out.fuzzyWithoutBucket.destination); assert.equal(out.fuzzyWithoutBucket.envWritten, false);
  assert.equal(out.primarySharesBackupId, false); assert.equal(out.primarySharesBackupSecret, false); assert.equal(out.primaryWithAmbiguousBackup, false); assert.equal(out.primaryIndependent, true);
});

test('Owned transport: malformed settings fail closed; inherited platform keys are recorded', t => {
  const db = dbFor(t);
  db.exec('CREATE TABLE organisation_integrations(organisation_id,provider,status,settings_json)');
  const add = (org, status, s) => db.prepare("INSERT INTO organisation_integrations VALUES (?,'email_sms',?,?)").run(org, status, s);
  add('null', 'connected', 'null'); add('array', 'connected', '[]'); add('bad', 'connected', '{'); add('empty', 'connected', JSON.stringify({ tenant_transport: true, token_bundle: JSON.stringify({ email: { api_key: '' } }) }));
  add('revoked', 'disconnected', JSON.stringify({ tenant_transport: true, token_bundle: JSON.stringify({ sms: { api_key: 'k' } }) }));
  add('sms', 'connected', JSON.stringify({ tenant_transport: true, token_bundle: JSON.stringify({ sms: { api_key: 'tenant-sms', number: '+61400000000' } }) }));
  const svc = createTenantTransports({ db, runtime: identityRuntime });
  const platform = { SMTP_HOST: 'h', SMTP_USER: 'u', SMTP_PASS: 'p', RESEND_API_KEY: 'platform-resend', RESEND_OUTBOUND_API_KEY: 'platform-out', TELNYX_API_KEY: 'platform-telnyx', TELNYX_VERIFY_PROFILE_ID: 'platform-verify-profile', TELNYX_CONNECTION_ID: 'platform-voice-connection' };
  const out = {};
  for (const org of ['null', 'array', 'bad', 'empty', 'revoked']) { try { svc.environment(org, platform); out[org] = 'base returned'; } catch (e) { out[org] = e.status; } }
  const e = svc.environment('sms', platform);
  out.ownedSms = { RESEND_API_KEY: e.RESEND_API_KEY, RESEND_OUTBOUND_API_KEY: e.RESEND_OUTBOUND_API_KEY, SMTP_HOST: e.SMTP_HOST, TELNYX_API_KEY: e.TELNYX_API_KEY, inheritedVerifyProfile: e.TELNYX_VERIFY_PROFILE_ID, inheritedVoiceConnection: e.TELNYX_CONNECTION_ID };
  note('transport', out);
  // 'null' and 'array' parse to non-objects; 'bad' is unparsable; 'empty' and 'revoked' are owned but unusable.
  for (const org of ['null', 'array', 'bad', 'empty', 'revoked']) assert.equal(out[org], 409, org);
  assert.equal(e.RESEND_API_KEY, ''); assert.equal(e.RESEND_OUTBOUND_API_KEY, ''); assert.equal(e.SMTP_HOST, ''); assert.equal(e.TELNYX_API_KEY, 'tenant-sms');
});

test('PayPal decline: paid payment, reused event with different content, notification failure after commit', async t => {
  const db = createDb(':memory:'); t.after(() => db.close());
  const now = new Date().toISOString();
  db.prepare('INSERT INTO organisations(id,name,slug,created_at,updated_at) VALUES (?,?,?,?,?)').run('org-a', 'a', 'a', now, now);
  db.prepare('INSERT INTO payment_settings(organisation_id,paypal_client_id,paypal_secret_enc,paypal_webhook_id,updated_at) VALUES (?,?,?,?,?)').run('org-a', 'c', JSON.stringify({ v: 's' }), 'hook', now);
  db.prepare('INSERT INTO work_orders(id,organisation_id,title,start_at,created_at,updated_at) VALUES (?,?,?,?,?,?)').run('job', 'org-a', 'Synthetic', now, now, now);
  const add = db.prepare("INSERT INTO job_payments(id,organisation_id,work_order_id,provider,method,status,amount_cents,provider_ref,created_at,updated_at) VALUES (?,?,'job','paypal','card',?,1000,?,?,?)");
  add.run('p-paid', 'org-a', 'paid', 'order-paid', now, now); add.run('p-1', 'org-a', 'pending', 'order-1', now, now); add.run('p-2', 'org-a', 'pending', 'order-2', now, now);
  const { app, post } = routes();
  installPayments(app, { db, env: {}, runtime: identityRuntime, requireSaasUser: () => {}, requireSaasRole: () => () => {}, financeRoles: [],
    fetchImpl: async url => Response.json(String(url).endsWith('/token') ? { access_token: 'synthetic' } : { verification_status: 'SUCCESS' }) });
  const decline = (event, id, order) => post('/api/webhooks/payments/paypal/:orgId', { params: { orgId: 'org-a' }, body: { id: event, event_type: 'PAYMENT.CAPTURE.DENIED', resource: { custom_id: id, supplementary_data: { related_ids: { order_id: order } } } } });
  const status = id => db.prepare('SELECT status FROM job_payments WHERE id=?').pluck().get(id);
  const out = {};
  out.paid = (await decline('e-paid', 'p-paid', 'order-paid')).body; assert.equal(status('p-paid'), 'paid');
  out.first = (await decline('e-1', 'p-1', 'order-1')).body;
  out.reusedIdOtherPayment = (await decline('e-1', 'p-2', 'order-2')).body; // same verified event id, different resource
  out.statuses = { p1: status('p-1'), p2: status('p-2') };
  // Notification failure after commit: the decline stands and the webhook still acknowledges.
  db.exec("CREATE TRIGGER fail_notice BEFORE INSERT ON payment_notices BEGIN SELECT RAISE(ABORT,'synthetic notice failure'); END");
  out.noticeFailure = (await decline('e-2', 'p-2', 'order-2')); out.noticeFailure = { code: out.noticeFailure.code, body: out.noticeFailure.body, status: status('p-2'), notices: db.prepare("SELECT count(*) FROM payment_notices WHERE payment_id='p-2'").pluck().get() };
  note('paypal', out);
  assert.equal(out.paid.outcome, 'unmatched'); assert.equal(out.first.outcome, 'failed'); assert.equal(out.reusedIdOtherPayment.duplicate, true);
  assert.deepEqual(out.statuses, { p1: 'failed', p2: 'pending' });
  assert.equal(out.noticeFailure.code, 200); assert.equal(out.noticeFailure.status, 'failed'); assert.equal(out.noticeFailure.notices, 0);
});

test('Platform Stripe and Square: ambiguity, contradictory evidence, no downgrade, concurrent redelivery, double payment', async t => {
  const db = dbFor(t);
  db.exec("CREATE TABLE platform_invoices(id TEXT PRIMARY KEY,total_cents INTEGER,status TEXT,payment_ref TEXT,organisation_id TEXT); CREATE TABLE IF NOT EXISTS organisations(id TEXT PRIMARY KEY); INSERT OR IGNORE INTO organisations VALUES ('fixture-org')");
  let settles = 0;
  // Settlement stub with the same compare-and-set as billing-ops.settle, plus an await to open a race window.
  const settle = async (id, { reference }) => { await new Promise(r => setTimeout(r, 20)); const c = db.prepare("UPDATE platform_invoices SET status='paid',payment_ref=? WHERE id=? AND status IN ('sent','approved')").run(String(reference).slice(0, 80), id).changes; settles += c; return c ? {} : null; };
  const pay = createPlatformPay({ db, env: { PUBLIC_BASE_URL: 'https://app.example' }, runtime: identityRuntime, settle });
  const secret = 'synthetic-signing-key', sqKey = 'synthetic-square-key';
  db.prepare("INSERT INTO platform_pay_providers(provider,enabled,config_enc,updated_at) VALUES ('stripe',1,?,'now')").run(JSON.stringify({ v: { secret_key: 'sk_test_fixture', webhook_secret: secret } }));
  db.prepare("INSERT INTO platform_pay_providers(provider,enabled,config_enc,updated_at) VALUES ('square',1,?,'now')").run(JSON.stringify({ v: { signature_key: sqKey, location_id: 'LOC-A' } }));
  const { app, post } = routes(); pay.install(app, { requireAdmin: () => {} });
  const stripe = (obj, type = 'checkout.session.completed') => { const body = { livemode: false, type, data: { object: { payment_status: 'paid', currency: 'aud', ...obj } } }; const raw = Buffer.from(JSON.stringify(body)); const ts = Math.floor(Date.now() / 1000); const sig = createHmac('sha256', secret).update(ts + '.').update(raw).digest('hex'); return post('/api/webhooks/payments/platform-stripe', { body, rawBody: raw, get: () => `t=${ts},v1=${sig}` }); };
  const square = payment => { const body = { data: { object: { payment } } }; const raw = JSON.stringify(body); const sig = createHmac('sha256', sqKey).update('https://app.example/api/webhooks/payments/platform-square' + raw).digest('base64'); return post('/api/webhooks/payments/platform-square', { body, rawBody: raw, get: h => h === 'x-square-hmacsha256-signature' ? sig : undefined }); };
  const inv = (id, status = 'sent') => db.prepare('INSERT INTO platform_invoices(id,total_cents,status,payment_ref,organisation_id) VALUES (?,1000,?,NULL,?)').run(id, status, 'fixture-org');
  const att = (id, invoice, provider, ext) => {
    db.prepare("INSERT INTO platform_pay_attempts VALUES (?,?,?,?,'created',NULL,'now')").run(id, invoice, provider, ext);
    const config = db.prepare("SELECT config_enc FROM platform_pay_providers WHERE provider=?").pluck().get(provider);
    db.prepare("INSERT INTO platform_pay_attempt_bindings VALUES (?,?,?)").run(
      id, 'fixture-org', successorHash('sha256').update(config).digest('hex')
    );
  };
  const st = id => db.prepare('SELECT status,payment_ref FROM platform_invoices WHERE id=?').get(id);
  const out = {};
  inv('i-amb'); att('a1', 'i-amb', 'stripe', 'cs_amb'); att('a2', 'i-amb', 'stripe', 'cs_amb');
  await stripe({ id: 'cs_amb', amount_total: 1000, client_reference_id: 'i-amb' }); out.ambiguousAttempt = st('i-amb').status;
  inv('i-meta'); att('a3', 'i-meta', 'stripe', 'cs_meta');
  await stripe({ id: 'cs_meta', amount_total: 1000, client_reference_id: 'i-meta', metadata: { invoice_id: 'i-other' } }); out.metadataMismatch = st('i-meta').status;
  await stripe({ id: 'cs_meta', amount_total: '1000', client_reference_id: 'i-meta' }); out.stringAmount = st('i-meta').status;
  inv('i-wrong'); att('a4', 'i-wrong', 'stripe', 'cs_wrong');
  await stripe({ id: 'cs_wrong', amount_total: 1000, client_reference_id: 'i-meta' }); out.attemptForOtherInvoice = st('i-meta').status;
  // Concurrent duplicate deliveries of one genuine event settle once.
  inv('i-race'); att('a5', 'i-race', 'stripe', 'cs_race');
  const before = settles; await Promise.all([1, 2, 3].map(() => stripe({ id: 'cs_race', amount_total: 1000, client_reference_id: 'i-race', payment_intent: 'pi_race' })));
  out.concurrentDelivery = { settlements: settles - before, invoice: st('i-race'), attempt: db.prepare("SELECT status FROM platform_pay_attempts WHERE id='a5'").pluck().get() };
  // Async failure after payment does not downgrade.
  await stripe({ id: 'cs_race', amount_total: 1000, client_reference_id: 'i-race' }, 'checkout.session.async_payment_failed');
  out.asyncFailureAfterPaid = { invoice: st('i-race').status, attempt: db.prepare("SELECT status FROM platform_pay_attempts WHERE id='a5'").pluck().get() };
  // A second, different paid attempt for an already-paid invoice: no second settlement, and no review record either.
  att('a6', 'i-race', 'stripe', 'cs_second');
  const s2 = settles; await stripe({ id: 'cs_second', amount_total: 1000, client_reference_id: 'i-race', payment_intent: 'pi_second' });
  out.secondPaidAttempt = { extraSettlements: settles - s2, attemptStatus: db.prepare("SELECT status,error FROM platform_pay_attempts WHERE id='a6'").get(), invoiceRef: st('i-race').payment_ref };
  // Square: location binding, ambiguity, string amount.
  inv('i-sq'); att('s1', 'i-sq', 'square', 'ord-1');
  await square({ id: 'sq-p', status: 'COMPLETED', order_id: 'ord-1', location_id: 'LOC-B', amount_money: { currency: 'AUD', amount: 1000 } }); out.squareWrongLocation = st('i-sq').status;
  await square({ id: 'sq-p', status: 'COMPLETED', order_id: 'ord-1', location_id: 'LOC-A', amount_money: { currency: 'AUD', amount: '1000' } }); out.squareStringAmount = st('i-sq').status;
  inv('i-sq2'); att('s2', 'i-sq2', 'square', 'ord-2'); att('s3', 'i-sq2', 'square', 'ord-2');
  await square({ id: 'sq-q', status: 'COMPLETED', order_id: 'ord-2', location_id: 'LOC-A', amount_money: { currency: 'AUD', amount: 1000 } }); out.squareAmbiguous = st('i-sq2').status;
  await square({ id: 'sq-p', status: 'COMPLETED', order_id: 'ord-1', location_id: 'LOC-A', amount_money: { currency: 'AUD', amount: 1000 } }); out.squareBound = st('i-sq').status;
  note('platformPay', out);
  for (const k of ['ambiguousAttempt', 'metadataMismatch', 'stringAmount', 'attemptForOtherInvoice', 'squareWrongLocation', 'squareStringAmount', 'squareAmbiguous']) assert.equal(out[k], 'sent', k);
  assert.equal(out.squareBound, 'paid');
  assert.equal(out.concurrentDelivery.settlements, 1); assert.equal(out.concurrentDelivery.attempt, 'paid');
  assert.deepEqual(out.asyncFailureAfterPaid, { invoice: 'paid', attempt: 'paid' });
  assert.equal(out.secondPaidAttempt.extraSettlements, 0);
});

test('Tenant receipts: cross-tenant and contradictory duplicates cannot retarget an applied or pending event', async t => {
  const db = dbFor(t);
  db.exec("CREATE TABLE communication_deliveries(organisation_id,provider,provider_id,channel,account_scope); INSERT INTO communication_deliveries VALUES ('a','telnyx','m-a','sms','tenant:a'),('b','telnyx','m-b','sms','tenant:b'); CREATE TABLE effect (message,state)");
  const { app, post } = routes();
  installTenantIntegrationWebhooks(app, { db, credentials: () => ({ sms: { public_key: 'synthetic' } }), verifyTelnyx: () => true, receipt: (provider, id, message, state, defer) => { db.prepare('INSERT INTO effect VALUES (?,?)').run(message, state); defer(() => {}); } });
  const hook = (org, event, message, delivered = true) => post('/api/webhooks/communications/telnyx/:organisationId', { params: { organisationId: org }, body: { data: { id: event, event_type: 'message.finalized', payload: { id: message, to: [{ status: delivered ? 'delivered' : 'failed' }] } } } });
  const out = {};
  out.crossTenant = (await hook('a', 'ev-x', 'm-b')).body;
  out.first = (await hook('a', 'ev-1', 'm-a')).body;
  out.sameIdOtherState = (await hook('a', 'ev-1', 'm-a', false)).body;
  out.early = (await hook('a', 'ev-2', 'm-late')).body;
  out.sameIdOtherMessage = (await hook('a', 'ev-2', 'm-a')).body;
  db.prepare("INSERT INTO communication_deliveries VALUES ('a','telnyx','m-late','sms','tenant:a')").run();
  out.effects = db.prepare('SELECT message,state FROM effect ORDER BY rowid').all();
  out.pending = db.prepare('SELECT event_id,message_id,state,applied FROM integration_tenant_receipt_events ORDER BY event_id').all();
  note('receipts', out);
  assert.equal(out.crossTenant.routed, false); assert.equal(out.sameIdOtherState.routed, false); assert.equal(out.sameIdOtherMessage.routed, false);
  assert.deepEqual(out.effects, [{ message: 'm-a', state: 'delivered' }]);
  assert.deepEqual(out.pending.map(r => [r.event_id, r.message_id, r.state]), [['ev-1', 'm-a', 'delivered'], ['ev-2', 'm-late', 'delivered']]);
});
