import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { installPlatformReceiptOperatorSchema } from '../../src/platform-receipt-operator.js';
import { installPlatformReceiptQueueSchema } from '../../src/platform-receipt-queue.js';
import { installPlatformReceiptTransportSchema } from '../../src/platform-receipt-transport.js';
import { command, open, seed, service } from './fixtures/platform-receipts.mjs';
import { setupQueue, worker } from './fixtures/platform-receipt-queue.mjs';
import { otherReference, reference, transport, verified } from './fixtures/platform-receipt-transport.mjs';
import { authorityFixture, hour, organisationId, start } from './fixtures/platform-receipt-operator.mjs';

const proposer = 'session-proposer';
const approver = 'session-approver';
const investigator = 'session-investigator';
const scope = { organisationId };
const refused = { outcome: 'refused' };
const evidenceKinds = {
  close_without_send: 'close_without_send',
  retry_definite: 'definite_non_acceptance',
  reconcile_accepted: 'confirmed_provider_acceptance',
};

async function fixture(t, phase = 'hold') {
  const directory = mkdtempSync(join(tmpdir(), 'oprun-receipt-operator-'));
  const filename = join(directory, 'receipt.sqlite');
  const db = open(filename);
  const reader = open(filename);
  t.after(() => {
    reader.close();
    db.close();
    rmSync(directory, { recursive: true, force: true });
  });
  let identity;
  if (phase === 'blocked') {
    seed(db);
    const initial = service(db, { resolveBindings: () => null }).settle(command);
    db.exec(`ALTER TABLE synthetic_jobs ADD COLUMN revision INTEGER NOT NULL DEFAULT 1;
      ALTER TABLE synthetic_jobs ADD COLUMN state TEXT NOT NULL DEFAULT 'queued';`);
    installPlatformReceiptQueueSchema(db);
    identity = { organisationId, intentId: initial.intentId, jobId: null, generation: 1 };
  } else {
    identity = await setupQueue(db);
  }
  installPlatformReceiptTransportSchema(db);
  installPlatformReceiptOperatorSchema(db);
  let now = start;
  const clock = () => now;
  const queue = worker(db, clock);
  const readerQueue = worker(reader, clock);
  let revision = 1;
  if (phase !== 'blocked') {
    const receiptTransport = transport(db, queue, {
      ...(phase === 'uncertain-retry' ? {
        capability: request => ({ ...request, verified: true, id: 'fixture-proof', safeUntil: start + hour }),
      } : {}),
      submit(request) {
        if (['hold','uncertain-retry'].includes(phase)) return verified(request, { status: 500, type: 'uncertain' });
        if (phase === 'conflict') return verified(request, { payloadDigest: 'different' });
        if (phase === 'terminal') return verified(request, { status: 422, type: 'permanent-rejection', nonAcceptance: true, reference: null });
        return verified(request, { status: 429, type: 'retryable-refusal', nonAcceptance: true, reference: null });
      },
    });
    const count = phase === 'exhausted' ? 5 : 1;
    for (let n = 0; n < count; n++) {
      const result = await receiptTransport.submit(queue.claim({ ...identity, expectedRevision: revision, workerId: 'dispatch' }).claim);
      revision = result.revision;
      if (phase === 'exhausted' && result.dueAt) now = result.dueAt;
    }
  }

  const auth = authorityFixture();
  const operator = auth.create(db, queue, clock);
  const observer = auth.create(reader, readerQueue, clock);
  function data(action, key = 'proposal-key', changes = {}) {
    const evidenceId = 'evidence-' + key;
    auth.evidence.set(evidenceId, { intentId: identity.intentId, organisationId,
      kind: evidenceKinds[action], ...(action === 'reconcile_accepted' ? { providerReference: reference } : {}), ...changes });
    return { ...scope, intentId: identity.intentId, expectedRevision: revision, action, evidenceId, commandKey: key };
  }
  function propose(action, key, changes) {
    const input = data(action, key, changes);
    return { input, ...operator.propose(proposer, input) };
  }
  const approval = (proposalId, commandKey = 'approval-key') => ({ ...scope, proposalId, commandKey });
  const run = (proposalId, commandKey = 'execution-key') => ({ ...scope, proposalId, commandKey });
  const rows = table => reader.prepare('SELECT * FROM ' + table + ' ORDER BY rowid').all();
  const financial = () => ['platform_invoices', 'organisation_subscriptions', 'platform_receipt_intents',
    'platform_receipt_events', 'synthetic_payment_discrepancies', 'synthetic_credential_custody'].map(rows);
  return { db, reader, queue, clock, auth, operator, observer, identity, data, propose, approval, run, rows, financial,
    revision, set(value) { now = value; } };
}

test('platform billing investigation lists restricted masked cases with immediately visible response policy', async t => {
  const f = await fixture(t);
  const { cases } = f.observer.list(investigator, scope);
  assert.equal(cases.length, 1);
  assert.deepEqual(cases[0], {
    intentId: f.identity.intentId, invoiceNumber: 'A1', revision: f.revision, state: 'reconciliation_hold',
    reason: 'uncertain', recipient: '[redacted]', submissions: 1, uncertain: true,
    escalation: { responseTarget: 'one-business-day', openedAt: start, respondedAt: null, adjudicatedAt: null },
  });
  assert.deepEqual(f.operator.list('session-foreign', scope), refused);
  assert.deepEqual(f.operator.list('session-foreign', { organisationId: 'tenant-b' }), { cases: [] });
  assert.doesNotMatch(JSON.stringify(cases), /@example|credential-v3|Stripe receipt-fixture|bbed1213/);
  assert.deepEqual(f.operator.propose(investigator, f.data('close_without_send')), refused);
});

test('escalation pages remain tenant-scoped and make every case reachable', async t => {
  const f = await fixture(t, 'blocked');
  const create = f.db.prepare("INSERT INTO platform_invoices VALUES (?,'tenant-a',?,1100,'approved',NULL,NULL)");
  const sink = service(f.db, { resolveBindings: () => null });
  for (let n = 0; n < 100; n++) {
    const invoiceId = 'paging-invoice-' + n;
    create.run(invoiceId, invoiceId);
    assert.equal(sink.settle({ ...command, invoiceId }).state, 'blocked');
  }
  const first = f.operator.list(investigator, scope);
  assert.equal(first.cases.length, 100);
  assert.equal(first.nextCursor, first.cases.at(-1).intentId);
  const last = f.observer.list(investigator, { ...scope, cursor: first.nextCursor });
  assert.equal(last.cases.length, 1);
  assert.equal(last.nextCursor, undefined);
  assert.equal(new Set([...first.cases, ...last.cases].map(item => item.intentId)).size, 101);
  assert.deepEqual(f.observer.list('session-foreign', { organisationId: 'tenant-b', cursor: first.nextCursor }), refused);
});

for (const [label, overrides] of [
  ['subscriber', { kind: 'subscriber' }],
  ['ordinary tenant staff', { kind: 'tenant-staff' }],
  ['missing entitlement', { receiptPermissions: [] }],
  ['missing billing read', { billingRead: false }],
  ['machine identity', { kind: 'machine' }],
  ['shared platform identity', { shared: true }],
  ['expired authority', { expiresAt: start }],
  ['revoked authority', { active: false }],
]) {
  test(`${label} cannot read, propose, approve, execute or acknowledge`, async t => {
    const f = await fixture(t);
    f.auth.issue('denied', overrides);
    const session = 'session-denied';
    const p = f.propose('close_without_send');
    assert.deepEqual(f.operator.list(session, scope), refused);
    assert.deepEqual(f.operator.propose(session, p.input), refused);
    assert.deepEqual(f.operator.approve(session, f.approval(p.proposalId)), refused);
    assert.deepEqual(f.operator.execute(session, f.run(p.proposalId)), refused);
    assert.deepEqual(f.operator.acknowledge(session, { ...scope, intentId: f.identity.intentId,
      expectedRevision: f.revision, commandKey: 'response-key' }), refused);
    assert.deepEqual(f.rows('platform_receipt_operator_approvals'), []);
    assert.deepEqual(f.rows('platform_receipt_operator_executions'), []);
  });
}

test('consequential closure requires two individuals, is idempotent, and does not assert delivery', async t => {
  const f = await fixture(t);
  const before = f.financial();
  const jobs = f.rows('synthetic_jobs');
  const p = f.propose('close_without_send');
  assert.equal(p.outcome, 'proposed');
  assert.deepEqual(f.operator.propose(proposer, p.input), { outcome: 'replay', proposalId: p.proposalId });
  assert.deepEqual(f.operator.propose(proposer, { ...p.input, recipient: 'replacement@example.test' }), refused);
  assert.deepEqual(f.operator.approve(proposer, f.approval(p.proposalId)), refused);
  assert.deepEqual(f.operator.execute(approver, f.run(p.proposalId)), refused);
  assert.deepEqual(f.observer.approve(approver, f.approval(p.proposalId)), { outcome: 'approved', proposalId: p.proposalId });
  assert.deepEqual(f.operator.approve(approver, f.approval(p.proposalId)), { outcome: 'replay', proposalId: p.proposalId });
  assert.deepEqual(f.operator.approve('session-other', f.approval(p.proposalId)), refused);
  assert.deepEqual(f.operator.approve(approver, f.approval(p.proposalId, 'new-key')), refused);
  assert.deepEqual(f.operator.execute(proposer, f.run(p.proposalId)), refused);
  assert.deepEqual(f.operator.execute('session-foreign', f.run(p.proposalId)), refused);
  const outcome = f.operator.execute(approver, f.run(p.proposalId));
  assert.deepEqual(outcome, { outcome: 'executed', proposalId: p.proposalId, disposition: 'closed_without_send' });
  assert.deepEqual(f.observer.execute(approver, f.run(p.proposalId)), { ...outcome, outcome: 'replay' });
  assert.deepEqual(f.observer.execute(approver, f.run(p.proposalId, 'new-execution')), refused);
  const [visible] = f.observer.list(investigator, scope).cases;
  assert.equal(visible.state, 'closed_without_send');
  assert.equal(visible.uncertain, true);
  assert.equal(visible.escalation.adjudicatedAt, start);
  assert.deepEqual(f.rows('synthetic_jobs'), jobs);
  assert.deepEqual(f.financial(), before);
  assert.equal(f.rows('platform_receipt_operator_executions').length, 1);
});

test('verified provider acceptance can reconcile a hold while conflicting evidence cannot', async t => {
  const f = await fixture(t);
  const before = f.financial();
  assert.equal(f.propose('reconcile_accepted', 'conflict', { providerReference: otherReference }).outcome, 'refused');
  assert.equal(f.propose('reconcile_accepted', 'unverified', { verified: false }).outcome, 'refused');
  assert.equal(f.propose('reconcile_accepted', 'ambiguous', { conflicting: true }).outcome, 'refused');
  const p = f.propose('reconcile_accepted', 'valid');
  assert.equal(p.outcome, 'proposed');
  assert.equal(f.operator.approve(approver, f.approval(p.proposalId)).outcome, 'approved');
  const outcome = f.operator.execute(approver, f.run(p.proposalId));
  assert.equal(outcome.disposition, 'provider_accepted');
  const [record] = f.rows('platform_receipt_operator_executions');
  assert.equal(record.provider_reference, reference);
  assert.equal(f.operator.list(investigator, scope).cases[0].state, 'provider_accepted');
  assert.doesNotMatch(JSON.stringify(outcome), new RegExp(reference));
  assert.deepEqual(f.financial(), before);
});

test('a recorded transport conflict cannot be silently adjudicated as provider acceptance', async t => {
  const f = await fixture(t, 'conflict');
  assert.equal(f.rows('platform_receipt_transport_outcomes')[0].outcome, 'conflicting_evidence');
  assert.equal(f.propose('reconcile_accepted').outcome, 'refused');
  assert.deepEqual(f.rows('platform_receipt_operator_executions'), []);
  assert.equal(f.rows('synthetic_jobs')[0].state, 'reconciliation_hold');
});

test('competing operator decisions on independent connections commit only one disposition', async t => {
  const f = await fixture(t);
  const close = f.propose('close_without_send', 'close');
  const reconcile = f.propose('reconcile_accepted', 'accept');
  assert.equal(f.operator.approve(approver, f.approval(close.proposalId, 'approve-close')).outcome, 'approved');
  assert.equal(f.observer.approve('session-other', f.approval(reconcile.proposalId, 'approve-accept')).outcome, 'approved');
  f.reader.pragma('busy_timeout = 0');
  let observed = false;
  const holder = f.auth.create(f.db, f.queue, f.clock, { verifyEvidence({ evidenceId, caseDigest }) {
    assert.equal(f.db.inTransaction, true);
    assert.throws(() => f.observer.execute('session-other', f.run(reconcile.proposalId, 'execute-accept')), { code: 'SQLITE_BUSY' });
    observed = true;
    return { id: evidenceId, verified: true, conflicting: false, version: 'proof-v1',
      kind: 'close_without_send', caseDigest };
  } });
  assert.equal(holder.execute(approver, f.run(close.proposalId, 'execute-close')).disposition, 'closed_without_send');
  assert.equal(observed, true);
  assert.deepEqual(f.observer.execute('session-other', f.run(reconcile.proposalId, 'execute-accept')), refused);
  assert.equal(f.rows('platform_receipt_operator_executions').length, 1);
});

for (const [label, invalidate] of [
  ['proposer revoked after proposal', f => { f.auth.people.get('proposer').active = false; }],
  ['proposer permission changed', f => { f.auth.people.get('proposer').version = 'authority-v2'; }],
  ['operator session expired', f => { f.auth.sessions.get(approver).expiresAt = start; }],
  ['recipient binding changed', f => f.auth.changeBinding({ verified: true, matchesPinned: false, version: 'recipient-v2' })],
  ['credential binding changed', f => f.auth.changeBinding({ verified: true, matchesPinned: false, version: 'credential-v2' })],
  ['provider evidence superseded', (f, p) => { f.auth.evidence.get(p.input.evidenceId).version = 'proof-v2'; }],
]) {
  test(`${label} refuses approval and preserves the hold`, async t => {
    const f = await fixture(t);
    const p = f.propose('reconcile_accepted');
    invalidate(f, p);
    assert.deepEqual(f.observer.approve(approver, f.approval(p.proposalId)), refused);
    assert.deepEqual(f.rows('platform_receipt_operator_approvals'), []);
    assert.equal(f.rows('synthetic_jobs')[0].state, 'reconciliation_hold');
  });
}

for (const actor of ['proposer', 'approver']) {
  test(`${actor} revocation after approval refuses execution`, async t => {
    const f = await fixture(t);
    const p = f.propose('close_without_send');
    assert.equal(f.operator.approve(approver, f.approval(p.proposalId)).outcome, 'approved');
    f.auth.people.get(actor).active = false;
    assert.deepEqual(f.observer.execute(approver, f.run(p.proposalId)), refused);
    assert.deepEqual(f.rows('platform_receipt_operator_executions'), []);
  });
}

test('definitive retry schedules the exact generation without resetting counters or mutating finance', async t => {
  const f = await fixture(t, 'terminal');
  const before = f.financial();
  const first = f.propose('retry_definite', 'first');
  const stale = f.propose('close_without_send', 'stale');
  assert.equal(first.outcome, 'proposed');
  assert.equal(f.operator.approve(approver, f.approval(first.proposalId)).outcome, 'approved');
  const result = f.operator.execute(approver, f.run(first.proposalId));
  assert.equal(result.disposition, 'retry_scheduled');
  assert.deepEqual(f.operator.execute(approver, f.run(first.proposalId)), { ...result, outcome: 'replay' });
  assert.deepEqual(f.operator.approve('session-other', f.approval(stale.proposalId)), refused);
  const [job] = f.rows('synthetic_jobs');
  assert.equal(job.state, 'retry_wait');
  assert.equal(job.id, f.identity.jobId);
  const event = f.rows('platform_receipt_queue_events').at(-1);
  assert.equal(event.submissions, 1);
  assert.equal(event.due_at, start + 30_000);
  assert.equal(JSON.parse(job.payload).generation, 1);
  assert.deepEqual(f.financial(), before);
  const resumed = transport(f.db, f.queue, { submit(request) {
    assert.equal(request.payloadDigest, f.rows('platform_receipt_dispatches')[0].payload_digest);
    assert.equal(JSON.parse(request.payload).to, 'owner-a@example.test');
    return verified(request);
  } }, { render() { throw Error('must reuse the frozen payload'); } });
  assert.deepEqual(f.queue.claim({ ...f.identity, expectedRevision: event.revision, workerId: 'dispatch' }), refused);
  f.set(event.due_at);
  const claim = f.queue.claim({ ...f.identity, expectedRevision: event.revision, workerId: 'dispatch' });
  const accepted = await resumed.submit(claim.claim);
  assert.equal(accepted.state, 'accepted');
  assert.equal(accepted.submissions, 2);
  assert.deepEqual(f.financial(), before);
});

test('uncertainty and exhausted budget refuse retry proposals even with asserted non-acceptance', async t => {
  for (const phase of ['hold','exhausted']) {
    const f = await fixture(t, phase);
    assert.equal(f.propose('retry_definite').outcome, 'refused');
    assert.deepEqual(f.rows('platform_receipt_operator_proposals'), []);
  }
});

test('approved retry cannot outlive policy or changed binding', async t => {
  for (const later of ['window','binding']) {
    const f = await fixture(t, 'terminal');
    const p = f.propose('retry_definite');
    assert.equal(f.operator.approve(approver, f.approval(p.proposalId)).outcome, 'approved');
    if (later === 'window') f.set(start + 24 * hour - 30_000);
    else f.auth.changeBinding({ verified: true, matchesPinned: false, version: 'rotated' });
    assert.deepEqual(f.operator.execute(approver, f.run(p.proposalId)), refused);
    assert.deepEqual(f.rows('platform_receipt_operator_executions'), []);
    assert.equal(f.rows('synthetic_jobs')[0].state, 'terminal_failed');
  }
});

test('atomic adjudication rolls back an execution when the queue adapter write fails', async t => {
  const f = await fixture(t, 'terminal');
  const financial = f.financial();
  const p = f.propose('retry_definite');
  assert.equal(f.operator.approve(approver, f.approval(p.proposalId)).outcome, 'approved');
  const events = f.rows('platform_receipt_queue_events');
  const jobs = f.rows('synthetic_jobs');
  f.db.exec(`CREATE TEMP TRIGGER fail_retry BEFORE UPDATE ON synthetic_jobs
    WHEN NEW.state='retry_wait' BEGIN SELECT RAISE(ABORT, 'synthetic queue persistence fault'); END;`);
  assert.throws(() => f.operator.execute(approver, f.run(p.proposalId)), /synthetic queue persistence fault/);
  assert.deepEqual(f.rows('platform_receipt_operator_executions'), []);
  assert.deepEqual(f.rows('platform_receipt_queue_events'), events);
  assert.deepEqual(f.rows('synthetic_jobs'), jobs);
  assert.deepEqual(f.financial(), financial);
  f.db.exec('DROP TRIGGER temp.fail_retry');
  assert.equal(f.operator.execute(approver, f.run(p.proposalId)).disposition, 'retry_scheduled');
});

test('blocked cases support restricted immutable response tracking and closure without backfill', async t => {
  const f = await fixture(t, 'blocked');
  assert.equal(f.operator.list(investigator, scope).cases[0].state, 'blocked');
  const ack = { ...scope, intentId: f.identity.intentId, expectedRevision: f.revision, commandKey: 'ack-key' };
  f.set(start + 60_000);
  const acknowledged = f.operator.acknowledge(approver, ack);
  assert.deepEqual(acknowledged, { outcome: 'acknowledged', respondedAt: start + 60_000 });
  assert.deepEqual(f.observer.acknowledge(approver, ack), { ...acknowledged, outcome: 'replay' });
  assert.deepEqual(f.observer.acknowledge('session-other', ack), refused);
  const [visible] = f.observer.list(investigator, scope).cases;
  assert.equal(visible.escalation.responseTarget, 'one-business-day');
  assert.equal(visible.escalation.respondedAt, start + 60_000);
  const p = f.propose('close_without_send');
  assert.equal(f.operator.approve(approver, f.approval(p.proposalId)).outcome, 'approved');
  assert.equal(f.operator.execute(approver, f.run(p.proposalId)).disposition, 'closed_without_send');
  assert.deepEqual(f.rows('synthetic_jobs'), []);
  assert.equal(f.rows('platform_receipt_intents').length, 1);
  assert.equal(f.rows('platform_receipt_intents')[0].invoice_id, 'invoice-a');
  for (const table of ['proposals','approvals','executions','responses']) {
    assert.throws(() => f.db.exec(`UPDATE platform_receipt_operator_${table} SET rowid=rowid`), /immutable/);
    assert.throws(() => f.db.exec(`DELETE FROM platform_receipt_operator_${table}`), /immutable/);
    assert.throws(() => f.db.exec(`INSERT OR REPLACE INTO platform_receipt_operator_${table}
      SELECT * FROM platform_receipt_operator_${table}`), /duplicate/i);
  }
});

test('an unresolved escalation retains its response record through later retry claim revisions', async t => {
  const f = await fixture(t, 'uncertain-retry');
  const reported = f.operator.list(investigator, scope).cases[0];
  assert.equal(reported.state, 'retry_wait');
  const ack = { ...scope, intentId: f.identity.intentId, expectedRevision: f.revision, commandKey: 'persistent-ack' };
  assert.equal(f.operator.acknowledge(approver, ack).outcome, 'acknowledged');
  f.set(start + 30_000);
  const changed = f.queue.claim({ ...f.identity, expectedRevision: f.revision, workerId: 'another' });
  assert.equal(changed.state, 'claimed');
  const [visible] = f.observer.list(investigator, scope).cases;
  assert.equal(visible.revision, changed.revision);
  assert.equal(visible.escalation.openedAt, reported.escalation.openedAt);
  assert.equal(visible.escalation.respondedAt, start);
  assert.deepEqual(f.operator.acknowledge(approver, ack), refused);
});
