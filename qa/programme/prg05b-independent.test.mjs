// Claude independent PRG-05B acceptance (Checkpoint 043). Mandatory, bounded tests adding coverage beyond the
// implementer's suite: activation races across processes with different selections; duplicate replay after
// demotion, expiry and supersession, and cross-tenant replay without disclosure; staff navigation and Stock API for
// manager, delegated worker and revoked policies; owner module reset; subscription change; pipeline canonical,
// conflicting, legacy and per-model stage additions with records preserved; rollback races, failure, restricted
// subscription and revoked permissions; startup integrity refusal; upgrades from main 234f56d and PRG-05A 2c206a3
// databases; checksum-verified Litestream restore with idempotent replay. Synthetic local data only.
// Run with NODE_ENV and OPRUN_TEST_STRIPE_COMPAT unset; LITESTREAM_BIN, OPRUN_MAIN_TREE (234f56d) and
// OPRUN_PRG05A_ORIGINAL_TREE (2c206a3) set.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as sleep } from 'node:timers/promises';
import Database from 'better-sqlite3';
import { verifyAuditChain } from '../../src/db.js';
import { startServer } from '../../scripts/test-server.mjs';
import { seedOwner } from '../../scripts/visual/session.mjs';

const BASE = '/api/saas/workspace-activation';
const IV = '/api/saas/onboarding/interview';
const AP = '/api/saas/workspace-configuration/adaptive-proposal';
const LITESTREAM_SHA256 = 'bbd8b9baa5bd9ae35318bececace384247b71fed4269a3e3cb8a8ac3f6c957bb';
const now = () => new Date().toISOString();

function member(dbPath, org, role, email, policy) {
  const db = new Database(dbPath), at = now(), uid = crypto.randomUUID(), token = crypto.randomBytes(24).toString('hex');
  try {
    db.prepare('INSERT INTO users (id,email,full_name,password_hash,password_salt,created_at,updated_at) VALUES (?,?,?,?,?,?,?)').run(uid, email, role, 'x', 'x', at, at);
    try { db.prepare('UPDATE users SET email_verified=1,phone_verified=1 WHERE id=?').run(uid); } catch { /* older schema */ }
    db.prepare('INSERT INTO memberships (organisation_id,user_id,role,created_at) VALUES (?,?,?,?)').run(org, uid, role, at);
    db.prepare('INSERT INTO user_sessions (id,user_id,token_hash,expires_at,created_at,last_seen_at) VALUES (?,?,?,?,?,?)').run(crypto.randomUUID(), uid, crypto.createHash('sha256').update(token).digest('hex'), new Date(Date.now() + 3600000).toISOString(), at, at);
    if (policy) db.prepare("INSERT INTO staff_access_policies (organisation_id,user_id,membership_created_at,mode,grants_json,updated_by,updated_at) VALUES (?,?,?,'custom',?,?,?)").run(org, uid, at, JSON.stringify(policy), uid, at);
  } finally { db.close(); }
  return { uid, cookie: 'fp_session=' + token };
}

function harness(server, owner, dbPath = server.dbPath) {
  const call = (m, u, body, actor = owner, srv = server) => srv.call(m, u, { cookie: actor.cookie, body });
  const sql = (q, ...a) => { const db = new Database(dbPath); try { return db.prepare(q).all(...a); } finally { db.close(); } };
  const run = (q, ...a) => { const db = new Database(dbPath); try { return db.prepare(q).run(...a); } finally { db.close(); } };
  async function setup({ modules = '{"auto":true,"marker":"keep"}', industry = 'legal', pipeline = '["enquiry","allocation","payment"]' } = {}) {
    run('UPDATE organisations SET modules_json=? WHERE id=?', modules, owner.org);
    const has = sql('SELECT 1 FROM onboarding_profiles WHERE organisation_id=?', owner.org).length;
    if (has) run('UPDATE onboarding_profiles SET industry_code=?,pipeline_stages_json=?,updated_at=? WHERE organisation_id=?', industry, pipeline, now(), owner.org);
    else run('INSERT INTO onboarding_profiles(organisation_id,industry_code,services,pipeline_stages_json,updated_at) VALUES (?,?,?,?,?)', owner.org, industry, '["Custom"]', pipeline, now());
  }
  async function approvePlan(activities) {
    const { session } = (await call('GET', IV)).json;
    const r = await call('PUT', IV + '/answers/business_activities', { value: activities, state: 'answered', revision: session.revision });
    assert.equal(r.status, 200, r.text);
    const { current, proposal } = (await call('GET', AP)).json;
    const a = await call('POST', AP + '/approve', { consent: true, expected_revision: current.revision, expected_context: current.context, proposal_token: proposal.proposal_token });
    assert.equal(a.status, 201, a.text);
    return a.json.revision;
  }
  const sel = (plan_revision, expected_revision, workflow = null, rollback_revision = null) => ({ plan_revision, expected_revision, workflow, rollback_revision });
  const preview = async (input, actor = owner, srv = server) => call('POST', BASE + '/preview', input, actor, srv);
  const approve = async (input, token, actor = owner, srv = server) => call('POST', BASE + '/approve', { ...input, token, consent: true }, actor, srv);
  const modules = () => sql('SELECT modules_json m FROM organisations WHERE id=?', owner.org)[0].m;
  const pipeline = () => sql('SELECT pipeline_stages_json p FROM onboarding_profiles WHERE organisation_id=?', owner.org)[0].p;
  const receipts = () => sql('SELECT revision,rollback_of FROM workspace_activation_revisions WHERE organisation_id=? ORDER BY revision', owner.org);
  const effects = () => ['background_jobs', 'communication_deliveries', 'organisation_integrations', 'job_payments', 'fin_refunds'].map((t) => sql(`SELECT COUNT(*) n FROM ${t} WHERE organisation_id=?`, owner.org)[0].n);
  return { call, sql, run, setup, approvePlan, sel, preview, approve, modules, pipeline, receipts, effects };
}

// ---------------------------------------------------------------- consent, races, replay, navigation
test('PRG-05B activation: separate consent; exact preview = receipt = applied settings; races across processes with different selections; replay requires current authority and never discloses another tenant; staff navigation and Stock API follow existing permissions; module reset and subscription change are respected', { timeout: 240000 }, async (t) => {
  assert.equal(process.env.NODE_ENV, undefined, 'parent NODE_ENV must be unset');
  const s = await startServer(); t.after(() => s.stop());
  const peer = await startServer({ DATABASE_PATH: s.dbPath }); t.after(() => peer.stop());
  const A = await seedOwner(s, { email: 'b-a@prg05b.example.test' });
  const B = await seedOwner(s, { email: 'b-b@prg05b.example.test' });
  const h = harness(s, A), hb = harness(s, B);
  await h.setup(); await hb.setup();
  const manager = member(s.dbPath, A.org, 'manager', 'b-manager@prg05b.example.test');
  const delegated = member(s.dbPath, A.org, 'manager', 'b-manager-read@prg05b.example.test', ['stock.read']);
  const ceiling = member(s.dbPath, A.org, 'worker', 'b-worker-read@prg05b.example.test', ['stock.read']);
  const revoked = member(s.dbPath, A.org, 'manager', 'b-manager-revoked@prg05b.example.test', []);
  const worker = member(s.dbPath, A.org, 'worker', 'b-worker@prg05b.example.test');
  const job = crypto.randomUUID();
  h.run("INSERT INTO work_orders(id,organisation_id,title,start_at,status,created_at,updated_at) VALUES (?,?,?,?,'booking',?,?)", job, A.org, 'Existing booked job', now(), now(), now());
  const effects0 = h.effects();

  // Plan approval alone changes nothing operational.
  const before = h.modules();
  const plan = await h.approvePlan('services: Plumbing repairs\nproducts: Retail supplies');
  assert.equal(h.modules(), before, 'descriptive approval does not activate');
  assert.equal((await h.call('GET', '/api/saas/stock')).status, 403, 'Stock API closed before activation');
  for (const actor of [manager, delegated, ceiling, revoked, worker]) assert.equal((await h.preview(h.sel(plan, 0, 'services'), actor)).status, 403, 'only the owner previews');

  // Two different selections against the same expected revision, approved concurrently on two processes.
  const pServices = await h.preview(h.sel(plan, 0, 'services'));
  const pProducts = await h.preview(h.sel(plan, 0, 'products'));
  assert.equal(pServices.status, 200, pServices.text);
  assert.notEqual(pServices.json.token, pProducts.json.token);
  const [r1, r2] = await Promise.all([h.approve(h.sel(plan, 0, 'services'), pServices.json.token), h.approve(h.sel(plan, 0, 'products'), pProducts.json.token, A, peer)]);
  assert.deepEqual([r1.status, r2.status].sort(), [201, 409], 'exactly one activation wins');
  const winner = r1.status === 201 ? { r: r1, p: pServices, input: h.sel(plan, 0, 'services') } : { r: r2, p: pProducts, input: h.sel(plan, 0, 'products') };
  assert.equal(h.receipts().length, 1);
  assert.deepEqual(winner.r.json.activation.result, winner.p.json.result, 'receipt equals the displayed preview');
  const state = (await h.call('GET', BASE)).json;
  assert.deepEqual(state.current, winner.p.json.result.after, 'applied settings equal the previewed after-state');
  assert.equal(JSON.parse(h.modules()).marker, 'keep', 'unrelated settings preserved');
  assert.deepEqual(state.current.enabled.filter((k) => !winner.p.json.result.before.enabled.includes(k)), ['stock'], 'only Stock was added');
  assert.equal((await h.call('GET', '/api/saas/stock')).status, 200, 'Stock API open after activation');

  // Replay: same body → 200 replayed with no new effect; demoted owner, expired session, other tenant → refused, no disclosure.
  const replay = await h.approve(winner.input, winner.p.json.token);
  assert.deepEqual([replay.status, replay.json.replayed], [200, true]);
  assert.equal(h.receipts().length, 1);
  const cross = await h.approve(winner.input, winner.p.json.token, B);
  assert.equal(cross.status, 409, 'other tenant cannot replay');
  assert.ok(!cross.text.includes(A.org) && !cross.text.includes('stock') && !cross.text.includes('revision'), 'no receipt disclosed');
  h.run("UPDATE memberships SET role='admin' WHERE organisation_id=? AND user_id=?", A.org, A.uid);
  assert.equal((await h.approve(winner.input, winner.p.json.token)).status, 403, 'replay needs current ownership');
  h.run("UPDATE memberships SET role='owner' WHERE organisation_id=? AND user_id=?", A.org, A.uid);
  h.run("UPDATE user_sessions SET expires_at=? WHERE user_id=?", '2000-01-01T00:00:00.000Z', A.uid);
  assert.ok([401, 403].includes((await h.approve(winner.input, winner.p.json.token)).status), 'replay refused on an expired session');
  h.run("UPDATE user_sessions SET expires_at=? WHERE user_id=?", new Date(Date.now() + 3600000).toISOString(), A.uid);

  // Navigation and Stock API per existing permissions.
  const views = async (actor) => (await h.call('GET', '/api/saas/me', undefined, actor)).json.workspace_activation_views;
  assert.deepEqual(await views(A), ['stock']);
  assert.deepEqual(await views(manager), ['stock'], 'manager with default stock read');
  assert.equal((await h.call('GET', '/api/saas/stock', undefined, manager)).status, 200);
  assert.deepEqual(await views(delegated), ['stock'], 'manager with an explicit custom stock.read grant');
  assert.equal((await h.call('GET', '/api/saas/stock', undefined, delegated)).status, 200, 'explicit read honoured server-side');
  assert.deepEqual(await views(ceiling), [], 'a worker grant above the role ceiling stays ineffective');
  assert.equal((await h.call('GET', '/api/saas/stock', undefined, ceiling)).status, 403, 'activation cannot lift the role ceiling');
  assert.deepEqual(await views(revoked), [], 'revoked manager gets no priority');
  assert.equal((await h.call('GET', '/api/saas/stock', undefined, revoked)).status, 403, 'activation does not restore revoked access');
  assert.deepEqual(await views(worker), []);
  assert.equal((await h.call('GET', '/api/saas/stock', undefined, worker)).status, 403, 'activation grants no privilege');
  assert.deepEqual(await views(B), [], 'other tenant unaffected');
  assert.equal((await hb.call('GET', '/api/saas/stock')).status, 403, 'other tenant Stock still off');
  assert.equal(h.sql('SELECT COUNT(*) n FROM staff_access_policies WHERE organisation_id=?', A.org)[0].n, 3, 'no policy written');

  // Subscription change: navigation priority withdrawn; previews blocked.
  h.run("UPDATE organisation_subscriptions SET payment_status='unpaid',status='trialing',trial_ends_at='2000-01-01T00:00:00.000Z' WHERE organisation_id=?", A.org);
  assert.deepEqual(await views(A), [], 'restricted subscription removes priority');
  const blocked = await h.preview(h.sel(plan, 1, null, 1));
  assert.equal(blocked.json.state, 'blocked');
  assert.ok(blocked.json.result.issues.includes('subscription_restricted'));
  assert.equal((await h.approve(h.sel(plan, 1, null, 1), blocked.json.token)).status, 409, 'blocked rollback cannot be applied');
  h.run("UPDATE organisation_subscriptions SET payment_status='paid',status='active' WHERE organisation_id=?", A.org);

  // Owner resets modules to recommended: activation is superseded, Stock and priority follow the owner's choice.
  assert.equal((await h.call('PUT', '/api/saas/modules', { use_recommended: true })).status, 200);
  const after = (await h.call('GET', BASE)).json;
  assert.equal(after.history[0].state, 'superseded');
  assert.deepEqual(await views(A), []);
  assert.equal((await h.call('GET', '/api/saas/stock')).status, 403);
  const stillReplay = await h.approve(winner.input, winner.p.json.token);
  assert.equal(stillReplay.status, 200, 'replay of an old approval returns its stored receipt');
  assert.equal(h.receipts().length, 1, 'replay never re-applies after the owner changed settings');
  assert.equal((await h.call('GET', '/api/saas/stock')).status, 403, 'replay did not re-enable Stock');

  assert.equal(h.sql('SELECT title FROM work_orders WHERE id=?', job)[0].title, 'Existing booked job');
  assert.deepEqual(h.effects(), effects0, 'no jobs, deliveries, integrations or financial effects');
  const db = new Database(s.dbPath, { readonly: true });
  try { assert.equal(verifyAuditChain(db).ok, true); } finally { db.close(); }
});

// ---------------------------------------------------------------- pipeline
test('PRG-05B pipeline guidance: additive canonical stages per model; legacy null/empty unchanged; custom or conflicting order needs review; repeated activation is a no-op; jobs and stage assignments preserved', { timeout: 180000 }, async (t) => {
  const s = await startServer(); t.after(() => s.stop());
  const cases = [
    ['canonical subset, services', '["enquiry","invoice","payment"]', 'services', (r) => assert.deepEqual(r.stages_added, ['quotation', 'booking', 'execution', 'completion'])],
    ['canonical subset, products', '["enquiry","payment"]', 'products', (r) => assert.deepEqual(r.stages_added, ['execution', 'completion', 'invoice'])],
    ['legacy null', null, 'services', (r) => { assert.deepEqual(r.stages_added, []); assert.equal(r.before.pipeline.length, 8); }],
    ['legacy empty', '[]', 'services', (r) => { assert.deepEqual(r.stages_added, []); assert.equal(r.before.pipeline.length, 8); }],
    ['conflicting order', '["payment","enquiry"]', 'services', (r) => { assert.deepEqual(r.stages_added, []); assert.ok(r.issues.includes('custom_pipeline_review')); }],
    ['custom stage name', '["enquiry","site_visit"]', 'services', (r) => { assert.deepEqual(r.stages_added, []); assert.ok(r.issues.includes('custom_pipeline_review')); }],
  ];
  for (const [label, stages, model, check] of cases) {
    const o = await seedOwner(s, { email: `pipe-${label.replace(/\W+/g, '-')}@prg05b.example.test` });
    const h = harness(s, o);
    await h.setup({ pipeline: stages });
    const job = crypto.randomUUID();
    h.run("INSERT INTO work_orders(id,organisation_id,title,start_at,status,created_at,updated_at) VALUES (?,?,?,?,'execution',?,?)", job, o.org, 'Job in execution', now(), now(), now());
    const plan = await h.approvePlan('services: Plumbing repairs\nproducts: Retail supplies\nhybrid: Fittings and installation');
    const mixed = (await h.preview(h.sel(plan, 0))).json;
    assert.ok(mixed.result.issues.includes('mixed_workflow_review'), `${label}: mixed workflows need explicit selection`);
    assert.deepEqual(mixed.result.stages_added, []);
    const p = (await h.preview(h.sel(plan, 0, model))).json;
    check(p.result);
    const before = h.pipeline();
    const r = await h.approve(h.sel(plan, 0, model), p.token);
    assert.equal(r.status, 201, `${label}: ${r.text}`);
    const after = h.pipeline();
    if (p.result.stages_added.length) {
      const prior = JSON.parse(before), now2 = JSON.parse(after);
      assert.ok(prior.every((x) => now2.includes(x)), `${label}: no stage removed`);
      assert.deepEqual(now2.filter((x) => !prior.includes(x)), p.result.stages_added, `${label}: only previewed stages added`);
    } else assert.equal(after, before, `${label}: pipeline untouched`);
    assert.deepEqual(h.sql('SELECT title,status FROM work_orders WHERE id=?', job), [{ title: 'Job in execution', status: 'execution' }], `${label}: job and stage preserved`);
    const again = (await h.preview(h.sel(plan, 1, model))).json;
    assert.deepEqual([again.result.enable, again.result.stages_added], [[], []], `${label}: repeat proposes nothing`);
    assert.equal(again.state, 'blocked', `${label}: repeated activation is a no-op`);
    assert.equal((await h.approve(h.sel(plan, 1, model), again.token)).status, 409);
  }
});

// ---------------------------------------------------------------- rollback
test('PRG-05B rollback: races across processes, failure recovery, stale preview, revoked permissions kept, priority restored only where eligible, stages retained, new audited receipt', { timeout: 180000 }, async (t) => {
  const s = await startServer(); t.after(() => s.stop());
  const peer = await startServer({ DATABASE_PATH: s.dbPath }); t.after(() => peer.stop());
  const A = await seedOwner(s, { email: 'rb-a@prg05b.example.test' });
  const h = harness(s, A);
  await h.setup({ pipeline: '["enquiry","invoice","payment"]' });
  const revoked = member(s.dbPath, A.org, 'manager', 'rb-revoked@prg05b.example.test', []);
  const plan = await h.approvePlan('services: Plumbing repairs\nproducts: Retail supplies');
  const original = h.modules();
  const p = (await h.preview(h.sel(plan, 0, 'services'))).json;
  assert.equal((await h.approve(h.sel(plan, 0, 'services'), p.token)).status, 201);
  const pipelineAfter = h.pipeline();
  const activated = h.modules();
  const policies = h.sql('SELECT * FROM staff_access_policies WHERE organisation_id=?', A.org);

  const input = h.sel(plan, 1, null, 1);
  const undo = (await h.preview(input)).json;
  assert.deepEqual(undo.result.disable, ['stock']);
  // Transaction failure: nothing changes and no receipt is written.
  h.run("CREATE TRIGGER claude_rb_fail BEFORE INSERT ON audit_logs WHEN NEW.action='workspace.activation_rolled_back' BEGIN SELECT RAISE(ABORT,'synthetic rollback failure'); END");
  const failed = await h.approve(input, undo.token);
  assert.deepEqual([failed.status, failed.json.state, failed.json.code], [500, 'failed', 'activation_failed']);
  assert.equal(h.modules(), activated, 'failed rollback leaves the activated settings exactly as they were');
  assert.equal(h.pipeline(), pipelineAfter);
  assert.deepEqual(h.receipts().map((r) => r.revision), [1], 'no receipt on failure');
  assert.notEqual(h.modules(), original, 'activation still in place after the failed rollback');
  h.run('DROP TRIGGER claude_rb_fail');

  // Concurrent rollback on two processes: one applies, the other is an idempotent replay.
  const [a, b] = await Promise.all([h.approve(input, undo.token), h.approve(input, undo.token, A, peer)]);
  assert.deepEqual([a.status, b.status].sort(), [200, 201]);
  assert.deepEqual(h.receipts(), [{ revision: 1, rollback_of: null }, { revision: 2, rollback_of: 1 }], 'rollback is a new receipt');
  assert.equal(h.modules(), original, 'Stock returned to the original setting');
  assert.equal(h.pipeline(), pipelineAfter, 'added stages retained');
  assert.deepEqual(h.sql('SELECT * FROM staff_access_policies WHERE organisation_id=?', A.org), policies, 'revoked permissions unchanged');
  assert.equal((await h.call('GET', '/api/saas/stock', undefined, revoked)).status, 403);
  assert.deepEqual((await h.call('GET', '/api/saas/me')).json.workspace_activation_views, [], 'priority restored to the earlier (empty) state');
  // A rollback cannot be rolled back; the old preview is stale.
  assert.equal((await h.preview(h.sel(plan, 2, null, 2))).status, 409);
  assert.equal((await h.approve(h.sel(plan, 1, null, 1), undo.token)).status, 200, 'old body replays the stored rollback only');
  assert.equal(h.receipts().length, 2);
  const db = new Database(s.dbPath, { readonly: true });
  try {
    const actions = db.prepare("SELECT action,entity_id FROM audit_logs WHERE organisation_id=? AND action LIKE 'workspace.activation_%' ORDER BY rowid").all(A.org);
    assert.deepEqual(actions, [{ action: 'workspace.activation_applied', entity_id: '1' }, { action: 'workspace.activation_rolled_back', entity_id: '2' }]);
    assert.equal(verifyAuditChain(db).ok, true);
  } finally { db.close(); }
});

// ---------------------------------------------------------------- startup integrity and upgrades
test('PRG-05B startup refuses altered history or a missing audited receipt; databases from main 234f56d and PRG-05A 2c206a3 upgrade and activate', { timeout: 300000 }, async (t) => {
  for (const tree of ['OPRUN_MAIN_TREE', 'OPRUN_PRG05A_ORIGINAL_TREE']) assert.ok(process.env[tree] && fs.existsSync(path.join(process.env[tree], 'src', 'server.js')), `${tree} is required`);
  assert.equal(spawnSync('git', ['-C', process.env.OPRUN_MAIN_TREE, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).stdout.trim(), '234f56d9818da0590d5dabf1a4fa7b7a8139a7dd');
  assert.equal(spawnSync('git', ['-C', process.env.OPRUN_PRG05A_ORIGINAL_TREE, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).stdout.trim(), '2c206a39fff174d59c8db74280201cf2f9794aa4');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prg05b-db-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  // Build an applied history, then tamper with copies.
  const live = path.join(dir, 'live.sqlite');
  const s = await startServer({ DATABASE_PATH: live });
  let A;
  try {
    A = await seedOwner({ ...s, dbPath: live }, { email: 'int@prg05b.example.test' });
    const h = harness(s, A, live);
    await h.setup();
    const plan = await h.approvePlan('products: Retail supplies');
    const p = (await h.preview(h.sel(plan, 0))).json;
    assert.equal((await h.approve(h.sel(plan, 0), p.token)).status, 201);
  } finally { await s.stop(); }
  const tamper = async (name, sqlText) => {
    const copy = path.join(dir, name + '.sqlite');
    const src = new Database(live); await src.backup(copy); src.close();
    const db = new Database(copy); db.exec(sqlText); db.close();
    await assert.rejects(startServer({ DATABASE_PATH: copy }), /integrity|not healthy|exited/i, `${name}: server refuses to start`);
  };
  await tamper('altered-trigger', "DROP TRIGGER workspace_activation_no_update; CREATE TRIGGER workspace_activation_no_update BEFORE UPDATE ON workspace_activation_revisions BEGIN SELECT 1; END;");
  await tamper('missing-receipt', 'DROP TRIGGER workspace_activation_no_delete; DELETE FROM workspace_activation_revisions; CREATE TRIGGER workspace_activation_no_delete BEFORE DELETE ON workspace_activation_revisions WHEN EXISTS (SELECT 1 FROM organisations WHERE id=OLD.organisation_id) BEGIN SELECT RAISE(ABORT, \'Applied workspace history is immutable\'); END;');
  await tamper('dropped-table', 'DROP TABLE workspace_activation_revisions;');

  // Upgrades: a subscriber database written by main, and one with adaptive revisions written by the original PRG-05A server.
  for (const [label, tree] of [['main', process.env.OPRUN_MAIN_TREE], ['prg05a', process.env.OPRUN_PRG05A_ORIGINAL_TREE]]) {
    const file = path.join(dir, `${label}.sqlite`);
    const oldServer = await import(path.join(tree, 'scripts', 'test-server.mjs'));
    const oldSession = await import(path.join(tree, 'scripts', 'visual', 'session.mjs'));
    const o = await oldServer.startServer({ DATABASE_PATH: file });
    let owner;
    try {
      owner = await oldSession.seedOwner({ ...o, dbPath: file }, { email: `up-${label}@prg05b.example.test` });
      const h = harness(o, owner, file);
      await h.setup();
      if (label === 'prg05a') await h.approvePlan('products: Retail supplies');
    } finally { await o.stop(); }
    const n = await startServer({ DATABASE_PATH: file });
    try {
      const h = harness(n, owner, file);
      const modulesBefore = h.modules();
      const state = await h.call('GET', BASE);
      assert.equal(state.status, 200, `${label}: ${state.text}`);
      assert.deepEqual(state.json.history, []);
      assert.equal(h.modules(), modulesBefore, `${label}: upgrade changes no setting`);
      const plan = label === 'prg05a' ? 1 : await h.approvePlan('products: Retail supplies');
      const p = (await h.preview(h.sel(plan, 0))).json;
      assert.deepEqual(p.result.enable, ['stock'], `${label}: activation offered`);
      assert.equal((await h.approve(h.sel(plan, 0), p.token)).status, 201);
    } finally { await n.stop(); }
  }
});

// ---------------------------------------------------------------- export and Litestream recovery
test('PRG-05B export and recovery: owner-only JSON/CSV without tokens or snapshots; Litestream restore keeps history, idempotent replay and staleness, with no replay or external effect', { timeout: 240000 }, async (t) => {
  const bin = process.env.LITESTREAM_BIN;
  assert.ok(bin && fs.existsSync(bin), 'LITESTREAM_BIN is required');
  assert.equal(crypto.createHash('sha256').update(fs.readFileSync(bin)).digest('hex'), LITESTREAM_SHA256);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prg05b-restore-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const live = path.join(dir, 'live.sqlite'), target = path.join(dir, 'restored.sqlite'), replica = path.join(dir, 'replica');
  const INTEGRATION_ENCRYPTION_KEY = crypto.randomBytes(32).toString('hex');
  const s = await startServer({ DATABASE_PATH: live, INTEGRATION_ENCRYPTION_KEY });
  let A, B, admin, applied, effects0;
  try {
    A = await seedOwner({ ...s, dbPath: live }, { email: 'exp-a@prg05b.example.test' });
    B = await seedOwner({ ...s, dbPath: live }, { email: 'exp-b@prg05b.example.test' });
    admin = member(live, A.org, 'admin', 'exp-admin@prg05b.example.test');
    const h = harness(s, A, live);
    await h.setup();
    effects0 = h.effects();
    const plan = await h.approvePlan('products: Retail supplies');
    const p = (await h.preview(h.sel(plan, 0))).json;
    const r = await h.approve(h.sel(plan, 0), p.token);
    assert.equal(r.status, 201);
    applied = { input: h.sel(plan, 0), token: p.token, receipt: r.json.activation };
    const path1 = '/api/saas/data-export?table=workspace_activation_revisions';
    const json = await h.call('GET', path1);
    assert.equal(json.status, 200);
    const text = JSON.stringify(json.json);
    assert.ok(!text.includes(p.token) && !/preview_token|approval_json|account_before|account_after|marker/.test(text), 'JSON excludes tokens and raw settings');
    const csv = await h.call('GET', path1 + '&format=csv');
    assert.equal(csv.status, 200);
    assert.ok(!csv.text.includes(p.token) && !/preview_token|account_before|marker/.test(csv.text), 'CSV excludes tokens and raw settings');
    assert.equal((await h.call('GET', path1, undefined, admin)).status, 403, 'admin cannot export');
    assert.equal((await h.call('GET', path1 + '&format=csv', undefined, admin)).status, 403);
    assert.deepEqual((await harness(s, B, live).call('GET', path1)).json.tables.workspace_activation_revisions, [], 'other tenant exports nothing of A');
  } finally { await s.stop(); }

  { const db = new Database(live); db.pragma('wal_checkpoint(TRUNCATE)'); db.close(); }
  const yml = path.join(dir, 'litestream.yml');
  fs.writeFileSync(yml, `dbs:\n  - path: ${JSON.stringify(live)}\n    replicas:\n      - type: file\n        path: ${JSON.stringify(replica)}\n        sync-interval: 1s\n`);
  const rep = spawn(bin, ['replicate', '-config', yml], { stdio: 'ignore' }), exit = once(rep, 'exit');
  try {
    let r;
    for (let i = 0; i < 60; i++) { await sleep(250); r = spawnSync(bin, ['restore', '-if-replica-exists', '-o', target, 'file://' + replica], { encoding: 'utf8' }); if (r.status === 0 && fs.existsSync(target)) break; }
    assert.equal(r.status, 0, r.stderr);
  } finally { rep.kill('SIGTERM'); await exit; }

  const n = await startServer({ DATABASE_PATH: target, INTEGRATION_ENCRYPTION_KEY });
  try {
    const h = harness(n, A, target);
    const modulesRestored = h.modules();
    const state = (await h.call('GET', BASE)).json;
    assert.deepEqual(state.history.map((x) => [x.revision, x.state]), [[1, 'applied']]);
    assert.deepEqual(state.history[0].result, applied.receipt.result, 'restored receipt identical');
    const replay = await h.approve(applied.input, applied.token);
    assert.deepEqual([replay.status, replay.json.replayed], [200, true], 'idempotency survives restore');
    assert.equal(h.receipts().length, 1);
    assert.equal(h.modules(), modulesRestored, 'replay changes nothing');
    assert.equal((await h.preview(applied.input)).status, 409, 'old expected revision is stale after restore');
    assert.equal((await h.call('GET', '/api/saas/stock')).status, 200, 'restored activation still effective');
    assert.deepEqual(h.effects(), effects0, 'restore and replay dispatch nothing');
    const db = new Database(target, { readonly: true });
    try {
      assert.equal(db.pragma('integrity_check', { simple: true }), 'ok');
      assert.equal(verifyAuditChain(db).ok, true);
    } finally { db.close(); }
  } finally { await n.stop(); }
});

// ---------------------------------------------------------------- entitlement capacity
test('PRG-05B entitlement: Stock is not activated when the plan limit for stock items is already reached; offered again once below the limit', { timeout: 120000 }, async (t) => {
  const s = await startServer(); t.after(() => s.stop());
  const o = await seedOwner(s, { email: 'cap@prg05b.example.test' });
  const h = harness(s, o);
  await h.setup();
  h.run("UPDATE organisation_subscriptions SET plan_id='starter',status='active',payment_status='paid' WHERE organisation_id=?", o.org);
  const db = new Database(s.dbPath);
  const ids = [];
  try {
    const add = db.prepare('INSERT INTO stock_items(id,organisation_id,name,created_at,updated_at) VALUES (?,?,?,?,?)');
    for (let i = 0; i < 50; i++) { const id = crypto.randomUUID(); ids.push(id); add.run(id, o.org, 'Legacy item ' + i, now(), now()); }
  } finally { db.close(); }
  const plan = await h.approvePlan('products: Retail supplies');
  const full = (await h.preview(h.sel(plan, 0))).json;
  assert.ok(full.result.issues.includes('stock_capacity'), 'limit reached is reported');
  assert.deepEqual(full.result.enable, []);
  assert.ok(!full.result.after.enabled.includes('stock'), 'Stock stays inactive in the previewed result');
  // The same plan's pipeline additions remain applicable on their own; applying them does not open Stock.
  const applied = await h.approve(h.sel(plan, 0), full.token);
  assert.equal(applied.status, 201, applied.text);
  assert.deepEqual(applied.json.activation.result.enable, []);
  assert.equal((await h.call('GET', '/api/saas/stock')).status, 403, 'Stock API stays closed at the limit');
  h.run('UPDATE stock_items SET active=0 WHERE id=?', ids[0]);
  const room = (await h.preview(h.sel(plan, 1))).json;
  assert.deepEqual(room.result.enable, ['stock'], 'offered once below the limit');
  assert.equal((await h.approve(h.sel(plan, 1), room.token)).status, 201);
  assert.equal((await h.call('GET', '/api/saas/stock')).status, 200);
  assert.equal(h.sql('SELECT COUNT(*) n FROM stock_items WHERE organisation_id=?', o.org)[0].n, 50, 'no stock item removed or created');
});
