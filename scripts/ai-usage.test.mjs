// CENTRAL-263/264: shared AI usage accounting and enforcement, and the authoritative commercial configuration.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import Database from 'better-sqlite3';
import { createAiUsage, periodKeys, withAiUsage, aiUsageContext, markAiRequestCounted } from '../src/ai-usage.js';
import { priceSheet, annualIncGst, marginCheck, planName, REFERRAL_MODEL, ANNUAL_BILLING_ENABLED, PROPOSED_R2, cardFeeCents } from '../src/commercial-config.js';
import { startServer } from './test-server.mjs';
import { seedOwner } from './visual/session.mjs';

function fixture({ limit = 5, plan = 'starter' } = {}) {
  const db = new Database(':memory:');
  db.exec(`CREATE TABLE usage_events (id TEXT PRIMARY KEY, organisation_id TEXT NOT NULL, kind TEXT NOT NULL, created_at TEXT NOT NULL);
    CREATE TABLE users (id TEXT PRIMARY KEY, email TEXT, full_name TEXT); CREATE TABLE organisations (id TEXT PRIMARY KEY, name TEXT, display_name TEXT);
    CREATE TABLE memberships (organisation_id TEXT, user_id TEXT);
    INSERT INTO organisations VALUES ('org-a','A',NULL),('org-b','B',NULL); INSERT INTO users VALUES ('u1','u1@x.test','One'),('u2','u2@x.test','Two');
    INSERT INTO memberships VALUES ('org-a','u1'),('org-a','u2');`);
  const used = (org) => db.prepare(`SELECT COUNT(*) c FROM usage_events WHERE organisation_id=? AND kind='ai'`).get(org).c;
  const entitlements = { planOf: () => ({ plan_id: plan }), used: (org) => used(org), check: (org, key, { add = 1 } = {}) => (used(org) + add > limit ? { ok: false, error: 'Plan limit reached.', limit, used: used(org) } : { ok: true, limit, used: used(org) }) };
  const meter = createAiUsage({ db, entitlements, rules: { starter: { ai: 100 }, operations: { ai: 1500 }, scale: { ai: 6000 } } });
  return { db, meter, used };
}

test('organisation calls are reserved, committed and counted once in the existing monthly allowance', () => {
  const { db, meter, used } = fixture();
  const h = meter.reserve({ organisation_id: 'org-a', user_id: 'u1', actor: 'automation', source: 'automation:x' });
  assert.equal(used('org-a'), 1);
  meter.commit(h, { provider: 'compatible', model: 'm' });
  assert.equal(db.prepare(`SELECT status FROM ai_usage_ledger WHERE id=?`).get(h.id).status, 'committed');
  assert.equal(used('org-b'), 0, 'another business is never charged');
});

test('a failed provider call releases the reservation and refunds the allowance', () => {
  const { db, meter, used } = fixture();
  const h = meter.reserve({ organisation_id: 'org-a' });
  meter.release(h, new Error('provider down'));
  assert.equal(used('org-a'), 0);
  assert.equal(db.prepare(`SELECT status,counted FROM ai_usage_ledger WHERE id=?`).get(h.id).status, 'released');
});

test('the plan allowance is enforced before the provider is called, and essential data is untouched', () => {
  const { meter, used } = fixture({ limit: 2 });
  meter.reserve({ organisation_id: 'org-a' }); meter.reserve({ organisation_id: 'org-a' });
  assert.throws(() => meter.reserve({ organisation_id: 'org-a' }), (e) => e.code === 'ai_usage_limit');
  assert.equal(used('org-a'), 2);
});

test('idempotency keys charge a retried job once; a released attempt may be retried', () => {
  const { meter, used } = fixture();
  const a = meter.reserve({ organisation_id: 'org-a' }, { idempotencyKey: 'job-1' });
  const b = meter.reserve({ organisation_id: 'org-a' }, { idempotencyKey: 'job-1' });
  assert.equal(b.duplicate, true); assert.equal(used('org-a'), 1);
  meter.release(a, 'fail');
  const c = meter.reserve({ organisation_id: 'org-a' }, { idempotencyKey: 'job-1' });
  assert.equal(c.duplicate, false); assert.equal(used('org-a'), 1);
});

test('a request a route already counted is linked, not counted again; a refusal gives the count back', () => {
  const { db, meter, used } = fixture({ limit: 10 });
  db.prepare(`INSERT INTO usage_events VALUES ('ev1','org-a','ai',?)`).run(new Date().toISOString());
  meter.reserve({ organisation_id: 'org-a', counted_event_id: 'ev1' });
  meter.reserve({ organisation_id: 'org-a', counted_event_id: 'ev1' });
  assert.equal(used('org-a'), 1);
  assert.equal(db.prepare(`SELECT SUM(counted) n FROM ai_usage_ledger`).get().n, 1, 'weekly accounting counts the request once');
  meter.setMemberCap('org-a', 'u1', { weekly_units: 0 }, 'owner');
  db.prepare(`INSERT INTO usage_events VALUES ('ev2','org-a','ai',?)`).run(new Date().toISOString());
  assert.throws(() => meter.reserve({ organisation_id: 'org-a', user_id: 'u1', counted_event_id: 'ev2' }), (e) => e.code === 'ai_usage_limit');
  assert.equal(used('org-a'), 1, 'the refused request was refunded');
});

test('proposed weekly budgets are recorded but not enforced until the Founder activates them', () => {
  const { db, meter } = fixture({ limit: 1000 });
  const row = db.prepare(`SELECT weekly_units,status FROM ai_usage_budgets WHERE scope='plan' AND scope_id='starter'`).get();
  assert.deepEqual(row, { weekly_units: 20, status: 'proposed' }, 'one fifth of the monthly 100, proposed only');
  for (let i = 0; i < 25; i++) meter.reserve({ organisation_id: 'org-a' });
  assert.deepEqual(meter.setPlatformBudget({ scope: 'plan', scope_id: 'starter', weekly_units: 30, status: 'active' }, { id: 'staff-1', role: 'billing' }).status, 403);
  assert.equal(meter.setPlatformBudget({ scope: 'plan', scope_id: 'starter', weekly_units: 30, status: 'active' }, { id: 'founder-1', role: 'founder' }).ok, true);
  for (let i = 0; i < 5; i++) meter.reserve({ organisation_id: 'org-a' });
  assert.throws(() => meter.reserve({ organisation_id: 'org-a' }), (e) => e.code === 'ai_usage_limit' && e.detail.period === 'week');
});

test('member caps set by the business apply to that person only', () => {
  const { meter } = fixture({ limit: 1000 });
  assert.equal(meter.setMemberCap('org-a', 'u1', { weekly_units: 1 }, 'owner').ok, true);
  assert.equal(meter.setMemberCap('org-a', 'nobody', { weekly_units: 1 }, 'owner').status, 404);
  meter.reserve({ organisation_id: 'org-a', user_id: 'u1' });
  assert.throws(() => meter.reserve({ organisation_id: 'org-a', user_id: 'u1' }), (e) => e.code === 'ai_usage_limit');
  meter.reserve({ organisation_id: 'org-a', user_id: 'u2' });
});

test('subscriber-owned provider costs are recorded separately and never use OPRUN allowance', () => {
  const { db, meter, used } = fixture({ limit: 0 });
  const h = meter.reserve({ organisation_id: 'org-a' }, { operation: 'video', funding: 'subscriber' });
  meter.commit(h, {});
  assert.equal(used('org-a'), 0);
  assert.equal(db.prepare(`SELECT funding,counted FROM ai_usage_ledger WHERE id=?`).get(h.id).funding, 'subscriber');
});

test('OPRUN platform and staff usage is metered against OPRUN budgets, never a business', () => {
  const { db, meter, used } = fixture();
  meter.reserve({ organisation_id: null, subject_organisation_id: 'org-a', actor: 'platform', source: 'followups' });
  assert.equal(used('org-a'), 0);
  meter.setPlatformBudget({ scope: 'platform_staff', scope_id: 'staff-9', monthly_units: 1, status: 'active' }, { id: 'founder-1', role: 'founder' });
  meter.reserve({ platform_user_id: 'staff-9', organisation_id: null });
  assert.throws(() => meter.reserve({ platform_user_id: 'staff-9', organisation_id: null }), (e) => e.code === 'ai_usage_limit');
  assert.equal(db.prepare(`SELECT COUNT(*) n FROM ai_usage_ledger WHERE organisation_id IS NULL`).get().n, 2);
});

test('stale reservations are reconciled and refunded', () => {
  const { db, meter, used } = fixture();
  const h = meter.reserve({ organisation_id: 'org-a' });
  db.prepare(`UPDATE ai_usage_ledger SET created_at=? WHERE id=?`).run(new Date(Date.now() - 7200000).toISOString(), h.id);
  assert.equal(meter.reconcile(), 1);
  assert.equal(used('org-a'), 0);
});

test('request context flows through async work and background callers can set their own', async () => {
  const seen = await withAiUsage({ organisation_id: 'org-z', actor: 'scheduled_job' }, async () => { await new Promise((r) => setTimeout(r, 5)); markAiRequestCounted('ev-x'); return aiUsageContext.getStore(); });
  assert.equal(seen.organisation_id, 'org-z'); assert.equal(seen.counted_event_id, 'ev-x');
  const p = periodKeys(new Date('2026-12-09T10:00:00Z'));
  assert.deepEqual([p.week, p.month], ['2026-12-07', '2026-12']);
});

test('commercial configuration: approved names, annual discount, R2 proposal inactive, margin never claimed on estimates', () => {
  assert.equal(planName('operations', 'Operations'), 'Professional');
  assert.equal(planName('scale', 'Scale'), 'Premium');
  assert.equal(planName('operations', 'Custom name'), 'Custom name', 'a hand-set name is kept');
  const r2 = priceSheet('proposed_r2');
  assert.deepEqual(r2.map((p) => p.annual_inc_gst_cents), [77088, 91872, 266112], 'A$770.88, A$918.72, A$2,661.12');
  assert.equal(annualIncGst(4900), 51744);
  assert.equal(PROPOSED_R2.status, 'pending_founder_approval');
  assert.equal(ANNUAL_BILLING_ENABLED, false);
  assert.equal(REFERRAL_MODEL.payouts_enabled, false); assert.equal(REFERRAL_MODEL.rewards_enabled, false);
  const m = marginCheck(4900, [{ name: 'card fees', cents: cardFeeCents(5390), verified: false }, { name: 'AI', cents: 200, verified: false }]);
  assert.equal(m.cost_ceiling_cents, 490); assert.equal(m.verified, false); assert.match(m.statement, /Not verified/);
});

test('end to end (CENTRAL-275 F03): an OPRUN-funded request with no approved rate is refused before dispatch and nothing is counted', async () => {
  let providerCalls = 0;
  const mock = http.createServer((req, res) => { providerCalls++; res.writeHead(200, { 'content-type': 'application/json' }); res.end('{}'); });
  await new Promise((r) => mock.listen(0, '127.0.0.1', r));
  const s = await startServer({ AI_PROVIDER_BASE_URL: `http://127.0.0.1:${mock.address().port}/v1`, AI_PROVIDER_API_KEY: 'test-key-123456', AI_PROVIDER_MODEL: 'test-model' });
  try {
    const owner = await seedOwner(s);
    const first = await s.call('POST', '/api/saas/ai/threads', { cookie: owner.cookie, body: { title: 'Plan', message: 'Plan tomorrow.' } });
    assert.ok(first.status < 500, JSON.stringify(first.json).slice(0, 200));
    assert.equal(providerCalls, 0, 'no provider call is made without an approved OPRUN rate');
    let u = (await s.call('GET', '/api/saas/ai-usage', { cookie: owner.cookie })).json; u = u.data || u;
    assert.equal(u.month.used, 0, 'the refused request did not use the allowance');
    const denied = await s.call('GET', '/api/operator/ai-usage', { cookie: owner.cookie });
    assert.equal(denied.status, 401, 'subscriber accounts never reach OPRUN CENTRAL cost oversight');
    const central = await s.call('GET', '/api/operator/ai-usage', { headers: { 'x-admin-key': s.adminKey } });
    assert.equal(central.status, 200);
    assert.equal(central.json.commercial.proposed_r2.status, 'pending_founder_approval');
    assert.deepEqual(central.json.rates, [], 'no commercial rate was created or activated');
  } finally { await s.stop(); mock.close(); }
});

// CENTRAL-316: email, SMS and combined provider ceilings, the recovery reserve, the margin rule and token settlement.
const c316 = () => {
  const fx = fixture({ limit: 1000 }), f = { id: 'founder-1', role: 'founder' };
  const rate = (body) => { const q = fx.meter.setRate({ source: 'synthetic test rate', ...body }, f); assert.ok(q.ok, q.error); assert.ok(fx.meter.setRate({ status: 'active', proposal_id: q.proposal_id || q.id }, f).ok); };
  rate({ operation: 'email', provider: 'resend', microcents_per_unit: 10e6 }); rate({ operation: 'sms', provider: 'telnyx-verify', microcents_per_unit: 10e6 });
  return { ...fx, f, rate, cap: (b) => fx.meter.setPlatformBudget({ status: 'active', ...b }, f), send: (ctx, operation = 'email') => fx.meter.reserve(ctx, { operation, provider: operation === 'email' ? 'resend' : 'telnyx-verify' }) };
};
const limited = (e) => e.code === 'ai_usage_limit' && e.detail.cost === true;

test('CENTRAL-316: email, SMS and combined ceilings stop spending before dispatch, per business', () => {
  const { cap, send, meter, db } = c316(), a = { organisation_id: 'org-a' };
  assert.ok(cap({ scope: 'plan', scope_id: 'starter', operation: 'email', monthly_cost_ceiling_cents: 20 }).ok);
  send(a); const h = send(a); assert.throws(() => send(a), limited);
  send(a, 'sms'); // another service is not affected
  meter.release(h); send(a); assert.throws(() => send(a), limited);
  assert.ok(cap({ scope: 'plan', scope_id: 'starter', operation: 'all', monthly_cost_ceiling_cents: 40 }).ok);
  send(a, 'sms'); assert.throws(() => send(a, 'sms'), (e) => limited(e) && e.detail.operation === 'all');
  assert.throws(() => meter.reserve(a, { operation: 'whatsapp', provider: 'whatsapp' }), (e) => e.detail.rate_required, 'a cost that is not priced is refused');
  send({}); // OPRUN's own sends never use a business ceiling
  assert.equal(db.prepare(`SELECT COUNT(*) n FROM ai_usage_budgets WHERE operation='text' AND status='active'`).get().n, 0);
});

test('CENTRAL-316: subscriber-funded sends never use OPRUN ceilings', () => {
  const { cap, meter } = c316();
  cap({ scope: 'organisation', scope_id: 'org-a', operation: 'all', monthly_cost_ceiling_cents: 0 });
  cap({ scope: 'organisation', scope_id: 'org-a', operation: 'email', monthly_cost_ceiling_cents: 0 });
  assert.ok(meter.reserve({ organisation_id: 'org-a' }, { operation: 'email', provider: 'gmail', funding: 'subscriber' }).id);
});

test('CENTRAL-316: platform ceilings keep back registration and recovery', () => {
  for (const operation of ['sms', 'all']) {
    const { cap, send } = c316(), at = (u) => ({ req: { path: u, originalUrl: u + '?x=1' } });
    cap({ scope: 'platform', scope_id: 'oprun', operation, monthly_cost_ceiling_cents: 100 });
    for (let i = 0; i < 8; i++) send({}, 'sms');
    assert.throws(() => send({}, 'sms'), limited); assert.throws(() => send(at('/x/api/saas/recovery/start'), 'sms'), limited);
    send(at('/api/saas/registration/start'), 'sms'); assert.throws(() => send(at('/api/saas/registration/resend'), 'sms'), limited);
    send(at('/api/saas/recovery/start'), 'sms'); assert.throws(() => send(at('/api/saas/recovery/start'), 'sms'), limited);
  }
});

test('CENTRAL-316: only valid, Founder-activated ceilings within 10% of the plan price are accepted', () => {
  const { cap, meter, db } = c316();
  db.exec(`CREATE TABLE IF NOT EXISTS subscription_plans(id TEXT PRIMARY KEY,monthly_fee_cents INTEGER)`);
  db.prepare(`INSERT OR REPLACE INTO subscription_plans(id,monthly_fee_cents) VALUES ('starter',4900)`).run();
  assert.equal(cap({ scope: 'plan', scope_id: 'starter', operation: 'all', monthly_cost_ceiling_cents: 491 }).status, 400);
  assert.equal(cap({ scope: 'plan', scope_id: 'starter', operation: 'all', monthly_cost_ceiling_cents: 490 }).ok, true);
  assert.equal(cap({ scope: 'plan', scope_id: 'starter', operation: 'voice', monthly_cost_ceiling_cents: 1 }).status, 400);
  assert.equal(cap({ scope: 'plan', scope_id: 'starter', operation: 'all', monthly_units: 1 }).status, 400);
  assert.equal(cap({ scope: 'platform', scope_id: 'other', operation: 'sms', monthly_cost_ceiling_cents: 1 }).status, 400);
  assert.equal(meter.setPlatformBudget({ scope: 'plan', scope_id: 'starter', operation: 'sms', monthly_cost_ceiling_cents: 1, status: 'active' }, { id: 's', role: 'billing' }).status, 403);
});

test('CENTRAL-316: a text call reserves the worst case and settles at reported tokens, or stays at the worst case', () => {
  const { rate, meter, db } = c316();
  rate({ operation: 'text', provider: 'api.openai.com', microcents_per_unit: 2997000, max_input_tokens: 48000, max_output_tokens: 3500, input_microcents_per_million: 46250000, output_microcents_per_million: 222000000 });
  const go = (t) => { const h = meter.reserve({ organisation_id: 'org-a' }, { provider: 'api.openai.com', attempt: true }), q = () => db.prepare('SELECT cost_estimate_microcents c FROM ai_usage_ledger WHERE id=?').get(h.id).c; assert.equal(q(), 2997000); meter.commit(h, t); return q(); };
  assert.equal(go({ inputTokens: 4000, outputTokens: 800 }), 362600);
  for (const t of [{}, { inputTokens: 4000 }, { inputTokens: 4000, outputTokens: 0 }, { inputTokens: -1, outputTokens: 5 }]) assert.equal(go(t), 2997000);
});

test('CENTRAL-318: only the Founder can switch off an active ceiling, and a rate changed mid-call keeps the worst case', () => {
  const { cap, meter, rate, db } = c316();
  cap({ scope: 'platform', scope_id: 'oprun', operation: 'sms', monthly_cost_ceiling_cents: 5 });
  for (const status of ['proposed', 'disabled']) assert.equal(meter.setPlatformBudget({ scope: 'platform', scope_id: 'oprun', operation: 'sms', status }, { id: 's', role: 'billing' }).status, 403);
  assert.equal(db.prepare(`SELECT status FROM ai_usage_budgets WHERE operation='sms'`).get().status, 'active');
  const body = { operation: 'text', provider: 'api.openai.com', microcents_per_unit: 2997000, max_input_tokens: 48000, max_output_tokens: 3500, input_microcents_per_million: 46250000, output_microcents_per_million: 222000000 };
  rate(body); const h = meter.reserve({ organisation_id: 'org-a' }, { provider: 'api.openai.com', attempt: true });
  db.prepare(`UPDATE ai_usage_ledger SET created_at='2026-01-01T00:00:00.000Z' WHERE id=?`).run(h.id);
  rate({ ...body, input_microcents_per_million: 1, output_microcents_per_million: 1 });
  meter.commit(h, { inputTokens: 4000, outputTokens: 800 });
  assert.equal(db.prepare('SELECT cost_estimate_microcents c FROM ai_usage_ledger WHERE id=?').get(h.id).c, 2997000);
});

test('AUD-10: platform cost reporting separates unknown, zero, partial and released costs', () => {
  const { db, meter } = fixture({ limit: 1000 });

  try {
    const add = (org, user, cost, funding = 'oprun', released = false) => {
      const h = meter.reserve(
        { organisation_id: org, user_id: user },
        { operation: 'text', funding }
      );

      if (released) meter.release(h, 'Synthetic failure');
      else meter.commit(h, {});

      db.prepare(`
        UPDATE ai_usage_ledger
        SET cost_estimate_microcents=?, rate_basis=?
        WHERE id=?
      `).run(
        cost,
        funding === 'subscriber' ? 'subscriber' :
        cost === null ? 'unrated' :
        cost === 0 ? 'zero_policy' : 'approved',
        h.id
      );
    };

    add('org-a', 'u1', 250000000);
    add('org-a', 'u1', null);
    add('org-a', 'u1', 900000000, 'oprun', true);
    add('org-a', 'u1', 800000000, 'subscriber');
    add('org-a', 'u2', 0);
    add('org-b', null, null);

    const r = meter.platformSummary();

    const a = r.by_organisation.find(x => x.organisation_id === 'org-a');
    const b = r.by_organisation.find(x => x.organisation_id === 'org-b');

    assert.equal(a.cost_microcents, 250000000);
    assert.equal(a.priced_calls, 2);
    assert.equal(a.unknown_cost_calls, 1);

    assert.equal(b.cost_microcents, null);
    assert.equal(b.priced_calls, 0);
    assert.equal(b.unknown_cost_calls, 1);

    const u1 = r.by_member.find(x => x.user_id === 'u1');
    const u2 = r.by_member.find(x => x.user_id === 'u2');

    assert.equal(u1.cost_microcents, 250000000);
    assert.equal(u1.unknown_cost_calls, 1);
    assert.equal(u2.cost_microcents, 0);
    assert.equal(u2.unknown_cost_calls, 0);

    const op = r.by_operation.find(
      x => x.operation === 'text' && x.funding === 'oprun'
    );
    const sub = r.by_operation.find(
      x => x.operation === 'text' && x.funding === 'subscriber'
    );

    assert.equal(op.cost_microcents, 250000000);
    assert.equal(op.priced_calls, 2);
    assert.equal(op.unknown_cost_calls, 2);
    assert.equal(op.failed, 1);

    assert.equal(sub.cost_microcents, null);
    assert.equal(sub.priced_calls, 0);
    assert.equal(r.unrated_calls, 2);
    assert.equal(r.margin.status, 'unverified');

  } finally {
    db.close();
  }
});
