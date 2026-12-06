import assert from 'node:assert/strict';
import { createCipheriv, createHash, createHmac, randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { createBillingOps } from '../../../src/billing-ops.js';
import { createDb } from '../../../src/db.js';
import { createPlatformPay } from '../../../src/platform-pay.js';

export const origin = 'http://127.0.0.1:8811';
const signing = 'synthetic-signature';
export const amount = 1100;
export const configs = {
  stripe: JSON.stringify({ v: { secret_key: 'sk_test_fixture', webhook_secret: signing } }),
  square: JSON.stringify({ v: { access_token: 'fixture-square', location_id: 'FIXTURE', signature_key: signing } }),
};
const created = '2026-12-06T04:00:00.000Z';

export function organisation(db, org, owner = true) {
  db.prepare('INSERT INTO organisations(id,name,slug,created_at,updated_at) VALUES (?,?,?,?,?)')
    .run(org, org, org, created, created);
  db.prepare(`INSERT INTO organisation_subscriptions
    (id,organisation_id,plan_id,status,trial_ends_at,created_at,updated_at) VALUES (?,?,'starter','trialing',?,?,?)`)
    .run('sub-' + org, org, '2099-12-31T04:00:00.000Z', created, created);
  if (owner) addOwner(db, org, 'owner-' + org);
}

export function addOwner(db, org, user) {
  db.prepare(`INSERT INTO users (id,email,full_name,password_hash,password_salt,email_verified,created_at,updated_at)
    VALUES (?,?,?,?,?,1,?,?)`).run(user, user + '@example.test', user, 'fixture', 'fixture', created, created);
  db.prepare(`INSERT INTO memberships (organisation_id,user_id,role,created_at) VALUES (?,?,'owner',?)`)
    .run(org, user, created);
}

export function invoice(db, { id = 'invoice-a', org = 'tenant-a', month = '01', historical = false } = {}) {
  db.prepare(`INSERT INTO platform_invoices
    (id,organisation_id,number,period_start,period_end,lines_json,subtotal_cents,gst_cents,total_cents,status,
      due_at,created_at,paid_at,payment_ref) VALUES (?,?,?,?,?,'[]',1000,100,?,?,?,?,?,?)`)
    .run(id, org, 'INV-' + id, '2026-' + month + '-01', '2026-' + month + '-28', amount,
      historical ? 'paid' : 'approved', created, created, historical ? created : null,
      historical ? 'historical exact payment' : null);
}

function syntheticTransport() {
  const key = randomBytes(32);
  return {
    resolve() {
      return { verified: true, endpoint: 'https://api.resend.com/emails', brandVersion: 'synthetic-brand-v1',
        sender: { scope: 'platform', active: true, provider: 'resend', accountId: 'fixture-mail-account',
          credentialVersion: 'fixture-mail-version', address: 'billing@example.test', senderVersion: 'fixture-sender-v1' } };
    },
    seal(plaintext, aad) {
      const nonce = randomBytes(12);
      const cipher = createCipheriv('aes-256-gcm', key, nonce);
      cipher.setAAD(Buffer.from(aad));
      const bytes = Buffer.concat([cipher.update(plaintext), cipher.final()]);
      return Buffer.concat([nonce, cipher.getAuthTag(), bytes]);
    },
  };
}

export function open(filename) {
  const db = new Database(filename);
  db.pragma('foreign_keys = ON');
  return db;
}

export function fixture(t, options = {}) {
  const directory = mkdtempSync(join(tmpdir(), 'oprun-receipt-settlement-'));
  const filename = join(directory, 'integration.sqlite');
  const db = createDb(filename);
  const connections = [db];
  t.after(() => {
    for (const connection of connections) connection.close();
    rmSync(directory, { recursive: true, force: true });
  });
  const effects = { inline: [], audit: [], provider: [] };
  const defaults = {
    timers: false, env: {}, lifecycle: { async sendPaymentReceipt(...args) {
      effects.inline.push(args);
      return { sent: true };
    } }, audit: event => effects.audit.push(event),
  };
  const old = createBillingOps({ db, ...defaults });
  organisation(db, 'tenant-a', options.owner !== false);
  organisation(db, 'tenant-b');
  if (options.ambiguous) addOwner(db, 'tenant-a', 'another-owner');
  invoice(db);
  invoice(db, { id: 'invoice-b', org: 'tenant-b' });
  invoice(db, { id: 'historic', month: '02', historical: true });
  const receiptTransport = options.syntheticTransport === false ? null : syntheticTransport();
  if (options.invalidTransport) {
    const valid = receiptTransport.resolve;
    receiptTransport.resolve = () => ({ ...valid(), endpoint: 'https://example.test/not-authorised' });
  }

  function connect(connection, before = async () => {}) {
    const handlers = new Map();
    const app = { get() {}, put() {}, post(url, ...parts) { handlers.set(url, parts.at(-1)); } };
    let checkout;
    const billing = createBillingOps({ db: connection, ...defaults, receiptCapture: options.capture !== false, receiptTransport });
    const pay = createPlatformPay({
      db: connection, env: { PUBLIC_BASE_URL: origin }, runtime: { decryptBundle: JSON.parse },
      async settle(id, details) { await before(details); return billing.settle(id, details); },
      async fetchImpl(url) {
        const host = new URL(url).hostname;
        assert.ok(['api.stripe.com','connect.squareupsandbox.com'].includes(host));
        effects.provider.push(host);
        return { ok: true, json: async () => ({
          id: checkout, url: origin, payment_link: { url: origin, order_id: checkout },
        }) };
      },
    });
    pay.install(app, {});
    async function bind(provider, id) {
      checkout = id;
      const row = db.prepare("SELECT * FROM platform_invoices WHERE id='invoice-a'").get();
      assert.equal((await pay.start(row, 'synthetic', provider)).ok, true);
      const binding = connection.prepare(`SELECT b.organisation_id,b.credential_version
        FROM platform_pay_attempt_bindings b JOIN platform_pay_attempts a ON b.attempt_id=a.id
        WHERE a.provider=? AND a.external_id=?`).get(provider, id);
      assert.deepEqual(binding, { organisation_id: 'tenant-a',
        credential_version: createHash('sha256').update(configs[provider]).digest('hex') });
    }
    async function send(provider, id, { received = amount, foreignInvoice = false, badSignature = false } = {}) {
      const stripe = provider === 'stripe';
      const route = '/api/webhooks/payments/platform-' + provider;
      const payment = 'payment-' + id;
      const body = stripe ? { livemode: false, type: 'checkout.session.completed', data: { object: {
        id, client_reference_id: foreignInvoice ? 'invoice-b' : 'invoice-a',
        payment_status: 'paid', currency: 'aud', amount_total: received, payment_intent: payment,
      } } } : { data: { object: { payment: { id: payment, order_id: id,
        status: 'COMPLETED', location_id: 'FIXTURE', amount_money: { currency: 'AUD', amount: received } } } } };
      const rawBody = JSON.stringify(body);
      const ts = Math.floor(Date.now() / 1000);
      const mac = createHmac('sha256', signing);
      const signature = stripe ? `t=${ts},v1=${mac.update(ts + '.' + rawBody).digest('hex')}`
        : mac.update(origin + route + rawBody).digest('base64');
      const result = { status: 200 };
      await handlers.get(route)({ rawBody, body, get: () => badSignature ? 'bad' : signature }, {
        status(code) { result.status = code; return this; },
        json(payload) { result.body = payload; return this; },
      });
      return result;
    }
    return { billing, bind, send };
  }

  const primary = connect(db);
  for (const [provider, config] of Object.entries(configs)) {
    db.prepare(`INSERT INTO platform_pay_providers(provider,enabled,config_enc,updated_at) VALUES (?,1,?,?)`)
      .run(provider, config, created);
  }
  return {
    ...primary, old, db, filename, effects,
    connect(before) {
      const connection = open(filename);
      connections.push(connection);
      return connect(connection, before);
    },
  };
}
