import test from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { join } from 'node:path';
import { ACCESS_FEATURES } from '../src/staff-access.js';
import { MODULES, ACTIVATION_SWITCHES } from '../src/module-rules.js';
import { ACTIVATION_CAPABILITIES, canSeeActivationView, planActivationCapabilities } from '../src/workspace-activation-capabilities.js';
import { verifyAuditChain } from '../src/db.js';
import { startServer } from './test-server.mjs';
import { seedOwner } from './visual/session.mjs';

const route = '/api/saas/workspace-activation';
function check(response, status) {
  assert.equal(response.status, status, response.text);
  return response.json;
}

test('registry agrees with module switches, existing roles and navigation permissions', () => {
  const automatic = ACTIVATION_CAPABILITIES.filter(item => item.module);
  assert.deepEqual(automatic.map(item => item.module), ACTIVATION_SWITCHES);
  assert.equal(new Set(ACTIVATION_CAPABILITIES.map(item => item.view)).size, ACTIVATION_CAPABILITIES.length);
  for (const row of ACTIVATION_CAPABILITIES) {
    assert.ok(ACCESS_FEATURES.find(item => item.id === row.feature)?.actions.includes('read'));
    assert.ok(!row.module || MODULES.find(item => item.key === row.module)?.views.includes(row.view));
    if (row.requires) assert.ok(ACCESS_FEATURES.some(item => item.id === row.requires));
  }
  assert.equal(canSeeActivationView('stock', { saas: { role: 'worker' } }, { can: () => true }, ['stock']), false);
  assert.equal(canSeeActivationView('video', { saas: { role: 'manager' } }, { can: () => false }, ['media']), false);
  assert.equal(canSeeActivationView('quotes', { saas: { role: 'manager' } }, { can: (_r, name) => name === 'customers' }, []), false);
  const composition = { modules: MODULES, models: [{ model: 'products' }, { model: 'products' }] };
  const build = (eligibility, settings = { auto: true }, full = true) => planActivationCapabilities({
    composition, broader: true, before: { enabled: [] }, settings, full, eligibility,
  });
  const unavailable = build({ stock_items: true, media: true, localRenderer: false });
  assert.deepEqual(unavailable.enable, ['stock']);
  assert.ok(unavailable.issues.includes('local_renderer_required'));
  assert.ok(unavailable.capabilities.some(item => item.id === 'media' && item.state === 'unavailable'));
  assert.ok(!unavailable.navigation.includes('quotes'));
  assert.ok(!unavailable.navigation.includes('bookings'));
  assert.ok(unavailable.navigation.includes('customers'));
  assert.ok(unavailable.prerequisites.some(item => item.path === 'growth/media'));
  const alreadyEnabled = planActivationCapabilities({
    composition, broader: true, before: { enabled: ['media'] }, settings: { auto: true }, full: true,
    eligibility: { stock_items: true, media: true, localRenderer: false },
  });
  assert.ok(!alreadyEnabled.navigation.includes('video'));
  assert.ok(alreadyEnabled.capabilities.some(item => item.id === 'media' && item.state === 'unavailable'));
  assert.deepEqual(new Set([...automatic.map(item => item.module), ...unavailable.separate_modules]),
    new Set(MODULES.map(item => item.key)));
  assert.ok(unavailable.separate_modules.every(id => unavailable.prerequisites.some(item => item.id === id)));
  assert.deepEqual(build({ stock_items: true, media: false, localRenderer: true }).issues, ['media_capacity']);
  const custom = build({ stock_items: true, media: true, localRenderer: true }, { auto: true, modules: { media: false } });
  assert.deepEqual(custom.enable, ['stock']);
  assert.ok(custom.issues.includes('manual_media_setting'));
  assert.deepEqual(build({}, { auto: true }, false).navigation, []);
});

test('broader consent applies two eligible switches, preserves records and returns historical replay accurately', async t => {
  const server = await startServer({ FFMPEG_PATH: process.execPath });
  t.after(() => server.stop());
  const owner = await seedOwner(server);
  const foreign = await seedOwner(server, { email: 'other@broader.example.test' });
  const db = new Database(server.dbPath);
  t.after(() => db.close());
  const call = (method, path, body, actor = owner) => server.call(method, path, { body, cookie: actor.cookie });
  const at = new Date().toISOString(), original = '{"auto":true,"manual_marker":"keep"}';
  db.prepare('UPDATE organisations SET modules_json=? WHERE id=?').run(original, owner.org);
  db.prepare('INSERT INTO onboarding_profiles(organisation_id,industry_code,services,pipeline_stages_json,updated_at) VALUES (?,?,?,?,?)')
    .run(owner.org, 'legal', '["Custom service"]', '["enquiry","allocation","payment"]', at);
  db.prepare('INSERT INTO tenant_customers(id,organisation_id,name,created_at,updated_at) VALUES (?,?,?,?,?)')
    .run('retained-customer', owner.org, 'Retained customer', at, at);
  const counts = () => ['background_jobs', 'communication_deliveries', 'organisation_integrations', 'job_payments', 'fin_refunds',
    'studio_exports', 'ai_video_jobs', 'tenant_customers'].map(name =>
    db.prepare(`SELECT count(*) FROM ${name} WHERE organisation_id=?`).pluck().get(owner.org));
  const before = counts();
  const interview = '/api/saas/onboarding/interview';
  const plan = '/api/saas/workspace-configuration/adaptive-proposal';
  const { session } = check(await call('GET', interview), 200);
  check(await call('PUT', interview + '/answers/business_activities', {
    revision: session.revision, value: 'services: Plumbing repairs\nproducts: Retail ecommerce store',
  }), 200);
  const draft = check(await call('GET', plan), 200);
  check(await call('POST', plan + '/approve', {
    consent: true, expected_revision: draft.current.revision, expected_context: draft.current.context, proposal_token: draft.proposal.proposal_token,
  }), 201);

  const input = { plan_revision: 1, expected_revision: 0, broader: true };
  const preview = check(await call('POST', route + '/preview', input), 200);
  assert.deepEqual(preview.result.enable, ['stock', 'media']);
  assert.ok(preview.result.navigation.includes('customers') && preview.result.navigation.includes('finreports'));
  assert.equal(new Set(preview.result.navigation).size, preview.result.navigation.length);
  assert.ok(preview.result.issues.includes('mixed_workflow_review'));
  assert.deepEqual(preview.result.stages_added, []);
  const payload = { ...input, token: preview.token, consent: true };
  check(await call('POST', route + '/approve', payload, foreign), 409);
  db.prepare("UPDATE organisation_subscriptions SET status='trialing',payment_status='unpaid',trial_ends_at='2000-01-01' WHERE organisation_id=?")
    .run(owner.org);
  const refusal = check(await call('POST', route + '/approve', payload), 409);
  assert.ok(refusal.issues.includes('subscription_restricted'));
  db.prepare("UPDATE organisation_subscriptions SET status='active',payment_status='paid' WHERE organisation_id=?").run(owner.org);
  const next = check(await call('POST', route + '/preview', input), 200);
  const approval = { ...payload, token: next.token };
  const applied = check(await call('POST', route + '/approve', approval), 201);
  assert.deepEqual(applied.activation.result, next.result);
  assert.deepEqual(check(await call('GET', '/api/saas/me'), 200).workspace_activation_views, next.result.navigation);
  check(await call('GET', '/api/saas/studio-exports'), 200);
  assert.deepEqual(counts(), before);
  assert.equal(check(await call('POST', route + '/approve', approval), 200).state, 'applied');

  const rollback = { plan_revision: 1, expected_revision: 1, rollback_revision: 1 };
  const undo = check(await call('POST', route + '/preview', rollback), 200);
  assert.deepEqual(undo.result.disable, ['stock']);
  assert.ok(undo.result.issues.includes('media_rollback_separate'));
  check(await call('POST', route + '/approve', { ...rollback, token: undo.token, consent: true }), 201);
  const replay = check(await call('POST', route + '/approve', approval), 200);
  assert.equal(replay.state, 'superseded');
  assert.deepEqual(replay.activation, applied.activation);
  check(await call('GET', '/api/saas/stock'), 403);
  check(await call('GET', '/api/saas/studio-exports'), 200);
  assert.deepEqual(counts(), before);
  const exported = check(await call('GET', '/api/saas/data-export?table=workspace_activation_revisions'), 200);
  assert.equal(exported.tables.workspace_activation_revisions.length, 2);
  const copy = join(server.temp, 'broader-history.sqlite');
  await db.backup(copy);
  const restored = await startServer({ DATABASE_PATH: copy });
  try {
    const history = check(await restored.call('GET', route, { cookie: owner.cookie }), 200).history;
    assert.deepEqual(history.map(item => item.state), ['applied', 'superseded']);
    assert.deepEqual(history[1].result, applied.activation.result);
  } finally { await restored.stop(); }
  assert.equal(verifyAuditChain(db, owner.org).ok, true);
});
