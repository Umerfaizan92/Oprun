import { createServer } from 'node:http';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createDb } from '../../../src/db.js';
import { createBillingOps } from '../../../src/billing-ops.js';
import { createJobQueue } from '../../../src/job-queue.js';
import { registerPlatformReceiptWorker } from '../../../src/platform-receipt-queue.js';
import { createManagedPlatformReceiptRuntime } from '../../../src/platform-receipt-transport.js';
import { addOwner, invoice, open, organisation } from './platform-receipt-settlement.mjs';

export const providerId = 'bbed1213-9c60-4e97-8b58-660f223d7310';
const fakeKey = 're_syntheticOnlyForLoopbackFixture';
export const receiptEnv = () => ({
  NODE_ENV: 'test', PLATFORM_RECEIPT_RESEND_ENABLED: '1',
  PLATFORM_RECEIPT_RESEND_ACCOUNT_ID: 'synthetic-platform-account',
  PLATFORM_RECEIPT_RESEND_CREDENTIAL_VERSION: 'fixture-v1',
  PLATFORM_RECEIPT_FROM: 'receipts@example.test', PLATFORM_RECEIPT_RESEND_API_KEY: fakeKey,
  INTEGRATION_ENCRYPTION_KEY: 'fixture-only-managed-receipt-sealing-key',
  RESEND_API_KEY: 're_legacyFallbackNeverUseForReceipt', NOTIFY_FROM: 'legacy@example.test',
});

export function worker(db, { env, endpoint, clock, capability, timeoutMs, enabled = true,
  processingEnabled = true, name = 'delivery-worker', log }) {
  const runtime = createManagedPlatformReceiptRuntime({
    db, env, loopbackEndpoint: endpoint, syntheticCapability: capability, clock, timeoutMs,
  });
  const jobQueue = createJobQueue({ db, workerId: name, clock, log });
  const managed = registerPlatformReceiptWorker({
    db, jobQueue, clock, transportFactory: runtime.transportFactory, dispatchEnabled: enabled, processingEnabled,
  });
  return { ...runtime, jobQueue, managed };
}

export async function mailFixture(t, { setup, reply, capability, timeoutMs, enabled, processingEnabled,
  owner = true, ambiguous = false, verified = true } = {}) {
  const directory = mkdtempSync(join(tmpdir(), 'oprun-receipt-mail-'));
  const filename = join(directory, 'receipt.sqlite');
  const calls = [], effects = { inline: 0, audit: 0 };
  const firstRequest = Promise.withResolvers();
  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const call = {
      path: req.url, method: req.method, correctCredential: req.headers.authorization === 'Bearer ' + fakeKey,
      fallbackCredential: req.headers.authorization === 'Bearer re_legacyFallbackNeverUseForReceipt',
      key: req.headers['idempotency-key'], body: Buffer.concat(chunks).toString(),
    };
    calls.push(call);
    firstRequest.resolve(call);
    const respond = (status = 200, data = { id: providerId }, headers = {}) => {
      res.writeHead(status, { 'content-type': 'application/json', ...headers });
      res.end(JSON.stringify(data));
    };
    if (reply) {
      try { await reply({ call, count: calls.length, respond, disconnect: () => res.destroy() }); }
      catch { res.destroy(); }
    } else respond();
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const endpoint = `http://127.0.0.1:${server.address().port}/emails`;
  const db = createDb(filename);
  const connections = [db];
  const queues = [];
  t.after(async () => {
    for (const queue of queues) queue.stop();
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
    for (const connection of connections) connection.close();
    rmSync(directory, { recursive: true, force: true });
  });
  const env = receiptEnv();
  setup?.(env);
  let now = Date.now();
  const clock = () => now;
  const log = [];
  const logger = { warn(...args) { log.push(args.join(' ')); }, error(...args) { log.push(args.join(' ')); } };
  const composition = { env, endpoint, clock, capability, timeoutMs, enabled, processingEnabled, log: logger };
  const runtime = createManagedPlatformReceiptRuntime({ db, env, loopbackEndpoint: endpoint,
    syntheticCapability: capability, clock, timeoutMs });
  const billing = createBillingOps({ db, env, timers: false, receiptCapture: true, receiptTransport: runtime.capture,
    audit() { effects.audit++; }, lifecycle: { async sendPaymentReceipt() { effects.inline++; } },
  });
  organisation(db, 'tenant-a', owner);
  if (!verified) db.prepare("UPDATE users SET email_verified=0 WHERE id='owner-tenant-a'").run();
  if (ambiguous) addOwner(db, 'tenant-a', 'other-owner');
  invoice(db);
  const initial = worker(db, composition);
  queues.push(initial.jobQueue);
  const result = await billing.settle('invoice-a', { organisationId: 'tenant-a', reference: 'Stripe integration-fixture', via: 'stripe' });
  const paidAt = db.prepare("SELECT paid_at FROM platform_invoices WHERE id='invoice-a'").pluck().get();
  now = Date.parse(paidAt);
  const row = table => db.prepare('SELECT * FROM ' + table + ' ORDER BY rowid').all();
  const history = () => row('platform_receipt_queue_events');
  const financial = () => ['platform_invoices','organisation_subscriptions','platform_receipt_intents',
    'platform_receipt_events','platform_receipt_settlement_writers'].map(row);
  return {
    ...initial, endpoint, env, db, filename, calls, effects, firstRequest: firstRequest.promise, log, clock,
    billing, result, row, history, financial, set(value) { now = typeof value === 'number' ? value : Date.parse(value); },
    reconnect(options = {}) {
      const connection = open(filename);
      connections.push(connection);
      const recreated = worker(connection, { ...composition, name: 'recovery-worker', ...options });
      queues.push(recreated.jobQueue);
      return recreated;
    },
  };
}

if (process.send && process.argv[2] === 'managed-receipt-mail-child') {
  process.once('message', ({ filename, now, env, endpoint }) => {
    const db = open(filename);
    worker(db, { env, endpoint, clock: () => now, name: 'receipt-mail-child' }).jobQueue.start();
  });
}
