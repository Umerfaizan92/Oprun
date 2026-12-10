// CENTRAL-298: server-enforced cost and usage bounds. Output is clamped for every provider, the whole prompt is bounded before
// anything is sent, the provider's request id and reported tokens are stored, SMS is counted in message parts (encoding
// aware) and capped at three, platform speech is billed in 1,000-character units under its real host, codes are capped per
// recipient, and held reservations carry provider evidence. No rate is created or activated by any of this.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import Database from 'better-sqlite3';
import { createAiUsage, setAiMeter, withAiUsage } from '../src/ai-usage.js';
import { installMessagingMeter, classifyMessagingRequest, unitsOf } from '../src/messaging-meter.js';
import { smsParts, MAX_SMS_PARTS } from '../src/sms-parts.js';
import { createRecipientSendCap, RECIPIENT_LIMITS } from '../src/recipient-send-cap.js';
import { sendTextMessage } from '../src/notify.js';
const FOUNDER = (id = 'founder-1') => ({ id, role: 'founder', individual_founder: true });

const db = new Database(':memory:');
db.exec(`CREATE TABLE organisations(id TEXT PRIMARY KEY,name TEXT,display_name TEXT); CREATE TABLE usage_events(id TEXT PRIMARY KEY,organisation_id TEXT,kind TEXT,created_at TEXT);
  CREATE TABLE users(id TEXT PRIMARY KEY,full_name TEXT,email TEXT); CREATE TABLE memberships(organisation_id TEXT,user_id TEXT);
  INSERT INTO organisations VALUES ('org-1','Real Co',NULL);`);
const audit = [];
const meter = createAiUsage({ db, log: (...a) => audit.push(a) }); setAiMeter(meter);

const seen = [];
const ai = http.createServer((req, res) => { let b = ''; req.on('data', (c) => { b += c; }); req.on('end', () => { seen.push(JSON.parse(b)); res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ id: 'req-abc-123', choices: [{ message: { content: 'A complete answer.' } }], usage: { prompt_tokens: 11, completion_tokens: 7 } })); }); });
await new Promise((ok) => ai.listen(0, '127.0.0.1', ok));
const realFetch = globalThis.fetch;
const outbound = [];
globalThis.fetch = async (url, init) => { const u = String(url?.url || url); if (u.startsWith('http://127.0.0.1:')) return realFetch(url, init); outbound.push({ u, body: init?.body }); return new Response('{}', { status: 200 }); };
Object.assign(process.env, { SUPERPRO_SKIP_DOTENV: '1', FREE_AI_MODE: '0', AI_PROVIDER_BASE_URL: `http://127.0.0.1:${ai.address().port}/v1`, AI_PROVIDER_API_KEY: 'sk-platform-test-key', AI_PROVIDER_MODEL: 'test-model', GEMINI_API_KEY: '', GOOGLE_AI_API_KEY: '', OPENAI_API_KEY: '', AI_CHECKER_API_KEY: '', AI_CHECKER_PROVIDER_BASE_URL: '' });
const { generateAiText, MAX_OUTPUT_TOKENS, MAX_INPUT_CHARS, clampOutputTokens } = await import('../src/ai-provider-shim.js');
installMessagingMeter({ env: { TELNYX_API_KEY: 'KEY_platform_1', AI_TTS_API_KEY: 'tts_platform_key' }, db });
test.after(() => { ai.close(); globalThis.fetch = realFetch; setAiMeter(null); });
const ask = (extra = {}) => withAiUsage({ organisation_id: 'org-1', actor: 'member', source: 'caps-test' }, () => generateAiText({ remember_conversation: false, messages: [{ role: 'user', content: 'hello' }], ...extra }));

test('output is clamped for every call, including the repair and a missing or hostile value', async () => {
  assert.equal(MAX_OUTPUT_TOKENS, 3500);
  for (const v of [undefined, 0, -5, 'abc', NaN]) assert.equal(clampOutputTokens(v), 900, String(v));
  assert.equal(clampOutputTokens(100000), 3500); assert.equal(clampOutputTokens(1200), 1200);
  seen.length = 0; await ask({ max_output_tokens: 100000 });
  assert.equal(seen.at(-1).max_tokens, 3500);
  await ask(); assert.equal(seen.at(-1).max_tokens, 900);
});

test('an over-long prompt is refused before any provider call, and remembered turns are trimmed to fit', async () => {
  const before = seen.length, rowsBefore = db.prepare(`SELECT COUNT(*) n FROM ai_usage_ledger WHERE status!='released'`).get().n;
  await assert.rejects(ask({ messages: [{ role: 'user', content: 'x'.repeat(MAX_INPUT_CHARS + 1) }] }), (e) => e.code === 'ai_input_too_large' && e.status === 413);
  assert.equal(seen.length, before, 'nothing was dispatched');
  assert.equal(db.prepare(`SELECT COUNT(*) n FROM ai_usage_ledger WHERE status!='released'`).get().n, rowsBefore, 'nothing was reserved or charged');
  const id = 'workspace:org-1:caps';
  for (let i = 0; i < 6; i++) await withAiUsage({ organisation_id: 'org-1', actor: 'member', source: 'caps-test' }, () => generateAiText({ conversation_id: id, messages: [{ role: 'user', content: String(i).repeat(6000) }] }));
  const last = seen.at(-1), total = last.messages.reduce((n, m) => n + m.content.length, 0);
  assert.ok(total <= MAX_INPUT_CHARS, `prompt of ${total} characters is within ${MAX_INPUT_CHARS}`);
  assert.ok(last.messages.some((m) => m.content.startsWith('5')), 'the current message is always kept');
});

test('the provider request id and reported tokens are stored with the settled attempt', async () => {
  await ask();
  const r = db.prepare(`SELECT provider_request_id,input_tokens,output_tokens,status FROM ai_usage_ledger WHERE provider_request_id IS NOT NULL ORDER BY rowid DESC LIMIT 1`).get();
  assert.deepEqual(r, { provider_request_id: 'req-abc-123', input_tokens: 11, output_tokens: 7, status: 'committed' });
});

test('SMS is counted in message parts by encoding and OPRUN-funded messages stop at three parts', async () => {
  assert.equal(MAX_SMS_PARTS, 3);
  assert.deepEqual([smsParts('Hello').parts, smsParts('a'.repeat(160)).parts, smsParts('a'.repeat(161)).parts, smsParts('a'.repeat(459)).parts, smsParts('a'.repeat(460)).parts], [1, 1, 2, 3, 4]);
  assert.equal(smsParts('€'.repeat(80)).parts, 1); assert.equal(smsParts('€'.repeat(81)).parts, 2, 'extension characters take two positions');
  assert.equal(smsParts('é'.repeat(160)).encoding, 'GSM-7');
  // One character outside GSM-7 switches the whole message to UCS-2: 70 in one part, 67 per joined part.
  assert.deepEqual([smsParts('x'.repeat(69) + '☃'), smsParts('x'.repeat(70) + '☃'), smsParts('x'.repeat(200) + '☃'), smsParts('x'.repeat(201) + '☃')].map((r) => [r.encoding, r.parts]), [['UCS-2', 1], ['UCS-2', 2], ['UCS-2', 3], ['UCS-2', 4]]);
  const send = (key, text) => fetch('https://api.telnyx.com/v2/messages', { method: 'POST', headers: { authorization: 'Bearer ' + key }, body: JSON.stringify({ to: '+61412000111', text }) });
  const sentBefore = outbound.length;
  const refused = await send('KEY_platform_1', 'a'.repeat(460)); assert.equal(refused.status, 422); assert.equal(outbound.length, sentBefore, 'a fourth part is never dispatched');
  assert.equal((await send('KEY_platform_1', 'a'.repeat(459))).status, 200);
  assert.equal(db.prepare(`SELECT units FROM ai_usage_ledger WHERE operation='sms' AND funding='oprun' ORDER BY rowid DESC LIMIT 1`).get().units, 3);
  assert.equal((await send('KEY_subscriber_own', 'a'.repeat(900))).status, 200, 'a subscriber-owned provider is not capped by OPRUN');
  assert.equal(db.prepare(`SELECT funding,units FROM ai_usage_ledger WHERE operation='sms' ORDER BY rowid DESC LIMIT 1`).get().funding, 'subscriber');
});

test('the SMS notifier refuses a fourth part and sends three', async () => {
  const env = { TELNYX_API_KEY: 'KEY_platform_1', TELNYX_FROM_NUMBER: '+61400000000' }; let calls = 0;
  const f = async () => { calls++; return new Response('{"data":{"id":"m1"}}', { status: 200 }); };
  const no = await sendTextMessage(env, { to: '0412000111', text: 'a'.repeat(460) }, f);
  assert.equal(no.sent, false); assert.match(no.reason, /sms_too_long/); assert.equal(calls, 0);
  assert.equal((await sendTextMessage(env, { to: '0412000111', text: 'a'.repeat(459) }, f)).sent, true); assert.equal(calls, 1);
});

test('platform speech is voice under its real host, in 1,000-character units, never unclassified', async () => {
  assert.equal(classifyMessagingRequest('https://api.openai.com/v1/audio/speech', 'POST').operation, 'voice');
  assert.equal(classifyMessagingRequest('https://tts.example-host.com/v1/audio/speech', 'POST').provider, 'tts.example-host.com');
  assert.equal(classifyMessagingRequest('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-tts-preview:streamGenerateContent?alt=sse', 'POST').operation, 'voice');
  assert.equal(classifyMessagingRequest('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash:generateContent', 'POST'), null, 'text generation is not speech');
  const rule = classifyMessagingRequest('https://api.openai.com/v1/audio/speech', 'POST');
  assert.deepEqual([1, 1000, 1001, 2500].map((n) => unitsOf(rule, JSON.stringify({ input: 'x'.repeat(n) }))), [1, 1, 2, 3]);
  const speak = () => fetch('https://api.openai.com/v1/audio/speech', { method: 'POST', headers: { authorization: 'Bearer tts_platform_key' }, body: JSON.stringify({ input: 'y'.repeat(2500) }) });
  const sent = outbound.length;
  assert.equal((await speak()).status, 429, 'OPRUN-funded speech is fail-closed until rated and commercially approved');
  assert.equal(outbound.length, sent);
  const founder = FOUNDER(), pr = meter.setRate({ operation: 'voice', provider: 'api.openai.com', microcents_per_unit: 50000, source: 'test fixture evidence' }, founder);
  assert.ok(meter.setRate({ status: 'active', proposal_id: pr.proposal_id }, founder).ok);
  assert.equal((await speak()).status, 429, 'an approved rate alone is not commercial authorisation');
  assert.ok(meter.setCommercialApproval('voice', true, founder, 'Founder approval recorded for the test fixture').ok);
  assert.equal((await speak()).status, 200);
  assert.deepEqual(db.prepare(`SELECT operation,provider,units,funding FROM ai_usage_ledger WHERE operation='voice' ORDER BY rowid DESC LIMIT 1`).get(), { operation: 'voice', provider: 'api.openai.com', units: 3, funding: 'oprun' });
  meter.setCommercialApproval('voice', false, founder); db.prepare(`DELETE FROM ai_usage_rates`).run(); db.prepare(`DELETE FROM ai_usage_rate_proposals`).run();
});

test('codes are limited per recipient: 5 emails and 3 phone codes in 24 hours, hashed, resetting after the window', () => {
  let t = 1_000_000; const d = new Database(':memory:'), cap = createRecipientSendCap({ db: d, now: () => t });
  assert.deepEqual(RECIPIENT_LIMITS, { email: 5, phone: 3 });
  for (let i = 0; i < 5; i++) cap.take('email', 'Owner@Shop.com ');
  assert.throws(() => cap.take('email', 'owner@shop.com'), (e) => e.status === 429 && e.code === 'recipient_send_cap');
  cap.take('email', 'someone-else@shop.com');
  cap.take('sms', '0412 000 111'); cap.take('voice', '+61 412 000 111'); cap.take('sms', '+61412000111');
  assert.throws(() => cap.take('voice', '0412000111'), /Too many verification codes/);
  assert.equal(d.prepare(`SELECT COUNT(*) n FROM recipient_send_log WHERE recipient_hash LIKE '%@%' OR recipient_hash LIKE '%0412%'`).get().n, 0, 'recipients are stored only as hashes');
  t += 24 * 3600 * 1000 + 1; cap.take('email', 'owner@shop.com'); cap.take('sms', '0412000111');
});

test('a held reservation carries the provider request id, and the reconciliation audit records the operator evidence', () => {
  const h = meter.reserve({ organisation_id: 'org-1', actor: 'member', source: 'caps-test' }, { operation: 'email', funding: 'subscriber', provider: 'resend' });
  assert.equal(meter.settleFailure(h, 504, { providerRequestId: 'resend-req-9' }), 'held');
  const pending = meter.platformSummary().pending_reconciliation.find((r) => r.id === h.id);
  assert.equal(pending.provider_request_id, 'resend-req-9');
  audit.length = 0;
  assert.equal(meter.resolveHeld(h.id, 'delivered', FOUNDER('op-1'), 'Resend log shows delivered\nat 10:02').ok, true);
  const rec = audit.find((a) => a[1] === 'ai_usage.reconciled');
  assert.equal(rec[0], 'op-1'); assert.match(rec[2], /^delivered \| provider evidence: Resend log shows delivered at 10:02$/); assert.equal(rec[3], h.id);
});

test('no rate is created or activated by any of these bounds', () => {
  assert.equal(db.prepare(`SELECT COUNT(*) n FROM ai_usage_rates`).get().n, 0);
});
