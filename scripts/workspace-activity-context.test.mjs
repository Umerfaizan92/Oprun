import assert from 'node:assert/strict';
import test from 'node:test';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { startServer } from './test-server.mjs';
import { seedOwner } from './visual/session.mjs';
import { verifyAuditChain } from '../src/db.js';

const route = '/api/saas/workspace-configuration';
const interview = '/api/saas/onboarding/interview';
const adaptive = route + '/adaptive-proposal';
const operating = route + '/operating-context';
const exports = '/api/saas/data-export?table=workspace_configuration_revisions';
const expected = row => ({ expected_revision: row.revision, expected_context: row.context });
function check(response, status) {
  assert.equal(response.status, status, response.text);
  return response.json;
}

test('C01: approved activity locations, stable identity, legacy settings, immutable revisions and synthetic recovery', async t => {
  const server = await startServer();
  t.after(() => server.stop());
  const owner = await seedOwner(server);
  const other = await seedOwner(server, { email: 'c01-other@example.test' });
  const db = new Database(server.dbPath);
  t.after(() => db.close());
  const call = (method, path, body, actor = owner) => server.call(method, path, { body, cookie: actor.cookie });
  const at = new Date().toISOString();
  db.prepare("UPDATE organisations SET country='AU',address_state='WA' WHERE id=?").run(owner.org);
  db.prepare("INSERT INTO tenant_customers(id,organisation_id,name,created_at,updated_at) VALUES ('keep',?,'Existing customer',?,?)").run(owner.org, at, at);
  const counts = () => ['background_jobs', 'communication_deliveries', 'organisation_integrations', 'job_payments', 'fin_refunds', 'tenant_customers']
    .map(table => db.prepare(`SELECT count(*) FROM ${table} WHERE organisation_id=?`).pluck().get(owner.org));
  const initialCounts = counts();
  const profile = () => db.prepare('SELECT * FROM organisations WHERE id=?').get(owner.org);
  const originalProfile = profile();
  const legacy = { packs: [{ key: 'manual', label: 'Manual service', industry: 'custom' }],
    activities: [{ key: 'manual', label: 'Manual service', pack_key: 'manual' }] };
  const first = check(await call('GET', route), 200);
  assert.deepEqual(first.configuration.activities, []);
  const manual = check(await call('POST', route + '/approve', { ...expected(first), configuration: legacy }), 201);
  assert.equal(manual.configuration.activities[0].operating_context, undefined);
  const saveActivities = async value => {
    const { session } = check(await call('GET', interview), 200);
    check(await call('PUT', interview + '/answers/business_activities', { value, revision: session.revision }), 200);
  };
  const approve = async () => {
    const draft = check(await call('GET', adaptive), 200);
    return check(await call('POST', adaptive + '/approve', { ...expected(draft.current), consent: true, proposal_token: draft.proposal.proposal_token }), 201);
  };
  await saveActivities('hybrid: Retail installation\nproducts: Retail equipment');
  const plan = await approve();
  const hybrid = plan.configuration.activities.find(item => item.label === 'Retail installation');
  const equipment = plan.configuration.activities.find(item => item.label === 'Retail equipment');
  const declaration = {
    role: 'primary', model: 'hybrid', payer: 'mixed', scope: 'regulated', locations: [
      { code: 'Showroom', mode: 'premises', state: 'reported', country: 'au', region: 'nsw' },
      { code: 'Mobile team', mode: 'mobile', state: 'reported', country: 'AU', region: 'VIC' },
      { code: 'Online', mode: 'online', state: 'conflicting', country: null, region: null },
    ],
  };
  const input = { ...expected(plan), activities: [{ key: hybrid.key, declaration }] };
  const preview = check(await call('POST', operating + '/preview', input), 200);
  const item = preview.configuration.activities.find(item => item.key === hybrid.key);
  assert.equal(item.operating_context.authorisation, 'unverified');
  assert.equal(item.operating_context.readiness, 'regulatory_verification_required');
  assert.equal(item.operating_context.review, 'review_required');
  assert.equal(item.operating_context.declaration.locations[0].region, 'NSW');
  assert.equal(plan.metadata.jurisdiction.region, 'WA');
  assert.equal(item.operating_context.declaration.locations[2].country, null);
  const request = { ...input, consent: true, operating_token: preview.operating_token };
  check(await call('POST', operating + '/preview', { ...input, activities: [{ key: 'foreign', declaration }] }), 400);
  check(await call('POST', operating + '/preview', { ...input, activities: [...input.activities, { key: equipment.key, declaration }] }), 400);
  check(await call('POST', operating + '/preview', { ...input, activities: [{ key: hybrid.key, declaration: { ...declaration, verified: true } }] }), 400);
  check(await call('POST', operating + '/approve', { ...request, activities: [{ key: hybrid.key, declaration: { ...declaration, payer: 'insurer' } }] }), 409);
  check(await call('POST', operating + '/preview', input, other), 409);
  db.prepare("UPDATE memberships SET role='admin' WHERE organisation_id=? AND user_id=?").run(owner.org, owner.uid);
  check(await call('POST', operating + '/approve', request), 403);
  check(await call('GET', exports), 403);
  db.prepare("UPDATE memberships SET role='owner' WHERE organisation_id=? AND user_id=?").run(owner.org, owner.uid);
  const attempts = await Promise.all([call('POST', operating + '/approve', request), call('POST', operating + '/approve', request)]);
  assert.deepEqual(attempts.map(result => result.status).sort(), [201, 409]);
  const approved = attempts.find(result => result.status === 201).json;
  assert.deepEqual(approved.configuration, preview.configuration);

  await saveActivities(`hybrid [${hybrid.key}]: Installation and retail`);
  const renamed = await approve();
  assert.deepEqual(renamed.configuration.activities.map(item => item.key), ['manual', hybrid.key]);
  assert.equal(renamed.configuration.activities[1].label, 'Installation and retail');
  assert.deepEqual(renamed.configuration.activities[1].operating_context, item.operating_context);
  const historic = check(await call('GET', route + '/revisions/' + approved.revision), 200);
  assert.deepEqual(historic.configuration, approved.configuration);
  const restored = check(await call('POST', route + '/rollback', { ...expected(renamed), target_revision: plan.revision }), 201);
  assert.deepEqual(restored.configuration, plan.configuration);
  const replaced = check(await call('POST', route + '/approve', { ...expected(restored), configuration: legacy }), 201);
  assert.equal(replaced.configuration.activities[0].key, 'manual');
  assert.deepEqual(profile(), originalProfile);
  assert.deepEqual(counts(), initialCounts);
  assert.equal(verifyAuditChain(db, owner.org).ok, true);

  const rows = check(await call('GET', exports), 200).tables.workspace_configuration_revisions;
  assert.deepEqual(rows.find(row => row.revision === approved.revision).configuration, approved.configuration);
  assert.match((await call('GET', exports + '&format=csv')).text, /regulatory_verification_required/);
  assert.ok(!JSON.stringify(check(await call('GET', exports, undefined, other), 200)).includes('Showroom'));
  const backup = join(server.temp, 'c01-restored.sqlite');
  await db.backup(backup);
  const recovered = await startServer({ DATABASE_PATH: backup });
  t.after(() => recovered.stop());
  const recoveredHistory = check(await recovered.call('GET', route + '/revisions/' + approved.revision, { cookie: owner.cookie }), 200);
  assert.deepEqual(recoveredHistory.configuration, approved.configuration);
});

test('C01: location declarations remain descriptive across supported and unresolved cases', async () => {
  const { activityContextEdits, applyActivityContext } = await import('../src/workspace-activity-context.js');
  const configuration = { activities: [{ key: 'manual' }, { key: 'other' }] };
  const site = { code: 'مركز القاهرة', mode: 'online', state: 'reported', country: 'EG', region: null };
  const declaration = { role: 'secondary', model: 'services', payer: 'unknown', scope: 'ordinary', locations: [site] };
  const jurisdiction = () => ({ metadata_status: 'unsupported' });
  const edit = input => activityContextEdits.parse([{ key: 'manual', declaration: { ...declaration, ...input } }]);
  assert.equal(applyActivityContext(configuration, edit({}), jurisdiction), true);
  assert.equal(configuration.activities[0].operating_context.readiness, 'research_required');
  for (const [scope, readiness] of [
    ['research', 'research_required'], ['evidence', 'evidence_required'],
    ['regulated', 'regulatory_verification_required'], ['provider', 'provider_approval_required'],
    ['unsupported', 'unsupported_capability'],
  ]) {
    assert.equal(applyActivityContext(configuration, edit({ scope }), jurisdiction), true);
    assert.equal(configuration.activities[0].operating_context.readiness, readiness);
    assert.equal(configuration.activities[0].operating_context.authorisation, 'unverified');
  }
  assert.equal(applyActivityContext(configuration, edit({ model: 'conflicting', locations: [
    { ...site, country: null, state: 'unknown' },
  ] }), jurisdiction), true);
  assert.equal(configuration.activities[0].operating_context.review, 'review_required');
  for (const locations of [[site, { ...site, code: ' ' + site.code }], [{ ...site, state: 'conflicting' }],
    [{ ...site, code: 'ghp_' + 'x'.repeat(24) }]]) {
    assert.throws(() => edit({ locations }));
  }
  assert.deepEqual(configuration.activities[1], { key: 'other' });
});
