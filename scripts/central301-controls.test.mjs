// CENTRAL-301: (F01) held-reservation reconciliation is Founder-only; (F02) OPRUN-funded platform speech/voice is fail-closed until a
// verified rate AND an explicit commercial approval exist, with readiness flags to match; (F03) text input is bounded in
// provider-specific billable tokens before dispatch and a text rate must reserve the worst case for those bounds.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import Database from 'better-sqlite3';
import { createAiUsage, setAiMeter, withAiUsage, TEXT_BOUNDS } from '../src/ai-usage.js';
import { startServer } from './test-server.mjs';

const FOUNDER = { id: 'founder-1', role: 'founder', individual_founder: true };
const mkdb = () => { const db = new Database(':memory:'); db.exec(`CREATE TABLE organisations(id TEXT PRIMARY KEY,name TEXT,display_name TEXT); CREATE TABLE usage_events(id TEXT PRIMARY KEY,organisation_id TEXT,kind TEXT,created_at TEXT);
  CREATE TABLE users(id TEXT PRIMARY KEY,full_name TEXT,email TEXT); CREATE TABLE memberships(organisation_id TEXT,user_id TEXT); INSERT INTO organisations VALUES ('org-1','Real Co',NULL);`); return db; };
const TOK = { max_input_tokens: 48000, max_output_tokens: 3500, input_microcents_per_million: 1000000, output_microcents_per_million: 2000000 }; // worst case 55,000

function totp(secret, at = Date.now()) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; let bits = '';
  for (const c of secret) bits += alphabet.indexOf(c).toString(2).padStart(5, '0');
  const key = Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8); counter.writeBigUInt64BE(BigInt(Math.floor(at / 30000)));
  const h = crypto.createHmac('sha1', key).update(counter).digest(), o = h[h.length - 1] & 15;
  return String(((h.readUInt32BE(o) & 0x7fffffff) % 1000000)).padStart(6, '0');
}

test('F01: only an individually signed-in Founder can reconcile; every other actor is refused and the held state is untouched', () => {
  const db = mkdb(), meter = createAiUsage({ db });
  const h = meter.reserve({ organisation_id: 'org-1' }, { operation: 'email', funding: 'subscriber', provider: 'resend', idempotencyKey: 'k-f01' });
  assert.equal(meter.settleFailure(h, 504), 'held');
  const refused = [null, undefined, { id: 'op' }, { id: 'staff-1', role: 'billing', individual_founder: true }, { id: 'staff-2', role: 'admin', individual_founder: true },
    { id: 'founder', role: 'founder', individual_founder: true } /* shared key */, { id: 'founder-1', role: 'founder' } /* no individual proof */, { id: 'founder-1', role: 'founder', individual_founder: false }];
  for (const a of refused) { const r = meter.resolveHeld(h.id, 'not_delivered', a); assert.equal(r.status, 403, JSON.stringify(a)); }
  const row = db.prepare('SELECT status,needs_reconciliation n FROM ai_usage_ledger WHERE id=?').get(h.id);
  assert.deepEqual(row, { status: 'reserved', n: 1 }, 'still held');
  assert.equal(meter.reserve({ organisation_id: 'org-1' }, { operation: 'email', funding: 'subscriber', provider: 'resend', idempotencyKey: 'k-f01' }).duplicate, true, 'duplicate-dispatch protection intact');
  assert.equal(meter.resolveHeld(h.id, 'maybe', FOUNDER).status, 400);
  assert.ok(meter.resolveHeld(h.id, 'delivered', FOUNDER).ok);
  assert.equal(meter.resolveHeld(h.id, 'delivered', FOUNDER).status, 404, 'a repeat settles nothing');
});

test('F01 (HTTP): the shared key, machine use and anonymous callers are refused; the individual Founder session reaches the resolver', async () => {
  const s = await startServer();
  try {
    const key = { 'x-admin-key': s.adminKey };
    const en = await s.call('POST', '/api/operator/founder-identity/enrol', { headers: key, body: { email: 'founder@oprun.example', name: 'Faizan Sabir', password: 'a-long-founder-passphrase' } });
    await s.call('POST', '/api/operator/founder-identity/confirm', { headers: key, body: { code: totp(en.json.secret) } });
    const li = await fetch(s.base + '/api/operator/staff/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'founder@oprun.example', password: 'a-long-founder-passphrase', code: totp(en.json.secret, Date.now() - 30000) }) });
    assert.equal(li.status, 200);
    const ses = { 'x-platform-session': /sp_operator=([^;]+)/.exec(li.headers.get('set-cookie'))[1] };
    const body = { outcome: 'not_delivered', provider_evidence: 'Resend log: no such message' };
    assert.equal((await s.call('POST', '/api/operator/ai-usage/reconcile/none', { headers: key, body })).status, 403, 'machine credential');
    assert.equal((await s.call('POST', '/api/operator/ai-usage/reconcile/none', { body })).status, 401, 'anonymous');
    assert.equal((await s.call('POST', '/api/operator/ai-usage/reconcile/none', { headers: ses, body })).status, 404, 'the individual Founder reaches the resolver');
    assert.equal((await s.call('PUT', '/api/operator/ai-usage/commercial-approval/voice', { headers: key, body: { approved: true, note: 'machine attempt to approve' } })).status, 403);
    assert.equal((await s.call('PUT', '/api/operator/ai-usage/commercial-approval/voice', { headers: ses, body: { approved: true, note: 'short' } })).status, 400, 'a basis is required');
    assert.equal((await s.call('PUT', '/api/operator/ai-usage/commercial-approval/voice', { headers: ses, body: { approved: true, note: 'Approved after the verified rate was activated' } })).status, 409, 'no active rate yet');
    assert.equal((await s.call('PUT', '/api/operator/ai-usage/commercial-approval/text', { headers: ses, body: { approved: true, note: 'Not a restricted service at all' } })).status, 400);
    // F02 readiness: platform speech is unavailable and the browser fallback is advertised.
    const st = await s.call('GET', '/api/product-guide/status'); assert.equal(st.json.voice_server_ready, false); assert.equal(st.json.voice_provider, null);
    const sp = await s.call('POST', '/api/product-guide/speech', { body: { text: 'hello' } }); assert.equal(sp.status, 503); assert.match(sp.json.error, /browser voice fallback/);
  } finally { await s.stop(); }
});

test('F02: OPRUN-funded voice needs an active rate AND a Founder commercial approval; keys and rates alone are not enough; essential pathways and subscriber funding are untouched', () => {
  const db = mkdb(), meter = createAiUsage({ db, requireApprovedRates: false });
  const voice = (funding = 'oprun') => meter.reserve({ organisation_id: 'org-1' }, { operation: 'voice', funding, provider: 'api.openai.com' });
  assert.throws(() => voice(), (e) => e.code === 'ai_usage_limit' && e.detail.commercial_approval_required === true, 'no approval, no rate');
  const prop = meter.setRate({ operation: 'voice', provider: 'api.openai.com', microcents_per_unit: 50000, source: 'dated provider price' }, { id: 'staff-1', role: 'billing' });
  assert.ok(meter.setRate({ status: 'active', proposal_id: prop.proposal_id }, FOUNDER).ok);
  assert.throws(() => voice(), (e) => e.detail.commercial_approval_required === true, 'an approved rate alone is not commercial authorisation');
  assert.equal(meter.setCommercialApproval('voice', true, { id: 'staff-1', role: 'billing' }, 'delegated attempt to approve').status, 403);
  assert.equal(meter.setCommercialApproval('voice', true, { id: 'founder', role: 'founder' }, 'shared key attempt to approve').status, 403);
  assert.equal(meter.setCommercialApproval('voice', true, FOUNDER, 'short').status, 400);
  assert.ok(meter.setCommercialApproval('voice', true, FOUNDER, 'Founder commercial approval recorded for voice').ok);
  assert.ok(voice().id, 'now allowed');
  assert.throws(() => meter.reserve({ organisation_id: 'org-1' }, { operation: 'voice', funding: 'oprun', provider: 'other.host.ai' }), (e) => e.detail.rate_required === true, 'approval does not rate another provider');
  assert.ok(voice('subscriber').id, 'subscriber-funded voice is never gated');
  for (const [operation, provider] of [['sms', 'telnyx-verify'], ['call', 'telnyx-verify'], ['email', 'resend'], ['text', 'api.example.ai']]) assert.ok(meter.reserve({ organisation_id: 'org-1' }, { operation, funding: 'oprun', provider }).id, operation + ' is not restricted');
  assert.equal(meter.platformSummary().commercial_approvals[0].operation, 'voice');
  assert.ok(meter.setCommercialApproval('voice', false, FOUNDER).ok);
  assert.throws(() => voice(), (e) => e.detail.commercial_approval_required === true, 'withdrawing the approval closes it again');
  const strict = createAiUsage({ db: mkdb(), requireApprovedRates: true });
  assert.throws(() => strict.reserve({ organisation_id: 'org-1' }, { operation: 'voice', funding: 'oprun', provider: 'api.openai.com' }), /not commercially approved|No approved rate/, 'strict mode unchanged');
});

test('F03: a text rate must certify the server token bounds and reserve the worst case; anything lower is refused', () => {
  const db = mkdb(), meter = createAiUsage({ db, requireApprovedRates: true });
  assert.deepEqual({ ...TEXT_BOUNDS }, { max_input_tokens: 48000, max_output_tokens: 3500 });
  const base = { operation: 'text', provider: 'api.rated.ai', source: 'dated price', microcents_per_unit: 55000, ...TOK };
  const bad = [{ ...base, max_input_tokens: undefined }, { ...base, max_input_tokens: 100000 }, { ...base, max_output_tokens: 9000 }, { ...base, max_input_tokens: 1000 }, { ...base, microcents_per_unit: 54999 }, { ...base, unit: 'token' }, { ...base, input_microcents_per_million: -1 }];
  for (const b of bad) assert.equal(meter.setRate(b, { id: 'staff-1' }).status, 400, JSON.stringify(b).slice(0, 80));
  const ok = meter.setRate(base, { id: 'staff-1' }); assert.ok(ok.ok);
  db.prepare('UPDATE ai_usage_rate_proposals SET microcents_per_unit=1 WHERE id=?').run(ok.proposal_id);
  assert.equal(meter.setRate({ status: 'active', proposal_id: ok.proposal_id }, FOUNDER).status, 400, 'a tampered proposal cannot be activated');
  db.prepare('UPDATE ai_usage_rate_proposals SET microcents_per_unit=55000 WHERE id=?').run(ok.proposal_id);
  assert.ok(meter.setRate({ status: 'active', proposal_id: ok.proposal_id }, FOUNDER).ok);
  const h = meter.reserve({ organisation_id: 'org-1' }, { operation: 'text', provider: 'api.rated.ai', attempt: true });
  assert.equal(db.prepare('SELECT cost_estimate_microcents e FROM ai_usage_ledger WHERE id=?').get(h.id).e, 55000, 'the maximum is reserved before dispatch');
  assert.deepEqual(db.prepare(`SELECT max_input_tokens a,max_output_tokens b FROM ai_usage_rates WHERE provider='api.rated.ai'`).get(), { a: 48000, b: 3500 });
});

test('F03 (shim): billable input tokens are bounded per provider before any dispatch, including text that is short in characters but long in bytes', async () => {
  const db = mkdb(), meter = createAiUsage({ db }); setAiMeter(meter);
  const seen = [];
  const ai = http.createServer((req, res) => { let b = ''; req.on('data', (c) => { b += c; }); req.on('end', () => { seen.push(JSON.parse(b)); res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ id: 'r1', choices: [{ message: { content: 'ok.' } }], usage: { prompt_tokens: 5, completion_tokens: 2 } })); }); });
  await new Promise((ok) => ai.listen(0, '127.0.0.1', ok));
  Object.assign(process.env, { SUPERPRO_SKIP_DOTENV: '1', FREE_AI_MODE: '0', AI_PROVIDER_BASE_URL: `http://127.0.0.1:${ai.address().port}/v1`, AI_PROVIDER_API_KEY: 'sk-platform-test-key', AI_PROVIDER_MODEL: 'm', GEMINI_API_KEY: '', GOOGLE_AI_API_KEY: '', OPENAI_API_KEY: '', AI_CHECKER_API_KEY: '', AI_CHECKER_PROVIDER_BASE_URL: '' });
  const { generateAiText, inputTokenBound, providerKind, PROVIDER_FRAMING, MAX_INPUT_TOKEN_BOUND } = await import('../src/ai-provider-shim.js');
  try {
    assert.equal(MAX_INPUT_TOKEN_BOUND, 48000);
    assert.deepEqual(['https://api.openai.com/v1', 'https://generativelanguage.googleapis.com/v1beta', 'https://x.example/v1'].map(providerKind), ['openai', 'gemini', 'compatible']);
    const turns = [{ content: 'héllo' }]; // 6 bytes
    assert.equal(inputTokenBound('openai', 'abc', turns), PROVIDER_FRAMING.openai.perRequest + PROVIDER_FRAMING.openai.perMessage * 2 + 3 + 6);
    assert.ok(inputTokenBound('compatible', 'abc', turns) > inputTokenBound('openai', 'abc', turns), 'framing is provider-specific');
    const ask = (content) => withAiUsage({ organisation_id: 'org-1', actor: 'member', source: 't' }, () => generateAiText({ remember_conversation: false, messages: [{ role: 'user', content }] }));
    await ask('a'.repeat(15000)); assert.equal(seen.length, 1, 'plain text of 15,000 characters is allowed');
    const sent = seen.length, live = () => db.prepare(`SELECT COUNT(*) n FROM ai_usage_ledger WHERE status!='released'`).get().n, liveBefore = live();
    await assert.rejects(ask('漢'.repeat(17000)), (e) => e.code === 'ai_input_too_large' && e.status === 413); // 17,000 characters, 51,000 bytes
    assert.equal(seen.length, sent, 'refused before any dispatch');
    assert.equal(live(), liveBefore, 'and nothing was reserved or charged for the refusal');
    await ask('漢'.repeat(12000)); assert.equal(seen.length, sent + 1, '36,000 bytes is within the bound');
  } finally { ai.close(); setAiMeter(null); }
});

// CENTRAL-304: every voice readiness flag, including /api/saas/platform-capabilities, follows the same gate as reserve():
// approval AND an active rate; either alone is not authorisation.
test('CENTRAL-304: dispatchAuthorised needs both the approval and an active rate; non-restricted services are unaffected', () => {
  const db = mkdb(), meter = createAiUsage({ db, requireApprovedRates: false });
  assert.equal(meter.dispatchAuthorised('voice'), false, 'neither');
  assert.equal(meter.dispatchAuthorised('email'), true, 'non-restricted service is untouched');
  const prop = meter.setRate({ operation: 'voice', provider: 'api.openai.com', microcents_per_unit: 50000, source: 'dated provider price' }, { id: 'staff-1', role: 'billing' });
  assert.equal(meter.dispatchAuthorised('voice'), false, 'proposal only');
  assert.ok(meter.setRate({ status: 'active', proposal_id: prop.proposal_id }, FOUNDER).ok);
  assert.equal(meter.dispatchAuthorised('voice'), false, 'rate without approval');
  assert.ok(meter.setCommercialApproval('voice', true, FOUNDER, 'Founder approved for the July pilot').ok);
  assert.equal(meter.dispatchAuthorised('voice'), true, 'both');
  assert.ok(meter.setCommercialApproval('voice', false, FOUNDER, 'Withdrawn pending review of cost').ok);
  assert.equal(meter.dispatchAuthorised('voice'), false, 'approval withdrawn');
});
test('CENTRAL-304: platform-capabilities reports voice unavailable by default (owner session, synthetic server)', async () => {
  const s = await startServer();
  try {
    const { seedOwner } = await import('./visual/session.mjs'); const owner = await seedOwner(s);
    const r = await s.call('GET', '/api/saas/platform-capabilities', { cookie: owner.cookie });
    assert.equal(r.status, 200); assert.equal(r.json.voice_server_ready, false);
  } finally { await s.stop(); }
});
