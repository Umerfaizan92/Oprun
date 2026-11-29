import assert from 'node:assert/strict';
import test from 'node:test';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { startServer } from './test-server.mjs';
import { seedOwner } from './visual/session.mjs';

const R = '/api/saas/workspace-configuration';
const AP = R + '/adaptive-proposal';
const OC = R + '/operating-context';
const IV = '/api/saas/onboarding/interview';
const expectation = row => ({ expected_revision: row.revision, expected_context: row.context });
const configuration = (key, label = 'Manual') => ({
  packs: [{ key, label, industry: 'custom', provider_references: [] }],
  activities: [{ key, label, pack_key: key }],
});
function check(res, status) {
  assert.equal(res.status, status, res.text);
  return res.json;
}
function fixture(db, row, actor, revision, data) {
  db.prepare(`INSERT INTO workspace_configuration_revisions
    (organisation_id,revision,schema_version,configuration_json,metadata_json,context_hash,approved_by,approved_at,restored_from)
    VALUES (?,?,1,?,?,?,?,?,NULL)`).run(actor.org, revision, JSON.stringify(data), JSON.stringify(row.metadata),
    row.context, actor.uid, new Date().toISOString());
}

test('N1: namespace reservation, historical exclusion, explicit rollback, isolation and restored history', async t => {
  const server = await startServer();
  t.after(() => server.stop());
  const first = await seedOwner(server, { email: 'n1-a@refine.example.test' });
  const second = await seedOwner(server, { email: 'n1-b@refine.example.test' });
  const db = new Database(server.dbPath);
  t.after(() => db.close());
  const call = (method, path, body, actor = first) => server.call(method, path, { cookie: actor.cookie, body });
  const initial = check(await call('GET', R), 200);
  const foreign = check(await call('GET', R, undefined, second), 200);
  const historicalKey = 'activity-r3-0';
  for (const key of [historicalKey, 'activity-r99999-9']) {
    assert.equal(check(await call('POST', R + '/approve', { ...expectation(initial), configuration: configuration(key) }), 409).code,
      'activity_identity_review');
  }
  check(await call('POST', R + '/approve', { ...expectation(initial), configuration: {
    packs: configuration(historicalKey).packs, activities: [],
  } }), 409);
  fixture(db, initial, first, 1, configuration(historicalKey, 'Old manual claimant'));
  const revision1 = check(await call('GET', R), 200);
  const legacy = check(await call('POST', R + '/approve', { ...expectation(revision1), configuration: configuration('manual') }), 201);
  check(await call('POST', R + '/approve', { ...expectation(legacy), configuration: configuration(historicalKey) }), 409);
  // A historically issued key must also be excluded by adaptive generation at its original target revision.
  const { session } = check(await call('GET', IV), 200);
  check(await call('PUT', IV + '/answers/business_activities', { revision: session.revision, value: 'services: New activity' }), 200);
  const draft = check(await call('GET', AP), 200);
  assert.equal(draft.proposal.configuration.activities.find(item => item.label === 'New activity').key, 'activity-r3-1');
  const approval = { ...expectation(draft.current), proposal_token: draft.proposal.proposal_token, consent: true };
  const peer = await startServer({ DATABASE_PATH: server.dbPath });
  t.after(() => peer.stop());
  const results = await Promise.all([call('POST', AP + '/approve', approval),
    peer.call('POST', AP + '/approve', { cookie: first.cookie, body: approval })]);
  assert.deepEqual(results.map(res => res.status).sort(), [201, 409]);
  const approved = results.find(res => res.status === 201).json;
  const rolled = check(await call('POST', R + '/rollback', { ...expectation(approved), target_revision: 1 }), 201);
  assert.deepEqual(rolled.configuration, revision1.configuration);
  check(await call('POST', R + '/approve', { ...expectation(rolled), configuration: configuration('manual') }), 409);
  check(await call('POST', R + '/approve', { ...expectation(foreign), configuration: configuration('manual') }, second), 201);
  const backup = join(server.temp, 'n1-restore.sqlite');
  await db.backup(backup);
  const recovered = await startServer({ DATABASE_PATH: backup });
  t.after(() => recovered.stop());
  check(await recovered.call('POST', R + '/approve', { cookie: first.cookie,
    body: { ...expectation(rolled), configuration: configuration('manual', 'Different activity') } }), 409);
});

test('N1: historical reassignment is flagged instead of being carried into a new revision', async t => {
  const server = await startServer();
  t.after(() => server.stop());
  const owner = await seedOwner(server, { email: 'ambiguous@refine.example.test' });
  const call = (method, path, body) => server.call(method, path, { cookie: owner.cookie, body });
  const head = check(await call('GET', R), 200);
  const db = new Database(server.dbPath);
  t.after(() => db.close());
  const key = 'activity-r3-0';
  fixture(db, head, owner, 1, configuration(key, 'Old claimant'));
  fixture(db, head, owner, 2, configuration('another'));
  fixture(db, head, owner, 3, configuration(key, 'New claimant'));
  const draft = check(await call('GET', AP), 200);
  assert.equal(draft.proposal.identity_review, true);
  const input = { ...expectation(draft.current), target_revision: 1 };
  assert.equal(check(await call('POST', R + '/rollback', input), 409).code, 'activity_identity_review');
  assert.equal(check(await call('GET', R + '/revisions/1'), 200).configuration.activities[0].label, 'Old claimant');
  assert.equal(check(await call('GET', R + '/revisions/3'), 200).configuration.activities[0].label, 'New claimant');
  check(await call('POST', R + '/rollback', { ...input, target_revision: 2 }), 201);
});

test('N2: private location labels are refused at both endpoints without echoing input', async t => {
  const server = await startServer();
  t.after(() => server.stop());
  const owner = await seedOwner(server, { email: 'label@refine.example.test' });
  const call = (method, path, body) => server.call(method, path, { cookie: owner.cookie, body });
  const initial = check(await call('GET', R), 200);
  const head = check(await call('POST', R + '/approve', { ...expectation(initial), configuration: configuration('manual') }), 201);
  const input = code => ({ ...expectation(head), activities: [{ key: 'manual', declaration: {
    role: 'primary', model: 'services', payer: 'unknown', scope: 'ordinary',
    locations: [{ code, mode: 'premises', state: 'reported', country: 'AU', region: 'WA' }],
  } }] });
  const valid = ['Warehouse 12345', 'A-203', 'مستودع ٢٣', 'गोदाम 14', 'کراچی 17'];
  for (const code of valid) check(await call('POST', OC + '/preview', input(code)), 200);
  const { operating_token } = check(await call('POST', OC + '/preview', input(valid[0])), 200);
  for (const code of ['0412 345 678', '٠٤١٢ ٣٤٥ ٦٧٨', '12 Smith Street Perth', 'person@example.test', 'ghp_' + 'x'.repeat(23)]) {
    for (const [suffix, payload] of [['preview', input(code)], ['approve', { ...input(code), consent: true, operating_token }]]) {
      const response = await call('POST', OC + '/' + suffix, payload);
      assert.equal(check(response, 400).code, 'location_label_private');
      assert.ok(!response.text.includes(code) && !server.log().includes(code));
    }
  }
  const approved = check(await call('POST', OC + '/approve', { ...input(valid[0]), consent: true, operating_token }), 201);
  assert.equal(approved.configuration.activities[0].operating_context.authorisation, 'unverified');
});
