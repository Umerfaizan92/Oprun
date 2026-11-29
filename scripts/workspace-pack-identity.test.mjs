import assert from 'node:assert/strict';
import test from 'node:test';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { startServer } from './test-server.mjs';
import { seedOwner } from './visual/session.mjs';

const route = '/api/saas/workspace-configuration';
const adaptive = route + '/adaptive-proposal';
const operating = route + '/operating-context';
const expected = head => ({ expected_revision: head.revision, expected_context: head.context });
const pack = key => ({ key, label: key, industry: 'custom', provider_references: [] });
const config = (entries, empty = []) => ({
  packs: [...new Set([...empty, ...entries.map(([, packKey]) => packKey)])].map(pack),
  activities: entries.map(([key, pack_key, label = key]) => ({ key, pack_key, label })),
});
function status(res, code) {
  assert.equal(res.status, code, res.text);
  return res.json;
}
function blocked(res, key) {
  const result = status(res, 409);
  assert.equal(result.code, 'activity_identity_review');
  assert.deepEqual(result.identity, { kind: 'pack', key });
  assert.equal(result.ok, false);
}
async function harness(t) {
  const server = await startServer();
  t.after(() => server.stop());
  const owner = await seedOwner(server);
  const db = new Database(server.dbPath);
  t.after(() => db.close());
  const call = (method, path, body, actor = owner) => server.call(method, path, { cookie: actor.cookie, body });
  const head = async () => status(await call('GET', route), 200);
  const manual = async (configuration, base) => call('POST', route + '/approve', { ...expected(base ?? await head()), configuration });
  const rollback = async target_revision => call('POST', route + '/rollback', { ...expected(await head()), target_revision });
  const rows = () => db.prepare('SELECT * FROM workspace_configuration_revisions WHERE organisation_id=? ORDER BY revision').all(owner.org);
  const effects = () => ['audit_logs', 'workspace_activation_revisions'].map(table =>
    db.prepare(`SELECT count(*) FROM ${table} WHERE organisation_id=?`).pluck().get(owner.org));
  return { server, owner, db, call, head, manual, rollback, rows, effects };
}

test('F1: retired and same-approval pack reassignment fail atomically, with tenant-local recovery', async t => {
  const h = await harness(t);
  const initial = config([['plumbing','trade-pack']]);
  const one = status(await h.manual(initial), 201);
  const two = status(await h.manual(config([['office','office-pack']])), 201);
  const history = h.rows(), before = h.effects();
  blocked(await h.manual(config([['office','office-pack'],['dental','trade-pack']])), 'trade-pack');
  blocked(await h.manual(config([['retail','office-pack']])), 'office-pack');
  assert.deepEqual(h.rows(), history);
  assert.deepEqual(h.effects(), before);
  assert.deepEqual(await h.head(), two);
  const other = await seedOwner(h.server, { email: 'separate@pack.example.test' });
  const foreignHead = status(await h.call('GET', route, undefined, other), 200);
  status(await h.call('POST', route + '/approve', {
    ...expected(foreignHead), configuration: config([['dentist','trade-pack']]),
  }, other), 201);
  const restored = status(await h.rollback(one.revision), 201);
  assert.deepEqual(restored.configuration, initial);
  status(await h.manual(config([['plumbing','trade-pack','Plumbing renamed'],['repair','trade-pack']])), 201);
  blocked(await h.manual(config([['repair','trade-pack']])), 'trade-pack');
  assert.deepEqual(h.rows().slice(0, 2), history);
});

test('F1: first associations survive sharing, concurrency, empty snapshots and generated pack retirement', async t => {
  const h = await harness(t);
  const empty = status(await h.manual(config([], ['trade-pack'])), 201);
  const shared = status(await h.manual(config([['one','trade-pack'],['two','trade-pack']])), 201);
  const configuration = config([['later','trade-pack'],['two','trade-pack','Renamed']]);
  const peer = await startServer({ DATABASE_PATH: h.server.dbPath });
  t.after(() => peer.stop());
  const [a,b] = await Promise.all([h.manual(configuration, shared), peer.call('POST', route + '/approve', {
    cookie: h.owner.cookie, body: { ...expected(shared), configuration },
  })]);
  assert.deepEqual([a.status,b.status].sort(), [201,409]);
  blocked(await h.manual(config([['later','trade-pack'],['replacement','trade-pack']])), 'trade-pack');
  status(await h.rollback(empty.revision), 201);
  blocked(await h.manual(config([['replacement','trade-pack']])), 'trade-pack');
  status(await h.rollback(shared.revision), 201);
  status(await h.manual(config([['two','trade-pack'],['one','trade-pack']])), 201);

  const iv = '/api/saas/onboarding/interview';
  const { session } = status(await h.call('GET', iv), 200);
  status(await h.call('PUT', iv + '/answers/business_activities', { revision: session.revision, value: 'services: Independent business' }), 200);
  const d = status(await h.call('GET', adaptive), 200);
  const approved = status(await h.call('POST', adaptive + '/approve', {
    ...expected(d.current), proposal_token: d.proposal.proposal_token, consent: true,
  }), 201);
  const generated = approved.configuration.activities.find(item => item.label === 'Independent business');
  assert.match(generated.pack_key, /^activity-r/);
  status(await h.manual(config([['one','trade-pack'],['two','trade-pack']])), 201);
  blocked(await h.manual(config([['two','trade-pack'],['fresh',generated.pack_key]])), generated.pack_key);
});

test('F1: legacy pack laundering is quarantined across all approval routes and after restore', async t => {
  const h = await harness(t);
  const base = await h.head();
  const histories = [
    config([['office','office-pack']]),
    config([['office','office-pack'],['original','trade-pack']]),
    config([['office','office-pack'],['original','trade-pack'],['share','trade-pack']]),
    config([['office','office-pack'],['share','trade-pack']]),
  ];
  const insert = h.db.prepare(`INSERT INTO workspace_configuration_revisions
    (organisation_id,revision,schema_version,configuration_json,metadata_json,context_hash,approved_by,approved_at,restored_from)
    VALUES (?,?,1,?,?,?,?,?,NULL)`);
  histories.forEach((configuration, i) => insert.run(h.owner.org, i+1, JSON.stringify(configuration),
    JSON.stringify(base.metadata), base.context, h.owner.uid, new Date().toISOString()));
  const before = h.rows(), effects = h.effects();
  const draft = status(await h.call('GET', adaptive), 200);
  assert.equal(draft.proposal.can_approve, false);
  assert.deepEqual(draft.proposal.identity, { kind: 'pack', key: 'trade-pack' });
  blocked(await h.call('POST', adaptive + '/approve', {
    ...expected(draft.current), proposal_token: draft.proposal.proposal_token, consent: true,
  }), 'trade-pack');
  blocked(await h.manual(config([['office','office-pack'],['share','trade-pack'],['new','trade-pack']])), 'trade-pack');
  blocked(await h.rollback(2), 'trade-pack');
  const edit = { ...expected(draft.current), activities: [{ key: 'office', declaration: {
    role: 'primary', model: 'services', payer: 'unknown', scope: 'ordinary', locations: [],
  } }] };
  blocked(await h.call('POST', operating + '/preview', edit), 'trade-pack');
  blocked(await h.call('POST', operating + '/approve', { ...edit, consent: true, operating_token: '0'.repeat(64) }), 'trade-pack');
  assert.deepEqual(h.rows(), before);
  assert.deepEqual(h.effects(), effects);

  const backup = join(h.server.temp, 'pack-identity-restored.sqlite');
  await h.db.backup(backup);
  const restored = await startServer({ DATABASE_PATH: backup });
  t.after(() => restored.stop());
  const post = (suffix, body) => restored.call('POST', route + suffix, { cookie: h.owner.cookie, body });
  blocked(await post('/rollback', { ...expected(draft.current), target_revision: 2 }), 'trade-pack');
  const recovered = status(await post('/rollback', { ...expected(draft.current), target_revision: 1 }), 201);
  assert.deepEqual(recovered.configuration, histories[0]);
  blocked(await post('/approve', { ...expected(recovered), configuration: config([['share-replacement','trade-pack']]) }), 'trade-pack');
  status(await post('/approve', { ...expected(recovered), configuration: config([['office','office-pack'],['new','fresh-pack']]) }), 201);
});
