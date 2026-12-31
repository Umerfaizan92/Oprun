// D-R12: each business connects its own Telnyx account; its calls use only its own key, assistant and signature key.
import test from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { createReceptionistTelnyx } from '../src/comms/receptionist-telnyx.js';
import { createVoice } from '../src/comms/voice.js';

const ORG = 'org-fleet', OTHER = 'org-other', NUM = '+61862891786';
const PUB = Buffer.alloc(32, 7).toString('base64');
const KEY = 'KEY0123456789ABCDEF_tenant_secret';
import { createIntegrationRuntime } from '../src/integration-runtime.js';
// The real encryption runtime (it returns an object, not a string), so storage is tested exactly as in production.
const runtime = createIntegrationRuntime({ env: { INTEGRATION_ENCRYPTION_KEY: 'test-only-integration-key-0123456789abcdef' }, legacySecrets: [] });

function db() {
  const d = new Database(':memory:');
  d.exec(`CREATE TABLE organisations (id TEXT PRIMARY KEY, name TEXT, display_name TEXT);
    INSERT INTO organisations VALUES ('${ORG}','Fleet Parlour',NULL),('${OTHER}','Other Co',NULL);
    CREATE TABLE comms_channels (organisation_id TEXT NOT NULL, channel TEXT NOT NULL, address TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', requested_by_user_id TEXT, activated_at TEXT, created_at TEXT NOT NULL, PRIMARY KEY(organisation_id,channel), UNIQUE(channel,address));`);
  return d;
}
function telnyxFake({ owns = true, assistantFails = false } = {}) {
  const calls = [];
  const fetchImpl = async (url, opt) => {
    const path = url.replace('https://api.telnyx.com/v2', ''), body = opt.body ? JSON.parse(opt.body) : null;
    calls.push({ method: opt.method, path, body, auth: opt.headers.authorization });
    const ok = (data) => ({ ok: true, status: 200, json: async () => ({ data }) });
    if (path.startsWith('/phone_numbers?')) return ok(owns ? [{ id: 'pn-1', phone_number: NUM }] : []);
    if (path === '/ai/assistants') return assistantFails ? { ok: false, status: 422, json: async () => ({ errors: [{ detail: 'model required' }] }) } : ok({ id: 'assistant-11111111-2222-3333-4444-555555555555' });
    if (path === '/call_control_applications') return ok({ id: 'app-9' });
    if (path === '/phone_numbers/pn-1') return ok({ id: 'pn-1', connection_id: body.connection_id });
    // T-187: outbound voice profile (none yet, so Oprun creates one and attaches it).
    if (/^\/call_control_applications\/app-\d+$/.test(path)) return ok({ id: path.split('/').pop(), outbound: opt.method === 'PATCH' ? body.outbound : {} });
    if (path.startsWith('/outbound_voice_profiles?')) return ok([]);
    if (path === '/outbound_voice_profiles') return ok({ id: 'ovp-1' });
    return { ok: false, status: 404, json: async () => ({}) };
  };
  return { fetchImpl, calls };
}
const quiet = { log() {}, warn() {} };

test('connect checks ownership, creates assistant and app in the business account, assigns the number and routes it', async () => {
  const d = db(), t = telnyxFake();
  const rx = createReceptionistTelnyx({ db: d, runtime, env: { PUBLIC_BASE_URL: 'https://www.oprun.ai' }, fetchImpl: t.fetchImpl, log: quiet });
  const s = await rx.connect(ORG, { api_key: KEY, public_key: PUB, number: '08 6289 1786' }, 'user-1');
  assert.equal(s.status, 'connected'); assert.equal(s.number, NUM); assert.equal(s.problem, null);
  assert.ok(t.calls.every((c) => c.auth === 'Bearer ' + KEY), 'only the business key is used');
  const app = t.calls.find((c) => c.path === '/call_control_applications');
  assert.equal(app.body.webhook_event_url, `https://www.oprun.ai/api/webhooks/communications/telnyx-voice/${ORG}`); assert.equal(app.body.webhook_api_version, '2');
  assert.equal(t.calls.find((c) => c.path === '/phone_numbers/pn-1').body.connection_id, 'app-9');
  // T-187: outgoing calls enabled in the business's own account (fixes Telnyx error D38).
  const ovp = t.calls.find((c) => c.path === '/outbound_voice_profiles');
  assert.equal(ovp.body.name, 'Oprun outbound calls'); assert.ok(ovp.body.whitelisted_destinations.includes('AU'));
  assert.deepEqual(t.calls.find((c) => c.method === 'PATCH' && c.path === '/call_control_applications/app-9' && c.body.outbound).body.outbound, { outbound_voice_profile_id: 'ovp-1' });
  assert.deepEqual(d.prepare("SELECT organisation_id,status FROM comms_channels WHERE channel='voice' AND address=?").get(NUM), { organisation_id: ORG, status: 'active' });
  assert.equal(JSON.stringify(s).includes(KEY), false, 'the key never reaches the browser');
  assert.equal(rx.credentialsFor(ORG).api_key, KEY); assert.equal(rx.credentialsFor(OTHER), null);
});

test('a number that is not in the business account is refused and nothing is routed', async () => {
  const d = db(), t = telnyxFake({ owns: false });
  const rx = createReceptionistTelnyx({ db: d, runtime, fetchImpl: t.fetchImpl, log: quiet });
  await assert.rejects(rx.connect(ORG, { api_key: KEY, public_key: PUB, number: NUM }), /not in the Telnyx account/);
  assert.equal(d.prepare('SELECT COUNT(*) n FROM comms_channels').get().n, 0);
  assert.equal(rx.publicStatus(ORG).status, 'needs_attention');
});

test('a number already used by another business cannot be taken', async () => {
  const d = db(); d.prepare("INSERT INTO comms_channels VALUES (?, 'voice', ?, 'active', NULL, 'x', 'x')").run(OTHER, NUM);
  const rx = createReceptionistTelnyx({ db: d, runtime, fetchImpl: telnyxFake().fetchImpl, log: quiet });
  await assert.rejects(rx.connect(ORG, { api_key: KEY, public_key: PUB, number: NUM }), /another Oprun business/);
});

test('if the assistant cannot be created, the business is told how to finish by hand and can paste an ID', async () => {
  const d = db(), rx = createReceptionistTelnyx({ db: d, runtime, fetchImpl: telnyxFake({ assistantFails: true }).fetchImpl, log: quiet });
  const s = await rx.connect(ORG, { api_key: KEY, public_key: PUB, number: NUM });
  assert.equal(s.status, 'needs_attention'); assert.match(s.problem, /paste its ID/);
  const fixed = rx.setAssistant(ORG, 'assistant-11111111-2222-3333-4444-555555555555');
  assert.equal(fixed.status, 'connected');
});

test('bad input is refused before Telnyx is called', async () => {
  const t = telnyxFake(), rx = createReceptionistTelnyx({ db: db(), runtime, fetchImpl: t.fetchImpl, log: quiet });
  await assert.rejects(rx.connect(ORG, { api_key: 'short', public_key: PUB, number: NUM }), /API key/);
  await assert.rejects(rx.connect(ORG, { api_key: KEY, public_key: 'abc', number: NUM }), /public key/);
  await assert.rejects(rx.connect(ORG, { api_key: KEY, public_key: PUB, number: '12' }), /number/);
  assert.equal(t.calls.length, 0);
});

test('disconnect stops routing and forgets the keys', async () => {
  const d = db(), rx = createReceptionistTelnyx({ db: d, runtime, fetchImpl: telnyxFake().fetchImpl, log: quiet });
  await rx.connect(ORG, { api_key: KEY, public_key: PUB, number: NUM });
  const s = rx.disconnect(ORG);
  assert.equal(s.status, 'disconnected'); assert.equal(rx.credentialsFor(ORG), null);
  assert.equal(d.prepare("SELECT status FROM comms_channels WHERE organisation_id=? AND channel='voice'").get(ORG).status, 'disabled');
});

// ---- the call flow on a business's own account ----
function voiceSetup() {
  const d = db();
  d.prepare("INSERT INTO comms_channels VALUES (?, 'voice', ?, 'active', NULL, 'x', 'x')").run(ORG, NUM);
  const sent = [];
  const fetchImpl = async (url, opt) => { sent.push({ path: url.replace('https://api.telnyx.com/v2', ''), auth: opt.headers.authorization, body: JSON.parse(opt.body || '{}') }); return { ok: true, status: 200, json: async () => ({ data: {} }) }; };
  const creds = { [ORG]: { api_key: KEY, public_key: PUB, assistant_id: 'assistant-tenant' } };
  const voice = createVoice({ db: d, env: { TELNYX_API_KEY: 'KEY_PLATFORM', TELNYX_PHONE_NUMBER: '+61800000099', TELNYX_AI_ASSISTANT_ID: 'assistant-platform' }, fetchImpl, recordInbound: () => ({ id: 'm1' }), orgForNumber: (to) => d.prepare("SELECT organisation_id FROM comms_channels WHERE channel='voice' AND status='active' AND address=?").get(to)?.organisation_id || null, profileFor: () => ({ business_name: 'Fleet Parlour', hours: '', timezone: 'Australia/Perth' }), credentialsFor: (o) => creds[o] || null, log: quiet });
  return { d, voice, sent };
}

// OD-CONSENT-01 STRICT (661726d4): no AI assistant starts without reviewed consent wording; the call is still controlled
// only with the business's own key.
test('a call on the business account is answered and handled with that business key only, without an assistant', async () => {
  const { voice, sent } = voiceSetup();
  await voice.handle({ id: 'e1', event_type: 'call.initiated', payload: { call_control_id: 'cc1', direction: 'incoming', to: NUM, from: '+61404946656' } }, { tenantOrg: ORG });
  await voice.handle({ id: 'e2', event_type: 'call.answered', payload: { call_control_id: 'cc1' } }, { tenantOrg: ORG });
  assert.ok(sent.length >= 2);
  assert.ok(sent.every((x) => x.auth === 'Bearer ' + KEY), 'never the platform key');
  assert.ok(sent.some((x) => x.path.endsWith('/actions/answer')), 'answered on the business account');
  assert.ok(!sent.some((x) => /\/(ai_assistant_start|transcription_start|record_start|streaming_start)$/.test(x.path)), 'no capture under STRICT');
  assert.equal(voice.call('cc1').organisation_id, ORG);
});

test('a business webhook cannot route a number that belongs to another business', async () => {
  const { voice, sent } = voiceSetup();
  const r = await voice.handle({ id: 'e3', event_type: 'call.initiated', payload: { call_control_id: 'cc2', direction: 'incoming', to: NUM, from: '+61400000000' } }, { tenantOrg: OTHER });
  assert.equal(r.rejected, true);
  assert.ok(sent.every((x) => x.auth !== 'Bearer KEY_PLATFORM'));
});

test('events for a platform call are ignored when they arrive on a business webhook', async () => {
  const { voice } = voiceSetup();
  await voice.handle({ id: 'e4', event_type: 'call.initiated', payload: { call_control_id: 'cc3', direction: 'incoming', to: '+61800000099', from: '+61400000001' } });
  const r = await voice.handle({ id: 'e5', event_type: 'call.hangup', payload: { call_control_id: 'cc3' } }, { tenantOrg: ORG });
  assert.equal(r.ignored, 'call belongs to another account');
});

test('click to call (T-180): rings the member from the business number, connects on answer, never logged as a missed call', async () => {
  const d = db(); const sent = [], notified = [];
  const fetchImpl = async (url, opt) => { const path = url.replace('https://api.telnyx.com/v2', ''); sent.push({ path, auth: opt.headers.authorization, body: JSON.parse(opt.body || '{}') }); return { ok: true, status: 200, json: async () => ({ data: path === '/calls' ? { call_control_id: 'out-1', call_session_id: 's1' } : {} }) }; };
  const creds = { [ORG]: { api_key: KEY, public_key: PUB, number: NUM, application_id: 'app-1' } };
  const voice = createVoice({ db: d, env: { TELNYX_API_KEY: 'KEY_PLATFORM' }, fetchImpl, recordInbound: () => { throw new Error('outgoing calls are not inbox messages'); }, notify: (o, x) => notified.push(x), orgForNumber: () => ORG, profileFor: () => ({}), credentialsFor: (o) => creds[o] || null });
  await assert.rejects(voice.clickToCall('other-org', { staff: '+61400000001', customer: '+61861234567' }), /AI Receptionist/);
  const r = await voice.clickToCall(ORG, { staff: '+61400000001', customer: '+61861234567' });
  assert.equal(r.call_id, 'out-1');
  assert.deepEqual([sent[0].path, sent[0].body.to, sent[0].body.from, sent[0].body.connection_id, sent[0].auth], ['/calls', '+61400000001', NUM, 'app-1', 'Bearer ' + KEY]);
  const cs = sent[0].body.client_state;
  await voice.handle({ id: 'o1', event_type: 'call.initiated', payload: { call_control_id: 'out-1', direction: 'outgoing', client_state: cs } }, { tenantOrg: ORG });
  await voice.handle({ id: 'o2', event_type: 'call.answered', payload: { call_control_id: 'out-1', client_state: cs } }, { tenantOrg: ORG });
  const tr = sent.find((x) => x.path.endsWith('/actions/transfer'));
  assert.ok(tr, 'connected to the number dialled'); assert.equal(tr.body.to, '+61861234567'); assert.equal(tr.body.from, NUM); assert.equal(tr.auth, 'Bearer ' + KEY);
  assert.ok(!sent.some((x) => x.path.endsWith('/ai_assistant_start')), 'the AI receptionist does not answer an outgoing call');
  await voice.handle({ id: 'o3', event_type: 'call.hangup', payload: { call_control_id: 'out-1', hangup_cause: 'normal_clearing' } }, { tenantOrg: ORG });
  assert.equal(voice.call('out-1').stage, 'ended'); assert.equal(notified.length, 0, 'no missed-call alert');
  // Another business's webhook cannot touch this call.
  assert.equal((await voice.handle({ id: 'o4', event_type: 'call.answered', payload: { call_control_id: 'out-1', client_state: cs } }, { tenantOrg: 'someone-else' })).ignored, 'call belongs to another account');
});

test('T-187: a D38 refusal attaches an outbound profile and the call is tried once more', async () => {
  const d = db(); const sent = []; let first = true, repaired = 0;
  const fetchImpl = async (url, opt) => { sent.push(url); if (first) { first = false; return { ok: false, status: 422, json: async () => ({ errors: [{ code: 'D38', detail: 'Connection has no Outbound Profile assigned' }] }) }; } return { ok: true, status: 200, json: async () => ({ data: { call_control_id: 'out-2' } }) }; };
  const creds = { [ORG]: { api_key: KEY, public_key: PUB, number: NUM, application_id: 'app-1' } };
  const voice = createVoice({ db: d, env: {}, fetchImpl, recordInbound: () => ({}), orgForNumber: () => ORG, profileFor: () => ({}), credentialsFor: (o) => creds[o] || null, repairOutbound: async () => { repaired += 1; return true; } });
  assert.equal((await voice.clickToCall(ORG, { staff: '+61400000001', customer: '+61861234567' })).call_id, 'out-2');
  assert.equal(repaired, 1); assert.equal(sent.length, 2);
  // Any other refusal is reported, not retried.
  first = true; const v2 = createVoice({ db: d, env: {}, fetchImpl: async () => ({ ok: false, status: 422, json: async () => ({ errors: [{ detail: 'Insufficient balance' }] }) }), recordInbound: () => ({}), orgForNumber: () => ORG, profileFor: () => ({}), credentialsFor: (o) => creds[o] || null, repairOutbound: async () => { throw new Error('must not be called'); } });
  await assert.rejects(v2.clickToCall(ORG, { staff: '+61400000001', customer: '+61861234567' }), /Insufficient balance/);
});

test('T-187: an SMS number in Connections becomes the calling number, in the business account only', async () => {
  const d = db(), t = telnyxFake();
  const rx = createReceptionistTelnyx({ db: d, runtime, env: { PUBLIC_BASE_URL: 'https://www.oprun.ai' }, fetchImpl: t.fetchImpl, log: quiet });
  // Without the public key Oprun cannot verify call events, so it says what to add and stores nothing.
  const none = await rx.setupCalling(ORG, { api_key: KEY, number: NUM });
  assert.equal(none.ok, false); assert.match(none.message, /public key/); assert.equal(rx.callCredentials(ORG), null);
  const r = await rx.setupCalling(ORG, { api_key: KEY, public_key: PUB, number: NUM });
  assert.deepEqual(r, { ok: true, via: 'sms', number: NUM });
  const app = t.calls.find((c) => c.method === 'POST' && c.path === '/call_control_applications');
  assert.equal(app.body.application_name, 'Oprun outgoing calls'); assert.equal(app.body.webhook_event_url, `https://www.oprun.ai/api/webhooks/communications/telnyx-voice/${ORG}`);
  assert.ok(!t.calls.some((c) => c.path === '/phone_numbers/pn-1'), 'incoming-call routing of the number is left alone');
  assert.ok(t.calls.every((c) => c.auth === 'Bearer ' + KEY), 'only the business key is used');
  const c = rx.callCredentials(ORG); assert.equal(c.number, NUM); assert.equal(c.application_id, 'app-9'); assert.equal(c.public_key, PUB);
  assert.equal(rx.callCredentials(OTHER), null, 'another business gets nothing');
  assert.ok(!JSON.stringify(d.prepare('SELECT token_bundle FROM calling_provider').get()).includes(KEY), 'stored encrypted');
  // Once the AI Receptionist is connected, its application is used instead.
  await rx.connect(ORG, { api_key: KEY, public_key: PUB, number: NUM }, 'user-1');
  assert.equal(rx.callCredentials(ORG).source, undefined);
});

test('subscriber calls reject platform initiation, account collisions and platform hangup', async () => {
  const {voice, sent} = voiceSetup();
  const event = {event_type:'call.initiated',payload:{call_control_id:'collision',to:NUM,from:'+61400000001'}};
  assert.ok((await voice.handle(event)).ignored);
  await voice.handle(event,{tenantOrg:ORG});
  assert.ok((await voice.handle(event,{tenantOrg:OTHER})).ignored);
  assert.ok((await voice.handle({...event,event_type:'call.hangup'})).ignored);
  assert.equal(voice.call('collision').stage,'ringing');
  assert.deepEqual(sent.map(s=>s.auth),['Bearer '+KEY]);
});

test('a revoked SMS grant cannot restore calling after asynchronous setup', async () => {
  const d=db(), t=telnyxFake();
  const rx=createReceptionistTelnyx({db:d,runtime,fetchImpl:t.fetchImpl,log:quiet});
  await assert.rejects(rx.setupCalling(ORG,{api_key:KEY,public_key:PUB,number:NUM},()=>!t.calls.length),/Connection changed/);
  assert.equal(rx.callCredentials(ORG),null);
  d.close();
});
