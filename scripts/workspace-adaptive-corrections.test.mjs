import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import Database from 'better-sqlite3';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createWorkspaceRankingLimit } from '../src/workspace-ranking-limit.js';
import { readWorkspaceRanking } from '../src/workspace-composition.js';
import { startServer } from './test-server.mjs';
import { seedOwner } from './visual/session.mjs';

const interview = '/api/saas/onboarding/interview';
const config = '/api/saas/workspace-configuration';

test('the exact presented plan replaces interview activities, retains manual activity, and frees capacity', async t => {
  const server = await startServer();
  t.after(() => server.stop());
  const owner = await seedOwner(server);
  const call = (method, path, body) => server.call(method, path, { cookie: owner.cookie, body });
  const plan = async () => (await call('GET', config + '/adaptive-proposal')).json;
  const expected = current => ({ expected_revision: current.revision, expected_context: current.context });
  const approve = (p) => call('POST', config + '/adaptive-proposal/approve', {
    ...expected(p.current), proposal_token: p.proposal.proposal_token, consent: true,
  });
  async function save(key, value, state = 'answered') {
    const { session } = (await call('GET', interview)).json;
    return call('PUT', interview + '/answers/' + key, { value, state, revision: session.revision });
  }
  const manual = { packs: [{ key: 'activity-0', label: 'Custom', industry: 'custom', provider_references: [] }],
    activities: [{ key: 'activity-0', label: 'Custom', pack_key: 'activity-0' }] };
  const base = (await plan()).current;
  assert.equal((await call('POST', config + '/approve', { ...expected(base), configuration: manual })).status, 201);
  for (const [round, prefix] of ['services', 'products', 'hybrid'].entries()) {
    const values = Array.from({ length: 12 }, (_, i) => `${prefix}: نشاط ${round}-${i}`).join('\n');
    assert.equal((await save('business_activities', values)).status, 200);
    const p = await plan();
    assert.equal(p.proposal.configuration.packs.length, 13);
    assert.deepEqual(p.proposal.changes.filter(item => item.status === 'retained').map(item => item.label), ['Custom']);
    if (round) assert.equal(p.proposal.changes.filter(item => item.status === 'removed').length, 12);
    const res = await approve(p);
    assert.equal(res.status, 201, res.text);
    assert.deepEqual(res.json.configuration, p.proposal.configuration);
  }
  const stale = await plan();
  assert.equal((await save('business_activities', '', 'skipped')).status, 200);
  assert.equal((await approve(stale)).status, 409);
  const cleared = await plan();
  assert.equal(cleared.proposal.can_approve, true);
  assert.deepEqual(cleared.proposal.configuration, manual);
  assert.equal((await approve(cleared)).status, 201);
  const historic = (await call('GET', config + '/revisions/2')).json;
  assert.equal(historic.configuration.activities.length, 13);
  const head = (await plan()).current;
  const restored = await call('POST', config + '/rollback', { ...expected(head), target_revision: 2 });
  assert.equal(restored.status, 201);
  assert.deepEqual(restored.json.configuration, historic.configuration);

  for (const value of ['personal-data،\u00a0health-data, minors', 'none']) {
    assert.equal((await save('sensitive_requirements', value)).status, 200);
  }
  for (const value of ['none، minors', 'minors،، health-data', 'minors, ग्राहक']) {
    assert.equal((await save('sensitive_requirements', value)).status, 400);
  }
  assert.equal((await save('operating_jurisdictions', 'AU-WA،\u202fNZ, GB\ninvalid code')).status, 200);
  assert.equal((await save('business_activities', 'services:،\u00a0Plumbing, repairs\nproducts: , سامان، تجارت\nhybrid: मरम्मत, उपकरण')).status, 200);
  const multilingual = await plan();
  assert.deepEqual(multilingual.proposal.composition.jurisdictions.slice(1).map(item => item.country), ['AU', 'NZ', 'GB', null]);
  assert.deepEqual(multilingual.proposal.configuration.activities.slice(1).map(item => item.label), ['Plumbing, repairs', 'سامان، تجارت', 'मरम्मत, उपकरण']);
  for (const input of [
    ['gh', 'p_', 'a'.repeat(36)].join(''), ['AI', 'za', 'a'.repeat(35)].join(''),
    ['xo', 'xb-', '1234567890-abcdefghij'].join(''), 'admin password is Example42',
    ['key', 'sk', '_live_', 'x'.repeat(6)].join(''), 'client secret = example-value',
  ]) {
    const rejected = await save('tools', input);
    assert.equal(rejected.status, 400);
    assert.equal(rejected.json.code, 'interview_credential');
    assert.ok(!rejected.text.includes(input));
  }
  assert.equal((await save('tools', 'A password is required for our accounting software.')).status, 200);
  assert.equal(readWorkspaceRanking({ text: '{"priorities":[]}' }, ['stock']), null);
});

test('ranking limits share tenant reservations and enforce user and tenant budgets across connections', t => {
  const directory = mkdtempSync(join(tmpdir(), 'workspace-ranking-'));
  const path = join(directory, 'test.db');
  const one = new Database(path), two = new Database(path);
  t.after(() => { one.close(); two.close(); rmSync(directory, { recursive: true, force: true }); });
  const first = createWorkspaceRankingLimit(one), second = createWorkspaceRankingLimit(two);
  const pending = first('tenant-a', 'user-a');
  assert.equal(second('tenant-a', 'user-b').code, 'ranking_busy');
  second('tenant-b', 'user-b').release();
  pending.release();
  for (let i = 1; i < 12; i++) first('tenant-a', 'user-a').release();
  assert.equal(second('tenant-b', 'user-a').code, 'ranking_limit');
  for (let i = 0; i < 8; i++) second('tenant-a', 'user-b').release();
  assert.equal(first('tenant-a', 'user-c').code, 'ranking_limit');
  assert.ok(first('tenant-a', 'user-c').retry > 0);
  first('tenant-b', 'user-c').release();
});

test('ranking returns retry feedback during an in-flight request and times out to deterministic rules', { timeout: 30000 }, async t => {
  let calls = 0, started;
  const received = new Promise(resolve => { started = resolve; });
  const provider = createServer(async (req, res) => {
    for await (const chunk of req) void chunk;
    calls++;
    started();
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.flushHeaders();
  });
  provider.listen(0, '127.0.0.1');
  await once(provider, 'listening');
  t.after(() => { provider.closeAllConnections(); provider.close(); });
  const server = await startServer({
    NODE_ENV: 'production', OPRUN_ADAPTIVE_WORKSPACE_AI: '1', FREE_AI_MODE: '0',
    AI_PROVIDER_BASE_URL: `http://127.0.0.1:${provider.address().port}/v1`,
    AI_PROVIDER_API_KEY: 'synthetic-local-key', AI_PROVIDER_MODEL: 'local-stand-in',
  });
  t.after(() => server.stop());
  const owner = await seedOwner(server);
  const call = (method, url, body) => server.call(method, url, { body, cookie: owner.cookie });
  const { session } = (await call('GET', interview)).json;
  assert.equal((await call('PUT', interview + '/answers/business_activities', {
    value: 'services: Plumbing repairs', revision: session.revision,
  })).status, 200);
  const { proposal } = (await call('GET', config + '/adaptive-proposal')).json;
  const send = () => call('POST', config + '/adaptive-proposal/rank', { consent: true, proposal_token: proposal.proposal_token });
  const pending = send();
  await received;
  const duplicate = await send();
  assert.equal(duplicate.status, 429);
  assert.equal(duplicate.json.code, 'ranking_busy');
  assert.ok(duplicate.json.retry_after > 0);
  const result = await pending;
  assert.equal(result.status, 200, result.text);
  assert.equal(result.json.ok, true);
  assert.equal(result.json.source, 'workspace_rules');
  assert.deepEqual(result.json.priorities, proposal.composition.modules.map(item => item.key));
  assert.equal(calls, 1);
});
