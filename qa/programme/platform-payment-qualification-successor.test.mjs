import assert from 'node:assert/strict';
import { createHash, createHmac } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import Database from 'better-sqlite3';
import { createBillingOps } from '../../src/billing-ops.js';
import { createPlatformPay } from '../../src/platform-pay.js';

const origin = 'http://127.0.0.1:8811';
const signatureKey = 'synthetic-signature';
const amount = 1000;

function fixture(t, provider) {
  const directory = mkdtempSync(join(tmpdir(), 'oprun-bound-payment-'));
  const filename = join(directory, 'payment.sqlite');
  const db = new Database(filename);
  const connections = [db];
  t.after(() => {
    for (const connection of connections) connection.close();
    rmSync(directory, { recursive: true, force: true });
  });
  db.pragma('journal_mode = WAL');
  db.exec(`
    CREATE TABLE organisations(id TEXT PRIMARY KEY);
    CREATE TABLE users(id TEXT PRIMARY KEY,email TEXT);
    CREATE TABLE memberships(organisation_id TEXT,user_id TEXT,role TEXT);
    CREATE TABLE organisation_subscriptions(organisation_id TEXT PRIMARY KEY,
      payment_status TEXT, status TEXT, trial_ends_at TEXT, updated_at TEXT);
    INSERT INTO organisations VALUES ('tenant');
    INSERT INTO users VALUES ('owner','owner@example.test');
    INSERT INTO memberships VALUES ('tenant','owner','owner');
    INSERT INTO organisation_subscriptions VALUES ('tenant','unpaid','trialing',NULL,NULL);
  `);
  const effects = { callbacks: [], settlements: [], receiptAttempts: [], receipts: [] };
  const config = provider === 'stripe'
    ? { secret_key: 'sk_test_fixture', webhook_secret: signatureKey }
    : { access_token: 'fixture-square', location_id: 'FIXTURE', signature_key: signatureKey };
  const blob = JSON.stringify({ v: config });
  let checkout;
  let failBeforeCommit = false;
  let failNotification = false;

  function connect(connection = new Database(filename), before = async () => {}) {
    if (connection !== db) connections.push(connection);
    const billing = createBillingOps({
      db: connection, env: {}, timers: false,
      audit: event => effects.settlements.push(event.action),
      lifecycle: {
        async sendPaymentReceipt(_organisation, receipt) {
          effects.receiptAttempts.push(receipt.reference);
          if (failNotification) throw new Error('private synthetic failure');
          effects.receipts.push(receipt.reference);
        },
      },
    });
    const pay = createPlatformPay({
      db: connection, env: { PUBLIC_BASE_URL: origin }, runtime: { decryptBundle: JSON.parse },
      async settle(id, options) {
        effects.callbacks.push(options.reference);
        await before();
        if (failBeforeCommit) throw new Error('private synthetic failure');
        return billing.settle(id, options);
      },
      // Stub the provider transport while exercising checkout parsing and production binding writes.
      async fetchImpl(url) {
        const expected = provider === 'stripe' ? 'api.stripe.com' : 'connect.squareupsandbox.com';
        assert.equal(new URL(url).hostname, expected);
        return { ok: true, json: async () => ({
          id: checkout, url: origin, payment_link: { url: origin, order_id: checkout },
        }) };
      },
    });
    const path = '/api/webhooks/payments/platform-' + provider;
    let handler;
    pay.install({ get() {}, put() {}, post(url, ...handlers) {
      if (url === path) handler = handlers.at(-1);
    } }, {});
    async function send(id, options = {}) {
      const { received = amount, currency, foreign = false, invalid = false,
        live = false, connectAccount = false, location = 'FIXTURE', declined = false } = options;
      const stripe = provider === 'stripe';
      const payment = 'payment-' + id;
      const body = stripe ? {
        livemode: live, ...(connectAccount ? { account: 'acct_fixture' } : {}),
        type: declined ? 'checkout.session.async_payment_failed' : 'checkout.session.completed',
        data: { object: { id, client_reference_id: foreign ? 'foreign' : 'invoice', payment_intent: payment,
          payment_status: 'paid', currency: currency ?? 'aud', amount_total: received } },
      } : { data: { object: { payment: {
        id: payment, order_id: id, status: declined ? 'FAILED' : 'COMPLETED',
        location_id: location, amount_money: { currency: currency ?? 'AUD', amount: received },
      } } } };
      const rawBody = JSON.stringify(body);
      const time = Math.floor(Date.now() / 1000);
      const mac = createHmac('sha256', signatureKey);
      const signature = stripe
        ? `t=${time},v1=${mac.update(time + '.' + rawBody).digest('hex')}`
        : mac.update(origin + path + rawBody).digest('base64');
      const result = { status: 200 };
      await handler({ body, rawBody, get: () => invalid ? 'invalid' : signature }, {
        status(code) { result.status = code; return this; },
        json(value) { result.body = value; },
      });
      return result;
    }
    return { pay, send };
  }

  const primary = connect(db);
  db.prepare(`INSERT INTO platform_invoices
    (id,organisation_id,number,period_start,period_end,lines_json,subtotal_cents,gst_cents,total_cents,status,due_at,created_at)
    VALUES ('invoice','tenant','INV','start','end','[]',909,91,?,'approved','due','created')`).run(amount);
  db.prepare("INSERT INTO platform_pay_providers(provider,enabled,config_enc,updated_at) VALUES (?,1,?,'now')")
    .run(provider, blob);
  const invoice = () => db.prepare('SELECT * FROM platform_invoices').get();
  const attempts = () => db.prepare('SELECT external_id,status FROM platform_pay_attempts ORDER BY external_id').all();
  async function bind(id) {
    checkout = id;
    const result = await primary.pay.start(invoice(), 'synthetic', provider);
    assert.equal(result.ok, true, 'synthetic checkout must commit its attempt and binding');
    assert.deepEqual(db.prepare(`SELECT b.organisation_id,b.credential_version
      FROM platform_pay_attempt_bindings b JOIN platform_pay_attempts a ON a.id=b.attempt_id
      WHERE a.provider=? AND a.external_id=?`).get(provider, id), {
      organisation_id: 'tenant', credential_version: createHash('sha256').update(blob).digest('hex'),
    });
  }
  return { ...primary, db, connect, invoice, attempts, bind, effects,
    reopen(read) {
      const connection = new Database(filename, { readonly: true, fileMustExist: true });
      try { return read(connection); }
      finally { connection.close(); }
    },
    failBefore(value) { failBeforeCommit = value; },
    failAfter(value) { failNotification = value; },
  };
}

function barrier() {
  const entered = Promise.withResolvers();
  const released = Promise.withResolvers();
  return { entered: entered.promise, release: released.resolve, async wait() {
    entered.resolve();
    await released.promise;
  } };
}

for (const provider of ['stripe', 'square']) {
  test(`${provider} bound settlement retries a pre-commit failure once`, async t => {
    const f = fixture(t, provider);
    await f.bind('one');
    const original = f.invoice();
    f.failBefore(true);
    assert.deepEqual(await f.send('one'), { status: 503, body: { ok: false } });
    assert.deepEqual(f.invoice(), original);
    assert.equal(f.effects.receipts.length, 0);
    assert.equal(f.effects.settlements.length, 0);
    f.failBefore(false);
    assert.equal((await f.send('one')).status, 200);
    const paid = f.invoice();
    assert.equal(paid.status, 'paid');
    assert.equal(paid.total_cents, amount);
    assert.equal(paid.payment_ref, provider === 'stripe' ? 'Stripe payment-one' : 'Square payment-one');
    assert.ok(paid.paid_at);
    assert.deepEqual(f.attempts(), [{ external_id: 'one', status: 'paid' }]);
    assert.equal((await f.send('one', { declined: true })).status, 200);
    assert.equal((await f.send('one')).status, 200);
    assert.deepEqual(f.invoice(), paid);
    assert.equal(f.effects.callbacks.length, 2);
    assert.deepEqual(f.effects.settlements, ['billing.invoice_paid']);
    assert.equal(f.effects.receipts.length, 1);
  });

  test(`${provider} reconciles after invoice commit and notification failure`, async t => {
    const f = fixture(t, provider);
    await f.bind('one');
    f.failAfter(true);
    assert.deepEqual(await f.send('one'), { status: 503, body: { ok: false } });
    const paid = f.invoice();
    assert.equal(paid.status, 'paid');
    assert.deepEqual(f.attempts(), [{ external_id: 'one', status: 'created' }]);
    assert.equal(f.effects.receiptAttempts.length, 1);
    assert.equal(f.effects.receipts.length, 0);
    f.failAfter(false);
    assert.equal((await f.send('one')).status, 200);
    assert.equal((await f.send('one')).status, 200);
    assert.deepEqual(f.invoice(), paid);
    assert.deepEqual(f.attempts(), [{ external_id: 'one', status: 'paid' }]);
    assert.equal(f.effects.callbacks.length, 1);
    assert.equal(f.effects.settlements.length, 1);
    assert.equal(f.effects.receiptAttempts.length, 1);
  });

  for (const winner of ['one', 'two']) {
    test(`${provider} concurrent exact payments with ${winner} committing first`, { timeout: 5000 }, async t => {
      const f = fixture(t, provider);
      await f.bind('one');
      await f.bind('two');
      await f.bind('difference');
      const gates = { one: barrier(), two: barrier() };
      const first = f.connect(undefined, gates.one.wait);
      const second = f.connect(undefined, gates.two.wait);
      const pending = { one: first.send('one'), two: second.send('two') };
      const loser = winner === 'one' ? 'two' : 'one';
      try {
        await Promise.all(Object.values(gates).map(gate => gate.entered));
        gates[winner].release();
        assert.equal((await pending[winner]).status, 200);
        gates[loser].release();
        assert.equal((await pending[loser]).status, 200);
      } finally {
        for (const gate of Object.values(gates)) gate.release();
        await Promise.allSettled(Object.values(pending));
      }
      const paid = f.invoice();
      assert.equal(paid.total_cents, amount);
      assert.match(paid.payment_ref, new RegExp(' payment-' + winner + '$'));
      assert.equal(f.attempts().find(row => row.external_id === winner).status, 'paid');
      assert.equal(f.attempts().find(row => row.external_id === loser).status, 'review');
      assert.equal(f.pay.attentionItems().length, 1);
      await Promise.all([f.send(winner), f.send(loser), f.send(loser)]);
      assert.equal(f.pay.attentionItems().length, 1);
      await Promise.all([f.send('difference', { received: 999 }), f.send('difference', { received: 999 })]);
      const cases = f.db.prepare('SELECT expected_cents,received_cents,original_payment_ref FROM platform_payment_review_cases').all();
      assert.deepEqual(cases, [{ expected_cents: amount, received_cents: 999, original_payment_ref: paid.payment_ref }]);
      const persisted = () => f.reopen(db => ({
        invoices: db.prepare('SELECT * FROM platform_invoices ORDER BY id').all(),
        attempts: db.prepare('SELECT * FROM platform_pay_attempts ORDER BY external_id').all(),
        reviews: db.prepare('SELECT * FROM platform_payment_review_cases ORDER BY id').all(),
      }));
      const durable = persisted();
      assert.deepEqual(durable.invoices, [paid]);
      assert.equal(durable.invoices[0].status, 'paid');
      assert.equal(durable.invoices[0].organisation_id, 'tenant');
      const winningAttempt = durable.attempts.find(row => row.external_id === winner);
      const losingAttempt = durable.attempts.find(row => row.external_id === loser);
      const difference = durable.attempts.find(row => row.external_id === 'difference');
      assert.equal(winningAttempt.status, 'paid');
      assert.equal(losingAttempt.status, 'review');
      assert.ok(durable.attempts.every(row => row.provider === provider && row.invoice_id === paid.id));
      assert.equal(durable.reviews.length, 1);
      const [review] = durable.reviews;
      assert.ok(review.id);
      const {id, created_at, ...evidence} = review;
      assert.ok(created_at);
      assert.deepEqual(evidence, {
        attempt_id: difference.id, invoice_id: paid.id, organisation_id: 'tenant',
        invoice_number: paid.number, original_payment_ref: paid.payment_ref, provider,
        external_id: 'difference', payment_id: 'payment-difference', expected_cents: amount,
        received_cents: 999, currency: 'AUD', reason: 'additional_payment_amount_mismatch',
      });
      const attention = f.pay.attentionItems();
      assert.ok(attention.some(item => item.attempt_id === losingAttempt.id));
      assert.ok(attention.every(item => item.org === 'tenant' && item.invoice_id === paid.id));
      for (const [externalId, received] of [[winner, amount], [loser, amount], ['difference', 999]]) {
        assert.equal((await f.send(externalId, { received })).status, 200);
      }
      assert.deepEqual(persisted(), durable);
      assert.deepEqual(f.pay.attentionItems(), attention);
      assert.deepEqual(f.invoice(), paid);
      assert.equal(f.effects.callbacks.length, 2);
      assert.equal(f.effects.settlements.length, 1);
      assert.equal(f.effects.receipts.length, 1);
    });
  }

  test(`${provider} rejects missing, foreign, stale and invalid binding or evidence`, async t => {
    const f = fixture(t, provider);
    for (const id of ['unbound', 'foreign', 'stale', 'invalid', 'valid']) await f.bind(id);
    const before = f.invoice();
    const update = (id, sql) => f.db.prepare(`${sql} WHERE attempt_id=
      (SELECT id FROM platform_pay_attempts WHERE external_id=?)`).run(id);
    update('unbound', 'DELETE FROM platform_pay_attempt_bindings');
    update('foreign', "UPDATE platform_pay_attempt_bindings SET organisation_id='another-tenant'");
    update('stale', "UPDATE platform_pay_attempt_bindings SET credential_version='" + '0'.repeat(64) + "'");
    update('invalid', "UPDATE platform_pay_attempt_bindings SET credential_version='malformed'");
    const attemptsBefore = f.attempts();
    for (const id of ['missing', 'unbound', 'foreign', 'stale', 'invalid']) {
      assert.equal((await f.send(id)).status, 200);
    }
    assert.equal((await f.send('valid', { invalid: true })).status, 400);
    for (const options of [{ currency: 'USD' }, { received: 999 }, { received: '1000' },
      ...(provider === 'stripe' ? [{ live: true }, { connectAccount: true }, { foreign: true }] : [{ location: 'FOREIGN' }])]) {
      assert.equal((await f.send('valid', options)).status, 200);
    }
    f.db.exec(`INSERT INTO platform_pay_attempts(id,invoice_id,provider,external_id,status,created_at)
      SELECT 'duplicate',invoice_id,provider,external_id,status,created_at FROM platform_pay_attempts WHERE external_id='valid'`);
    const ambiguous = f.attempts();
    assert.equal(ambiguous.length, attemptsBefore.length + 1);
    assert.equal((await f.send('valid')).status, 200);
    assert.deepEqual(f.attempts(), ambiguous);
    assert.deepEqual(f.invoice(), before);
    assert.deepEqual(f.effects.callbacks, []);
    assert.deepEqual(f.pay.attentionItems(), []);
    assert.equal(f.db.prepare('SELECT count(*) FROM platform_payment_review_cases').pluck().get(), 0);
  });
}
