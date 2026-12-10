// CENTRAL-271/273: the outbound provider boundary. Synthetic recipients, test workspaces bound by the scheduler,
// fail-closed classification and accounting, exact-provider pricing with no wildcard or zero fallback, proposed rates
// kept apart from active ones, and one reservation per billable AI attempt (repair included) with no duplicate dispatch.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import Database from 'better-sqlite3';
import { createAiUsage, setAiMeter, getAiMeter, withAiUsage, withMeteredDispatch, bindWorkspace, aiUsageContext } from '../src/ai-usage.js';
import { installMessagingMeter, recipientsOf, classifyMessagingRequest } from '../src/messaging-meter.js';
import { installTestModeGuards, isSyntheticEmail, isSyntheticPhone } from '../src/test-mode.js';
import { createJobQueue } from '../src/job-queue.js';

const db = new Database(':memory:');
db.exec(`CREATE TABLE organisations(id TEXT PRIMARY KEY,name TEXT,display_name TEXT); CREATE TABLE usage_events(id TEXT PRIMARY KEY,organisation_id TEXT,kind TEXT,created_at TEXT);
  CREATE TABLE users(id TEXT PRIMARY KEY,full_name TEXT,email TEXT); CREATE TABLE memberships(organisation_id TEXT,user_id TEXT);`);
db.prepare(`INSERT INTO organisations VALUES ('org-1','Real Co',NULL),('org-2','Second Co',NULL),('org-3','Third Co',NULL),('test_1','[TEST] Demo',NULL)`).run();
installTestModeGuards(db);
db.prepare(`INSERT INTO organisation_test_mode(organisation_id,created_by,purpose,created_at) VALUES ('test_1','founder-1',NULL,?)`).run(new Date().toISOString());
const meter = createAiUsage({ db }); setAiMeter(meter);

// Mock AI provider: the first answer is cut off, so ensure_complete makes a repair call.
const aiCalls = [];
const ai = http.createServer((req, res) => { let b = ''; req.on('data', (c) => { b += c; }); req.on('end', () => { aiCalls.push(req.url); res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ choices: [{ message: { content: aiCalls.length % 2 ? 'An answer that was cut off and' : 'A complete answer.' } }] })); }); });
await new Promise((ok) => ai.listen(0, '127.0.0.1', ok));
const realFetch = globalThis.fetch;
const calls = [];
globalThis.fetch = async (url, init) => { const u = String(url?.url || url); if (u.startsWith('http://127.0.0.1:')) return realFetch(url, init); calls.push(u); return new Response('{}', { status: 200 }); };
Object.assign(process.env, { SUPERPRO_SKIP_DOTENV: '1', FREE_AI_MODE: '0', AI_PROVIDER_BASE_URL: `http://127.0.0.1:${ai.address().port}/v1`, AI_PROVIDER_API_KEY: 'sk-platform-test-key', AI_PROVIDER_MODEL: 'test-model', GEMINI_API_KEY: '', GOOGLE_AI_API_KEY: '', OPENAI_API_KEY: '', AI_CHECKER_API_KEY: '', AI_CHECKER_PROVIDER_BASE_URL: '' });
const { generateAiText } = await import('../src/ai-provider-shim.js');
installMessagingMeter({ env: { RESEND_API_KEY: 're_platform_key', WHATSAPP_ACCESS_TOKEN: 'wa_platform_token', AI_TTS_API_KEY: 'tts_platform_key', TELNYX_API_KEY: 'KEY_platform' }, db });
test.after(() => ai.close());
const ledger = (where = '1=1') => db.prepare(`SELECT operation,funding,status,provider,rate_basis,cost_estimate_microcents est,units FROM ai_usage_ledger WHERE ${where} ORDER BY created_at,rowid`).all();
const post = (url, headers, body) => fetch(url, { method: 'POST', headers, body: body ? JSON.stringify(body) : undefined });
const founder = { id: 'founder-1', role: 'founder' }, editor = { id: 'staff-1', role: 'finance' };

test('synthetic recipients are recognised and parsed from provider requests', () => {
  for (const e of ['a@example.com', 'b@EXAMPLE.org', 'c@shop.test', 'd@x.invalid', 'owner-1@oprun-test.invalid']) assert.ok(isSyntheticEmail(e), e);
  for (const e of ['faizan@gmail.com', 'x@example.co', 'y@test.com']) assert.ok(!isSyntheticEmail(e), e);
  assert.ok(isSyntheticPhone('+1 (202) 555-0142')); assert.ok(!isSyntheticPhone('+61 412 555 014')); assert.ok(!isSyntheticPhone('+12025550200'));
  const resend = classifyMessagingRequest('https://api.resend.com/emails', 'POST');
  assert.deepEqual(recipientsOf(resend, JSON.stringify({ to: ['A <a@example.com>'], cc: 'b@x.test' })), ['a@example.com', 'b@x.test']);
  const gmail = classifyMessagingRequest('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', 'POST');
  const raw = Buffer.from('To: a@example.com, real@gmail.com\r\nSubject: hi\r\n\r\nbody').toString('base64url');
  assert.deepEqual(recipientsOf(gmail, JSON.stringify({ raw })), ['a@example.com', 'real@gmail.com']);
});

test('OPRUN-keyed calls are accounted once against the exact provider, unrated rather than priced at zero', async () => {
  await withAiUsage({ organisation_id: 'org-1', actor: 'scheduled_job', source: 'job:test' }, async () => {
    await post('https://graph.facebook.com/v19.0/12345/messages', { authorization: 'Bearer wa_platform_token' }, { to: '+61412000111' });
    await post('https://api.telnyx.com/v2/calls', { authorization: 'Bearer KEY_subscriber_own' }, { to: '+61412000111' });
    await post('https://api.elevenlabs.io/v1/text-to-speech/abc', { 'xi-api-key': 'tts_platform_key' });
    // An adapter that reserves its own call is not counted a second time by the catch-all.
    await withMeteredDispatch(() => post('https://api.elevenlabs.io/v1/text-to-speech/abc', { 'xi-api-key': 'tts_platform_key' }));
    await post('https://api.stripe.com/v1/checkout/sessions', { authorization: 'Bearer tts_platform_key' });
    const sim = await post('https://api.resend.com/emails', { authorization: 'Bearer re_platform_key' }, { to: ['someone@example.com'] });
    assert.equal(sim.headers.get('x-oprun-simulated'), '1'); assert.equal((await sim.json()).simulated, true);
  });
  const rows = ledger();
  assert.deepEqual(rows.map((r) => [r.operation, r.funding, r.status, r.rate_basis]), [['whatsapp', 'oprun', 'committed', 'unrated'], ['call', 'subscriber', 'committed', 'subscriber'], ['unclassified', 'oprun', 'committed', 'unrated']]);
  assert.equal(rows[2].provider, 'api.elevenlabs.io');
  assert.ok(rows.every((r) => r.est === null), 'no silent zero estimate without an approved rate');
  assert.equal(calls.filter((u) => u.includes('resend')).length, 0, 'the synthetic send was answered locally');
  assert.equal(calls.length, 5);
});

test('a test workspace cannot reach real people or any provider', async () => {
  const before = calls.length;
  await withAiUsage({ organisation_id: 'test_1', actor: 'member', source: 'test' }, async () => {
    assert.equal((await post('https://api.resend.com/emails', { authorization: 'Bearer re_platform_key' }, { to: ['real@gmail.com'] })).status, 403);
    assert.equal((await post('https://api.resend.com/emails', { authorization: 'Bearer re_platform_key' }, { to: ['a@example.com', 'real@gmail.com'] })).status, 403);
    assert.equal((await fetch('https://api.openai.com/v1/images/generations', { method: 'POST' })).status, 403);
    assert.equal((await fetch('https://hooks.example.net/anything')).status, 403);
    assert.equal((await post('https://api.resend.com/emails', {}, { to: 'demo@example.com' })).status, 200);
  });
  assert.equal(calls.length, before, 'nothing left the server');
  assert.throws(() => meter.reserve({ organisation_id: 'test_1' }, { operation: 'text' }), /Test workspace/);
});

test('scheduler work runs bound to its own workspace; contextless tenant work and mismatched payloads are refused', async () => {
  const q = createJobQueue({ db, log: { warn() {}, error() {}, info() {} }, platformJobs: ['audit.verify_chain'] });
  const seen = [];
  const send = async (payload) => {
    const s = aiUsageContext.getStore();
    seen.push([payload.tag, s.organisation_id, s.workspace_class]);
    const r = await post('https://api.resend.com/emails', { authorization: 'Bearer re_platform_key' }, { to: [payload.to] });
    return r.status;
  };
  for (const t of ['campaign.send', 'tenant.reminder', 'audit.verify_chain']) q.register(t, send, { maxAttempts: 1 });
  const before = calls.length;
  const run = async (type, payload, opts) => { const { job } = q.enqueue(type, payload, opts); let r; while ((r = await q.runOnce())) if (r.id === job.id) return r; return null; };
  // The job row carries no workspace context in memory: the queue binds it from the row itself.
  let r = await run('campaign.send', { tag: 'test-real', to: 'real@gmail.com' }, { organisationId: 'test_1' });
  assert.equal(r.status, 'succeeded'); assert.deepEqual(seen.at(-1), ['test-real', 'test_1', 'test']);
  assert.equal(JSON.parse(db.prepare('SELECT result_json FROM background_jobs WHERE id=?').get(r.id).result_json), 403, 'a synthetic workspace cannot reach a real recipient');
  r = await run('campaign.send', { tag: 'test-synthetic', to: 'demo@example.com' }, { organisationId: 'test_1' });
  assert.equal(JSON.parse(db.prepare('SELECT result_json FROM background_jobs WHERE id=?').get(r.id).result_json), 200);
  r = await run('tenant.reminder', { tag: 'no-workspace', to: 'real@gmail.com' }, {});
  assert.equal(r.status, 'dead'); assert.match(r.error, /without a workspace/);
  r = await run('tenant.reminder', { tag: 'mismatch', to: 'real@gmail.com', organisation_id: 'test_1' }, { organisationId: 'org-1' });
  assert.equal(r.status, 'dead'); assert.match(r.error, /different workspace/);
  r = await run('audit.verify_chain', { tag: 'platform', to: 'ops@example.com' }, {});
  assert.equal(r.status, 'succeeded'); assert.deepEqual(seen.at(-1), ['platform', null, 'platform']);
  r = await run('tenant.reminder', { tag: 'real', to: 'customer@gmail.com' }, { organisationId: 'org-1' });
  assert.equal(r.status, 'succeeded'); assert.deepEqual(seen.at(-1), ['real', 'org-1', 'real'], 'legitimate production jobs still run');
  assert.ok(!seen.some((s) => s[0] === 'no-workspace' || s[0] === 'mismatch'), 'refused jobs never reached their handler');
  assert.equal(calls.length, before + 1, 'only the genuine workspace job reached the provider');
});

test('workspace classification is fail-closed', async () => {
  const broken = { prepare() { throw new Error('disk I/O error'); }, exec() { throw new Error('disk I/O error'); } };
  assert.throws(() => bindWorkspace(broken, 'org-1', {}, () => 1), (e) => e.code === 'workspace_classification');
  assert.throws(() => bindWorkspace(db, 'org-1', {}, () => bindWorkspace(db, 'test_1', {}, () => 1)), /different workspace/);
  assert.throws(() => withAiUsage({ req: { saas: { organisation_id: 'org-1' } } }, () => bindWorkspace(db, 'test_1', {}, () => 1)), /different workspace/);
  assert.equal(bindWorkspace(db, 'org-1', {}, () => bindWorkspace(db, 'org-1', {}, () => aiUsageContext.getStore().workspace_class)), 'real');
  const before = calls.length;
  db.exec('ALTER TABLE organisation_test_mode RENAME TO organisation_test_mode_hidden');
  try {
    const r = await withAiUsage({ organisation_id: 'org-3' }, () => post('https://api.resend.com/emails', { authorization: 'Bearer re_platform_key' }, { to: ['real@gmail.com'] }));
    assert.equal(r.status, 503);
    assert.throws(() => meter.reserve({ organisation_id: 'org-3' }, { operation: 'text' }), /classification is unavailable/);
  } finally { db.exec('ALTER TABLE organisation_test_mode_hidden RENAME TO organisation_test_mode'); }
  assert.equal(calls.length, before);
});

test('OPRUN-funded spending that cannot be recorded is refused; subscriber spending is not blocked', async () => {
  const real = getAiMeter();
  try {
    setAiMeter({ reserve() { throw new Error('database locked'); }, commit() {}, release() {} });
    const before = calls.length;
    const w = (key) => withAiUsage({ organisation_id: 'org-1' }, () => post('https://graph.facebook.com/v19.0/1/messages', { authorization: `Bearer ${key}` }, { to: '+61412000111' }));
    assert.equal((await w('wa_platform_token')).status, 503);
    assert.equal((await w('subscriber_token')).status, 200);
    setAiMeter(null); // the meter was installed and is now missing
    assert.equal((await w('wa_platform_token')).status, 503);
    assert.equal((await w('subscriber_token')).status, 200);
    const aiBefore = aiCalls.length;
    await assert.rejects(() => withAiUsage({ organisation_id: 'org-1' }, () => generateAiText({ messages: [{ role: 'user', content: 'hi' }] })), (e) => e.code === 'ai_meter_unavailable');
    assert.equal(aiCalls.length, aiBefore, 'no AI provider call without the meter');
    assert.equal(calls.length, before + 2);
  } finally { setAiMeter(real); }
});

test('rates: proposals are separate from active rates, exact provider only, zero needs a policy, Founder activates', () => {
  const P = 'api.rated.ai', TOK = { max_input_tokens: 48000, max_output_tokens: 3500, input_microcents_per_million: 1000000, output_microcents_per_million: 2000000 };
  assert.equal(meter.setRate({ operation: 'text', provider: '*', microcents_per_unit: 1, source: 'x' }, editor).status, 400, 'no wildcard');
  assert.equal(meter.setRate({ operation: 'text', microcents_per_unit: 1, source: 'x' }, editor).status, 400, 'the provider is required');
  assert.equal(meter.setRate({ operation: 'text', provider: P, microcents_per_unit: 600000 }, editor).status, 400, 'evidence is required');
  const p1 = meter.setRate({ operation: 'text', provider: P, microcents_per_unit: 600000, source: 'COM-COST-01 draft', ...TOK }, editor);
  assert.ok(p1.ok && p1.proposal_id);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM ai_usage_rates').get().n, 0, 'a proposal prices nothing');
  assert.equal(meter.setRate({ status: 'active', proposal_id: p1.proposal_id }, editor).status, 403, 'a billing editor cannot activate');
  assert.equal(meter.setRate({ status: 'active', proposal_id: p1.proposal_id }, { id: 'founder', role: 'founder' }).status, 403, 'the shared key cannot activate');
  assert.equal(meter.setRate({ status: 'active', proposal_id: 'missing' }, founder).status, 404);
  assert.ok(meter.setRate({ status: 'active', proposal_id: p1.proposal_id }, founder).ok);
  assert.equal(meter.setRate({ operation: 'text', provider: P, microcents_per_unit: 1, source: 'cheaper', ...TOK }, editor).status, 400, 'a per-call maximum below the worst case is refused');
  const p2 = meter.setRate({ operation: 'text', provider: P, microcents_per_unit: 55000, source: 'cheaper', ...TOK }, editor);
  assert.ok(p2.ok);
  assert.equal(db.prepare(`SELECT microcents_per_unit r FROM ai_usage_rates WHERE provider=?`).get(P).r, 600000, 'an editor proposal never overwrites the active rate');
  const z = meter.setRate({ operation: 'text', provider: 'api.free.ai', microcents_per_unit: 0, source: 'free tier', ...TOK, input_microcents_per_million: 0, output_microcents_per_million: 0 }, editor);
  assert.equal(meter.setRate({ status: 'active', proposal_id: z.proposal_id, zero_cost_policy: true }, founder).status, 400, 'a zero rate needs a policy in the proposal');
  const z2 = meter.setRate({ operation: 'text', provider: 'api.free.ai', microcents_per_unit: 0, zero_cost_policy: true, source: 'free tier policy', ...TOK, input_microcents_per_million: 0, output_microcents_per_million: 0 }, editor);
  assert.equal(meter.setRate({ status: 'active', proposal_id: z2.proposal_id }, founder).status, 400, 'and the Founder must confirm it');
  assert.ok(meter.setRate({ status: 'active', proposal_id: z2.proposal_id, zero_cost_policy: true }, founder).ok);

  const h = (provider, org = 'org-2') => meter.reserve({ organisation_id: org }, { operation: 'text', provider });
  const basis = (hd) => db.prepare('SELECT rate_basis b,cost_estimate_microcents e FROM ai_usage_ledger WHERE id=?').get(hd.id);
  const a = h(P), b = h('api.free.ai'), c = h('api.other.ai');
  assert.deepEqual(basis(a), { b: 'approved', e: 600000 }); assert.deepEqual(basis(b), { b: 'zero_policy', e: 0 }); assert.deepEqual(basis(c), { b: 'unrated', e: null }, 'no cross-provider pricing');
  for (const x of [a, b, c]) meter.release(x, 'test');

  assert.ok(meter.setPlatformBudget({ scope: 'organisation', scope_id: 'org-3', monthly_cost_ceiling_cents: 1, status: 'active' }, founder).ok);
  assert.throws(() => h('api.other.ai', 'org-3'), /no approved rate/, 'a cost ceiling refuses an unrated provider');
  meter.commit(h(P, 'org-3'));
  assert.throws(() => h(P, 'org-3'), /cost ceiling/);
  const strict = createAiUsage({ db, requireApprovedRates: true });
  assert.throws(() => strict.reserve({ organisation_id: 'org-2' }, { operation: 'text', provider: 'api.other.ai' }), /No approved rate/);
  assert.ok(strict.reserve({ organisation_id: 'org-2' }, { operation: 'text', provider: P }).id);
  const d1 = meter.reserve({ organisation_id: 'org-2' }, { operation: 'text', provider: P, idempotencyKey: 'k-1' });
  const d2 = meter.reserve({ organisation_id: 'org-2' }, { operation: 'text', provider: P, idempotencyKey: 'k-1' });
  assert.equal(d2.duplicate, true); assert.equal(d2.id, d1.id);
  const s = meter.platformSummary();
  assert.ok(s.rate_proposals.some((r) => r.id === p2.proposal_id)); assert.ok('unrated_calls' in s);
});

test('AI text: one allowance unit, one reservation per billable attempt including repair, no duplicate dispatch', async () => {
  const start = aiCalls.length, tag = `source LIKE 'boundary-ai%'`;
  const usage = { organisation_id: 'org-1', actor: 'member', source: 'boundary-ai', idempotency_key: 'ai-req-1' };
  const r = await generateAiText({ messages: [{ role: 'user', content: 'hello' }], ensure_complete: true, remember_conversation: false, usage });
  assert.equal(r.text, 'A complete answer.');
  assert.equal(aiCalls.length - start, 2, 'first call plus repair');
  const rows = db.prepare(`SELECT units,rate_basis b,status,provider,funding FROM ai_usage_ledger WHERE ${tag} ORDER BY created_at,rowid`).all();
  assert.equal(rows.length, 3);
  assert.deepEqual(rows.filter((x) => x.b === 'allowance').map((x) => [x.units, x.status]), [[1, 'committed']]);
  const attempts = rows.filter((x) => x.b !== 'allowance');
  assert.equal(attempts.length, 2); assert.ok(attempts.every((x) => x.units === 0 && x.status === 'committed' && x.provider === '127.0.0.1' && x.funding === 'oprun'));
  await assert.rejects(() => generateAiText({ messages: [{ role: 'user', content: 'hello' }], remember_conversation: false, usage }), (e) => e.code === 'ai_usage_duplicate' && e.status === 409);
  assert.equal(aiCalls.length - start, 2, 'a duplicate key never dispatches again');
});

test('CENTRAL-275: unknown, missing and mismatched workspace identities are refused', async () => {
  const { classifyWorkspace } = await import('../src/workspace-class.js');
  assert.equal(classifyWorkspace(db, null), 'platform'); assert.equal(classifyWorkspace(db, 'org-1'), 'real'); assert.equal(classifyWorkspace(db, 'test_1'), 'test');
  db.exec(`INSERT INTO organisation_test_mode(organisation_id,created_by,created_at) VALUES ('test_gone','f','x')`);
  assert.equal(classifyWorkspace(db, 'test_gone'), 'test', 'a retained classification outlives the workspace row');
  assert.throws(() => classifyWorkspace(db, 'ghost-org'), (e) => e.code === 'workspace_classification' && /not known/.test(e.message));
  assert.throws(() => bindWorkspace(db, 'ghost-org', {}, () => 1), (e) => e.code === 'workspace_classification');
  assert.throws(() => meter.reserve({ organisation_id: 'ghost-org' }, { operation: 'text' }), /classification is unavailable/);
  const before = calls.length;
  assert.equal((await withAiUsage({ organisation_id: 'ghost-org' }, () => post('https://api.resend.com/emails', { authorization: 'Bearer re_platform_key' }, { to: ['real@gmail.com'] }))).status, 503);
  assert.equal(calls.length, before, 'nothing was sent for an unknown workspace');

  const seen = []; const platformOk = (p) => p.ok === true;
  const q = createJobQueue({ db, log: { warn() {}, error() {}, info() {} }, platformJobs: { 'audit.verify_chain': null, 'automation.execute': platformOk } });
  q.register('automation.execute', (p) => { seen.push(p.tag); return 'ran'; }, { maxAttempts: 1 }); q.register('tenant.other', (p) => { seen.push(p.tag); }, { maxAttempts: 1 });
  const run = async (type, payload, opts) => { const { job } = q.enqueue(type, payload, opts); let r; while ((r = await q.runOnce())) if (r.id === job.id) return r; return null; };
  assert.equal((await run('automation.execute', { tag: 'platform-valid', ok: true }, {})).status, 'succeeded');
  assert.equal((await run('automation.execute', { tag: 'platform-invalid', ok: false }, {})).status, 'dead', 'a null-workspace automation job is refused unless it validates as a platform run');
  assert.equal((await run('automation.execute', { tag: 'ghost', ok: true }, { organisationId: 'ghost-org' })).status, 'dead', 'an unknown workspace is refused');
  assert.equal((await run('automation.execute', { tag: 'mismatch', ok: true, organisation_id: 'org-2' }, { organisationId: 'org-1' })).status, 'dead');
  assert.equal((await run('tenant.other', { tag: 'missing' }, {})).status, 'dead');
  assert.deepEqual(seen, ['platform-valid']);
});

test('CENTRAL-318: the registration SMS path works with its exact rates, and no other Telnyx operation opens', async () => {
  const before = getAiMeter(), strict = createAiUsage({ db, requireApprovedRates: true }), f = { id: 'founder-1', role: 'founder' }, t = 'https://api.telnyx.com/v2/';
  for (const provider of ['telnyx-verify', 'telnyx-verify-check']) { const q = strict.setRate({ operation: 'sms', provider, microcents_per_unit: 5, source: 'synthetic test rate' }, f); assert.ok(strict.setRate({ status: 'active', proposal_id: q.proposal_id || q.id }, f).ok); }
  setAiMeter(strict);
  const go = (u, method, body) => aiUsageContext.run({ req: { path: '/api/saas/registration/start' } }, () => fetch(t + u, { method, headers: { authorization: 'Bearer KEY_platform' }, body: body && JSON.stringify(body) })).then((r) => r.status);
  try {
    assert.equal(await go('verify_profiles/abc-123', 'GET'), 200);
    assert.equal(await go('verifications/sms', 'POST', { phone_number: '+61400111222', verify_profile_id: 'abc' }), 200);
    assert.equal(await go('verifications/by_phone_number/%2B61400111222/actions/verify', 'POST', { code: '12345', verify_profile_id: 'abc' }), 200);
    for (const [u, m] of [['verify_profiles/abc', 'PATCH'], ['verify_profiles/abc', 'DELETE'], ['verify_profiles', 'POST'], ['verify_profiles/../calls', 'GET'], ['verify_profiles/a/b', 'GET'], ['calls/abc/actions/answer', 'POST'], ['phone_numbers', 'GET']]) assert.equal(await go(u, m, m === 'GET' ? undefined : {}), 429, m + ' ' + u);
  } finally { setAiMeter(before); }
});
