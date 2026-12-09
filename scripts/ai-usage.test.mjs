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

test('end to end: a workspace AI request is metered once and refused at a staff cap, with the count refunded', async () => {
  let providerCalls = 0;
  const mock = http.createServer((req, res) => { providerCalls++; let b = ''; req.on('data', (c) => { b += c; }); req.on('end', () => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content: 'Noted. All done.' }, finish_reason: 'stop' }] })); }); });
  await new Promise((r) => mock.listen(0, '127.0.0.1', r));
  const s = await startServer({ AI_PROVIDER_BASE_URL: `http://127.0.0.1:${mock.address().port}/v1`, AI_PROVIDER_API_KEY: 'test-key-123456', AI_PROVIDER_MODEL: 'test-model' });
  try {
    const owner = await seedOwner(s);
    const ask = () => s.call('POST', '/api/saas/ai/threads', { cookie: owner.cookie, body: { title: 'Plan', message: 'Plan tomorrow.' } });
    const first = await ask();
    assert.equal(first.status < 300, true, JSON.stringify(first.json).slice(0, 200));
    let u = (await s.call('GET', '/api/saas/ai-usage', { cookie: owner.cookie })).json;
    u = u.data || u;
    assert.equal(u.month.used, 1, 'counted once');
    assert.equal(u.week.used, 1);
    assert.equal(u.by_member.length, 1);
    const cap = await s.call('PUT', `/api/saas/ai-usage/members/${owner.uid}`, { cookie: owner.cookie, body: { weekly_units: 1 } });
    assert.equal(cap.status, 200);
    const before = providerCalls;
    const second = await ask();
    assert.equal(second.status, 201, 'the instruction is still saved (essential records stay available)');
    assert.equal(providerCalls, before, 'no provider call is made once the cap is reached');
    u = (await s.call('GET', '/api/saas/ai-usage', { cookie: owner.cookie })).json; u = u.data || u;
    assert.equal(u.month.used, 1, 'the refused request did not use the allowance');
    const denied = await s.call('GET', '/api/operator/ai-usage', { cookie: owner.cookie });
    assert.equal(denied.status, 401, 'subscriber accounts never reach OPRUN CENTRAL cost oversight');
    const central = await s.call('GET', '/api/operator/ai-usage', { headers: { 'x-admin-key': s.adminKey } });
    assert.equal(central.status, 200);
    assert.ok(central.json.by_organisation.length >= 1);
    assert.equal(central.json.commercial.proposed_r2.status, 'pending_founder_approval');
  } finally { await s.stop(); mock.close(); }
});
