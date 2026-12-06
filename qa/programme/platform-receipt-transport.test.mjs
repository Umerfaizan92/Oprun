import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { installPlatformReceiptTransportSchema } from '../../src/platform-receipt-transport.js';
import { open, paidAt } from './fixtures/platform-receipts.mjs';
import { setupQueue, worker } from './fixtures/platform-receipt-queue.mjs';
import { currentBinding, otherReference, reference, transport, verified } from './fixtures/platform-receipt-transport.mjs';

const start = Date.parse(paidAt);
const hour = 3_600_000;
const refused = { outcome: 'refused' };
const proof = (request, safeUntil = start + 4 * hour) => ({ ...request, verified: true, id: 'synthetic-proof', safeUntil });
const file = fileURLToPath(new URL('./fixtures/platform-receipt-transport.mjs', import.meta.url));

async function fixture(t) {
  const directory = mkdtempSync(join(tmpdir(), 'oprun-receipt-transport-'));
  const filename = join(directory, 'receipt.sqlite');
  const db = open(filename);
  const reader = open(filename);
  t.after(() => {
    reader.close();
    db.close();
    rmSync(directory, { recursive: true, force: true });
  });
  const identity = await setupQueue(db);
  installPlatformReceiptTransportSchema(db);
  let now = start;
  const queue = worker(db, () => now);
  const request = (expectedRevision = 1, workerId = 'worker-a') => ({ ...identity, expectedRevision, workerId });
  const row = name => reader.prepare('SELECT * FROM ' + name + ' ORDER BY rowid').all();
  const financial = () => ['platform_invoices', 'organisation_subscriptions', 'platform_receipt_intents',
    'platform_receipt_events', 'synthetic_payment_discrepancies', 'synthetic_credential_custody'].map(row);
  const calls = [];
  const setup = (adapter = {}, overrides) => transport(db, queue, {
    ...adapter, submit(value) {
      assert.equal(db.inTransaction, false);
      assert.equal(row('platform_receipt_queue_events').at(-1).state, 'submitting');
      calls.push(value);
      return adapter.submit ? adapter.submit(value) : verified(value);
    },
  }, overrides);
  return { db, filename, queue, identity, request, financial, row, calls, setup, set(time) { now = time; } };
}

test('exact email binding freezes a sealed payload, persists an acceptance ID and suppresses duplicate outcome', async t => {
  const f = await fixture(t);
  const financial = f.financial();
  installPlatformReceiptTransportSchema(f.db);
  const adapter = f.setup({ capability: proof });
  const claim = f.queue.claim(f.request()).claim;
  const result = await adapter.submit(claim);
  assert.equal(result.state, 'accepted');
  assert.equal(f.calls.length, 1);
  const [call] = f.calls;
  assert.equal(call.accountId, 'mail-account-a');
  assert.equal(call.credentialVersion, 'credential-v3');
  assert.match(call.idempotencyKey, /^oprun-receipt:/);
  const payload = JSON.parse(call.payload);
  assert.equal(payload.to, 'owner-a@example.test');
  assert.equal(payload.from, 'billing@example.test');
  assert.equal(payload.subject, 'Receipt A1');
  const [written] = f.row('platform_receipt_dispatches');
  const [outcome] = f.row('platform_receipt_transport_outcomes');
  assert.equal(written.payload_digest, call.payloadDigest);
  assert.equal(written.sealed_payload.includes('owner-a@example.test'), false);
  assert.equal(outcome.provider_reference, reference);
  assert.equal(outcome.outcome, 'accepted');
  assert.equal(outcome.capability_id, 'synthetic-proof');
  assert.deepEqual(await adapter.submit(claim), refused);
  assert.deepEqual(adapter.recover(f.request(result.revision)), refused);
  assert.equal(f.row('platform_receipt_transport_outcomes').length, 1);
  assert.deepEqual(f.financial(), financial);
  assert.doesNotMatch(JSON.stringify([result, f.row('synthetic_jobs'), outcome]), /@example|credential-v3|never-serialize/);
});

for (const [label, alter] of [
  ['missing recipient', b => delete b.recipient],
  ['changed recipient version', b => { b.recipient.addressVersion = 'new'; }],
  ['changed address', b => { b.recipient.address = 'different@example.test'; }],
  ['revoked billing authority', b => { b.recipient.billingAuthorized = false; }],
  ['foreign recipient', b => { b.recipient.organisationId = 'tenant-b'; }],
  ['wrong account', b => { b.sender.accountId = 'different'; }],
  ['wrong endpoint', b => { b.endpoint += '/other'; }],
  ['rotated credential', b => { b.sender.credentialVersion = 'new'; }],
  ['revoked credential', b => { b.sender.active = false; }],
  ['ambiguous resolver', b => { b.ambiguous = true; }],
  ['provider switch', b => { b.sender.provider = 'elsewhere'; }],
]) {
  test(`${label} is refused before firing the transport`, async t => {
    const f = await fixture(t);
    const b = currentBinding();
    alter(b);
    const transport = f.setup({}, { resolveBindings: () => b });
    const result = await transport.submit(f.queue.claim(f.request()).claim);
    assert.equal(result.state, 'blocked');
    assert.equal(result.submissions, 0);
    assert.equal(f.calls.length, 0);
    assert.deepEqual(f.row('platform_receipt_dispatches'), []);
  });
}

test('late binding drift or lease expiry after committing the marker prevents adapter entry', async t => {
  const f = await fixture(t);
  let checked = 0;
  const adapter = f.setup({}, { resolveBindings() {
    const binding = currentBinding();
    if (++checked > 1) binding.sender.credentialVersion = 'rotated';
    return binding;
  } });
  const result = await adapter.submit(f.queue.claim(f.request()).claim);
  assert.equal(result.state, 'reconciliation_hold');
  assert.equal(f.calls.length, 0);
  assert.equal(f.row('platform_receipt_transport_outcomes')[0].outcome, 'pre_submission_failure');

  const expired = await fixture(t);
  const claim = expired.queue.claim(expired.request()).claim;
  expired.set(claim.leaseUntil);
  assert.deepEqual(await expired.setup().submit(claim), refused);
  assert.equal(expired.calls.length, 0);
  const reassigned = expired.queue.claim(expired.request(claim.expectedRevision, 'worker-b')).claim;
  assert.deepEqual(await expired.setup().submit(claim), refused);
  assert.equal((await expired.setup().submit(reassigned)).state, 'accepted');
});

test('the last clock check rejects a lease that expires during binding inspection', async t => {
  const f = await fixture(t);
  const claim = f.queue.claim(f.request()).claim;
  let checked = 0;
  const result = await f.setup({}, { resolveBindings() {
    if (++checked > 1) f.set(claim.leaseUntil);
    return currentBinding();
  } }).submit(claim);
  assert.deepEqual(result, refused);
  assert.equal(f.calls.length, 0);
  const marker = f.row('platform_receipt_queue_events').at(-1);
  assert.equal(marker.state, 'submitting');
  assert.equal(f.setup().recover(f.request(marker.revision, 'worker-b')).state, 'reconciliation_hold');
});

test('local preflight failure retries without a submission, then permanent refusal stops', async t => {
  const f = await fixture(t);
  let ready = false;
  const adapter = f.setup({
    preflight: () => ready,
    submit: request => verified(request, { type: 'permanent-rejection', status: 422, nonAcceptance: true, reference: null }),
  });
  const deferred = await adapter.submit(f.queue.claim(f.request()).claim);
  assert.equal(deferred.state, 'retry_wait');
  assert.equal(deferred.submissions, 0);
  assert.equal(deferred.dueAt, start + 30_000);
  assert.equal(f.calls.length, 0);
  ready = true;
  f.set(deferred.dueAt);
  const ended = await adapter.submit(f.queue.claim(f.request(deferred.revision)).claim);
  assert.equal(ended.state, 'terminal_failed');
  assert.equal(f.calls.length, 1);
  assert.deepEqual(f.row('platform_receipt_transport_outcomes').map(row => row.outcome),
    ['pre_submission_failure', 'permanent_rejection']);
});

test('explicit rate limit preserves frozen bytes and observes bounded retry and the five-submission cap', async t => {
  const f = await fixture(t);
  let renders = 0;
  const adapter = f.setup({
    capability: req => proof(req, start + 24 * hour),
    submit: request => verified(request, { type: 'retryable-refusal', status: 429,
      nonAcceptance: true, reference: null, retryAfterMs: hour }),
  }, { render() { renders++; return { subject: 'Frozen', text: 'Frozen', html: '<p>Frozen</p>' }; } });
  let revision = 1;
  const before = f.financial();
  for (let n = 1; n <= 5; n++) {
    const result = await adapter.submit(f.queue.claim(f.request(revision)).claim);
    revision = result.revision;
    assert.equal(result.submissions, n);
    if (n === 5) {
      assert.equal(result.state, 'terminal_failed');
      assert.equal(result.reason, 'submission_budget_exhausted');
    } else {
      assert.equal(result.dueAt, start + n * hour);
      f.set(result.dueAt);
    }
  }
  assert.equal(renders, 1);
  assert.equal(f.calls.length, 5);
  assert.ok(f.calls.every(call => JSON.stringify(call) === JSON.stringify(f.calls[0])));
  assert.deepEqual(f.financial(), before);
  assert.deepEqual(f.queue.claim(f.request(revision)), refused);
});

test('rate limiting cannot schedule beyond the 24-hour recovery window or shorten an excessive cooldown', async t => {
  const f = await fixture(t);
  const rateLimit = delay => ({ submit: request => verified(request, {
    type: 'retryable-refusal', status: 429, nonAcceptance: true, reference: null, retryAfterMs: delay,
  }) });
  f.set(start + 24 * hour - 20_000);
  const ended = await f.setup(rateLimit(30_000)).submit(f.queue.claim(f.request()).claim);
  assert.equal(ended.state, 'terminal_failed');
  assert.equal(ended.reason, 'window_expired');
  const excessive = await fixture(t);
  assert.equal((await excessive.setup(rateLimit(hour + 1)).submit(excessive.queue.claim(excessive.request()).claim)).state,
    'terminal_failed');
});

for (const [label, respond] of [
  ['generic HTTP 500', request => verified(request, { type: 'retryable-refusal', nonAcceptance: true, status: 500, reference: null })],
  ['generic HTTP 408', request => verified(request, { type: 'permanent-rejection', nonAcceptance: true, status: 408, reference: null })],
  ['timeout before acceptance', () => { throw Error('private provider timeout owner-a@example.test'); }],
  ['timeout after acceptance', (_request, effect) => { effect(); throw Error('private socket closure'); }],
]) {
  test(`${label} holds without verified capability evidence`, async t => {
    const f = await fixture(t);
    let effects = 0;
    const adapter = f.setup({ submit: request => respond(request, () => effects++) });
    const before = f.financial();
    const held = await adapter.submit(f.queue.claim(f.request()).claim);
    assert.equal(held.state, 'reconciliation_hold');
    assert.equal(f.calls[0].idempotencyKey, undefined);
    assert.equal(effects, label === 'timeout after acceptance' ? 1 : 0);
    assert.deepEqual(f.queue.claim(f.request(held.revision)), refused);
    assert.deepEqual(f.financial(), before);
    assert.doesNotMatch(JSON.stringify([held, f.row('platform_receipt_transport_outcomes')]), /private|example\.test/);
  });
}

test('verified synthetic recovery retries the identical keyed request after lost acceptance without a second stand-in effect', async t => {
  const f = await fixture(t);
  const seen = new Map();
  const adapter = f.setup({ capability: proof, submit(request) {
    if (seen.has(request.idempotencyKey)) return seen.get(request.idempotencyKey);
    seen.set(request.idempotencyKey, verified(request));
    throw Error('lost synthetic acceptance');
  } });
  const retry = await adapter.submit(f.queue.claim(f.request()).claim);
  assert.equal(retry.state, 'retry_wait');
  f.set(retry.dueAt);
  const accepted = await adapter.submit(f.queue.claim(f.request(retry.revision, 'worker-b')).claim);
  assert.equal(accepted.state, 'accepted');
  assert.deepEqual(f.calls[0], f.calls[1]);
  assert.equal(seen.size, 1);
  assert.deepEqual(f.row('platform_receipt_transport_outcomes').map(row => row.outcome), ['uncertain', 'accepted']);
});

test('capability evidence for a different request does not authorize keyed delivery or recovery', async t => {
  const f = await fixture(t);
  const adapter = f.setup({
    capability: request => ({ ...proof(request), credentialVersion: 'different' }),
    submit() { throw Error('synthetic timeout'); },
  });
  assert.equal((await adapter.submit(f.queue.claim(f.request()).claim)).state, 'reconciliation_hold');
  assert.equal(f.calls[0].idempotencyKey, undefined);
  assert.equal(f.row('platform_receipt_dispatches')[0].capability_id, null);
});

test('provider acceptance followed by transaction failure leaves marker for verified restart recovery', async t => {
  const f = await fixture(t);
  f.db.exec(`CREATE TEMP TRIGGER fail_outcome BEFORE INSERT ON platform_receipt_transport_outcomes
    BEGIN SELECT RAISE(ABORT, 'synthetic outcome persistence fault'); END;`);
  const adapter = f.setup({ capability: proof });
  const financial = f.financial();
  await assert.rejects(adapter.submit(f.queue.claim(f.request()).claim), /synthetic outcome persistence fault/);
  const marker = f.row('platform_receipt_queue_events').at(-1);
  assert.equal(marker.state, 'submitting');
  assert.deepEqual(f.row('platform_receipt_transport_outcomes'), []);
  f.db.exec('DROP TRIGGER temp.fail_outcome');
  f.set(marker.lease_until);
  const recovered = adapter.recover(f.request(marker.revision, 'worker-b'));
  assert.equal(recovered.state, 'retry_wait');
  f.set(recovered.dueAt);
  assert.equal((await adapter.submit(f.queue.claim(f.request(recovered.revision, 'worker-b')).claim)).state, 'accepted');
  assert.deepEqual(f.calls[0], f.calls[1]);
  assert.deepEqual(f.financial(), financial);
});

for (const label of ['expired', 'rotated', 'changed proof', 'missing initial proof']) {
  test(`${label} cannot authorize uncertain redelivery`, async t => {
    const f = await fixture(t);
    let initial = true;
    const b = currentBinding();
    const adapter = f.setup({
      capability(request) {
        if (label === 'missing initial proof' && initial) return null;
        return { ...proof(request, start + leaseFor(label)), id: initial || label !== 'changed proof' ? 'synthetic-proof' : 'other-proof' };
      },
      submit() { throw Error('timeout'); },
    }, { resolveBindings: () => b });
    const result = await adapter.submit(f.queue.claim(f.request()).claim);
    initial = false;
    if (label === 'missing initial proof') assert.equal(result.state, 'reconciliation_hold');
    else {
      assert.equal(result.state, 'retry_wait');
      if (label === 'rotated') b.sender.credentialVersion = 'rotated';
      f.set(label === 'expired' ? start + leaseFor(label) : result.dueAt);
      const held = await adapter.submit(f.queue.claim(f.request(result.revision)).claim);
      assert.equal(held.state, 'reconciliation_hold');
    }
    assert.equal(f.calls.length, 1);
  });
}
function leaseFor(label) { return label === 'expired' ? 35_000 : hour; }

test('conflicting payload or provider reference is held even with otherwise verified capability', async t => {
  const f = await fixture(t);
  const mismatch = f.setup({ capability: proof, submit: request => verified(request, { payloadDigest: 'different' }) });
  assert.equal((await mismatch.submit(f.queue.claim(f.request()).claim)).state, 'reconciliation_hold');
  assert.equal(f.row('platform_receipt_transport_outcomes')[0].outcome, 'conflicting_evidence');

  const second = await fixture(t);
  let first = true;
  const adapter = second.setup({ capability: proof, submit(request) {
    return first ? verified(request, { status: 500, type: 'uncertain' }) : verified(request, { reference: otherReference });
  } });
  const retry = await adapter.submit(second.queue.claim(second.request()).claim);
  assert.equal(retry.state, 'retry_wait');
  first = false;
  second.set(retry.dueAt);
  const hold = await adapter.submit(second.queue.claim(second.request(retry.revision)).claim);
  assert.equal(hold.state, 'reconciliation_hold');
  assert.deepEqual(second.row('platform_receipt_transport_outcomes').map(entry => entry.provider_reference), [reference, null]);
});

test('actual killed submitting process is held on restart without prior verified capability', {
  skip: process.platform === 'win32', timeout: 10000,
}, async t => {
  const f = await fixture(t);
  const financial = f.financial();
  const child = fork(file, ['receipt-transport-child', f.filename, JSON.stringify(f.request()), String(start)],
    { stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
  const exited = once(child, 'exit');
  try {
    const [checkpoint] = await once(child, 'message');
    assert.equal(checkpoint, 'at-submitting-boundary');
    const marker = f.row('platform_receipt_queue_events').at(-1);
    assert.equal(marker.state, 'submitting');
    assert.equal(child.kill('SIGKILL'), true);
    assert.deepEqual(await exited, [null, 'SIGKILL']);
    f.set(marker.lease_until);
    const restarted = f.setup({ capability: proof });
    assert.equal(restarted.recover(f.request(marker.revision, 'worker-b')).state, 'reconciliation_hold');
    assert.equal(f.calls.length, 0);
    assert.deepEqual(f.financial(), financial);
  } finally {
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
    await exited;
  }
});

test('dispatch and outcome evidence reject updates, deletion and replacement', async t => {
  const f = await fixture(t);
  await f.setup().submit(f.queue.claim(f.request()).claim);
  for (const table of ['platform_receipt_dispatches', 'platform_receipt_transport_outcomes']) {
    assert.throws(() => f.db.exec(`UPDATE ${table} SET intent_id=intent_id`), /immutable/);
    assert.throws(() => f.db.exec(`DELETE FROM ${table}`), /immutable/);
    assert.throws(() => f.db.exec(`INSERT OR REPLACE INTO ${table} SELECT * FROM ${table}`), /duplicate/);
  }
});
