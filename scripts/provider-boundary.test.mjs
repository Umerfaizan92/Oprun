// CENTRAL-271: the outbound provider boundary (WhatsApp, voice, catch-all for OPRUN keys, fail-closed accounting,
// synthetic recipients, test workspaces) and cost-weighted allowances that stay inactive until the Founder approves a rate.
import test from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { createAiUsage, setAiMeter, getAiMeter, withAiUsage } from '../src/ai-usage.js';
import { installMessagingMeter, recipientsOf, classifyMessagingRequest } from '../src/messaging-meter.js';
import { installTestModeGuards, isSyntheticEmail, isSyntheticPhone } from '../src/test-mode.js';

const db = new Database(':memory:');
db.exec(`CREATE TABLE organisations(id TEXT PRIMARY KEY,name TEXT,display_name TEXT); CREATE TABLE usage_events(id TEXT PRIMARY KEY,organisation_id TEXT,kind TEXT,created_at TEXT);
  CREATE TABLE users(id TEXT PRIMARY KEY,full_name TEXT,email TEXT); CREATE TABLE memberships(organisation_id TEXT,user_id TEXT);`);
db.prepare(`INSERT INTO organisations VALUES ('org-1','Real Co',NULL),('test_1','[TEST] Demo',NULL)`).run();
installTestModeGuards(db);
db.prepare(`INSERT INTO organisation_test_mode VALUES ('test_1','founder-1',NULL,?)`).run(new Date().toISOString());
const meter = createAiUsage({ db }); setAiMeter(meter);
const calls = [];
globalThis.fetch = async (url) => { calls.push(String(url)); return new Response('{}', { status: 200 }); };
installMessagingMeter({ env: { RESEND_API_KEY: 're_platform_key', WHATSAPP_ACCESS_TOKEN: 'wa_platform_token', AI_TTS_API_KEY: 'tts_platform_key', TELNYX_API_KEY: 'KEY_platform' }, db });
const ledger = () => db.prepare(`SELECT operation,funding,status,provider FROM ai_usage_ledger ORDER BY created_at,rowid`).all();
const post = (url, headers, body) => fetch(url, { method: 'POST', headers, body: body ? JSON.stringify(body) : undefined });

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

test('WhatsApp, calls and other OPRUN-keyed calls are accounted; synthetic sends never leave the server', async () => {
  await withAiUsage({ organisation_id: 'org-1', actor: 'scheduled_job', source: 'job:test' }, async () => {
    await post('https://graph.facebook.com/v19.0/12345/messages', { authorization: 'Bearer wa_platform_token' }, { to: '+61412000111' });
    await post('https://api.telnyx.com/v2/calls', { authorization: 'Bearer KEY_subscriber_own' }, { to: '+61412000111' });
    await post('https://api.elevenlabs.io/v1/text-to-speech/abc', { 'xi-api-key': 'tts_platform_key' });
    await post('https://api.stripe.com/v1/checkout/sessions', { authorization: 'Bearer tts_platform_key' });
    const sim = await post('https://api.resend.com/emails', { authorization: 'Bearer re_platform_key' }, { to: ['someone@example.com'] });
    assert.equal(sim.headers.get('x-oprun-simulated'), '1'); assert.equal((await sim.json()).simulated, true);
  });
  assert.deepEqual(ledger().map((r) => [r.operation, r.funding, r.status]), [['whatsapp', 'oprun', 'committed'], ['call', 'subscriber', 'committed'], ['unclassified', 'oprun', 'committed']]);
  assert.equal(ledger()[2].provider, 'api.elevenlabs.io');
  assert.equal(calls.filter((u) => u.includes('resend')).length, 0, 'the synthetic send was answered locally');
  assert.equal(calls.length, 4);
});

test('a test workspace cannot reach real people or any provider', async () => {
  const before = calls.length;
  await withAiUsage({ organisation_id: 'test_1', actor: 'member', source: 'test' }, async () => {
    const real = await post('https://api.resend.com/emails', { authorization: 'Bearer re_platform_key' }, { to: ['real@gmail.com'] });
    assert.equal(real.status, 403);
    const mixed = await post('https://api.resend.com/emails', { authorization: 'Bearer re_platform_key' }, { to: ['a@example.com', 'real@gmail.com'] });
    assert.equal(mixed.status, 403);
    assert.equal((await fetch('https://api.openai.com/v1/images/generations', { method: 'POST' })).status, 403);
    assert.equal((await fetch('https://hooks.example.net/anything')).status, 403);
    assert.equal((await post('https://api.resend.com/emails', {}, { to: 'demo@example.com' })).status, 200);
  });
  assert.equal(calls.length, before, 'nothing left the server');
  assert.throws(() => meter.reserve({ organisation_id: 'test_1' }, { operation: 'text' }), /Test workspace/);
});

test('OPRUN-funded spending that cannot be recorded is refused; subscriber spending is not blocked', async () => {
  const real = getAiMeter();
  setAiMeter({ reserve() { throw new Error('database locked'); }, commit() {}, release() {} });
  try {
    const before = calls.length;
    const r = await withAiUsage({ organisation_id: 'org-1' }, () => post('https://graph.facebook.com/v19.0/1/messages', { authorization: 'Bearer wa_platform_token' }, { to: '+61412000111' }));
    assert.equal(r.status, 503);
    const s = await withAiUsage({ organisation_id: 'org-1' }, () => post('https://graph.facebook.com/v19.0/1/messages', { authorization: 'Bearer subscriber_token' }, { to: '+61412000111' }));
    assert.equal(s.status, 200);
    assert.equal(calls.length, before + 1);
  } finally { setAiMeter(real); }
});

test('cost-weighted ceilings use only Founder-approved rates', () => {
  const founder = { id: 'founder-1', role: 'founder' };
  assert.equal(meter.setRate({ operation: 'text', microcents_per_unit: 600000, status: 'active', source: 'COM-COST-01' }, { id: 'staff-1', role: 'finance' }).status, 403);
  assert.equal(meter.setRate({ operation: 'text', microcents_per_unit: 600000, status: 'active', source: 'COM-COST-01' }, { id: 'founder', role: 'founder' }).status, 403, 'the shared key cannot activate');
  assert.equal(meter.setRate({ operation: 'text', microcents_per_unit: 600000, status: 'active' }, founder).status, 400, 'evidence is required');
  assert.ok(meter.setPlatformBudget({ scope: 'organisation', scope_id: 'org-1', monthly_cost_ceiling_cents: 1, status: 'active' }, founder).ok);
  assert.ok(meter.setRate({ operation: 'text', microcents_per_unit: 600000, status: 'proposed', source: 'COM-COST-01 draft' }, { id: 'staff-1', role: 'finance' }).ok);
  for (let i = 0; i < 3; i++) meter.commit(meter.reserve({ organisation_id: 'org-1' }, { operation: 'text' }));
  assert.ok(true, 'a proposed rate prices nothing, so the ceiling is not reached');
  assert.ok(meter.setRate({ operation: 'text', microcents_per_unit: 600000, status: 'active', source: 'COM-COST-01' }, { ...founder, individual_founder: true }).ok);
  meter.commit(meter.reserve({ organisation_id: 'org-1' }, { operation: 'text' }));
  assert.throws(() => meter.reserve({ organisation_id: 'org-1' }, { operation: 'text' }), /cost ceiling/);
  const p = meter.platformSummary();
  assert.ok(p.rates.some((r) => r.operation === 'text' && r.status === 'active' && r.source === 'COM-COST-01'));
  assert.ok(Array.isArray(p.remaining) && Array.isArray(p.by_member));
});
