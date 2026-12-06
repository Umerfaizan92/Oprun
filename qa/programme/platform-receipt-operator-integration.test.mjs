import assert from 'node:assert/strict';
import test from 'node:test';
import { createBillingOps } from '../../src/billing-ops.js';
import { seedOwner } from '../../scripts/visual/session.mjs';
import { operatorFixture } from './fixtures/platform-receipt-operator-integration.mjs';

const a = 'tenant-a';
const b = 'tenant-b';
const request = (revision, action, key, evidenceId = `receipt:${revision}`) =>
  ({ expectedRevision: revision, action, evidenceId, commandKey: key });
const propose = (fixture, actor, intent, body) => fixture.mutate(actor, intent.organisation_id, intent.id, 'proposals', body);
const decision = (fixture, actor, intent, proposal, operation, commandKey) =>
  fixture.mutate(actor, intent.organisation_id, intent.id, `proposals/${proposal}/${operation}`, { commandKey });

test('actual settlement requires an explicit verified billing recipient and does not backfill an earlier blocked receipt', async t => {
  const f = await operatorFixture(t);
  const legacyWriter = createBillingOps({ db: f.db, env: {}, timers: false, receiptCapture: true,
    receiptTransport: {
      resolve: () => ({ verified: true, endpoint: 'https://api.resend.com/emails', brandVersion: 'fixture',
        sender: { scope: 'platform', active: true, provider: 'resend', accountId: 'fixture',
          credentialVersion: 'fixture', address: 'receipt@example.test', senderVersion: 'fixture' } }),
      seal: () => Buffer.from('synthetic-legacy-envelope'),
    },
  });
  await assert.rejects(legacyWriter.settle('invoice-a', { reference: 'owner-only legacy writer' }),
    /Explicit platform billing-recipient authorisation required/);
  const blocked = await f.settle();
  assert.equal(blocked.blocked_reason, 'recipient_unavailable');
  f.recipient(a);
  const allowed = await f.settle('second-a');
  assert.equal(allowed.state, 'queued');
  assert.ok(Buffer.isBuffer(allowed.sealed_inputs));
  assert.equal(f.rows('platform_receipt_recipient_proofs')[0].intent_id, allowed.id);
  assert.equal(f.receipt('invoice-a').state, 'blocked');
  f.recipient(b);
  f.db.prepare("UPDATE users SET email_verified=0 WHERE id='owner-tenant-b'").run();
  assert.equal((await f.settle('invoice-b')).blocked_reason, 'recipient_unavailable');
  assert.equal(f.rows('platform_receipt_pending_work').length, 1);
  assert.equal(f.rows('background_jobs').filter(row => row.type === 'platform.receipt_deliver')[0].attempts, 0);
  assert.deepEqual(f.rows('platform_receipt_queue_events'), []);
  assert.deepEqual(f.rows('platform_receipt_dispatches'), []);
  assert.deepEqual(f.rows('lifecycle_emails'), []);
});

test('real individual MFA login can read masked attention, acknowledge and independently close a receipt', async t => {
  const f = await operatorFixture(t);
  const intent = await f.settle();
  const proposer = await f.login('proposer');
  const approver = await f.login('approver');
  const investigator = f.seedIdentity('investigator', { grants: ['billing.read'] });
  f.entitlement(proposer.actor, { rights: ['investigate','propose'] });
  f.entitlement(approver.actor, { rights: ['investigate','approve','execute'] });
  f.entitlement(investigator.actor, { rights: ['investigate'] });
  const listed = await f.attention(investigator);
  assert.equal(listed.status, 200, listed.text);
  const [record] = listed.json.cases;
  assert.equal(record.intentId, intent.id);
  assert.equal(record.recipient, '[redacted]');
  assert.equal(record.escalation.responseTarget, 'one-business-day');
  assert.equal(record.escalation.respondedAt, null);
  assert.doesNotMatch(listed.text, /@example|operator synthetic|sealed_inputs|resend/i);
  const input = request(1, 'close_without_send', 'propose-close');
  assert.equal((await propose(f, investigator, intent, input)).status, 403);
  const p = await propose(f, proposer, intent, input);
  assert.equal(p.status, 201, p.text);
  const proposalId = p.json.proposalId;
  assert.equal((await decision(f, proposer, intent, proposalId, 'approve', 'self')).status, 403);
  assert.equal((await decision(f, approver, intent, proposalId, 'execute', 'early')).status, 403);
  const before = f.finances();
  const approved = await decision(f, approver, intent, proposalId, 'approve', 'approval');
  assert.equal(approved.json.outcome, 'approved', approved.text);
  assert.equal((await decision(f, approver, intent, proposalId, 'approve', 'approval')).json.outcome, 'replay');
  assert.equal((await decision(f, approver, intent, proposalId, 'approve', 'again')).status, 403);
  const response = { expectedRevision: 1, commandKey: 'acknowledge' };
  const csrf = await f.mutate({ ...approver, headers: { origin: 'https://wrong.example.test' } },
    a, intent.id, 'acknowledge', response);
  assert.equal(csrf.status, 403);
  const ack = await f.mutate(approver, a, intent.id, 'acknowledge', response);
  assert.equal(ack.json.outcome, 'acknowledged');
  const result = await decision(f, approver, intent, proposalId, 'execute', 'close');
  assert.equal(result.json.disposition, 'closed_without_send', result.text);
  const replay = await decision(f, approver, intent, proposalId, 'execute', 'close');
  assert.equal(replay.json.outcome, 'replay');
  assert.equal(replay.json.disposition, 'closed_without_send');
  assert.deepEqual(f.finances(), before);
  assert.equal(f.rows('platform_receipt_operator_executions').length, 1);
  assert.deepEqual(f.rows('background_jobs').filter(row => row.type === 'platform.receipt_deliver'), []);
  await f.restart();
  const after = await f.attention(investigator);
  assert.equal(after.json.cases[0].escalation.respondedAt, ack.json.respondedAt);
  assert.equal(after.json.cases[0].state, 'closed_without_send');
});

test('actual routes refuse unauthorised sessions, foreign tenant, cross-receipt proposals and founder fallback', async t => {
  const f = await operatorFixture(t);
  const one = await f.settle();
  const other = await f.settle('second-a');
  const foreign = await f.settle('invoice-b');
  const allowed = f.seedIdentity('scoped');
  f.entitlement(allowed.actor);
  const noGrant = f.seedIdentity('no-entitlement');
  const machine = f.seedIdentity('machine', { role: 'machine' });
  const shared = f.seedIdentity('shared');
  const expired = f.seedIdentity('expired-identity', { sessionExpiry: '2000-01-01T00:00:00.000Z' });
  const expiredGrant = f.seedIdentity('expired-grant');
  const demoted = f.seedIdentity('demoted', { role: 'support' });
  const revoked = f.seedIdentity('revoked');
  f.entitlement(machine.actor);
  f.entitlement(shared.actor, { individual: 0 });
  f.entitlement(expired.actor);
  f.entitlement(expiredGrant.actor, { expires: Date.now() - 1000 });
  f.entitlement(demoted.actor);
  f.entitlement(revoked.actor, { active: 'revoked' });
  for (const actor of [noGrant, machine, shared, expiredGrant, demoted, revoked, { headers: f.admin() }]) {
    assert.equal((await f.list(actor)).status, 403);
    assert.equal((await propose(f, actor, one, request(1, 'close_without_send', 'deny'))).status, 403);
  }
  assert.equal((await f.list(expired)).status, 401);
  const tenant = await seedOwner({ call: f.call, dbPath: f.dbPath }, { business: 'Synthetic subscriber' });
  assert.equal((await f.list({ cookie: tenant.cookie })).status, 401);
  assert.equal((await f.list(allowed, b)).status, 403);
  assert.equal((await propose(f, allowed, foreign, request(1, 'close_without_send', 'foreign'))).status, 403);
  const planned = await propose(f, allowed, one, request(1, 'close_without_send', 'within'));
  assert.equal(planned.status, 201);
  const second = f.seedIdentity('alternate');
  f.entitlement(second.actor);
  assert.equal((await decision(f, second, other, planned.json.proposalId, 'approve', 'cross-receipt')).status, 403);
  assert.equal((await f.mutate(second, b, one.id, `proposals/${planned.json.proposalId}/approve`, { commandKey: 'cross-org' })).status, 403);
  assert.deepEqual(f.rows('platform_receipt_operator_approvals'), []);
});

test('competing decisions and authority changes are enforced through distinct approval and execution grants', async t => {
  const f = await operatorFixture(t);
  const intent = await f.settle();
  const p = f.seedIdentity('proposer');
  const onlyApprove = f.seedIdentity('approve-only');
  const q = f.seedIdentity('both');
  const last = f.seedIdentity('another');
  f.entitlement(p.actor);
  f.entitlement(onlyApprove.actor, { rights: ['approve'] });
  f.entitlement(q.actor);
  f.entitlement(last.actor);
  const first = await propose(f, p, intent, request(1, 'close_without_send', 'first'));
  const second = await propose(f, p, intent, request(1, 'close_without_send', 'second'));
  const third = await propose(f, p, intent, request(1, 'close_without_send', 'third'));
  assert.equal((await decision(f, onlyApprove, intent, first.json.proposalId, 'approve', 'approve-only')).status, 200);
  assert.equal((await decision(f, onlyApprove, intent, first.json.proposalId, 'execute', 'denied')).status, 403);
  assert.equal((await decision(f, q, intent, second.json.proposalId, 'approve', 'approve-second')).status, 200);
  assert.equal((await decision(f, last, intent, third.json.proposalId, 'approve', 'approve-third')).status, 200);
  f.db.prepare('UPDATE platform_users SET revision=revision+1 WHERE id=?').run(p.actor);
  assert.equal((await decision(f, q, intent, second.json.proposalId, 'execute', 'stale-proposer')).status, 403);
  const fourth = await propose(f, p, intent, request(1, 'close_without_send', 'fourth'));
  const fifth = await propose(f, p, intent, request(1, 'close_without_send', 'fifth'));
  assert.equal((await decision(f, q, intent, fourth.json.proposalId, 'approve', 'approve-fourth')).status, 200);
  assert.equal((await decision(f, last, intent, fifth.json.proposalId, 'approve', 'approve-fifth')).status, 200);
  const outcomes = await Promise.all([
    decision(f, q, intent, fourth.json.proposalId, 'execute', 'execute-fourth'),
    decision(f, last, intent, fifth.json.proposalId, 'execute', 'execute-fifth'),
  ]);
  assert.deepEqual(outcomes.map(r => r.status).sort(), [200, 403]);
  assert.equal(f.rows('platform_receipt_operator_executions').length, 1);
});

test('real restricted routes refuse policy-unsafe and conflicting evidence on a reconciliation hold', async t => {
  const f = await operatorFixture(t, { syntheticTransport: true });
  f.recipient();
  const intent = await f.settle();
  const event = await f.seedOutcome(intent, { verdict: 'conflicting_evidence' });
  const p = f.seedIdentity('proposer');
  const q = f.seedIdentity('approver');
  f.entitlement(p.actor);
  f.entitlement(q.actor);
  const before = f.finances();
  assert.equal((await f.attention(p)).json.cases[0].state, 'reconciliation_hold');
  for (const action of ['retry_definite', 'reconcile_accepted']) {
    assert.equal((await propose(f, p, intent, request(event.revision, action, action, `provider:${event.revision}`))).status, 403);
  }
  assert.equal((await propose(f, p, intent, { ...request(event.revision, 'retry_definite', 'inject'),
    providerReference: 'arbitrary-operator-assertion', verified: true })).status, 403);
  const closure = await propose(f, p, intent, request(event.revision, 'close_without_send', 'closure'));
  assert.equal(closure.status, 201);
  assert.equal((await decision(f, q, intent, closure.json.proposalId, 'approve', 'approval')).status, 200);
  f.db.prepare("UPDATE platform_receipt_recipient_authorisations SET revision=revision+1 WHERE organisation_id=?").run(a);
  assert.equal((await decision(f, q, intent, closure.json.proposalId, 'execute', 'changed-binding')).status, 403);
  assert.deepEqual(f.finances(), before);
  assert.equal(f.rows('background_jobs')[0].status, 'cancelled');
  assert.deepEqual(f.rows('platform_receipt_operator_executions'), []);
});

test('definitive recovery rolls back on shared queue failure, then schedules the original frozen generation once', async t => {
  const f = await operatorFixture(t, { syntheticTransport: true });
  f.recipient();
  const intent = await f.settle();
  const event = await f.seedOutcome(intent);
  const p = f.seedIdentity('proposer');
  const q = f.seedIdentity('approver');
  f.entitlement(p.actor);
  f.entitlement(q.actor);
  const before = f.finances();
  const frozen = f.rows('platform_receipt_dispatches');
  const pending = f.rows('background_jobs');
  const recover = await propose(f, p, intent, request(event.revision, 'retry_definite', 'recover', `provider:${event.revision}`));
  const stale = await propose(f, p, intent, request(event.revision, 'close_without_send', 'stale'));
  assert.equal(recover.status, 201, recover.text);
  assert.equal((await decision(f, q, intent, recover.json.proposalId, 'approve', 'approve-retry')).status, 200);
  f.db.exec(`CREATE TRIGGER synthetic_fail_adjudication BEFORE UPDATE ON background_jobs
    WHEN NEW.type='platform.receipt_deliver' AND NEW.status='queued'
    BEGIN SELECT RAISE(ABORT,'private-fixture-error@example.test'); END;`);
  try {
    const failed = await decision(f, q, intent, recover.json.proposalId, 'execute', 'retry');
    assert.deepEqual([failed.status, failed.json], [503, { ok: false, error: 'Receipt processing unavailable.' }]);
    assert.deepEqual(f.rows('platform_receipt_operator_executions'), []);
    assert.deepEqual(f.rows('background_jobs'), pending);
    assert.deepEqual(f.finances(), before);
  } finally { f.db.exec('DROP TRIGGER synthetic_fail_adjudication'); }
  const result = await decision(f, q, intent, recover.json.proposalId, 'execute', 'retry');
  assert.equal(result.json.disposition, 'retry_scheduled', result.text);
  assert.equal((await decision(f, q, intent, recover.json.proposalId, 'execute', 'retry')).json.outcome, 'replay');
  assert.equal((await decision(f, q, intent, stale.json.proposalId, 'approve', 'stale')).status, 403);
  assert.equal(f.rows('background_jobs')[0].attempts, 1);
  assert.equal(f.rows('background_jobs')[0].id, pending[0].id);
  assert.equal(f.rows('platform_receipt_queue_events').at(-1).state, 'retry_wait');
  assert.deepEqual(f.rows('platform_receipt_dispatches'), frozen);
  assert.deepEqual(f.finances(), before);
});

test('actual operator route cannot reopen an expired window or exhausted submission budget', async t => {
  for (const phase of ['expired','exhausted']) {
    const f = await operatorFixture(t, { syntheticTransport: true });
    f.recipient();
    const old = phase === 'expired';
    const intent = old ? f.oldSettlement('invoice-a', new Date(Date.now() - 25 * 3_600_000).toISOString()) : await f.settle();
    const event = await f.seedOutcome(intent, old ? { old } : { submissions: 5, verdict: 'retryable_refusal' });
    const p = f.seedIdentity('proposer');
    f.entitlement(p.actor);
    assert.equal((await propose(f, p, intent, request(event.revision, 'retry_definite', phase, `provider:${event.revision}`))).status, 403);
    assert.deepEqual(f.rows('platform_receipt_operator_proposals'), []);
    assert.equal(f.rows('background_jobs')[0].attempts, old ? 1 : 5);
  }
});
