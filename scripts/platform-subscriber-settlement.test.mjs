import assert from 'node:assert/strict';
import { createHash, createHmac, randomUUID } from 'node:crypto';
import test from 'node:test';
import Database from 'better-sqlite3';
import { startServer } from './test-server.mjs';
import { seedOwner } from './visual/session.mjs';

test('platform subscription invoice settles once through the bound Stripe webhook', async t => {
  const server = await startServer();
  t.after(() => server.stop());
  const owner = await seedOwner(server, { name:'Private Synthetic Subscriber', email:'private-subscriber@example.test' });
  const foreign = await seedOwner(server, { email: 'other@example.test' });
  const db = new Database(server.dbPath);
  t.after(() => db.close());
  const headers = { 'x-admin-key': server.adminKey };
  const admin = (method, path, body) => server.call(method, '/api/admin' + path, { headers, body });
  const signing = 'whsec_' + randomUUID().replaceAll('-', '');
  const key = 'sk_test_' + randomUUID().replaceAll('-', '');
  assert.equal((await server.call('GET', '/api/admin/platform-pay')).status, 401);
  assert.equal((await admin('PUT', '/platform-pay/bank', { enabled: true, values: {
    account_name: 'Synthetic Oprun', bsb: '066-123', account_number: '12345678',
  } })).status, 200);
  assert.equal((await admin('PUT', '/platform-pay/bank', { values:{ bsb:'12' } })).status,400);
  assert.equal((await admin('PUT', '/platform-pay/stripe', { enabled: true, values: {
    secret_key: key, webhook_secret: signing,
  } })).status, 200);
  const draft = await admin('POST', '/invoices/prepare', { organisation_id: owner.org, period: '2032-03' });
  assert.equal(draft.status, 201);
  const id = draft.json.id;
  assert.equal((await admin('POST', `/invoices/${id}/approve`, {})).status, 200);
  const link = await admin('POST', `/pay-links/${id}`, {});
  assert.equal(link.status, 200);
  const token = link.json.url.split('/pay/').at(-1);
  assert.ok(token.length >= 40);
  const paymentPage = await fetch(server.base + '/pay/' + token);
  assert.equal(paymentPage.status, 200);
  assert.match(paymentPage.headers.get('x-robots-tag') ?? '',/noindex/);
  const page = { text: await paymentPage.text() };
  const info = await server.call('GET', '/api/pay/' + token);
  assert.equal(info.status, 200);
  assert.ok(info.json.methods.some(method => method.id === 'stripe'));
  assert.equal(info.json.bank.reference, info.json.invoice.number);
  assert.equal((await server.call('GET', '/api/pay/' + 'x'.repeat(43))).status, 404);
  for (const response of [await admin('GET', '/platform-pay'), page, info]) {
    for (const secret of [key, signing, owner.org, owner.uid, 'Private Synthetic Subscriber', 'private-subscriber@example.test']) assert.ok(!response.text.includes(secret));
  }
  for (const subscriber of [owner, foreign]) {
    const reviews = await server.call('GET', '/api/operator/platform/payment-reviews', { cookie: subscriber.cookie });
    assert.ok([401, 403].includes(reviews.status));
  }

  const invoice = () => db.prepare('SELECT * FROM platform_invoices WHERE id=?').get(id);
  const attemptId = randomUUID();
  const checkout = 'cs_test_bound_fixture';
  const current = db.prepare("SELECT config_enc FROM platform_pay_providers WHERE provider='stripe'").pluck().get();
  const version = createHash('sha256').update(current).digest('hex');
  db.transaction(() => {
    db.prepare(`INSERT INTO platform_pay_attempts(id,invoice_id,provider,external_id,status,created_at)
      VALUES (?,?,'stripe',?,'created',?)`).run(attemptId, id, checkout, new Date().toISOString());
    db.prepare('INSERT INTO platform_pay_attempt_bindings VALUES (?,?,?)').run(attemptId, owner.org, version);
  })();
  const before = invoice();
  const payload = (amount, external = checkout) => ({
    id: 'evt_fixture', livemode: false, type: 'checkout.session.completed',
    data: { object: { id: external, client_reference_id: id, payment_status: 'paid',
      currency: 'aud', amount_total: amount, payment_intent: 'pi_fixture' } },
  });
  const send = (body, secret = signing) => {
    const time = Math.floor(Date.now() / 1000);
    const mac = createHmac('sha256', secret).update(time + '.' + JSON.stringify(body)).digest('hex');
    return server.call('POST', '/api/webhooks/payments/platform-stripe', {
      headers: { 'stripe-signature': `t=${time},v1=${mac}` }, body,
    });
  };
  assert.equal((await send(payload(before.total_cents), 'invalid')).status, 400);
  assert.equal((await send(payload(before.total_cents, 'cs_unmatched'))).status, 200);
  assert.equal((await send(payload(before.total_cents - 100))).status, 200);
  assert.deepEqual(invoice(), before);
  const event = payload(before.total_cents);
  assert.equal((await send(event)).status, 200);
  const paid = invoice();
  assert.equal(paid.status, 'paid');
  assert.equal(paid.payment_ref, 'Stripe pi_fixture');
  assert.equal(paid.total_cents, before.total_cents);
  assert.equal(db.prepare('SELECT status FROM platform_pay_attempts WHERE id=?').pluck().get(attemptId), 'paid');
  const receiptCount = () => db.prepare(`SELECT count(*) FROM lifecycle_emails
    WHERE organisation_id=? AND kind='subscription_receipt' AND dedupe_key=?`)
    .pluck().get(owner.org, `receipt:${paid.number}:${paid.payment_ref}`);
  assert.equal(receiptCount(), 1);
  assert.equal((await send(event)).status, 200);
  assert.deepEqual(invoice(), paid);
  assert.equal(receiptCount(), 1);
  assert.equal((await server.call('POST', '/api/pay/' + token + '/start', { body: { method: 'auto' } })).status, 409);

  const extraId = randomUUID();
  const extraCheckout = 'cs_test_additional_fixture';
  db.transaction(() => {
    db.prepare(`INSERT INTO platform_pay_attempts(id,invoice_id,provider,external_id,status,created_at)
      VALUES (?,?,'stripe',?,'created',?)`).run(extraId, id, extraCheckout, new Date().toISOString());
    db.prepare('INSERT INTO platform_pay_attempt_bindings VALUES (?,?,?)').run(extraId, owner.org, version);
  })();
  const extra = payload(paid.total_cents - 1, extraCheckout);
  extra.data.object.payment_intent = 'pi_additional_fixture';
  assert.equal((await send(extra)).status, 200);
  assert.equal((await send(extra)).status, 200);
  const review = db.prepare('SELECT id,original_payment_ref FROM platform_payment_review_cases WHERE attempt_id=?').get(extraId);
  assert.equal(review.original_payment_ref, paid.payment_ref);
  assert.equal(db.prepare('SELECT count(*) FROM platform_payment_review_cases WHERE attempt_id=?').pluck().get(extraId), 1);

  function reviewer(grants) {
    const actor = randomUUID();
    const session = randomUUID();
    const now = new Date().toISOString();
    db.prepare(`INSERT INTO platform_users(id,email,name,password_hash,salt,totp_secret,role,grants_json,status,created_at)
      VALUES (?,?,'Synthetic reviewer','x','x','x','billing',?,'active',?)`)
      .run(actor, actor + '@example.test', JSON.stringify(grants), now);
    db.prepare('INSERT INTO platform_sessions VALUES (?,?,?,?)').run(
      createHash('sha256').update(session).digest('hex'), actor, new Date(Date.now() + 60000).toISOString(), now);
    return { 'x-platform-session': session };
  }
  const detail = '/api/operator/platform/payment-reviews/' + review.id;
  for (const subscriber of [owner, foreign]) {
    assert.ok([401, 403].includes((await server.call('GET', detail, { cookie: subscriber.cookie })).status));
  }
  const read = reviewer(['billing.read']);
  const write = reviewer(['billing.read', 'billing.edit']);
  const decision = { revision: 0, key: randomUUID(), decision: 'acknowledged', note: 'Synthetic verification' };
  const decide = (headers, body) => server.call('POST', detail + '/decisions', { headers, body });
  assert.equal((await server.call('GET', detail, { headers: read })).status, 200);
  assert.equal((await decide(read, decision)).status, 403);
  const accepted = await decide(write, decision);
  assert.equal(accepted.status, 200);
  assert.deepEqual((await decide(write, decision)).json, accepted.json);
  assert.equal((await decide(write, { ...decision, note: 'Different decision' })).status, 409);
  assert.throws(() => db.prepare('UPDATE platform_payment_review_events SET note=? WHERE case_id=?')
    .run('modified', review.id), /immutable/);
  assert.deepEqual(invoice(), paid);
  assert.equal(receiptCount(), 1);
});
