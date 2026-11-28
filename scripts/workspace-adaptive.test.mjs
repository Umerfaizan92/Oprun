import test from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { verifyAuditChain } from '../src/db.js';
import { readWorkspaceRanking } from '../src/workspace-composition.js';
import { startServer } from './test-server.mjs';
import { seedOwner } from './visual/session.mjs';

const interview = '/api/saas/onboarding/interview';
const config = '/api/saas/workspace-configuration';
const draft = config + '/adaptive-proposal';

function check(response, status) {
  assert.equal(response.status, status, response.text);
  return response.json;
}

test('adaptive interview resumes, composes activities, and preserves tenant authority and live settings', async t => {
  const server = await startServer();
  t.after(() => server.stop());
  const owner = await seedOwner(server);
  const foreign = await seedOwner(server, { email: 'foreign@adaptive.example.test' });
  const staff = await seedOwner(server, { email: 'staff@adaptive.example.test' });
  const db = new Database(server.dbPath);
  t.after(() => db.close());
  const modules = '{"modules":{"stock":false},"custom_marker":"keep"}';
  db.prepare("UPDATE organisations SET country='AU',address_state='WA',modules_json=? WHERE id=?").run(modules, owner.org);
  db.prepare("INSERT INTO memberships (organisation_id,user_id,role,created_at) VALUES (?,?,'admin',?)")
    .run(owner.org, staff.uid, new Date().toISOString());
  const call = (method, url, body, actor = owner, headers) => server.call(method, url, { body, cookie: actor.cookie, headers });
  const get = async () => check(await call('GET', draft), 200);
  let session = check(await call('GET', interview), 200).session;
  const save = async (key, value, state = 'answered', expected = 200) => {
    const latest = check(await call('PUT', interview + '/answers/' + key, { value, state, revision: session.revision }), expected);
    if (expected === 200) session = latest.session;
    return latest;
  };
  const approve = plan => ({ expected_revision: plan.current.revision, expected_context: plan.current.context, proposal_token: plan.proposal.proposal_token, consent: true });

  await save('funding', '', 'unknown');
  await save('reporting_needs', '', 'skipped');
  await save('operating_jurisdictions', '', 'conflicting');
  const resumed = check(await call('GET', interview), 200).session;
  assert.equal(resumed.step, session.step);
  assert.equal(resumed.answers.funding.state, 'unknown');
  assert.equal(resumed.answers.reporting_needs.state, 'skipped');
  assert.equal(resumed.answers.operating_jurisdictions.state, 'conflicting');
  await save('operating_jurisdictions', 'AU-WA\nGB\nAU-unknown\nnot sure');
  assert.equal(session.answers.operating_jurisdictions.corrections, 1);
  await save('sensitive_requirements', 'Person with private case details', 'answered', 400);
  await save('sensitive_requirements', 'health-data, regulated-work');
  await save('tools', ['whsec', 'generatedsyntheticsecret'].join('_'), 'answered', 400);
  await save('business_activities', 'services: Legal services\nproducts: Retail supplies\nhybrid: Dental clinic equipment');
  const stale = await get();
  assert.equal(stale.proposal.configuration.activities.length, 3);
  const c = stale.proposal.composition;
  assert.deepEqual(c.models.map(row => row.model), ['services', 'products', 'hybrid']);
  assert.equal(new Set(c.modules.map(row => row.key)).size, c.modules.length);
  assert.ok(c.modules.some(row => row.mixed));
  assert.ok(c.unresolved.some(row => row.key === 'workflow_composition'));
  assert.ok(c.jurisdictions.some(row => row.status === 'unknown'));
  assert.ok(c.jurisdictions.some(row => row.country === 'GB' && row.status === 'unsupported'));
  assert.equal(c.regulated_capabilities, 'restricted');
  assert.ok(c.integrations.every(row => row.eligibility === 'requires_verification'));
  assert.ok(!JSON.stringify(c).includes('health-data'));
  assert.equal(stale.proposal.navigation.some(row => row.key === 'stock'), false);
  assert.equal(stale.ai_available, false);

  check(await call('GET', draft, undefined, staff, { 'X-Organisation-Id': owner.org }), 403);
  check(await call('GET', draft, undefined, owner, { 'X-Organisation-Id': foreign.org }), 403);
  assert.deepEqual(check(await call('GET', draft, undefined, foreign), 200).proposal.configuration.activities, []);
  check(await call('POST', draft + '/rank', { consent: true, proposal_token: stale.proposal.proposal_token }), 409);
  check(await call('POST', draft + '/approve', { ...approve(stale), consent: false }), 400);
  check(await call('POST', draft + '/approve', { ...approve(stale), staff_grants: ['payments.approve'] }), 400);
  await save('funding', 'Business income');
  check(await call('POST', draft + '/approve', approve(stale)), 409);
  const fresh = await get();
  const peer = await startServer({ DATABASE_PATH: server.dbPath });
  try {
    const [a, b] = await Promise.all([
      call('POST', draft + '/approve', approve(fresh)),
      peer.call('POST', draft + '/approve', { body: approve(fresh), cookie: owner.cookie }),
    ]);
    assert.deepEqual([a.status, b.status].sort(), [201, 409]);
    assert.equal([a, b].find(result => result.status === 201).json.approved_by, owner.uid);
  } finally {
    await peer.stop();
  }
  await save('business_activities', 'services: Legal services\nservices: Legal services');
  check(await call('POST', draft + '/approve', approve(await get())), 400);
  await save('business_activities', 'services: Legal services\nproducts: Retail supplies\nhybrid: Dental clinic equipment\nproducts: Workshop tools');
  check(await call('POST', draft + '/approve', approve(await get())), 201);

  db.prepare("UPDATE memberships SET role='admin' WHERE organisation_id=? AND user_id=?").run(owner.org, owner.uid);
  check(await call('POST', config + '/rollback', { expected_revision: 2, expected_context: fresh.current.context, target_revision: 1 }), 403);
  db.prepare("UPDATE memberships SET role='owner' WHERE organisation_id=? AND user_id=?").run(owner.org, owner.uid);
  const restored = check(await call('POST', config + '/rollback', { expected_revision: 2, expected_context: fresh.current.context, target_revision: 1 }), 201);
  assert.equal(restored.restored_from, 1);
  assert.equal(restored.configuration.activities.length, 3);
  assert.deepEqual(check(await call('GET', config + '/revisions'), 200).revisions.map(row => row.revision), [3, 2, 1]);
  check(await call('GET', config + '/revisions/1', undefined, foreign), 404);
  const exportData = check(await call('GET', '/api/saas/data-export?table=workspace_configuration_revisions'), 200);
  assert.equal(exportData.tables.workspace_configuration_revisions[0].metadata.composition.models.length, 3);
  assert.equal(db.prepare('SELECT modules_json FROM organisations WHERE id=?').pluck().get(owner.org), modules);
  assert.equal(db.prepare('SELECT count(*) FROM organisation_integrations WHERE organisation_id=?').pluck().get(owner.org), 0);
  assert.equal(verifyAuditChain(db, owner.org).ok, true);
  assert.doesNotMatch(JSON.stringify(db.prepare('SELECT metadata_json FROM audit_logs WHERE organisation_id=?').all(owner.org)), /health-data|generatedsyntheticsecret/);
});

test('AI module rankings reject malformed, unauthorised and duplicate output', () => {
  const allowed = ['stock', 'meetings'];
  const rank = value => readWorkspaceRanking({ text: JSON.stringify(value) }, allowed);
  assert.equal(readWorkspaceRanking({ text: 'malformed' }, allowed), null);
  assert.equal(rank({ priorities: ['stock'], grants: ['payments.approve'] }), null);
  assert.equal(rank({ priorities: ['growth'] }), null);
  assert.equal(rank({ priorities: ['stock', 'stock'] }), null);
  assert.deepEqual(rank({ priorities: ['meetings', 'stock'] }), ['meetings', 'stock']);
});
