// Claude independent PRG-05B broader activation acceptance (Checkpoint 045). Mandatory, bounded tests that add
// coverage the implementer's suite does not have: inventory reconciliation against the module harness, the
// registry, navigation views and live routes; Media Studio activation on a real server WITHOUT the bundled renderer
// (renderer toggled between preview and approval), capacity, manual and existing settings, deduplication with Stock,
// gated Media API access, and no generation, rendering, AI call or external effect; a role x view navigation matrix
// with API-outcome invariance; B1 replay states and B2 refusal guidance; combined Stock + Media rollback; upgrade
// from the accepted Stock-only foundation; checksum-verified Litestream restore with broader history.
// Environment: NODE_ENV and OPRUN_TEST_STRIPE_COMPAT unset; LITESTREAM_BIN; OPRUN_NO_RENDERER_TREE (a detached
// 096ad0d checkout whose node_modules links every package except ffmpeg-static, stubbed to null);
// OPRUN_PRG05B_FOUNDATION_TREE (checkout at f6ae09f, executable 6e14a53). Synthetic local data only.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as sleep } from 'node:timers/promises';
import Database from 'better-sqlite3';
import { verifyAuditChain } from '../../src/db.js';
import { ACCESS_FEATURES } from '../../src/staff-access.js';
import { MODULES, ACTIVATION_SWITCHES } from '../../src/module-rules.js';
import { ACTIVATION_CAPABILITIES } from '../../src/workspace-activation-capabilities.js';
import { startServer } from '../../scripts/test-server.mjs';
import { seedOwner } from '../../scripts/visual/session.mjs';

const ROOT = new URL('../../', import.meta.url).pathname;
const BASE = '/api/saas/workspace-activation';
const IV = '/api/saas/onboarding/interview';
const AP = '/api/saas/workspace-configuration/adaptive-proposal';
const LITESTREAM_SHA256 = 'bbd8b9baa5bd9ae35318bececace384247b71fed4269a3e3cb8a8ac3f6c957bb';
const ACTIVITIES = 'services: Plumbing repairs\nproducts: Retail ecommerce store';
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
  return { uid, cookie: 'fp_session=' + token, role };
}

function harness(server, owner, dbPath = server.dbPath) {
  const call = (m, u, body, actor = owner, srv = server) => srv.call(m, u, { cookie: actor.cookie, body });
  const sql = (q, ...a) => { const db = new Database(dbPath); try { return db.prepare(q).all(...a); } finally { db.close(); } };
  const run = (q, ...a) => { const db = new Database(dbPath); try { return db.prepare(q).run(...a); } finally { db.close(); } };
  function setup({ modules = '{"auto":true,"marker":"keep"}', industry = 'legal', pipeline = '["enquiry","allocation","payment"]' } = {}) {
    run('UPDATE organisations SET modules_json=? WHERE id=?', modules, owner.org);
    if (sql('SELECT 1 FROM onboarding_profiles WHERE organisation_id=?', owner.org).length) run('UPDATE onboarding_profiles SET industry_code=?,pipeline_stages_json=? WHERE organisation_id=?', industry, pipeline, owner.org);
    else run('INSERT INTO onboarding_profiles(organisation_id,industry_code,services,pipeline_stages_json,updated_at) VALUES (?,?,?,?,?)', owner.org, industry, '["Custom"]', pipeline, now());
  }
  async function approvePlan(activities = ACTIVITIES) {
    const { session } = (await call('GET', IV)).json;
    assert.equal((await call('PUT', IV + '/answers/business_activities', { value: activities, state: 'answered', revision: session.revision })).status, 200);
    const { current, proposal } = (await call('GET', AP)).json;
    const a = await call('POST', AP + '/approve', { consent: true, expected_revision: current.revision, expected_context: current.context, proposal_token: proposal.proposal_token });
    assert.equal(a.status, 201, a.text);
    return a.json.revision;
  }
  const preview = (input, actor = owner, srv = server) => call('POST', BASE + '/preview', input, actor, srv);
  const approve = (input, token, actor = owner, srv = server) => call('POST', BASE + '/approve', { ...input, token, consent: true }, actor, srv);
  const modules = () => sql('SELECT modules_json m FROM organisations WHERE id=?', owner.org)[0].m;
  const pipeline = () => sql('SELECT pipeline_stages_json p FROM onboarding_profiles WHERE organisation_id=?', owner.org)[0].p;
  const receipts = () => sql('SELECT revision,rollback_of FROM workspace_activation_revisions WHERE organisation_id=? ORDER BY revision', owner.org);
  const effects = () => ['background_jobs', 'communication_deliveries', 'organisation_integrations', 'job_payments', 'fin_refunds', 'studio_exports', 'ai_video_jobs', 'usage_events', 'tenant_media']
    .map((t) => { try { return sql(`SELECT COUNT(*) n FROM ${t} WHERE organisation_id=?`, owner.org)[0].n; } catch { return `no:${t}`; } });
  const views = async (actor = owner) => (await call('GET', '/api/saas/me', undefined, actor)).json.workspace_activation_views;
  return { call, sql, run, setup, approvePlan, preview, approve, modules, pipeline, receipts, effects, views };
}

function aiCounter() {
  const hits = [];
  const server = http.createServer((req, res) => { hits.push(req.url); res.writeHead(500); res.end('{}'); });
  return { server, hits };
}

// ---------------------------------------------------------------- inventory
test('Inventory: 46 subscriber and 20 founder rows match the module harness exactly; registry views, features and switches are real; aliases are not separate capabilities; every listed subscriber read API answers an owner; founder APIs refuse a subscriber owner', { timeout: 180000 }, async (t) => {
  const source = fs.readFileSync(path.join(ROOT, 'scripts/verify-modules.mjs'), 'utf8');
  const take = (name) => { const start = source.indexOf(`export const ${name} = [`); const end = source.indexOf('\n];', start); return JSON.parse(JSON.stringify(vm.runInNewContext(source.slice(start + `export const ${name} = `.length, end + 2)))); };
  const SUBSCRIBER = take('SUBSCRIBER'), FOUNDER = take('FOUNDER');
  assert.equal(SUBSCRIBER.length, 46);
  assert.equal(FOUNDER.length, 20);
  const doc = fs.readFileSync(path.join(ROOT, 'docs/programme/PRG05B-CAPABILITY-INVENTORY-044.md'), 'utf8');
  const table = (heading) => {
    const part = doc.slice(doc.indexOf(heading)); const body = part.slice(0, part.indexOf('\n## ', 3) > 0 ? part.indexOf('\n## ', 3) : undefined);
    return body.split('\n').filter((l) => l.startsWith('| ') && !l.startsWith('| ---') && !/^\| (Verified|Capability)/.test(l)).map((l) => l.split('|').slice(1, -1).map((c) => c.trim()));
  };
  const sub = table('## Subscriber inventory'), founder = table('## Founder inventory');
  assert.deepEqual(sub.map((r) => r[0]), SUBSCRIBER.map((r) => r[0]), 'subscriber rows match the harness in order');
  assert.deepEqual(founder.map((r) => r[0]), FOUNDER.map((r) => r[0]), 'founder rows match the harness in order');
  const apis = (cell) => [...cell.matchAll(/`(\/api\/[^`]+)`/g)].map((m) => m[1]).sort();
  sub.forEach((row, i) => assert.deepEqual(apis(row[3]), [...SUBSCRIBER[i][2]].sort(), `${row[0]} APIs`));
  founder.forEach((row, i) => assert.deepEqual(apis(row[2]), [...FOUNDER[i][2]].sort(), `${row[0]} APIs`));
  // Classifications: only Content studio is "automatic" among the 46; Stock is listed separately as automatic.
  assert.deepEqual(sub.filter((r) => r[2] === 'automatic').map((r) => r[0]), ['Content studio']);
  const views = sub.map((r) => r[1].replace(/`/g, ''));
  assert.ok(new Set(views).size < sub.length, 'several rows are aliases of one view (for example Jobs, Work orders and Worker allocation)');
  // Registry: unique, real views and features; only the two switches change settings.
  const nav = fs.readFileSync(path.join(ROOT, 'saas/workspace-nav.js'), 'utf8');
  assert.equal(ACTIVATION_CAPABILITIES.length, 10);
  assert.equal(new Set(ACTIVATION_CAPABILITIES.map((c) => c.view)).size, 10);
  assert.deepEqual(ACTIVATION_CAPABILITIES.filter((c) => c.module).map((c) => c.module), ACTIVATION_SWITCHES);
  assert.deepEqual([...ACTIVATION_SWITCHES], ['stock', 'media']);
  for (const c of ACTIVATION_CAPABILITIES) {
    assert.ok(nav.includes(`'${c.view}'`), `${c.view} is a real navigation view`);
    assert.ok(ACCESS_FEATURES.find((f) => f.id === c.feature)?.actions.includes('read'), `${c.feature} feature has read`);
    if (c.module) assert.ok(MODULES.find((m) => m.key === c.module).views.includes(c.view));
  }
  // Live routes.
  const s = await startServer(); t.after(() => s.stop());
  const o = await seedOwner(s, { email: 'inv@broader.example.test' });
  const failures = [];
  for (const [name, , list] of SUBSCRIBER) for (const api of list) {
    const r = await s.call('GET', api, { cookie: o.cookie });
    if (r.status === 404 || r.status >= 500) failures.push(`${name} ${api} ${r.status}`);
  }
  assert.deepEqual(failures, [], 'every listed subscriber read API exists and answers');
  const leaks = [];
  for (const [name, , list] of FOUNDER) for (const api of list) {
    for (const cookie of [o.cookie, undefined]) {
      const r = await s.call('GET', api, { cookie });
      if (r.status < 400) leaks.push(`${name} ${api} ${r.status}${cookie ? ' (owner)' : ' (anonymous)'}`);
    }
  }
  assert.deepEqual(leaks, [], 'founder APIs refuse subscriber owners and anonymous callers');
});

// ---------------------------------------------------------------- Media Studio without the bundled renderer
test('Media Studio: renderer, capacity, manual and existing settings decide eligibility; renderer changes between preview and approval are stale; Stock and Media apply together without duplicates; gated Media APIs open only after activation; nothing is generated, rendered, called or sent', { timeout: 240000 }, async (t) => {
  assert.equal(process.env.NODE_ENV, undefined, 'parent NODE_ENV must be unset');
  const tree = process.env.OPRUN_NO_RENDERER_TREE;
  assert.ok(tree && fs.existsSync(path.join(tree, 'src', 'server.js')), 'OPRUN_NO_RENDERER_TREE is required');
  assert.equal(spawnSync(process.execPath, ['-e', "process.stdout.write(String(require('ffmpeg-static')))"], { cwd: tree, encoding: 'utf8' }).stdout, 'null', 'bundled renderer hidden in the test tree');
  const { startServer: start } = await import(path.join(tree, 'scripts', 'test-server.mjs'));
  const ai = aiCounter(); await new Promise((r) => ai.server.listen(0, '127.0.0.1', r)); t.after(() => new Promise((r) => ai.server.close(r)));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'broader-media-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const renderer = path.join(dir, 'ffmpeg');
  const s = await start({ FFMPEG_PATH: renderer, AI_PROVIDER_BASE_URL: `http://127.0.0.1:${ai.server.address().port}/v1`, AI_PROVIDER_API_KEY: 'synthetic', FREE_AI_MODE: '0' });
  t.after(() => s.stop());
  const o = await seedOwner(s, { email: 'media@broader.example.test' });
  const h = harness(s, o);
  h.setup();
  h.run('INSERT INTO tenant_customers(id,organisation_id,name,created_at,updated_at) VALUES (?,?,?,?,?)', 'kept-customer', o.org, 'Kept customer', now(), now());
  const effects0 = h.effects();
  const plan = await h.approvePlan();
  const input = { plan_revision: plan, expected_revision: 0, broader: true, workflow: 'services' };
  for (const api of ['/api/saas/studio-exports', '/api/saas/reels', '/api/saas/ai-video']) assert.equal((await h.call('GET', api)).status, 403, `${api} closed before activation`);

  // Renderer unavailable: Stock only; Media unavailable with a support prerequisite; no video priority.
  let p = (await h.preview(input)).json;
  assert.deepEqual(p.result.enable, ['stock']);
  assert.ok(p.result.issues.includes('local_renderer_required'));
  assert.equal(p.result.capabilities.find((c) => c.id === 'media').state, 'unavailable');
  assert.ok(!p.result.navigation.includes('video'));
  assert.ok(p.result.prerequisites.some((x) => x.reason === 'local_renderer_required'));
  // Renderer appears before approval: the old preview is stale and says why.
  fs.writeFileSync(renderer, 'synthetic renderer marker');
  let r = await h.approve(input, p.token);
  assert.equal(r.status, 409);
  assert.equal(r.json.code, 'preview_changed');
  p = (await h.preview(input)).json;
  assert.deepEqual(p.result.enable, ['stock', 'media']);
  assert.equal(p.result.capabilities.find((c) => c.id === 'media').state, 'recommended');
  // Renderer disappears before approval: stale again, with the renderer reason.
  fs.rmSync(renderer);
  r = await h.approve(input, p.token);
  assert.deepEqual([r.status, r.json.code], [409, 'preview_changed']);
  assert.ok(r.json.issues.includes('local_renderer_required'));
  fs.writeFileSync(renderer, 'synthetic renderer marker');
  // Capacity: media at the plan limit.
  h.run("UPDATE organisation_subscriptions SET plan_id='starter',status='active',payment_status='paid' WHERE organisation_id=?", o.org);
  h.run('INSERT INTO tenant_media(id,organisation_id,original_name,stored_name,mime_type,kind,size_bytes,created_at) VALUES (?,?,?,?,?,?,?,?)', 'cap-media', o.org, 'synthetic.mp4', 'synthetic-cap.mp4', 'video/mp4', 'video', 1024 * 1048576, now());
  p = (await h.preview(input)).json;
  assert.ok(p.result.issues.includes('media_capacity'));
  assert.deepEqual(p.result.enable, ['stock']);
  assert.equal(p.result.capabilities.find((c) => c.id === 'media').state, 'restricted');
  h.run('DELETE FROM tenant_media WHERE id=?', 'cap-media');
  const effectsNow = h.effects();
  // Apply both switches.
  p = (await h.preview(input)).json;
  assert.deepEqual(p.result.enable, ['stock', 'media']);
  r = await h.approve(input, p.token);
  assert.equal(r.status, 201, r.text);
  assert.deepEqual(r.json.activation.result, p.result, 'receipt equals preview');
  const settings = JSON.parse(h.modules());
  assert.deepEqual(settings.activation_enabled, ['stock', 'media'], 'both switches, once each');
  assert.equal(settings.marker, 'keep');
  for (const api of ['/api/saas/studio-exports', '/api/saas/reels', '/api/saas/ai-video']) assert.equal((await h.call('GET', api)).status, 200, `${api} open after activation`);
  assert.ok((await h.views()).includes('video'));
  // Renderer removed after activation: Media stays enabled, but its navigation priority is withdrawn live.
  fs.rmSync(renderer);
  assert.ok(!(await h.views()).includes('video'), 'video priority tied to current renderer');
  assert.equal((await h.call('GET', '/api/saas/studio-exports')).status, 200, 'module stays enabled');
  fs.writeFileSync(renderer, 'synthetic renderer marker');
  // A second activation offers nothing new and cannot duplicate switches.
  const again = (await h.preview({ ...input, expected_revision: 1 })).json;
  assert.deepEqual(again.result.enable, []);
  assert.equal(again.state, 'blocked');
  assert.deepEqual(h.effects(), effectsNow, 'no export, render, AI job, usage, media, delivery, integration or payment created');
  assert.deepEqual(effects0.slice(0, 8), effectsNow.slice(0, 8));
  assert.equal(ai.hits.length, 0, 'no AI provider request');
  assert.equal(h.sql('SELECT name FROM tenant_customers WHERE id=?', 'kept-customer')[0].name, 'Kept customer');

  // Manual and existing settings.
  for (const [label, modules, expectIssue, expectEnable] of [
    ['manual media off', '{"auto":true,"modules":{"media":false}}', 'manual_media_setting', ['stock']],
    ['custom mode', '{"auto":false,"modules":{"media":false,"stock":false}}', 'manual_media_setting', []],
    ['all modules on', null, null, []],
  ]) {
    const x = await seedOwner(s, { email: `media-${label.replace(/\W+/g, '-')}@broader.example.test` });
    const hx = harness(s, x);
    hx.setup({ modules });
    const px = (await hx.preview({ plan_revision: await hx.approvePlan(), expected_revision: 0, broader: true, workflow: 'services' })).json;
    if (expectIssue) assert.ok(px.result.issues.includes(expectIssue), `${label}: ${px.result.issues}`);
    assert.deepEqual(px.result.enable, expectEnable, `${label}: enable`);
    if (!modules) assert.equal(px.result.capabilities.find((c) => c.id === 'media').state, 'active', 'already enabled is active');
  }
});

// ---------------------------------------------------------------- navigation matrix
test('Navigation: per-role views follow existing roles, grants and quote dependencies; priority never changes any API outcome except the two gated modules for roles that already hold them; expired subscription, disabled module and stale session withdraw it', { timeout: 240000 }, async (t) => {
  const s = await startServer(); t.after(() => s.stop());
  const o = await seedOwner(s, { email: 'nav@broader.example.test' });
  const h = harness(s, o);
  h.setup();
  const actors = {
    owner: o,
    admin: member(s.dbPath, o.org, 'admin', 'nav-admin@broader.example.test'),
    manager: member(s.dbPath, o.org, 'manager', 'nav-manager@broader.example.test'),
    worker: member(s.dbPath, o.org, 'worker', 'nav-worker@broader.example.test'),
    customersOnly: member(s.dbPath, o.org, 'manager', 'nav-cust@broader.example.test', ['customers.read']),
    customersJobs: member(s.dbPath, o.org, 'manager', 'nav-custjobs@broader.example.test', ['customers.read', 'jobs.read']),
    revoked: member(s.dbPath, o.org, 'manager', 'nav-revoked@broader.example.test', []),
    workerFinance: member(s.dbPath, o.org, 'worker', 'nav-workerfin@broader.example.test', ['finance.read', 'customers.read', 'jobs.read']),
  };
  const APIS = ['/api/saas/customers', '/api/saas/pipeline/enquiry', '/api/saas/pipeline/quote', '/api/saas/pipeline/booking', '/api/saas/work-orders', '/api/saas/pipeline/invoice',
    '/api/saas/finance/overview', '/api/saas/finance/reports/pl', '/api/saas/payments', '/api/saas/stock', '/api/saas/studio-exports', '/api/saas/workers', '/api/saas/approvals'];
  const outcomes = async () => Object.fromEntries(await Promise.all(Object.entries(actors).map(async ([k, a]) => [k, Object.fromEntries(await Promise.all(APIS.map(async (u) => [u, (await h.call('GET', u, undefined, a)).status])))])));
  const before = await outcomes();
  const plan = await h.approvePlan();
  const input = { plan_revision: plan, expected_revision: 0, broader: true, workflow: 'services' };
  const p = (await h.preview(input)).json;
  assert.equal((await h.approve(input, p.token)).status, 201);
  const after = await outcomes();
  for (const [k] of Object.entries(actors)) for (const u of APIS) {
    if (['/api/saas/stock', '/api/saas/studio-exports'].includes(u) && before[k][u] === 403 && after[k][u] === 200) {
      assert.ok(['owner', 'admin', 'manager'].includes(k), `${k} gains ${u} only through the existing module gate for senior roles`);
      continue;
    }
    assert.equal(after[k][u], before[k][u], `${k} ${u} unchanged by activation`);
  }
  const all = p.result.navigation;
  assert.deepEqual([...all].sort(), ['bookings', 'businessinvoices', 'customers', 'enquiries', 'finance', 'finreports', 'jobs', 'quotes', 'stock', 'video'].sort());
  const expected = {
    // Content (Media Studio) is an existing private channel feature: owner-only unless explicitly granted.
    owner: all, admin: all.filter((v) => v !== 'video'),
    manager: all.filter((v) => !['businessinvoices', 'finance', 'finreports', 'video'].includes(v)),
    worker: all.filter((v) => ['bookings', 'jobs'].includes(v)),
    customersOnly: all.filter((v) => ['customers', 'enquiries'].includes(v)),
    customersJobs: all.filter((v) => ['customers', 'enquiries', 'quotes', 'bookings', 'jobs'].includes(v)),
    revoked: [],
    workerFinance: all.filter((v) => ['bookings', 'jobs'].includes(v)),
  };
  for (const [k, a] of Object.entries(actors)) assert.deepEqual((await h.views(a)).sort(), expected[k].sort(), `${k} views`);
  assert.ok(after.worker['/api/saas/finance/overview'] >= 400 && after.workerFinance['/api/saas/finance/overview'] >= 400, 'no financial access through priority or an over-ceiling grant');
  // Disabled module withdraws its priority; expired subscription withdraws all; stale session is refused.
  h.run('UPDATE organisations SET modules_json=? WHERE id=?', JSON.stringify({ ...JSON.parse(h.modules()), modules: { media: false } }), o.org);
  assert.deepEqual(await h.views(), [], 'manual change supersedes the receipt: no priority');
  assert.equal((await h.call('GET', '/api/saas/studio-exports')).status, 403);
  h.run("UPDATE organisation_subscriptions SET status='trialing',payment_status='unpaid',trial_ends_at='2000-01-01T00:00:00.000Z' WHERE organisation_id=?", o.org);
  assert.deepEqual(await h.views(), []);
  h.run("UPDATE user_sessions SET expires_at=? WHERE user_id=?", '2000-01-01T00:00:00.000Z', actors.manager.uid);
  assert.ok([401, 403].includes((await h.call('GET', '/api/saas/me', undefined, actors.manager)).status));
});

// ---------------------------------------------------------------- B1 / B2 and combined rollback
test('B1 replay states and B2 refusals; combined Stock + Media rollback retains Media, records, stages and revoked permissions; manual changes are never overwritten', { timeout: 240000 }, async (t) => {
  const s = await startServer(); t.after(() => s.stop());
  const peer = await startServer({ DATABASE_PATH: s.dbPath }); t.after(() => peer.stop());
  const A = await seedOwner(s, { email: 'b1-a@broader.example.test' }), B = await seedOwner(s, { email: 'b1-b@broader.example.test' });
  const h = harness(s, A);
  h.setup({ pipeline: '["enquiry","invoice","payment"]' });
  harness(s, B).setup();
  const revoked = member(s.dbPath, A.org, 'manager', 'b1-revoked@broader.example.test', []);
  const job = crypto.randomUUID();
  h.run("INSERT INTO work_orders(id,organisation_id,title,start_at,status,created_at,updated_at) VALUES (?,?,?,?,'booking',?,?)", job, A.org, 'Existing job', now(), now(), now());
  const plan = await h.approvePlan();
  const input = { plan_revision: plan, expected_revision: 0, broader: true, workflow: 'services' };
  const p = (await h.preview(input)).json;
  // Concurrent approval on two processes.
  const [x, y] = await Promise.all([h.approve(input, p.token), h.approve(input, p.token, A, peer)]);
  assert.deepEqual([x.status, y.status].sort(), [200, 201]);
  const applied = (x.status === 201 ? x : y).json.activation;
  assert.equal(h.receipts().length, 1);
  const activated = h.modules(), stagesAfter = h.pipeline(), policies = h.sql('SELECT * FROM staff_access_policies WHERE organisation_id=?', A.org);
  // B1: replay is applied now; cross-tenant replay discloses nothing; demotion and expiry refuse.
  let r = await h.approve(input, p.token);
  assert.deepEqual([r.status, r.json.state, r.json.replayed], [200, 'applied', true]);
  assert.deepEqual(r.json.activation, applied);
  r = await h.approve(input, p.token, B);
  assert.equal(r.status, 409);
  assert.ok(!r.text.includes(A.org) && !r.text.includes('"activation"'), 'no foreign receipt');
  h.run("UPDATE memberships SET role='admin' WHERE organisation_id=? AND user_id=?", A.org, A.uid);
  assert.equal((await h.approve(input, p.token)).status, 403);
  h.run("UPDATE memberships SET role='owner' WHERE organisation_id=? AND user_id=?", A.org, A.uid);
  // B2: refusals carry specific codes only.
  const stale = await h.approve({ ...input, expected_revision: 1 }, p.token);
  assert.equal(stale.status, 409);
  assert.ok(['preview_changed', 'activation_changed'].includes(stale.json.code));
  h.run("UPDATE organisation_subscriptions SET status='trialing',payment_status='unpaid',trial_ends_at='2000-01-01T00:00:00.000Z' WHERE organisation_id=?", A.org);
  const undo0 = { plan_revision: plan, expected_revision: 1, rollback_revision: 1 };
  const blocked = (await h.preview(undo0)).json;
  r = await h.approve(undo0, blocked.token);
  assert.deepEqual([r.status, r.json.code], [409, 'activation_blocked']);
  assert.ok(Array.isArray(r.json.issues) && r.json.issues.every((i) => /^[a-z_]+$/.test(i)), 'issue codes only');
  h.run("UPDATE organisation_subscriptions SET status='active',payment_status='paid' WHERE organisation_id=?", A.org);
  for (const resp of [stale, r]) assert.ok(!resp.text.includes(A.org) && !resp.text.includes(B.org) && !/modules_json|marker|token/.test(resp.text), 'no internal or foreign data in refusals');

  // Combined rollback without stock records: Stock off, Media kept, stages kept, policies kept.
  const undo = (await h.preview(undo0)).json;
  assert.deepEqual(undo.result.disable, ['stock']);
  assert.ok(undo.result.issues.includes('media_rollback_separate') && undo.result.issues.includes('pipeline_rollback_separate'));
  r = await h.approve(undo0, undo.token);
  assert.equal(r.status, 201, r.text);
  const after = JSON.parse(h.modules());
  assert.deepEqual(after.activation_enabled, ['media'], 'Media retained, Stock reversed');
  assert.equal(after.marker, 'keep');
  assert.equal((await h.call('GET', '/api/saas/stock')).status, 403);
  assert.equal((await h.call('GET', '/api/saas/studio-exports')).status, 200, 'Media Studio protected');
  assert.equal(h.pipeline(), stagesAfter, 'added stages preserved');
  assert.deepEqual(h.sql('SELECT * FROM staff_access_policies WHERE organisation_id=?', A.org), policies);
  assert.equal((await h.call('GET', '/api/saas/stock', undefined, revoked)).status, 403);
  assert.deepEqual(h.sql('SELECT title,status FROM work_orders WHERE id=?', job), [{ title: 'Existing job', status: 'booking' }]);
  // B1 after rollback: the original approval replays its own receipt as superseded, applying nothing.
  r = await h.approve(input, p.token);
  assert.deepEqual([r.status, r.json.state], [200, 'superseded']);
  assert.deepEqual(r.json.activation, applied);
  assert.equal(h.receipts().length, 2);
  // Re-activate Stock with a stock record present, then a manual change: rollback must not overwrite it.
  const p3 = (await h.preview({ ...input, expected_revision: 2 })).json;
  assert.deepEqual(p3.result.enable, ['stock']);
  assert.equal((await h.approve({ ...input, expected_revision: 2 }, p3.token)).status, 201);
  assert.deepEqual(JSON.parse(h.modules()).activation_enabled, ['stock', 'media'], 'no duplicate switches');
  h.run('INSERT INTO stock_items(id,organisation_id,name,created_at,updated_at) VALUES (?,?,?,?,?)', 'kept-item', A.org, 'Kept item', now(), now());
  const keep = (await h.preview({ plan_revision: plan, expected_revision: 3, rollback_revision: 3 })).json;
  assert.ok(keep.result.issues.includes('stock_records_preserved'));
  assert.deepEqual(keep.result.disable, []);
  assert.equal((await h.call('PUT', '/api/saas/modules', { use_recommended: true })).status, 200, 'owner changes modules manually');
  const manual = h.modules();
  r = await h.approve({ plan_revision: plan, expected_revision: 3, rollback_revision: 3 }, keep.token);
  assert.equal(r.status, 409);
  assert.equal(h.modules(), manual, 'manual change not overwritten');
  assert.equal((await h.approve({ ...input, expected_revision: 2 }, p3.token)).json.state, 'superseded', 'B1 after manual change');
  assert.equal(h.sql('SELECT COUNT(*) n FROM stock_items WHERE organisation_id=?', A.org)[0].n, 1, 'stock record preserved');
  const db = new Database(s.dbPath, { readonly: true });
  try { assert.equal(verifyAuditChain(db).ok, true); } finally { db.close(); }
  void activated;
});

// ---------------------------------------------------------------- upgrade and restore
test('Upgrade from the Stock-only foundation keeps receipts readable and replayable; Litestream restore of broader history keeps receipts, records and idempotency with no external effect', { timeout: 300000 }, async (t) => {
  const foundation = process.env.OPRUN_PRG05B_FOUNDATION_TREE;
  assert.ok(foundation && fs.existsSync(path.join(foundation, 'src', 'workspace-activation.js')), 'OPRUN_PRG05B_FOUNDATION_TREE is required');
  assert.ok(!fs.existsSync(path.join(foundation, 'src', 'workspace-activation-capabilities.js')), 'foundation tree predates broader activation');
  const bin = process.env.LITESTREAM_BIN;
  assert.ok(bin && fs.existsSync(bin));
  assert.equal(crypto.createHash('sha256').update(fs.readFileSync(bin)).digest('hex'), LITESTREAM_SHA256);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'broader-upgrade-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const live = path.join(dir, 'live.sqlite'), target = path.join(dir, 'restored.sqlite'), replica = path.join(dir, 'replica');
  const INTEGRATION_ENCRYPTION_KEY = crypto.randomBytes(32).toString('hex');
  const old = await import(path.join(foundation, 'scripts', 'test-server.mjs'));
  const oldSession = await import(path.join(foundation, 'scripts', 'visual', 'session.mjs'));
  const f = await old.startServer({ DATABASE_PATH: live, INTEGRATION_ENCRYPTION_KEY });
  let A, oldInput, oldToken, oldReceipt;
  try {
    A = await oldSession.seedOwner({ ...f, dbPath: live }, { email: 'upgrade@broader.example.test' });
    const h = harness(f, A, live);
    h.setup();
    const plan = await h.approvePlan();
    oldInput = { plan_revision: plan, expected_revision: 0, workflow: 'services' };
    const p = (await h.preview(oldInput)).json;
    assert.deepEqual(p.result.enable, ['stock'], 'foundation activates Stock only');
    const r = await h.approve(oldInput, p.token);
    assert.equal(r.status, 201);
    oldToken = p.token; oldReceipt = r.json.activation;
  } finally { await f.stop(); }

  const n = await startServer({ DATABASE_PATH: live, INTEGRATION_ENCRYPTION_KEY });
  let applied, effects0;
  try {
    const h = harness(n, A, live);
    const state = (await h.call('GET', BASE)).json;
    assert.deepEqual(state.history.map((x) => [x.revision, x.state]), [[1, 'applied']]);
    assert.deepEqual(state.history[0].result, oldReceipt.result, 'foundation receipt readable unchanged');
    const replay = await h.approve(oldInput, oldToken);
    assert.deepEqual([replay.status, replay.json.state, replay.json.replayed], [200, 'applied', true]);
    assert.equal(h.receipts().length, 1);
    // Broader activation on top of the foundation, with records present.
    h.run('INSERT INTO tenant_customers(id,organisation_id,name,created_at,updated_at) VALUES (?,?,?,?,?)', 'restored-customer', A.org, 'Restored customer', now(), now());
    h.run('INSERT INTO stock_items(id,organisation_id,name,created_at,updated_at) VALUES (?,?,?,?,?)', 'restored-item', A.org, 'Restored item', now(), now());
    effects0 = h.effects();
    const input = { ...oldInput, expected_revision: 1, broader: true };
    const p = (await h.preview(input)).json;
    assert.deepEqual(p.result.enable, ['media']);
    const r = await h.approve(input, p.token);
    assert.equal(r.status, 201, r.text);
    applied = { input, token: p.token, receipt: r.json.activation };
    assert.deepEqual(JSON.parse(h.modules()).activation_enabled, ['stock', 'media']);
    const ex = await h.call('GET', '/api/saas/data-export?table=workspace_activation_revisions&format=csv');
    assert.equal(ex.status, 200);
    assert.ok(!ex.text.includes(p.token) && !ex.text.includes(oldToken) && !/preview_token|approval_json|account_before|marker/.test(ex.text));
  } finally { await n.stop(); }

  { const db = new Database(live); db.pragma('wal_checkpoint(TRUNCATE)'); db.close(); }
  const yml = path.join(dir, 'litestream.yml');
  fs.writeFileSync(yml, `dbs:\n  - path: ${JSON.stringify(live)}\n    replicas:\n      - type: file\n        path: ${JSON.stringify(replica)}\n        sync-interval: 1s\n`);
  const rep = spawn(bin, ['replicate', '-config', yml], { stdio: 'ignore' }), exit = once(rep, 'exit');
  try {
    let res;
    for (let i = 0; i < 60; i++) { await sleep(250); res = spawnSync(bin, ['restore', '-if-replica-exists', '-o', target, 'file://' + replica], { encoding: 'utf8' }); if (res.status === 0 && fs.existsSync(target)) break; }
    assert.equal(res.status, 0, res.stderr);
  } finally { rep.kill('SIGTERM'); await exit; }
  const z = await startServer({ DATABASE_PATH: target, INTEGRATION_ENCRYPTION_KEY });
  try {
    const h = harness(z, A, target);
    const state = (await h.call('GET', BASE)).json;
    assert.deepEqual(state.history.map((x) => [x.revision, x.state]), [[2, 'applied'], [1, 'superseded']]);
    assert.deepEqual(state.history[0].result, applied.receipt.result);
    assert.deepEqual(state.history[1].result, oldReceipt.result);
    const modules = h.modules();
    for (const [input, token, expect] of [[applied.input, applied.token, 'applied'], [oldInput, oldToken, 'superseded']]) {
      const r = await h.approve(input, token);
      assert.deepEqual([r.status, r.json.state, r.json.replayed], [200, expect, true]);
    }
    assert.equal(h.receipts().length, 2);
    assert.equal(h.modules(), modules, 'replays change nothing after restore');
    assert.equal((await h.call('GET', '/api/saas/studio-exports')).status, 200);
    assert.equal((await h.call('GET', '/api/saas/stock')).status, 200);
    assert.equal(h.sql('SELECT name FROM tenant_customers WHERE id=?', 'restored-customer')[0].name, 'Restored customer');
    assert.equal(h.sql('SELECT name FROM stock_items WHERE id=?', 'restored-item')[0].name, 'Restored item');
    assert.deepEqual(h.effects(), effects0, 'restore and replay dispatch nothing');
    const db = new Database(target, { readonly: true });
    try { assert.equal(db.pragma('integrity_check', { simple: true }), 'ok'); assert.equal(verifyAuditChain(db).ok, true); } finally { db.close(); }
  } finally { await z.stop(); }
});

// ---------------------------------------------------------------- B2 localisation
test('B2: every issue, prerequisite and refusal code the server can return has translated guidance in en, hi, ur and ar; other languages fall back to English', () => {
  const sandbox = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'saas/workspace-interview-copy.js'), 'utf8'), sandbox);
  const COPY = sandbox.window.OprunInterviewCopy;
  const ui = fs.readFileSync(path.join(ROOT, 'saas/workspace-interview.js'), 'utf8');
  const map = Object.fromEntries([...ui.slice(ui.indexOf('const showError')).slice(0, 700).matchAll(/([a-z_]+): '([A-Za-z_]+)'/g)].map((m) => [m[1], m[2]]));
  const issues = ['subscription_restricted', 'local_renderer_required', 'manual_stock_setting', 'manual_media_setting', 'stock_capacity', 'media_capacity', 'stock_records_preserved',
    'media_rollback_separate', 'pipeline_rollback_separate', 'mixed_workflow_review', 'custom_pipeline_review', 'no_adaptive_composition', 'manual_changes'];
  const prerequisites = ['manual_hiring', 'regulatory_workforce', 'provider_connection', 'separate_publish', 'media_provider_separate', 'manual_module_configuration', 'capacity_settings', 'finance_settings_separate'];
  const refusals = ['preview_changed', 'activation_blocked', 'activation_changed', 'plan_changed', 'rollback_target_changed', 'workflow_changed', 'manual_changes', 'activation_failed'];
  for (const code of refusals) assert.ok(map[code], `refusal ${code} has a specific message`);
  const keys = [...issues, ...prerequisites, ...refusals.map((c) => map[c]), 'cap_active', 'cap_recommended', 'cap_restricted', 'cap_unavailable', 'activationSuperseded', 'activationApplied'];
  for (const lang of ['en', 'hi', 'ur', 'ar']) for (const k of keys) {
    assert.ok(String(COPY[lang]?.[k] ?? '').trim(), `${lang}.${k} present`);
    if (lang !== 'en' && COPY.en[k].length > 12) assert.notEqual(COPY[lang][k], COPY.en[k], `${lang}.${k} translated`);
  }
  assert.equal(COPY.ja, undefined, 'other languages use English');
  // Messages are generic guidance: no tenant, token or settings placeholders.
  for (const k of keys) assert.ok(!/\{(org|token|tenant|modules)\}/i.test(COPY.en[k]));
});
