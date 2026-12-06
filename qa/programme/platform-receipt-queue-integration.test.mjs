import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { createJobQueue } from '../../src/job-queue.js';
import { registerPlatformReceiptWorker } from '../../src/platform-receipt-queue.js';
import { startServer } from '../../scripts/test-server.mjs';
import { fixture, open } from './fixtures/platform-receipt-settlement.mjs';
import { worker } from './fixtures/platform-receipt-shared-worker.mjs';

const type = 'platform.receipt_deliver';
const hour = 3_600_000;
const shared = db => db.prepare('SELECT * FROM background_jobs WHERE type=? ORDER BY rowid').all(type);
const pending = db => db.prepare('SELECT * FROM platform_receipt_pending_work ORDER BY rowid').all();
const history = db => db.prepare('SELECT * FROM platform_receipt_queue_events ORDER BY revision').all();
const snapshot = db => Object.fromEntries(['platform_invoices','organisation_subscriptions',
  'platform_receipt_settlement_writers','platform_receipt_intents','platform_receipt_events',
  'platform_receipt_pending_work'].map(table => [table, db.prepare('SELECT * FROM ' + table + ' ORDER BY rowid').all()]));

async function pay(f, label = 'bound') {
  await f.bind('stripe', label);
  assert.deepEqual(await f.send('stripe', label), { status: 200, body: { ok: true } });
}

function clockFor(f) {
  let now = Date.parse(f.db.prepare("SELECT paid_at FROM platform_invoices WHERE id='invoice-a'").pluck().get());
  return { clock: () => now, set(value) { now = typeof value === 'number' ? value : Date.parse(value); } };
}

test('new winning settlement creates a shared job inside its atomic transaction and legacy queue APIs cannot change it', async t => {
  const f = fixture(t);
  const { jobQueue, managed } = worker(f.db, { name: 'disabled-worker', enabled: false });
  await pay(f);
  const [p] = pending(f.db), [b] = shared(f.db);
  assert.equal(b.id, p.id);
  assert.equal(b.type, type);
  assert.equal(b.organisation_id, 'tenant-a');
  assert.equal(b.idempotency_key, p.idempotency_key);
  assert.deepEqual(JSON.parse(b.payload_json), { intentId: p.intent_id, generation: 1 });
  assert.equal(b.receipt_revision, 1);
  assert.equal(b.max_attempts, 5);
  assert.deepEqual(await managed.poll(), { adopted: 0, recovered: 0 });
  assert.equal(await jobQueue.runOnce(), null);
  assert.deepEqual(history(f.db), []);
  assert.equal(shared(f.db)[0].attempts, 0);
  assert.equal(jobQueue.cancel(b.id), false);
  assert.equal(jobQueue.retry(b.id), false);
  assert.throws(() => f.db.prepare("UPDATE background_jobs SET status='cancelled' WHERE id=?").run(b.id), /transition required/);
  assert.throws(() => f.db.prepare('DELETE FROM background_jobs WHERE id=?').run(b.id), /durable/);
  assert.throws(() => jobQueue.register(type, () => {}), /managed receipt worker/);
  assert.throws(() => jobQueue.enqueue(type, {}), /atomic settlement adapter/);
  assert.deepEqual(await f.send('stripe', 'bound'), { status: 200, body: { ok: true } });
  assert.equal(shared(f.db).length, 1);
  assert.deepEqual(f.effects.inline, []);
});

test('shared job persistence failure rolls back settlement, intent, event and pending row before exact replay', async t => {
  const f = fixture(t);
  worker(f.db, { name: 'disabled-worker', enabled: false });
  await f.bind('stripe', 'rollback-shared');
  const before = snapshot(f.db);
  const observations = [];
  f.db.function('observe_shared_job', (state, count) => { observations.push([state, count]); return 1; });
  f.db.exec(`CREATE TEMP TRIGGER fail_shared BEFORE INSERT ON background_jobs WHEN NEW.type='platform.receipt_deliver'
    BEGIN SELECT observe_shared_job((SELECT status FROM platform_invoices WHERE id='invoice-a'),
      (SELECT count(*) FROM platform_receipt_pending_work));
      SELECT RAISE(ABORT,'synthetic shared queue fault'); END;`);
  try {
    assert.deepEqual(await f.send('stripe', 'rollback-shared'), { status: 503, body: { ok: false } });
    assert.deepEqual(observations, [['paid', 1]]);
    const reader = open(f.filename);
    try {
      assert.deepEqual(snapshot(reader), before);
      assert.deepEqual(shared(reader), []);
    } finally { reader.close(); }
  } finally { f.db.exec('DROP TRIGGER temp.fail_shared'); }
  assert.deepEqual(await f.send('stripe', 'rollback-shared'), { status: 200, body: { ok: true } });
  assert.equal(shared(f.db).length, 1);
  assert.equal(f.effects.audit.length, 1);
});

test('shared projection failure rolls back the receipt event and logs only a generic error', async t => {
  const f = fixture(t);
  await pay(f);
  const before = snapshot(f.db);
  const log = [], calls = [];
  const { jobQueue, managed } = worker(f.db, { name: 'failed-writer', ...clockFor(f), calls,
    log: { warn(...args) { log.push(args.join(' ')); }, error(...args) { log.push(args.join(' ')); } } });
  await managed.poll();
  const jobs = shared(f.db);
  f.db.exec(`CREATE TEMP TRIGGER fail_shared_claim BEFORE UPDATE ON background_jobs
    WHEN NEW.type='platform.receipt_deliver' AND NEW.status='running'
    BEGIN SELECT RAISE(ABORT,'synthetic fixture private marker owner@example.test'); END;`);
  try {
    assert.equal(await jobQueue.runOnce(), null);
    assert.deepEqual(history(f.db), []);
    assert.deepEqual(shared(f.db), jobs);
    assert.deepEqual(snapshot(f.db), before);
    assert.deepEqual(calls, []);
    assert.deepEqual(log, ['[jobs] managed receipt execution failed']);
  } finally { f.db.exec('DROP TRIGGER temp.fail_shared_claim'); }
  assert.equal((await jobQueue.runOnce()).status, 'managed');
  assert.equal(calls.length, 1);
  assert.equal(shared(f.db)[0].status, 'succeeded');
});

test('adoption is idempotent across polls, preserves the pending identity and respects a competing SQLite writer', async t => {
  const f = fixture(t);
  await pay(f);
  const original = pending(f.db)[0];
  const before = snapshot(f.db);
  const other = open(f.filename);
  try {
    const one = worker(f.db, { name: 'one', enabled: false });
    const two = worker(other, { name: 'two', enabled: false });
    other.pragma('busy_timeout = 0');
    f.db.exec('BEGIN IMMEDIATE');
    try { await assert.rejects(two.managed.poll(), { code: 'SQLITE_BUSY' }); }
    finally { f.db.exec('ROLLBACK'); }
    const attempts = await Promise.all([one.managed.poll(), two.managed.poll()]);
    assert.equal(attempts.reduce((sum, result) => sum + result.adopted, 0), 1);
    assert.deepEqual(await one.managed.poll(), { adopted: 0, recovered: 0 });
    assert.equal(shared(other)[0].id, original.id);
    assert.equal(shared(f.db).length, 1);
    assert.deepEqual(snapshot(other), before);
  } finally { other.close(); }
});

for (const [name, tenant] of [['foreign tenant', 'tenant-b'], ['different job type', 'tenant-a']]) {
  test(`${name} collision refuses adoption without returning or changing the other job`, async t => {
    const f = fixture(t);
    await pay(f);
    const p = pending(f.db)[0];
    const queue = createJobQueue({ db: f.db, log: { warn() {}, error() {} } });
    const secret = 'foreign-payload-marker';
    const other = queue.enqueue('fixture.unrelated', { sentinel: secret }, { organisationId: tenant, idempotencyKey: p.idempotency_key });
    const before = f.db.prepare('SELECT * FROM background_jobs').all();
    const managed = registerPlatformReceiptWorker({ db: f.db, jobQueue: queue });
    await assert.rejects(managed.poll(), error => error.message === 'Receipt pending work could not be adopted.' &&
      !error.message.includes(secret) && !error.message.includes(other.job.id));
    assert.deepEqual(f.db.prepare('SELECT * FROM background_jobs').all().map(({ receipt_revision, ...entry }) => entry), before);
    assert.deepEqual(history(f.db), []);
  });
}

test('actual worker lifecycle registers before start, leaves disabled receipts dormant and preserves unrelated jobs', async t => {
  const f = fixture(t);
  await pay(f);
  const { jobQueue } = worker(f.db, { name: 'worker-a', enabled: false });
  const ordinary = Promise.withResolvers();
  jobQueue.register('fixture.unrelated', payload => ordinary.resolve(payload));
  jobQueue.enqueue('fixture.unrelated', { success: true });
  assert.ok(jobQueue.types().includes(type));
  jobQueue.start({ intervalMs: 10 });
  t.after(() => jobQueue.stop());
  assert.deepEqual(await ordinary.promise, { success: true });
  assert.equal(shared(f.db)[0].status, 'queued');
  assert.equal(shared(f.db)[0].attempts, 0);
  assert.deepEqual(history(f.db), []);
  assert.throws(() => jobQueue.registerReceiptWorker({ run() {}, poll() {} }), /before queue startup/);
  jobQueue.stop();
});

test('competing workers take one claim, fence stale submissions and deliver no duplicate synthetic effect', async t => {
  const f = fixture(t);
  await pay(f);
  const before = snapshot(f.db);
  const other = open(f.filename);
  const held = Promise.withResolvers(), release = Promise.withResolvers();
  const calls = [];
  const simulated = clockFor(f);
  try {
    const one = worker(f.db, { name: 'worker-a', ...simulated, calls,
      async onClaim(claim) { held.resolve(claim); await release.promise; } });
    const two = worker(other, { name: 'worker-b', ...simulated, calls });
    await one.managed.poll();
    const first = one.jobQueue.runOnce();
    try {
      const claim = await held.promise;
      assert.equal(shared(other)[0].locked_by, 'worker-a');
      assert.equal(shared(other)[0].attempts, 0);
      assert.equal(await two.jobQueue.runOnce(), null);
      simulated.set(claim.leaseUntil);
      assert.equal((await two.jobQueue.runOnce()).status, 'managed');
      assert.equal(shared(other)[0].status, 'succeeded');
      assert.equal(shared(other)[0].attempts, 1);
    } finally { release.resolve(); await first; }
    assert.equal(calls.length, 1);
    assert.deepEqual(history(f.db).map(row => [row.state, row.epoch]), [
      ['claimed',1], ['claimed',2], ['submitting',2], ['accepted',2],
    ]);
    assert.deepEqual(snapshot(f.db), before);
    assert.equal(await one.jobQueue.runOnce(), null);
  } finally { other.close(); }
});

for (const boundary of ['claimed', 'submitting']) {
  test(`real subprocess restart handles committed ${boundary} conservatively`, {
    skip: process.platform === 'win32', timeout: 15000,
  }, async t => {
    const f = fixture(t);
    await pay(f);
    const before = snapshot(f.db);
    const simulated = clockFor(f);
    const source = fileURLToPath(new URL('./fixtures/platform-receipt-shared-worker.mjs', import.meta.url));
    const child = fork(source, ['shared-receipt-child', f.filename, String(simulated.clock()), boundary],
      { stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
    const exited = once(child, 'exit');
    try {
      const [checkpoint] = await once(child, 'message');
      assert.equal(checkpoint.boundary, boundary);
      assert.equal(history(f.db).at(-1).state, boundary);
      assert.equal(child.kill('SIGKILL'), true);
      assert.deepEqual(await exited, [null, 'SIGKILL']);
      simulated.set(checkpoint.claim.leaseUntil - 1);
      const calls = [];
      const recovered = worker(f.db, { name: 'restart-worker', calls, ...simulated, enabled: boundary === 'claimed' });
      assert.equal(await recovered.jobQueue.runOnce(), null);
      assert.equal((await recovered.managed.poll()).recovered, 0);
      simulated.set(checkpoint.claim.leaseUntil);
      if (boundary === 'claimed') {
        assert.equal((await recovered.jobQueue.runOnce()).status, 'managed');
        assert.equal(history(f.db).at(-1).state, 'accepted');
        assert.equal(calls.length, 1);
      } else {
        const other = open(f.filename);
        try {
          const again = worker(other, { name: 'overlap-worker', enabled: false, ...simulated });
          const results = await Promise.all([recovered.managed.poll(), again.managed.poll()]);
          assert.equal(results.reduce((sum, value) => sum + value.recovered, 0), 1);
          assert.equal(history(f.db).at(-1).state, 'reconciliation_hold');
          assert.equal(shared(f.db)[0].status, 'cancelled');
          assert.equal(shared(f.db)[0].attempts, 1);
          assert.equal(await recovered.jobQueue.runOnce(), null);
          assert.deepEqual(calls, []);
        } finally { other.close(); }
      }
      assert.deepEqual(snapshot(f.db), before);
    } finally {
      if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
      await exited;
    }
  });
}

test('actual shared projections enforce retry and recovery budgets without changing the financial state', async t => {
  const f = fixture(t);
  await pay(f);
  const before = snapshot(f.db);
  const calls = [];
  const simulated = clockFor(f);
  const { jobQueue, managed } = worker(f.db, { name: 'retry-worker', ...simulated, calls, outcome: 'definite-retry' });
  await managed.poll();
  for (let n = 1; n <= 5; n++) {
    assert.equal((await jobQueue.runOnce()).status, 'managed');
    const job = shared(f.db)[0];
    assert.equal(job.attempts, n);
    if (n < 5) {
      const next = Date.parse(job.run_at);
      assert.ok(next - simulated.clock() >= 30_000 && next - simulated.clock() <= hour);
      assert.equal(await jobQueue.runOnce(), null);
      simulated.set(next);
    } else {
      assert.equal(job.status, 'cancelled');
      assert.equal(f.db.prepare("SELECT count(*) FROM background_jobs WHERE type=? AND status='dead'").pluck().get(type), 0);
      assert.equal(history(f.db).at(-1).reason, 'submission_budget_exhausted');
      assert.equal(jobQueue.retry(job.id), false);
    }
  }
  assert.equal(calls.length, 5);
  assert.deepEqual(snapshot(f.db), before);

  const expiry = fixture(t);
  await pay(expiry);
  const begun = clockFor(expiry);
  begun.set(begun.clock() + 24 * hour);
  const disabled = worker(expiry.db, { name: 'disabled-restart', enabled: false, ...begun, calls: [] });
  assert.deepEqual(await disabled.managed.poll(), { adopted: 1, recovered: 1 });
  assert.equal(history(expiry.db).at(-1).reason, 'window_expired');
  assert.equal(shared(expiry.db)[0].attempts, 0);
});

test('actual generic HTTP retry, cancellation and listing hide dormant managed work', async t => {
  const f = fixture(t);
  await pay(f);
  const server = await startServer({ DATABASE_PATH: f.filename, PLATFORM_RECEIPT_CAPTURE: '1' });
  try {
    const job = pending(f.db)[0];
    // Wait on the actual server's startup poll, not on a mock handler.
    for (let n = 0; n < 30 && !shared(f.db).length; n++) await new Promise(resolve => setTimeout(resolve, 20));
    assert.equal(shared(f.db)[0]?.id, job.id);
    const headers = { 'x-admin-key': server.adminKey };
    assert.equal((await server.call('GET', '/api/operator/jobs')).status, 401);
    const list = await server.call('GET', '/api/operator/jobs', { headers });
    assert.equal(list.status, 200, list.text);
    assert.doesNotMatch(list.text, new RegExp(job.id + '|' + job.intent_id + '|platform.receipt_deliver|tenant-a'));
    for (const action of ['retry','cancel']) {
      const protectedJob = await server.call('POST', `/api/operator/jobs/${job.id}/${action}`, { headers });
      const missing = await server.call('POST', `/api/operator/jobs/missing-fixture-job/${action}`, { headers });
      assert.equal(protectedJob.status, 409, protectedJob.text);
      assert.deepEqual(protectedJob.json, missing.json);
    }
    assert.equal(shared(f.db)[0].status, 'queued');
    assert.equal(shared(f.db)[0].attempts, 0);
    assert.deepEqual(history(f.db), []);
    assert.deepEqual(f.effects.inline, []);
  } finally { await server.stop(); }
});
