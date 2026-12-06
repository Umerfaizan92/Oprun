import assert from 'node:assert/strict';
import { createHash, createHmac } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import Database from 'better-sqlite3';
import { createIntegrationRuntime } from '../../src/integration-runtime.js';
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
  const runtime = createIntegrationRuntime({ env: { INTEGRATION_ENCRYPTION_KEY: 'synthetic-fixture-only' } });
  const seal = values => JSON.stringify(runtime.encryptBundle({ v: values }));
  const blob = seal(config);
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
      db: connection, env: { PUBLIC_BASE_URL: origin }, runtime,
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
        live = false, connectAccount = false, location = 'FIXTURE', declined = false, metadataInvoiceId } = options;
      const stripe = provider === 'stripe';
      const payment = options.paymentId ?? ('payment-' + id);
      const body = stripe ? {
        livemode: live, ...(connectAccount ? { account: 'acct_fixture' } : {}),
        type: declined ? 'checkout.session.async_payment_failed' : 'checkout.session.completed',
        data: { object: { id, client_reference_id: foreign ? 'foreign' : 'invoice', payment_intent: payment,
          payment_status: 'paid', currency: currency ?? 'aud', amount_total: received,
          ...(metadataInvoiceId === undefined ? {} : { metadata: { invoice_id: metadataInvoiceId } }) } },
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
  return { ...primary, db, config, seal, connect, invoice, attempts, bind, effects,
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
  test(`${provider} preserves binding through re-encryption and records distinct additional payments`, async t => {
    const f = fixture(t, provider);
    await f.bind('one');
    const first = f.db.prepare('SELECT config_enc FROM platform_pay_providers').pluck().get();
    const second = f.seal(f.config);
    assert.notEqual(first, second);
    f.db.prepare('UPDATE platform_pay_providers SET config_enc=?').run(second);

    const gate = barrier();
    const competing = f.connect(undefined, gate.wait);
    const original = competing.send('one');
    await gate.entered;
    assert.equal((await f.send('one', { paymentId: 'distinct-winner' })).status, 200);
    gate.release();
    assert.equal((await original).status, 200);
    assert.equal((await f.send('one')).status, 200);
    assert.equal((await f.send('one', { paymentId: 'distinct-winner' })).status, 200);
    assert.equal(f.effects.settlements.length, 1);
    assert.equal(f.effects.receipts.length, 1);
    f.reopen(db => {
      assert.deepEqual(db.prepare('SELECT status,total_cents,payment_ref FROM platform_invoices').get(), {
        status: 'paid', total_cents: amount,
        payment_ref: (provider === 'stripe' ? 'Stripe' : 'Square') + ' distinct-winner',
      });
      assert.deepEqual(db.prepare(`SELECT payment_id,organisation_id,invoice_id FROM platform_payment_intake
        WHERE reason='additional_payment'`).all(), [
        { payment_id: 'payment-one', organisation_id: 'tenant', invoice_id: 'invoice' },
      ]);
    });
  });

  test(`${provider} requires durable authenticated intake before acknowledging an unadmitted callback`, async t => {
    const f = fixture(t, provider);
    for (const id of ['missing', 'foreign', 'stale', 'changed', 'scope', 'amount', 'ambiguous']) await f.bind(id);
    const attempt = id => f.db.prepare('SELECT id FROM platform_pay_attempts WHERE external_id=?').pluck().get(id);
    f.db.prepare('DELETE FROM platform_pay_attempt_bindings WHERE attempt_id=?').run(attempt('missing'));
    f.db.prepare("UPDATE platform_pay_attempt_bindings SET organisation_id='foreign' WHERE attempt_id=?").run(attempt('foreign'));
    f.db.prepare("UPDATE platform_pay_attempt_bindings SET credential_version='stale' WHERE attempt_id=?").run(attempt('stale'));
    f.db.prepare(`INSERT INTO platform_pay_attempts(id,invoice_id,provider,status,external_id,created_at)
      SELECT 'ambiguous-copy',invoice_id,provider,status,external_id,created_at FROM platform_pay_attempts WHERE id=?`).run(attempt('ambiguous'));
    const original = f.invoice();
    f.db.exec(`CREATE TRIGGER fail_intake BEFORE INSERT ON platform_payment_intake
      BEGIN SELECT RAISE(ABORT,'synthetic evidence failure'); END`);
    assert.deepEqual(await f.send('missing'), { status: 503, body: { ok: false } });
    assert.deepEqual(f.invoice(), original);
    f.db.exec('DROP TRIGGER fail_intake');
    for (const id of ['missing', 'foreign', 'stale', 'ambiguous']) {
      assert.equal((await f.send(id)).status, 200);
      assert.equal((await f.send(id)).status, 200);
    }
    assert.equal((await f.send('scope', provider === 'stripe' ? { connectAccount: true } : { location: 'FOREIGN' })).status, 200);
    if (provider === 'stripe') assert.equal((await f.send('scope', { metadataInvoiceId: 'foreign' })).status, 200);
    assert.equal((await f.send('amount', { received: amount - 1 })).status, 200);
    assert.equal((await f.send('amount', { currency: 'USD' })).status, 200);
    assert.equal((await f.send('invalid-signature', { invalid: true })).status, 400);
    f.db.prepare('UPDATE platform_pay_providers SET enabled=0').run();
    assert.equal((await f.send('scope')).status, 200);
    const rotated = provider === 'stripe' ? { secret_key: 'sk_test_replacement' } : { access_token: 'replacement' };
    f.db.prepare('UPDATE platform_pay_providers SET enabled=1, config_enc=?').run(f.seal({ ...f.config, ...rotated }));
    assert.equal((await f.send('changed')).status, 200);
    assert.deepEqual(f.invoice(), original);
    assert.equal(f.effects.settlements.length, 0);
    assert.equal(f.effects.receipts.length, 0);
    f.reopen(db => {
      const rows = db.prepare('SELECT reason,organisation_id,invoice_id FROM platform_payment_intake').all();
      const expected = ['unadmitted_binding', 'unadmitted_binding', 'unadmitted_binding', 'unadmitted_binding',
        'provider_scope', 'amount_mismatch', 'invalid_payment_evidence', 'provider_disabled', 'unadmitted_binding'];
      if (provider === 'stripe') expected.push('invoice_association');
      assert.deepEqual(rows.map(row => row.reason).sort(), expected.sort());
      assert.ok(rows.every(row => row.organisation_id === null && row.invoice_id === null));
    });
  });
}
