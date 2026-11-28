import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { verifyAuditChain } from '../src/db.js';
import { startServer } from './test-server.mjs';
import { seedOwner } from './visual/session.mjs';

const base = '/api/saas/workspace-activation';
const interview = '/api/saas/onboarding/interview';
const adaptive = '/api/saas/workspace-configuration/adaptive-proposal';

function response(result, status) {
  assert.equal(result.status, status, result.text);
  return result.json;
}

async function fixture(t) {
  const server = await startServer();
  t.after(() => server.stop());
  const owner = await seedOwner(server);
  const db = new Database(server.dbPath);
  t.after(() => db.close());
  const call = (method, path, body, actor = owner, headers) => server.call(method, path, { cookie: actor.cookie, body, headers });
  const at = new Date().toISOString();
  const original = '{"auto":true,"manual_marker":"keep"}';
  db.prepare('UPDATE organisations SET modules_json=? WHERE id=?').run(original, owner.org);
  db.prepare('INSERT INTO onboarding_profiles(organisation_id,industry_code,services,pipeline_stages_json,updated_at) VALUES (?,?,?,?,?)')
    .run(owner.org, 'legal', '["Custom service"]', '["enquiry","allocation","payment"]', at);
  const account = () => ({
    modules: db.prepare('SELECT modules_json FROM organisations WHERE id=?').pluck().get(owner.org),
    profile: db.prepare('SELECT * FROM onboarding_profiles WHERE organisation_id=?').get(owner.org),
  });

  async function approvePlan(activities = 'services: Plumbing repairs\nproducts: Retail supplies\nhybrid: Fittings and installation') {
    const { session } = response(await call('GET', interview), 200);
    response(await call('PUT', interview + '/answers/business_activities', { value: activities, revision: session.revision }), 200);
    const { current, proposal } = response(await call('GET', adaptive), 200);
    return response(await call('POST', adaptive + '/approve', {
      consent: true, expected_revision: current.revision, expected_context: current.context, proposal_token: proposal.proposal_token,
    }), 201);
  }
  const selection = (expected_revision, workflow = null, rollback_revision = null, plan_revision = 1) =>
    ({ expected_revision, workflow, rollback_revision, plan_revision });
  const preview = async input => response(await call('POST', base + '/preview', input), 200);
  const commit = (input, token) => ({ ...input, token, consent: true });
  return { server, owner, db, call, approvePlan, at, original, account, selection, preview, commit };
}

test('explicit activation binds the owner, plan, live settings and eligibility, with atomic recovery and immutable history', async t => {
  const f = await fixture(t);
  const { server, owner, db, call, selection, preview, commit, account, approvePlan } = f;
  const baseline = account();
  const other = await seedOwner(server, { email: 'other@activation.example.test' });
  const admin = await seedOwner(server, { email: 'admin@activation.example.test' });
  const staff = await seedOwner(server, { email: 'staff@activation.example.test' });
  const member = db.prepare("INSERT INTO memberships(organisation_id,user_id,role,created_at) VALUES (?,?,?,?)");
  member.run(owner.org, admin.uid, 'admin', f.at);
  member.run(owner.org, staff.uid, 'worker', f.at);
  const headers = { 'X-Organisation-Id': owner.org };
  const work = randomUUID();
  db.prepare("INSERT INTO work_orders(id,organisation_id,title,start_at,status,created_at,updated_at) VALUES (?,?,?,?,?,?,?)")
    .run(work, owner.org, 'Preserved work', f.at, 'pending', f.at, f.at);
  const countEffects = () => ['background_jobs', 'job_payments', 'fin_refunds', 'organisation_integrations', 'communication_deliveries']
    .map(table => db.prepare(`SELECT COUNT(*) FROM ${table} WHERE organisation_id=?`).pluck().get(owner.org));
  const beforeEffects = countEffects();
  response(await call('POST', base + '/preview', selection(0)), 409);
  assert.equal((await approvePlan()).revision, 1);
  assert.deepEqual(account(), baseline, 'descriptive plan never activates live settings');
  response(await call('GET', '/api/saas/stock'), 403);
  const mixed = await preview(selection(0));
  assert.deepEqual(mixed.result.enable, ['stock']);
  assert.equal(mixed.result.workflows.length, 3);
  assert.ok(mixed.result.issues.includes('mixed_workflow_review'));
  assert.deepEqual(mixed.result.stages_added, []);
  assert.ok(mixed.result.restrictions.includes('provider_verification'));
  assert.ok(mixed.result.separate_modules.includes('receptionist'));

  const input = selection(0, 'services');
  const candidate = await preview(input);
  assert.deepEqual(candidate.result.before.pipeline, ['enquiry', 'allocation', 'payment']);
  assert.ok(candidate.result.after.pipeline.includes('allocation'));
  assert.ok(candidate.result.stages_added.includes('booking'));
  assert.deepEqual(candidate.result.navigation, ['stock']);
  const payload = commit(input, candidate.token);
  response(await call('POST', base + '/approve', { ...payload, consent: false }), 400);
  response(await call('POST', base + '/approve', payload, admin, headers), 403);
  response(await call('POST', base + '/approve', payload, staff, headers), 403);
  response(await call('POST', base + '/approve', payload, other, headers), 403);
  response(await call('POST', base + '/approve', payload, other), 409);

  db.prepare("UPDATE memberships SET role='admin' WHERE organisation_id=? AND user_id=?").run(owner.org, owner.uid);
  response(await call('POST', base + '/approve', payload), 403);
  db.prepare("UPDATE memberships SET role='owner' WHERE organisation_id=? AND user_id=?").run(owner.org, owner.uid);

  db.prepare("UPDATE organisations SET modules_json=? WHERE id=?").run('{"auto":true,"manual_marker":"new"}', owner.org);
  response(await call('POST', base + '/approve', payload), 409);
  db.prepare('UPDATE organisations SET modules_json=? WHERE id=?').run(f.original, owner.org);

  db.exec(`CREATE TRIGGER synthetic_activation_failure BEFORE INSERT ON workspace_activation_revisions
    BEGIN SELECT RAISE(ABORT,'synthetic activation failure'); END`);
  const fail = response(await call('POST', base + '/approve', payload), 500);
  assert.equal(fail.state, 'failed');
  assert.deepEqual(account(), baseline);
  assert.equal(response(await call('GET', base), 200).history.length, 0);
  db.exec('DROP TRIGGER synthetic_activation_failure');

  const peer = await startServer({ DATABASE_PATH: server.dbPath });
  try {
    const requests = await Promise.all([
      call('POST', base + '/approve', payload),
      peer.call('POST', base + '/approve', { cookie: owner.cookie, body: payload }),
    ]);
    assert.deepEqual(requests.map(item => item.status).sort(), [200, 201]);
    const [applied, retry] = requests.map(item => item.json).sort((a, b) => Number(a.replayed) - Number(b.replayed));
    assert.equal(retry.replayed, true);
    assert.deepEqual(applied.activation, retry.activation);
    assert.deepEqual(applied.activation.result, candidate.result);
  } finally { await peer.stop(); }

  assert.equal(JSON.parse(account().modules).manual_marker, 'keep');
  response(await call('GET', '/api/saas/stock'), 200);
  assert.deepEqual(response(await call('GET', '/api/saas/me'), 200).workspace_activation_views, ['stock']);
  assert.deepEqual(response(await call('GET', '/api/saas/me', undefined, staff, headers), 200).workspace_activation_views, []);
  response(await call('GET', '/api/saas/stock', undefined, staff, headers), 403);
  const memberCreated = db.prepare('SELECT created_at FROM memberships WHERE organisation_id=? AND user_id=?').pluck().get(owner.org, admin.uid);
  db.prepare(`INSERT INTO staff_access_policies (organisation_id,user_id,membership_created_at,mode,grants_json,updated_by,updated_at)
    VALUES (?,?,?,'custom','[]',?,?)`).run(owner.org, admin.uid, memberCreated, owner.uid, f.at);
  response(await call('GET', '/api/saas/stock', undefined, admin, headers), 403);
  assert.deepEqual(response(await call('GET', '/api/saas/me', undefined, admin, headers), 200).workspace_activation_views, []);
  assert.equal(db.prepare('SELECT title FROM work_orders WHERE organisation_id=? AND id=?').pluck().get(owner.org, work), 'Preserved work');
  assert.deepEqual(countEffects(), beforeEffects);
  assert.equal(verifyAuditChain(db, owner.org).ok, true);

  const exportPath = '/api/saas/data-export?table=workspace_activation_revisions';
  const exported = response(await call('GET', exportPath), 200).tables.workspace_activation_revisions;
  assert.equal(exported.length, 1);
  assert.equal(exported[0].approved_by, owner.uid);
  assert.doesNotMatch(JSON.stringify(exported), /preview_token|account_before|account_after|manual_marker/);
  assert.deepEqual(response(await call('GET', exportPath, undefined, other), 200).tables.workspace_activation_revisions, []);
  response(await call('GET', exportPath, undefined, admin, headers), 403);
  assert.match((await call('GET', exportPath + '&format=csv')).text, /plan_revision/);
  assert.throws(() => db.exec('UPDATE workspace_activation_revisions SET approved_by=\'other\''), /immutable/);

  const backup = join(server.temp, 'activation-backup.sqlite');
  await db.backup(backup);
  const restored = await startServer({ DATABASE_PATH: backup });
  try {
    const saved = response(await restored.call('GET', base, { cookie: owner.cookie }), 200);
    assert.deepEqual(saved.history[0].result, exported[0].result);
    assert.equal(saved.history[0].state, 'applied');
    const copied = new Database(backup, { readonly: true });
    try { assert.equal(verifyAuditChain(copied, owner.org).ok, true); }
    finally { copied.close(); }
  } finally { await restored.stop(); }

  const rollback = selection(1, null, 1);
  const undo = await preview(rollback);
  assert.deepEqual(undo.result.disable, ['stock']);
  assert.ok(undo.result.issues.includes('pipeline_rollback_separate'));
  const item = randomUUID();
  db.prepare('INSERT INTO stock_items(id,organisation_id,name,created_at,updated_at) VALUES (?,?,?,?,?)')
    .run(item, owner.org, 'Keep this stock', f.at, f.at);
  response(await call('POST', base + '/approve', commit(rollback, undo.token)), 409);
  const retain = await preview(rollback);
  assert.deepEqual(retain.result.disable, []);
  assert.ok(retain.result.issues.includes('stock_records_preserved'));
  response(await call('POST', base + '/approve', commit(rollback, retain.token)), 201);
  assert.deepEqual(account().profile.pipeline_stages_json, JSON.stringify(candidate.result.after.pipeline));
  response(await call('GET', '/api/saas/stock'), 200);
  assert.equal(db.prepare('SELECT name FROM stock_items WHERE id=?').pluck().get(item), 'Keep this stock');
  assert.deepEqual(response(await call('GET', base), 200).history.map(row => row.state), ['applied', 'superseded']);
  assert.equal(verifyAuditChain(db, owner.org).ok, true);
});

test('subscription, manual settings, changed plans and safe operational rollback', async t => {
  const { call, owner, db, approvePlan, preview, selection, commit, original, account } = await fixture(t);
  await approvePlan();
  db.prepare("UPDATE organisations SET modules_json='{\"modules\":{\"stock\":false}}' WHERE id=?").run(owner.org);
  db.prepare("UPDATE onboarding_profiles SET pipeline_stages_json='[]' WHERE organisation_id=?").run(owner.org);
  const legacy = await preview(selection(0, 'services'));
  assert.ok(legacy.result.before.pipeline.includes('allocation'));
  assert.deepEqual(legacy.result.stages_added, []);
  db.prepare("UPDATE onboarding_profiles SET pipeline_stages_json=? WHERE organisation_id=?")
    .run('["enquiry","allocation","payment"]', owner.org);
  const manual = await preview(selection(0));
  assert.ok(manual.result.issues.includes('manual_stock_setting'));
  assert.deepEqual(manual.result.enable, []);
  db.prepare('UPDATE organisations SET modules_json=? WHERE id=?').run(original, owner.org);
  const prior = await preview(selection(0));
  db.prepare("UPDATE organisation_subscriptions SET payment_status='unpaid',status='trialing',trial_ends_at='2000-01-01T00:00:00.000Z' WHERE organisation_id=?").run(owner.org);
  response(await call('POST', base + '/approve', commit(selection(0), prior.token)), 409);
  const expired = await preview(selection(0));
  assert.equal(expired.state, 'blocked');
  assert.ok(expired.result.issues.includes('subscription_restricted'));
  db.prepare("UPDATE organisation_subscriptions SET payment_status='paid',status='active' WHERE organisation_id=?").run(owner.org);
  const oldPlan = await preview(selection(0));
  await approvePlan('products: Retail spare parts');
  response(await call('POST', base + '/approve', commit(selection(0), oldPlan.token)), 409);
  const revised = selection(0, null, null, 2);
  const enable = await preview(revised);
  response(await call('POST', base + '/approve', commit(revised, enable.token)), 201);
  const undoInput = selection(1, null, 1, 2);
  const undo = await preview(undoInput);
  assert.deepEqual(undo.result.disable, ['stock']);
  response(await call('POST', base + '/approve', commit(undoInput, undo.token)), 201);
  assert.equal(account().modules, original);
  response(await call('GET', '/api/saas/stock'), 403);

  const nextInput = selection(2, null, null, 2);
  const redo = await preview(nextInput);
  response(await call('POST', base + '/approve', commit(nextInput, redo.token)), 201);
  db.prepare("UPDATE organisations SET modules_json='{\"modules\":{\"stock\":true},\"manual\":true}' WHERE id=?").run(owner.org);
  const staleRollback = response(await call('POST', base + '/preview', selection(3, null, 3, 2)), 409);
  assert.equal(staleRollback.code, 'manual_changes');
  assert.equal(response(await call('GET', base), 200).history[0].state, 'superseded');
});
