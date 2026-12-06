import assert from 'node:assert/strict';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { isMainThread, parentPort, workerData } from 'node:worker_threads';
import Database from 'better-sqlite3';
import { installPlatformReceiptSchema } from '../../../src/platform-receipts-schema.js';
import { createPlatformReceiptIntents } from '../../../src/platform-receipts.js';

export const paidAt = '2026-12-06T04:00:00.000Z';
export const joinedAt = '2026-11-20T04:00:00.000Z';
export const command = { organisationId: 'tenant-a', invoiceId: 'invoice-a', paymentReference: 'Stripe receipt-fixture' };
const key = Buffer.alloc(32, 62); // Synthetic fixture key, never used outside this fixture.

export function open(path) {
  const db = new Database(path, { timeout: 5000 });
  db.pragma('foreign_keys = ON');
  return db;
}

export function seed(db) {
  db.pragma('journal_mode = WAL');
  db.exec(`
    CREATE TABLE platform_invoices (id TEXT PRIMARY KEY, organisation_id TEXT NOT NULL, number TEXT NOT NULL,
      total_cents INTEGER NOT NULL, status TEXT NOT NULL, paid_at TEXT, payment_ref TEXT);
    CREATE TABLE organisation_subscriptions (organisation_id TEXT PRIMARY KEY, payment_status TEXT NOT NULL,
      status TEXT NOT NULL, trial_ends_at TEXT);
    CREATE TABLE users (id TEXT PRIMARY KEY, email TEXT NOT NULL, status TEXT NOT NULL, email_verified INTEGER NOT NULL);
    CREATE TABLE memberships (organisation_id TEXT, user_id TEXT, created_at TEXT, status TEXT,
      PRIMARY KEY (organisation_id, user_id));
    CREATE TABLE synthetic_jobs (id TEXT PRIMARY KEY, organisation_id TEXT, kind TEXT,
      job_key TEXT UNIQUE, payload TEXT);
    CREATE TABLE synthetic_payment_discrepancies (id TEXT PRIMARY KEY, detail TEXT NOT NULL);
    CREATE TABLE synthetic_credential_custody (id TEXT PRIMARY KEY, version TEXT NOT NULL);
    INSERT INTO platform_invoices VALUES
      ('invoice-a','tenant-a','A1',1100,'approved',NULL,NULL),
      ('invoice-b','tenant-b','B1',2300,'sent',NULL,NULL),
      ('historic','tenant-a','H1',3100,'paid','2026-11-01T00:00:00.000Z','historic-payment');
    INSERT INTO organisation_subscriptions VALUES
      ('tenant-a','unpaid','trialing','2027-01-01'),('tenant-b','unpaid','trialing','2027-01-01');
    INSERT INTO users VALUES ('user-a','owner-a@example.test','active',1),('user-b','owner-b@example.test','active',1);
    INSERT INTO memberships VALUES ('tenant-a','user-a','${joinedAt}','active'),
      ('tenant-b','user-b','${joinedAt}','active');
    INSERT INTO synthetic_payment_discrepancies VALUES ('prior-review','preserve operator attention');
    INSERT INTO synthetic_credential_custody VALUES ('prior-binding','preserve exact version');
  `);
  installPlatformReceiptSchema(db);
}

export function bindings() {
  return {
    recipient: { organisationId: 'tenant-a', userId: 'user-a', membershipCreatedAt: joinedAt,
      billingAuthorized: true, address: 'owner-a@example.test', addressVersion: 'address-v2' },
    sender: { scope: 'platform', active: true, provider: 'resend', accountId: 'mail-account-a',
      credentialVersion: 'credential-v3', address: 'billing@example.test', senderVersion: 'sender-v1',
      replyTo: 'help@example.test', ignoredSecret: 'never-serialize-this' },
    render: { templateVersion: 'receipt-v1', brandVersion: 'brand-v1', organisationName: 'Fixture A', planName: 'Fixture Plan' },
  };
}

function seal(plaintext, associated) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, nonce);
  cipher.setAAD(Buffer.from(associated));
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  return Buffer.concat([nonce, cipher.getAuthTag(), encrypted]);
}

export function unseal(blob, associated) {
  const cipher = createDecipheriv('aes-256-gcm', key, blob.subarray(0, 12));
  cipher.setAAD(Buffer.from(associated));
  cipher.setAuthTag(blob.subarray(12, 28));
  return JSON.parse(Buffer.concat([cipher.update(blob.subarray(28)), cipher.final()]).toString());
}

export function service(db, overrides = {}) {
  return createPlatformReceiptIntents({
    db,
    applySettlement({ organisationId, invoiceId, paymentReference }) {
      assert.equal(db.inTransaction, true);
      assert.equal(db.prepare(`UPDATE platform_invoices SET status='paid', paid_at=?, payment_ref=?
        WHERE organisation_id=? AND id=? AND status IN ('approved','sent')`)
        .run(paidAt, paymentReference, organisationId, invoiceId).changes, 1);
      assert.equal(db.prepare(`UPDATE organisation_subscriptions SET status='active', payment_status='paid',
        trial_ends_at=NULL WHERE organisation_id=?`).run(organisationId).changes, 1);
      overrides.afterFinancialWrite?.();
    },
    resolveBindings: bindings,
    sealInputs: seal,
    enqueue({ type, organisationId, idempotencyKey, payload }) {
      assert.equal(db.inTransaction, true);
      const id = 'job-' + payload.intentId;
      db.prepare('INSERT INTO synthetic_jobs VALUES (?,?,?,?,?)')
        .run(id, organisationId, type, idempotencyKey, JSON.stringify(payload));
      overrides.afterEnqueue?.();
      return id;
    },
    ...overrides,
  });
}

if (!isMainThread) {
  const db = open(workerData.filename);
  const gate = new Int32Array(workerData.gate);
  try {
    const sink = service(db, { afterFinancialWrite() {
      parentPort.postMessage('holding-write-lock');
      if (Atomics.wait(gate, 0, 0, 4000) === 'timed-out') throw Error('Fixture writer barrier expired.');
    } });
    parentPort.postMessage('ready');
    parentPort.on('message', () => {
      try { parentPort.postMessage({ result: sink.settle({ ...command, ...workerData.command }) }); }
      catch (error) { parentPort.postMessage({ error: error.message }); }
      finally { db.close(); parentPort.close(); }
    });
  } catch (error) {
    db.close();
    throw error;
  }
}
