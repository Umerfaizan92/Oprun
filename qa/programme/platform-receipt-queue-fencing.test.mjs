import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { Worker } from 'node:worker_threads';
import { installPlatformReceiptQueueSchema } from '../../src/platform-receipt-queue.js';
import { open, paidAt } from './fixtures/platform-receipts.mjs';
import { setupQueue, worker } from './fixtures/platform-receipt-queue.mjs';

const source = new URL('./fixtures/platform-receipt-queue.mjs', import.meta.url);
const start = Date.parse(paidAt);
const hour = 3_600_000;
const lease = 60_000;
const refused = { outcome: 'refused' };

async function fixture(t) {
  const directory = mkdtempSync(join(tmpdir(), 'oprun-receipt-queue-'));
  const filename = join(directory, 'receipt.sqlite');
  const db = open(filename);
  const connections = [db];
  t.after(() => {
    for (const connection of connections) connection.close();
    rmSync(directory, { recursive: true, force: true });
  });
  const identity = await setupQueue(db);
  let now = start;
  const clock = () => now;
  const connect = options => {
    const connection = open(filename);
    connections.push(connection);
    return worker(connection, clock, options);
  };
  const request = (expectedRevision = 1, workerId = 'worker-a') => ({ ...identity, expectedRevision, workerId });
  const rows = name => db.prepare('SELECT * FROM ' + name + ' ORDER BY rowid').all();
  const financial = () => ['platform_invoices', 'organisation_subscriptions',
    'platform_receipt_intents', 'platform_receipt_events',
    'synthetic_payment_discrepancies', 'synthetic_credential_custody'].map(rows);
  const snapshot = () => [...financial(), rows('platform_receipt_queue_events'), rows('synthetic_jobs')];
  return { filename, db, identity, request, connect, rows, financial, snapshot,
    set(value) { now = value; }, advance(delta) { now += delta; }, queue: worker(db, clock) };
}

test('the durable job rejects mismatched scope, duplicate delivery, stale revision and generic administration', async t => {
  const f = await fixture(t);
  const before = f.snapshot();
  const request = f.request();
  const guarded = f.connect({ authorize: ({ workerId }) => workerId === 'worker-a' });
  for (const changed of [
    { intentId: 'foreign-id' }, { organisationId: 'tenant-b' }, { jobId: 'another-job' },
    { generation: 2 }, { workerId: 'worker-b' }, { expectedRevision: 2 },
  ]) assert.deepEqual(guarded.claim({ ...request, ...changed }), refused);
  assert.deepEqual(guarded.adminRetry(request), refused);
  assert.deepEqual(guarded.adminCancel(request), refused);
  assert.deepEqual(f.snapshot(), before);

  const claimed = guarded.claim(request);
  assert.equal(claimed.state, 'claimed');
  assert.equal(claimed.claim.epoch, 1);
  assert.deepEqual(guarded.claim(request), refused);
  assert.deepEqual(guarded.claim(f.request(claimed.revision)), refused);
  assert.deepEqual(guarded.finish(claimed.claim, 'accepted'), refused);
  assert.equal(f.rows('synthetic_jobs').length, 1);
  assert.deepEqual(JSON.parse(f.rows('synthetic_jobs')[0].payload), { intentId: request.intentId, generation: 1 });
});

test('two competing workers cannot both claim the job during a held writer transaction', { timeout: 12000 }, async t => {
  const f = await fixture(t);
  const gate = new Int32Array(new SharedArrayBuffer(4));
  const spawnWorker = (workerId, lock) => new Worker(source, { workerData: {
    receiptQueue: true, filename: f.filename, now: start, request: f.request(1, workerId),
    ...(lock ? { gate: gate.buffer } : {}),
  } });
  const first = spawnWorker('worker-a', true);
  let second;
  t.after(async () => {
    Atomics.store(gate, 0, 1);
    Atomics.notify(gate, 0);
    await first.terminate();
    if (second) await second.terminate();
  });
  assert.deepEqual(await once(first, 'message'), [{ holding: true }]);
  assert.equal(f.rows('synthetic_jobs')[0].revision, 1);
  second = spawnWorker('worker-b', false);
  assert.deepEqual(await once(second, 'message'), [{ error: 'SQLITE_BUSY' }]);
  const finished = once(first, 'message');
  Atomics.store(gate, 0, 1);
  Atomics.notify(gate, 0);
  const [winner] = await finished;
  assert.equal(winner.result.claim.workerId, 'worker-a');
  assert.deepEqual(f.connect().claim(f.request(2, 'worker-b')), refused);
  assert.equal(f.rows('platform_receipt_queue_events').length, 1);
});

test('lease renewal and exact expiry fence prior revisions, epochs and workers after reopen', async t => {
  const f = await fixture(t);
  const first = f.queue.claim(f.request()).claim;
  f.advance(10_000);
  const renewed = f.queue.renew(first).claim;
  assert.equal(renewed.leaseUntil, start + lease + 10_000);
  assert.deepEqual(f.queue.beginSubmission(first), refused);
  const restarted = f.connect();
  f.set(renewed.leaseUntil - 1);
  assert.deepEqual(restarted.claim(f.request(renewed.expectedRevision, 'worker-b')), refused);
  f.advance(1);
  assert.deepEqual(f.queue.beginSubmission(renewed), refused);
  const reassigned = restarted.claim(f.request(renewed.expectedRevision, 'worker-b'));
  assert.equal(reassigned.claim.epoch, 2);
  for (const changed of [{ workerId: 'worker-a' }, { epoch: 1 }, { leaseUntil: renewed.leaseUntil }]) {
    assert.deepEqual(restarted.beginSubmission({ ...reassigned.claim, ...changed }), refused);
  }
  const prepared = restarted.beginSubmission(reassigned.claim);
  assert.equal(prepared.state, 'submitting');
  assert.equal(prepared.submissions, 1);
  assert.deepEqual(f.queue.finish(renewed, 'accepted'), refused);
  assert.deepEqual(f.queue.beginSubmission(prepared.claim), refused);
  assert.equal(restarted.finish(prepared.claim, 'accepted').state, 'accepted');
  assert.deepEqual(restarted.finish(prepared.claim, 'accepted'), refused);
});

test('restart after the submitting marker parks uncertain work and rejects a late result', async t => {
  const f = await fixture(t);
  const before = f.financial();
  const prepared = f.queue.beginSubmission(f.queue.claim(f.request()).claim);
  const restarted = f.connect();
  assert.deepEqual(restarted.recover(f.request(prepared.revision, 'worker-b')), refused);
  f.set(prepared.claim.leaseUntil);
  assert.deepEqual(restarted.claim(f.request(prepared.revision, 'worker-b')), refused);
  const held = restarted.recover(f.request(prepared.revision, 'worker-b'));
  assert.equal(held.state, 'reconciliation_hold');
  assert.equal(held.reason, 'submission_lease_expired');
  assert.deepEqual(f.queue.finish(prepared.claim, 'accepted'), refused);
  assert.deepEqual(restarted.claim(f.request(held.revision, 'worker-b')), refused);
  assert.deepEqual(restarted.adminRetry(f.request(held.revision)), refused);
  assert.deepEqual(f.financial(), before);
});

test('authority is rechecked on transitions and unavailable bindings block before submission', async t => {
  const f = await fixture(t);
  let access = true;
  let binding = true;
  const operations = [];
  const guarded = f.connect({
    authorize({ operation }) { operations.push(operation); return access; },
    canSubmit: () => binding,
  });
  const first = guarded.claim(f.request()).claim;
  access = false;
  assert.deepEqual(guarded.renew(first), refused);
  assert.deepEqual(guarded.beginSubmission(first), refused);
  assert.deepEqual(guarded.finish(first, 'pre-submission-failure'), refused);
  access = true;
  binding = false;
  const result = guarded.beginSubmission(first);
  assert.equal(result.state, 'blocked');
  assert.equal(result.submissions, 0);
  assert.deepEqual(guarded.claim(f.request(result.revision)), refused);
  assert.deepEqual(operations, ['claim','renew','beginSubmission','finish','beginSubmission','claim']);
});

test('pre-submission and uncertain outcomes have distinct retry behavior', async t => {
  const f = await fixture(t);
  const claimed = f.queue.claim(f.request()).claim;
  assert.deepEqual(f.queue.finish(claimed, 'definite-retry'), refused);
  const retry = f.queue.finish(claimed, 'pre-submission-failure', 1);
  assert.equal(retry.dueAt, start + 30_000);
  assert.equal(retry.submissions, 0);
  assert.deepEqual(f.queue.claim(f.request(retry.revision)), refused);
  f.set(retry.dueAt);
  const prepared = f.queue.beginSubmission(f.queue.claim(f.request(retry.revision)).claim);
  assert.deepEqual(f.queue.finish(prepared.claim, 'pre-submission-failure'), refused);
  const hold = f.queue.finish(prepared.claim, 'uncertain');
  assert.equal(hold.state, 'reconciliation_hold');
  assert.equal(hold.dueAt, null);
  f.advance(hour);
  assert.deepEqual(f.queue.claim(f.request(hold.revision)), refused);
});

test('definitive non-acceptance retries within policy and stops at five submissions', async t => {
  const f = await fixture(t);
  const before = f.financial();
  let revision = 1;
  for (let attempt = 1; attempt <= 5; attempt++) {
    const prepared = f.queue.beginSubmission(f.queue.claim(f.request(revision)).claim);
    assert.equal(prepared.submissions, attempt);
    const result = f.queue.finish(prepared.claim, 'definite-retry', 3 * hour);
    revision = result.revision;
    if (attempt === 5) {
      assert.equal(result.state, 'terminal_failed');
      assert.equal(result.reason, 'submission_budget_exhausted');
      assert.deepEqual(f.queue.claim(f.request(revision)), refused);
    } else {
      assert.equal(result.state, 'retry_wait');
      assert.equal(result.dueAt, start + attempt * hour);
      f.set(result.dueAt);
    }
  }
  assert.deepEqual(f.financial(), before);
});

test('24-hour window expires even without a submission, including at the exact boundary', async t => {
  const f = await fixture(t);
  f.set(start + 24 * hour - 20_000);
  const ended = f.queue.finish(f.queue.claim(f.request()).claim, 'pre-submission-failure');
  assert.equal(ended.state, 'terminal_failed');
  assert.equal(ended.reason, 'window_expired');
  assert.equal(ended.submissions, 0);
  const separate = await fixture(t);
  separate.set(start + 24 * hour);
  assert.equal(separate.queue.recover(separate.request()).reason, 'window_expired');
});

test('durable identity drift in the adapter or an altered invoice cannot advance the job', async t => {
  const f = await fixture(t);
  const job = f.rows('synthetic_jobs')[0];
  for (const payload of [{ intentId: f.identity.intentId, generation: 2 },
    { intentId: 'different', generation: 1 }, { intentId: f.identity.intentId, generation: 1, extra: 'unexpected' }]) {
    f.db.prepare('UPDATE synthetic_jobs SET payload=? WHERE id=?').run(JSON.stringify(payload), job.id);
    assert.deepEqual(f.queue.claim(f.request()), refused);
  }
  f.db.prepare('UPDATE synthetic_jobs SET payload=? WHERE id=?').run(job.payload, job.id);
  f.db.prepare("UPDATE platform_invoices SET payment_ref='drift' WHERE id='invoice-a'").run();
  assert.deepEqual(f.queue.claim(f.request()), refused);
  assert.deepEqual(f.rows('platform_receipt_queue_events'), []);
});

test('claim and submission transition roll back both the adapter row and append-only event', async t => {
  const f = await fixture(t);
  const failing = f.connect({ afterUpdate() { throw Error('synthetic adapter fault'); } });
  const before = f.snapshot();
  assert.throws(() => failing.claim(f.request()), /synthetic adapter fault/);
  assert.deepEqual(f.snapshot(), before);
  const claimed = f.queue.claim(f.request());
  const afterClaim = f.snapshot();
  assert.throws(() => failing.beginSubmission(claimed.claim), /synthetic adapter fault/);
  assert.deepEqual(f.snapshot(), afterClaim);
  f.db.exec(`CREATE TEMP TRIGGER receipt_event_fault BEFORE INSERT ON platform_receipt_queue_events
    WHEN NEW.state='submitting' BEGIN SELECT RAISE(ABORT,'synthetic event fault'); END;`);
  assert.throws(() => f.queue.beginSubmission(claimed.claim), /synthetic event fault/);
  assert.deepEqual(f.snapshot(), afterClaim);
  f.db.exec('DROP TRIGGER temp.receipt_event_fault');
  assert.equal(f.queue.beginSubmission(claimed.claim).submissions, 1);
});

test('history is contiguous, append-only and survives idempotent schema setup', async t => {
  const f = await fixture(t);
  const claimed = f.queue.claim(f.request());
  const prepared = f.queue.beginSubmission(claimed.claim);
  f.queue.finish(prepared.claim, 'definite-terminal');
  const events = f.rows('platform_receipt_queue_events');
  assert.deepEqual(events.map(({ revision, from_state, state, submissions }) =>
    [revision, from_state, state, submissions]), [
    [2, 'queued', 'claimed', 0], [3, 'claimed', 'submitting', 1], [4, 'submitting', 'terminal_failed', 1],
  ]);
  const baseline = f.snapshot();
  installPlatformReceiptQueueSchema(f.db);
  assert.throws(() => f.db.exec("UPDATE platform_receipt_queue_events SET reason='accepted'"), /immutable/);
  assert.throws(() => f.db.exec('DELETE FROM platform_receipt_queue_events'), /immutable/);
  assert.throws(() => f.db.exec('INSERT OR REPLACE INTO platform_receipt_queue_events SELECT * FROM platform_receipt_queue_events WHERE revision=2'), /duplicate/);
  assert.throws(() => f.db.exec(`INSERT INTO platform_receipt_queue_events SELECT intent_id,6,state,state,
    epoch,worker_id,lease_until,due_at,submissions,recorded_at,reason FROM platform_receipt_queue_events WHERE revision=4`), /Invalid/);
  assert.throws(() => f.db.exec(`INSERT INTO platform_receipt_queue_events SELECT intent_id,5,state,state,
    epoch,worker_id,lease_until,due_at,submissions,recorded_at,reason FROM platform_receipt_queue_events WHERE revision=4`), /Invalid/);
  assert.deepEqual(f.snapshot(), baseline);
});

for (const boundary of ['claimed', 'submitting']) {
  test(`actual subprocess termination after committed ${boundary} is recovered from SQLite`, {
    skip: process.platform === 'win32', timeout: 10000,
  }, async t => {
    const f = await fixture(t);
    const child = fork(fileURLToPath(source),
      ['receipt-queue-child', f.filename, JSON.stringify(f.request()), String(start), boundary],
      { stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
    const exited = once(child, 'exit');
    try {
      const [checkpoint] = await once(child, 'message');
      assert.equal(f.rows('platform_receipt_queue_events')[0].state, 'claimed');
      assert.equal(f.rows('platform_receipt_queue_events').at(-1).state, boundary);
      assert.equal(child.kill('SIGKILL'), true);
      assert.deepEqual(await exited, [null, 'SIGKILL']);
      f.set(checkpoint.claim.leaseUntil);
      const restarted = f.connect();
      const request = f.request(checkpoint.revision, 'worker-b');
      if (boundary === 'claimed') {
        const claim = restarted.claim(request);
        assert.equal(claim.claim.epoch, 2);
        assert.equal(claim.submissions, 0);
      } else {
        assert.deepEqual(restarted.claim(request), refused);
        assert.equal(restarted.recover(request).state, 'reconciliation_hold');
      }
    } finally {
      if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
      await exited;
    }
  });
}
