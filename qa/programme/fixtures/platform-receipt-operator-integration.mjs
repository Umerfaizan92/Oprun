import assert from 'node:assert/strict';
import { createHash, createHmac, scryptSync, randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startServer } from '../../../scripts/test-server.mjs';
import { createJobQueue } from '../../../src/job-queue.js';
import { registerPlatformReceiptWorker } from '../../../src/platform-receipt-queue.js';
import { createManagedPlatformReceiptRuntime, createManagedReceiptSealer } from '../../../src/platform-receipt-transport.js';
import { createPlatformReceiptCapture } from '../../../src/platform-receipts.js';
import { managedResendReceiptConfig, platformResendReceiptEndpoint } from '../../../src/resend-outbound.js';
import { open, organisation, invoice } from './platform-receipt-settlement.mjs';
import { receiptEnv } from './platform-receipt-mail-integration.mjs';

const pass = 'synthetic-operator-password';
const permissions = ['investigate','propose','approve','execute'];
const expiry = () => new Date(Date.now() + 3_600_000).toISOString();

function totp(base32) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = 0, value = 0;
  const bytes = [];
  for (const char of base32) {
    value = (value << 5) | alphabet.indexOf(char);
    bits += 5;
    if (bits >= 8) { bytes.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const h = createHmac('sha1', Buffer.from(bytes)).update(buf).digest();
  return String((h.readUInt32BE(h.at(-1) & 15) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}

export async function operatorFixture(t, { syntheticTransport = false } = {}) {
  const temp = mkdtempSync(join(tmpdir(), 'oprun-receipt-operator-app-'));
  const filename = join(temp, 'operator.sqlite');
  const env = receiptEnv();
  const launch = () => startServer({ ...env, DATABASE_PATH: filename, PLATFORM_RECEIPT_CAPTURE: '1',
    PLATFORM_RECEIPT_WORKER: '0', JOBS_DISABLED: '1' });
  let server = await launch();
  const db = open(filename);
  t.after(async () => { await server.stop(); db.close(); rmSync(temp, { recursive: true, force: true }); });
  organisation(db, 'tenant-a');
  organisation(db, 'tenant-b');
  invoice(db);
  invoice(db, { id: 'second-a', month: '02' });
  invoice(db, { id: 'invoice-b', org: 'tenant-b' });

  const rows = table => db.prepare('SELECT * FROM ' + table + ' ORDER BY rowid').all();
  const finances = () => ['platform_invoices','organisation_subscriptions','platform_receipt_intents',
    'platform_receipt_events','platform_receipt_settlement_writers','platform_receipt_pending_work'].map(rows);
  const call = (...args) => server.call(...args);
  const admin = () => ({ 'x-admin-key': server.adminKey });
  const receipt = id => db.prepare('SELECT * FROM platform_receipt_intents WHERE invoice_id=?').get(id);
  async function settle(id = 'invoice-a') {
    const result = await call('POST', `/api/admin/invoices/${id}/paid`,
      { headers: admin(), body: { reference: 'operator synthetic ' + id } });
    assert.equal(result.status, 200, result.text);
    return receipt(id);
  }
  function recipient(org = 'tenant-a') {
    const user = 'owner-' + org;
    const record = db.prepare('SELECT created_at FROM memberships WHERE user_id=?').get(user);
    db.prepare(`INSERT INTO platform_receipt_recipient_authorisations
      (id,organisation_id,user_id,membership_created_at,address,evidence_ref,status,revision)
      VALUES (?,?,?,?,?,?,'active',1)`).run(randomUUID(), org, user, record.created_at, user + '@example.test', 'synthetic-authority');
  }
  function entitlement(actor, { org = 'tenant-a', individual = 1, active = 'active', rights = permissions,
    expires = Date.now() + 3_600_000 } = {}) {
    db.prepare('INSERT INTO platform_receipt_operator_entitlements VALUES (?,?,?,?,1,?,?)')
      .run(actor, org, individual, active, expires, JSON.stringify(rights));
  }
  async function login(person, grants = ['billing.read','billing.edit']) {
    const email = person + '@example.test';
    const created = await call('POST', '/api/operator/staff', { headers: admin(),
      body: { email, name: person, role: 'billing', password: pass, grants } });
    assert.equal(created.status, 201, created.text);
    const response = await fetch(server.base + '/api/operator/staff/login', {
      method: 'POST', headers: { 'content-type': 'application/json', origin: server.base },
      body: JSON.stringify({ email, password: pass, code: totp(created.json.totp_secret) }),
    });
    assert.equal(response.status, 200);
    const cookie = response.headers.get('set-cookie').split(';')[0];
    return { actor: created.json.id, cookie };
  }
  function seedIdentity(actor, options = {}) {
    const { role = 'billing', grants = ['billing.read','billing.edit'], sessionExpiry = expiry() } = options;
    db.prepare(`INSERT INTO platform_users(id,email,name,password_hash,salt,totp_secret,role,grants_json,created_at)
      VALUES (?,?,?,?,?,?,?,?,?)`).run(actor, actor + '@example.test', actor, scryptSync(pass, 'fixture', 64).toString('hex'),
      'fixture', 'unused-synthetic-totp', role, JSON.stringify(grants), new Date().toISOString());
    const token = randomUUID();
    db.prepare('INSERT INTO platform_sessions VALUES (?,?,?,?)')
      .run(createHash('sha256').update(token).digest('hex'), actor, sessionExpiry, new Date().toISOString());
    return { actor, headers: { 'x-platform-session': token } };
  }

  async function seedOutcome(intent, {
    verdict = 'permanent_rejection', old = false, submissions = 1,
  } = {}) {
    assert.equal(syntheticTransport, true);
    // A deterministic queue adapter seeds exact durable outcome evidence for
    // route qualification. No provider call or production dispatch opens.
    let now = Date.parse(intent.paid_at) + (old ? 1000 : 5);
    const clock = () => now;
    const queue = createJobQueue({ db, workerId: 'fixture-evidence-worker', clock });
    registerPlatformReceiptWorker({
      db, jobQueue: queue, clock,
      transportFactory(receiptQueue) {
        return { recover: request => receiptQueue.recover(request), async submit(claim) {
          const prepared = receiptQueue.beginSubmission(claim, context => {
            if (db.prepare('SELECT 1 FROM platform_receipt_dispatches WHERE intent_id=?').get(intent.id)) return true;
            const { sender } = managedResendReceiptConfig(env, platformResendReceiptEndpoint);
            const payload = JSON.stringify({ from: sender.address, to: ['owner-tenant-a@example.test'], subject: 'Synthetic receipt' });
            const request = { provider: 'resend', accountId: sender.accountId, credentialVersion: sender.credentialVersion,
              endpoint: platformResendReceiptEndpoint, idempotencyKey: 'fixture:' + intent.id,
              payloadDigest: createHash('sha256').update(payload).digest('hex'), preparedAt: clock() };
            const sealed = createManagedReceiptSealer(env).seal(payload, JSON.stringify({ identity: context.identity, request }));
            db.prepare('INSERT INTO platform_receipt_dispatches VALUES (?,?,?,?,?,?,?,NULL,NULL)').run(
              intent.id, intent.generation, request.endpoint, request.idempotencyKey, request.payloadDigest, sealed, clock(),
            );
            return true;
          });
          const result = receiptQueue.finish(prepared.claim, verdict === 'permanent_rejection' ? 'definite-terminal' : verdict === 'retryable_refusal' ? 'definite-retry' : 'uncertain', undefined, {
            record(context) {
              db.prepare('INSERT INTO platform_receipt_transport_outcomes VALUES (?,?,?,?,?,?)')
                .run(intent.id, context.current.revision + 1, verdict, null, null, clock());
            },
          });
          assert.ok(result.state);
          assert.ok(result.submissions <= submissions);
        }};
      },
    });
    for (let n = 1; n <= submissions; n++) {
      assert.equal((await queue.runOnce()).status, 'managed');
      now = Date.parse(db.prepare('SELECT run_at FROM background_jobs WHERE id=?').pluck().get(intent.queue_job_id));
    }
    const result = db.prepare('SELECT revision,state,submissions FROM platform_receipt_queue_events WHERE intent_id=? ORDER BY revision DESC LIMIT 1').get(intent.id);
    assert.equal(result.submissions, submissions);
    return result;
  }

  function oldSettlement(id, paidAt) {
    const runtime = createManagedPlatformReceiptRuntime({ db, env });
    const capture = createPlatformReceiptCapture({ db, enabled: true, resolveTransport: runtime.capture.resolve,
      sealInputs: runtime.capture.seal, applySettlement({ organisationId, invoiceId, paymentReference }) {
        db.prepare("UPDATE platform_invoices SET status='paid',paid_at=?,payment_ref=? WHERE id=?").run(paidAt, paymentReference, invoiceId);
        db.prepare("UPDATE organisation_subscriptions SET status='active',payment_status='paid',trial_ends_at=NULL WHERE organisation_id=?").run(organisationId);
      },
    });
    assert.equal(capture.settle({ organisationId: 'tenant-a', invoiceId: id, paymentReference: 'old fixture settlement' }).state, 'queued');
    return receipt(id);
  }
  const base = '/api/operator/billing/receipts/';
  const list = (actor, org = 'tenant-a') => call('GET', base + org, actor);
  const attention = (actor, org = 'tenant-a') => call('GET', '/api/operator/billing/receipt-attention/' + org, actor);
  const mutate = (actor, org, intent, suffix, body) =>
    call('POST', `${base}${org}/${intent}/${suffix}`, { ...actor, body });
  return { get base() { return server.base; }, db, dbPath: filename, env, rows, finances, settle, recipient, receipt, receiptBase: base, call, admin, list, attention, mutate,
    login, seedIdentity, entitlement, seedOutcome, oldSettlement, async restart() { await server.stop(); server = await launch(); } };
}
