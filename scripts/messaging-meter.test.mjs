// CENTRAL-269: email and SMS sends are recorded in the usage ledger by who pays, without touching AI allowances.
import test from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { createAiUsage, setAiMeter, withAiUsage } from '../src/ai-usage.js';
import { installMessagingMeter, classifyMessagingRequest } from '../src/messaging-meter.js';

test('messaging sends are metered by funding, definite refusals are released (ambiguous outcomes are held: see provider-dispatch-reconciliation), and AI weekly usage is unaffected', async () => {
  const db = new Database(':memory:');
  db.exec(`CREATE TABLE organisations(id TEXT PRIMARY KEY,name TEXT,display_name TEXT); CREATE TABLE usage_events(id TEXT PRIMARY KEY,organisation_id TEXT,kind TEXT,created_at TEXT);
    CREATE TABLE users(id TEXT PRIMARY KEY,full_name TEXT,email TEXT); CREATE TABLE memberships(organisation_id TEXT,user_id TEXT);`);
  db.prepare(`INSERT INTO organisations VALUES ('org-1','Test Co',NULL)`).run();
  const meter = createAiUsage({ db }); setAiMeter(meter);
  const calls = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => { calls.push(String(url)); return new Response('{}', { status: String(url).includes('fail') || init?.headers?.['x-fail'] ? 422 : 200 }); };
  try {
    installMessagingMeter({ env: { RESEND_API_KEY: 're_platform', TELNYX_API_KEY: 'KEY_platform' } });
    assert.equal(classifyMessagingRequest('https://api.resend.com/emails', 'GET'), null, 'reads are not sends');
    assert.equal(classifyMessagingRequest('https://api.resend.com/domains', 'POST'), null);
    await withAiUsage({ organisation_id: 'org-1', actor: 'scheduled_job', source: 'job:reminder' }, async () => {
      await fetch('https://api.resend.com/emails', { method: 'POST', headers: { authorization: 'Bearer re_platform' } });
      await fetch('https://api.telnyx.com/v2/messages', { method: 'POST', headers: { authorization: 'Bearer KEY_subscriber' } });
      await fetch('https://api.resend.com/emails', { method: 'POST', headers: { authorization: 'Bearer re_platform', 'x-fail': '1' } });
    });
    await fetch('https://example.com/not-metered', { method: 'POST' });
    const rows = db.prepare(`SELECT operation,funding,counted,status,organisation_id,source FROM ai_usage_ledger ORDER BY created_at,rowid`).all();
    assert.equal(rows.length, 3);
    assert.deepEqual(rows.map((r) => [r.operation, r.funding, r.counted, r.status]), [['email', 'oprun', 1, 'committed'], ['sms', 'subscriber', 0, 'committed'], ['email', 'oprun', 0, 'released']]);
    assert.ok(rows.every((r) => r.organisation_id === 'org-1' && r.source.startsWith('job:reminder:')));
    assert.equal(db.prepare(`SELECT COUNT(*) n FROM usage_events`).get().n, 0, 'messaging never consumes the AI allowance');
    assert.equal(meter.summary('org-1').week.used, 0, 'AI weekly usage excludes messaging');
    const p = meter.platformSummary();
    assert.ok(p.by_operation.some((o) => o.operation === 'email' && o.failed === 1));
    assert.equal(p.margin.status, 'unverified'); assert.equal(p.margin.minimum_operating_margin, 0.9);
    assert.equal(calls.length, 4, 'every request still went out exactly once');
  } finally { globalThis.fetch = realFetch; setAiMeter(null); }
});

test('CENTRAL-316: a Telnyx code check is its own service and does not open voice or other Telnyx operations', () => {
  const v = 'https://api.telnyx.com/v2/';
  for (const n of ['%2B61400000000', '+61400000000']) assert.equal(classifyMessagingRequest(v + 'verifications/by_phone_number/' + n + '/actions/verify', 'POST')?.provider, 'telnyx-verify-check');
  assert.equal(classifyMessagingRequest(v + 'verifications/by_phone_number/%2B61400000000/actions/verify', 'GET'), null);
  for (const u of ['calls/abc/actions/answer', 'verifications/by_phone_number/..%2Fcalls/actions/verify', 'verifications/by_phone_number/%2B614/../x/actions/verify', 'verifications/abc/actions/verify', 'phone_numbers']) assert.equal(classifyMessagingRequest(v + u, 'POST'), null, u);
  assert.equal(classifyMessagingRequest(v + 'verifications/call', 'POST').operation, 'call');
  const db = new Database(':memory:');
  db.exec(`CREATE TABLE organisations(id TEXT PRIMARY KEY,name TEXT,display_name TEXT); CREATE TABLE usage_events(id TEXT PRIMARY KEY,organisation_id TEXT,kind TEXT,created_at TEXT); CREATE TABLE users(id TEXT PRIMARY KEY,full_name TEXT,email TEXT); CREATE TABLE memberships(organisation_id TEXT,user_id TEXT)`);
  const m = createAiUsage({ db, requireApprovedRates: true }), f = { role: 'founder', id: 'founder-1' };
  const q = m.setRate({ operation: 'sms', provider: 'telnyx-verify-check', microcents_per_unit: 5, source: 'synthetic test rate' }, f);
  assert.ok(m.setRate({ status: 'active', proposal_id: q.proposal_id || q.id }, f).ok);
  assert.ok(m.reserve({}, { operation: 'sms', provider: 'telnyx-verify-check' }).id);
  for (const [operation, provider] of [['unclassified', 'api.telnyx.com'], ['call', 'telnyx-verify'], ['call', 'telnyx'], ['sms', 'telnyx'], ['voice', 'api.openai.com']]) assert.throws(() => m.reserve({}, { operation, provider }), (e) => e.code === 'ai_usage_limit', operation + '/' + provider);
});
