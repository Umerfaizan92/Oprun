// CENTRAL-271/273: synthetic test workspaces on the real schema. The database keeps them synthetic, they hold no payment
// credentials or financial records, genuine billing and reporting ignore them, revoked accounts stay revoked, and
// cleanup is explicit, verified and keeps the classification. Gated to the individual Founder with a fresh code.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { createDb } from '../src/db.js';
import { installAppointments } from '../src/appointments.js';
import { installTestMode, cleanupTestWorkspace } from '../src/test-mode.js';
import { createPlatformFinance } from '../src/finance/platform.js';
import { installPayments } from '../src/payments.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oprun-test-mode-'));
const uploadRoot = path.join(dir, 'uploads');
const db = createDb(path.join(dir, 'oprun.db'));
const at = new Date().toISOString();
db.exec(`CREATE TABLE IF NOT EXISTS platform_invoices(id TEXT PRIMARY KEY,organisation_id TEXT NOT NULL,number TEXT,status TEXT,subtotal_cents INTEGER,gst_cents INTEGER,total_cents INTEGER,period_start TEXT,due_at TEXT,paid_at TEXT);
  CREATE TABLE IF NOT EXISTS background_jobs(id TEXT PRIMARY KEY,organisation_id TEXT,type TEXT,status TEXT);`);
db.prepare('INSERT INTO organisations(id,name,slug,created_at,updated_at) VALUES (?,?,?,?,?)').run('org-real', 'Real Co', 'real-co', at, at);
db.prepare(`INSERT INTO users(id,email,full_name,password_hash,password_salt,email_verified,phone_verified,status,created_at,updated_at) VALUES ('u-real','owner@realco.com.au','Real Owner','h','s',1,1,'active',?,?)`).run(at, at);
db.prepare(`INSERT INTO memberships(organisation_id,user_id,role,created_at,status) VALUES ('org-real','u-real','owner',?,'active')`).run(at);
const plan = db.prepare(`SELECT id,monthly_fee_cents FROM subscription_plans WHERE id='scale'`).get() || db.prepare('SELECT id,monthly_fee_cents FROM subscription_plans ORDER BY monthly_fee_cents DESC').get();
db.prepare(`INSERT INTO organisation_subscriptions(id,organisation_id,plan_id,status,payment_status,created_at,updated_at) VALUES ('sub-real','org-real',?,'active','paid',?,?)`).run(plan.id, at, at);

const finance = createPlatformFinance({ db });
const env = {}, audit = [];
let role = 'founder', codeOk = true, saasOrg = 'org-real';
const platformIdentity = {
  identity: (req, _res, next) => { req.platform = { id: 'founder-1', role }; next(); },
  isIndividualFounder: (req) => req.platform.role === 'founder',
  founderStepUp: (req) => (codeOk && req.body?.code === '123456' ? { id: 'founder-1' } : null),
  log: (...a) => audit.push(a),
};
const app = express(); app.use(express.json());
installPayments(app, { db, env, runtime: {}, requireSaasUser: (req, _res, next) => { req.saas = { organisation_id: saasOrg, user_id: 'u', role: 'owner' }; next(); }, requireSaasRole: () => (_q, _s, n) => n(), saasAudit() {}, financeRoles: ['owner'], syncJobFinance() {}, uploadRoot, notify: null, isAuthorised: () => true });
installAppointments(app, {
  db,
  env: { APPOINTMENT_SWEEP_MS: '2147483647' },
  requireSaasUser: (_q,_s,n) => n(),
  requireSaasRole: () => (_q,_s,n) => n(),
  saasAudit() {},
  authorizeMutation: () => false,
  dispatch: async () => {
    throw new Error('Provider dispatch forbidden in cleanup test');
  }
});
installTestMode(app, { db, env, platformIdentity, hashPassword: (p, s) => crypto.scryptSync(p, s, 32).toString('hex'), uploadRoot });
const server = await new Promise((ok) => { const s = app.listen(0, '127.0.0.1', () => ok(s)); }); const base = `http://127.0.0.1:${server.address().port}`;
const call = (method, p, body) => fetch(base + p, { method, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => ({})) }));
test.after(() => { server.close(); db.close(); fs.rmSync(dir, { recursive: true, force: true }); });
let org, testUser;

test('test workspaces are off unless enabled, and Founder-only with a fresh code', async () => {
  assert.equal((await call('GET', '/api/operator/test-mode')).status, 404);
  env.OPRUN_PRODUCTION_TEST_MODE = '1';
  role = 'finance'; assert.equal((await call('GET', '/api/operator/test-mode')).status, 403); role = 'founder';
  assert.equal((await call('POST', '/api/operator/test-mode/workspaces', { name: 'Demo', code: '000000' })).status, 401);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM organisation_test_mode').get().n, 0, 'nothing was created without the code');
  const r = await call('POST', '/api/operator/test-mode/workspaces', { name: 'Demo', code: '123456', purpose: 'Release rehearsal' });
  assert.equal(r.status, 201); org = r.body.organisation_id;
  assert.match(r.body.sign_in.email, /@oprun-test\.invalid$/);
  testUser = db.prepare('SELECT user_id FROM memberships WHERE organisation_id=?').get(org).user_id;
});

test('the database keeps a test workspace synthetic, including conversation contacts and payment settings', () => {
  const thread = (id, address, o = org) => db.prepare(`INSERT INTO comms_threads(id,organisation_id,channel,contact_address,status,last_message_at,created_at,updated_at) VALUES (?,?,?,?,'open',?,?,?)`).run(id, o, 'email', address, at, at, at);
  thread('t1', 'buyer@example.com'); thread('t2', '+1 202 555 0123');
  assert.throws(() => thread('t3', 'someone@gmail.com'), /synthetic contact/);
  assert.throws(() => thread('t4', '+61 412 345 678'), /synthetic contact/);
  assert.throws(() => db.prepare(`UPDATE comms_threads SET contact_address='real@outlook.com' WHERE id='t1'`).run(), /synthetic contact/);
  thread('t5', 'real@gmail.com', 'org-real');
  assert.throws(() => db.prepare(`INSERT INTO payment_settings(organisation_id,stripe_secret_enc,paypal_live,terms_days,late_fee_enabled,late_fee_percent,customer_reminders,owner_reminders,updated_at) VALUES (?,'enc',0,14,0,0,1,1,?)`).run(org, at), /payment credentials/);
  assert.throws(() => db.prepare(`INSERT INTO platform_invoices(id,organisation_id,status,total_cents) VALUES ('p1',?,'sent',4900)`).run(org), /invoices/);
  assert.throws(() => db.prepare(`INSERT INTO memberships(organisation_id,user_id,role,created_at,status) VALUES (?,'u-real','staff',?,'active')`).run(org, at), /cannot share/);
  assert.throws(() => db.prepare(`INSERT INTO memberships(organisation_id,user_id,role,created_at,status) VALUES ('org-real',?,'staff',?,'active')`).run(testUser, at), /cannot share/);
  assert.throws(() => db.prepare(`UPDATE users SET email='me@gmail.com' WHERE id=?`).run(testUser), /synthetic address/);
});

test('payments refuse a test workspace at the entry point; genuine workspaces are not blocked', async () => {
  saasOrg = org;
  for (const [m, p] of [['PUT', '/api/saas/payments/settings'], ['POST', '/api/saas/payments/record'], ['POST', '/api/saas/payments/requests'], ['POST', '/api/saas/payments/run-cycle'], ['POST', '/api/saas/payments/saved-cards/x/charge']]) {
    assert.equal((await call(m, p, { amount_cents: 100 })).status, 403, `${m} ${p}`);
  }
  assert.equal(db.prepare('SELECT COUNT(*) n FROM payment_settings WHERE organisation_id=?').get(org).n, 0);
  saasOrg = 'org-real';
  assert.notEqual((await call('PUT', '/api/saas/payments/settings', { terms_days: 14 })).status, 403, 'a real workspace still reaches its settings');
});

test('synthetic subscriptions are excluded from plan counts, revenue, dunning and plan changes', async () => {
  db.prepare(`UPDATE organisation_subscriptions SET plan_id=?,status='active',payment_status='failed' WHERE organisation_id=?`).run(plan.id, org);
  assert.equal(finance.plans().find((p) => p.id === plan.id).subscribers, 1, 'only the real subscriber counts');
  assert.equal(finance.revenue(1).mrr_cents, plan.monthly_fee_cents);
  assert.equal(finance.revenue(1).failed_payments, 0);
  finance.scanDunning();
  assert.equal(db.prepare('SELECT COUNT(*) n FROM platform_dunning WHERE organisation_id=?').get(org).n, 0, 'no dunning for a test workspace');
  assert.equal((await finance.requestChange(org, plan.id, 'founder-1')).status, 403);
});

test('revocation is permanent, and cleanup is explicit, verified and keeps the classification', async () => {
  const cleanup = () => call('POST', `/api/operator/test-mode/workspaces/${org}/cleanup`, { code: '123456' });
  assert.equal((await cleanup()).status, 409, 'cleanup waits for revocation');
  db.prepare(`INSERT INTO user_sessions(id,user_id,token_hash,expires_at,created_at,last_seen_at) VALUES ('s1',?,'h1',?,?,?)`).run(testUser, at, at, at);
  const r = await call('POST', `/api/operator/test-mode/workspaces/${org}/revoke`, { code: '123456' });
  assert.equal(r.body.sessions_ended, 1); assert.equal(r.body.accounts_disabled, 1);
  const u = db.prepare('SELECT status,password_hash,mfa_secret FROM users WHERE id=?').get(testUser);
  assert.equal(u.status, 'disabled'); assert.match(u.password_hash, /^revoked:/);
  assert.throws(() => db.prepare(`UPDATE users SET status='active' WHERE id=?`).run(testUser), /cannot sign in again/);
  assert.throws(() => db.prepare(`UPDATE users SET password_hash='new' WHERE id=?`).run(testUser), /cannot sign in again/);
  assert.throws(() => db.prepare(`UPDATE memberships SET status='active' WHERE organisation_id=?`).run(org), /re-enabled/);
  assert.equal(db.prepare(`SELECT status FROM users WHERE id='u-real'`).get().status, 'active', 'the genuine account is untouched');

  db.exec(`CREATE TABLE zz_unreviewed(id TEXT PRIMARY KEY, organisation_id TEXT)`);
  db.prepare(`INSERT INTO zz_unreviewed VALUES ('z1',?)`).run(org);
  let c = await cleanup();
  assert.equal(c.status, 409); assert.match(c.body.error, /unreviewed table zz_unreviewed/);
  assert.equal(db.prepare('SELECT cleanup_state FROM organisation_test_mode WHERE organisation_id=?').get(org).cleanup_state, 'blocked');
  db.prepare(`DELETE FROM zz_unreviewed`).run();
  db.prepare(`INSERT INTO background_jobs VALUES ('j1',?,'campaign.send','running')`).run(org);
  c = await cleanup(); assert.equal(c.status, 409); assert.match(c.body.error, /background job/);
  db.prepare(`UPDATE background_jobs SET status='done' WHERE id='j1'`).run();

  const safe = org.replace(/[^a-zA-Z0-9-]/g, '');
  for (const o of [safe, 'org-real']) { fs.mkdirSync(path.join(uploadRoot, 'studio', o), { recursive: true }); fs.writeFileSync(path.join(uploadRoot, 'studio', o, 'a.txt'), 'x'); }
  // Branding keeps the raw id (underscore included); the other folders strip it. A link inside must not reach outside.
  fs.mkdirSync(path.join(uploadRoot, 'branding', org), { recursive: true }); fs.writeFileSync(path.join(uploadRoot, 'branding', org, 'logo.png'), 'x');
  fs.mkdirSync(path.join(uploadRoot, 'branding', 'org-real'), { recursive: true }); fs.writeFileSync(path.join(uploadRoot, 'branding', 'org-real', 'logo.png'), 'x');
  fs.mkdirSync(path.join(dir, 'outside')); fs.writeFileSync(path.join(dir, 'outside', 'genuine.txt'), 'keep');
  fs.symlinkSync(path.join(dir, 'outside'), path.join(uploadRoot, 'studio', safe, 'escape'));
  c = await cleanup();
  assert.equal(c.status, 200, JSON.stringify(c.body)); assert.ok(c.body.rows_removed > 0); assert.equal(c.body.file_directories_removed, 2);
  assert.ok(!fs.existsSync(path.join(uploadRoot, 'studio', safe)));
  assert.ok(fs.existsSync(path.join(uploadRoot, 'studio', 'org-real', 'a.txt')), 'genuine files are untouched');
  assert.ok(!fs.existsSync(path.join(uploadRoot, 'branding', org)), 'branding folders named with the raw id (underscore) are removed too');
  assert.ok(fs.existsSync(path.join(uploadRoot, 'branding', 'org-real', 'logo.png')));
  assert.ok(fs.existsSync(path.join(dir, 'outside', 'genuine.txt')), 'a link inside the workspace folder is never followed');
  assert.deepEqual(db.prepare(`SELECT state FROM organisation_test_mode_files WHERE organisation_id=?`).all(org).map((r) => r.state), ['removed', 'removed'], 'the persisted list is verified');
  for (const t of ['comms_threads', 'memberships', 'organisation_subscriptions', 'background_jobs']) assert.equal(db.prepare(`SELECT COUNT(*) n FROM ${t} WHERE organisation_id=?`).get(org).n, 0, t);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM users WHERE id=?').get(testUser).n, 0);
  const kept = db.prepare('SELECT cleanup_state,revoked_at FROM organisation_test_mode WHERE organisation_id=?').get(org);
  assert.equal(kept.cleanup_state, 'cleaned'); assert.ok(kept.revoked_at, 'the classification is retained');
  assert.equal(db.prepare(`SELECT COUNT(*) n FROM comms_threads WHERE organisation_id='org-real'`).get().n, 1, 'real records are untouched');
  assert.equal(db.prepare(`SELECT COUNT(*) n FROM organisation_subscriptions WHERE organisation_id='org-real'`).get().n, 1);
  assert.equal(db.prepare(`SELECT COUNT(*) n FROM users WHERE id='u-real'`).get().n, 1);
  assert.equal((await call('POST', '/api/operator/test-mode/workspaces/org-real/cleanup', { code: '123456' })).status, 404, 'a real workspace can never be cleaned up here');
  assert.deepEqual(audit.map((a) => a[1]), ['test_mode.workspace_created', 'test_mode.cleanup_stopped', 'test_mode.access_revoked', 'test_mode.cleanup_stopped', 'test_mode.cleanup_stopped', 'test_mode.workspace_cleaned']);
});

test('cleanup retries from the persisted list, refuses unsafe folders, and keeps the classification until verified', async () => {
  const r = await call('POST', '/api/operator/test-mode/workspaces', { name: 'Retry', code: '123456' });
  const o2 = r.body.organisation_id, safe = o2.replace(/[^a-zA-Z0-9-]/g, '');
  await call('POST', `/api/operator/test-mode/workspaces/${o2}/revoke`, { code: '123456' });
  fs.mkdirSync(path.join(uploadRoot, 'studio', safe), { recursive: true }); fs.writeFileSync(path.join(uploadRoot, 'studio', safe, 'a.txt'), 'x');
  fs.mkdirSync(path.join(dir, 'elsewhere', safe), { recursive: true }); fs.writeFileSync(path.join(dir, 'elsewhere', safe, 'genuine.txt'), 'keep');
  fs.symlinkSync(path.join(dir, 'elsewhere'), path.join(uploadRoot, 'call-recordings')); // the whole category folder is a link out of the root
  let c = await call('POST', `/api/operator/test-mode/workspaces/${o2}/cleanup`, { code: '123456' });
  assert.equal(c.status, 500); assert.match(c.body.error, /some files were not/);
  const t = () => db.prepare('SELECT cleanup_state,cleaned_at FROM organisation_test_mode WHERE organisation_id=?').get(o2);
  assert.equal(t().cleanup_state, 'files_pending'); assert.equal(t().cleaned_at, null, 'the classification is kept and not marked clean');
  assert.equal(db.prepare('SELECT COUNT(*) n FROM memberships WHERE organisation_id=?').get(o2).n, 0, 'records are gone');
  assert.ok(!fs.existsSync(path.join(uploadRoot, 'studio', safe)), 'the safe folder was removed');
  assert.ok(fs.existsSync(path.join(dir, 'elsewhere', safe, 'genuine.txt')), 'nothing outside the upload root was touched');
  assert.deepEqual(db.prepare(`SELECT rel_path,state FROM organisation_test_mode_files WHERE organisation_id=? ORDER BY rel_path`).all(o2).map((x) => x.state), ['failed', 'removed']);
  // Retry after the folder is fixed: the stored list finishes the job although the workspace records no longer exist.
  fs.unlinkSync(path.join(uploadRoot, 'call-recordings')); fs.mkdirSync(path.join(uploadRoot, 'call-recordings', safe), { recursive: true });
  c = await call('POST', `/api/operator/test-mode/workspaces/${o2}/cleanup`, { code: '123456' });
  assert.equal(c.status, 200, JSON.stringify(c.body)); assert.equal(t().cleanup_state, 'cleaned');
  assert.ok(!fs.existsSync(path.join(uploadRoot, 'call-recordings', safe)));
  assert.ok(fs.existsSync(path.join(dir, 'elsewhere', safe, 'genuine.txt')));
});

test('cleanup refuses when another workspace shares the upload folder name', async () => {
  const r = await call('POST', '/api/operator/test-mode/workspaces', { name: 'Clash', code: '123456' });
  const o3 = r.body.organisation_id, safe = o3.replace(/[^a-zA-Z0-9-]/g, '');
  db.prepare('INSERT INTO organisations(id,name,slug,created_at,updated_at) VALUES (?,?,?,?,?)').run(safe, 'Genuine lookalike', 'lookalike', at, at);
  fs.mkdirSync(path.join(uploadRoot, 'studio', safe), { recursive: true }); fs.writeFileSync(path.join(uploadRoot, 'studio', safe, 'subscriber.txt'), 'keep');
  await call('POST', `/api/operator/test-mode/workspaces/${o3}/revoke`, { code: '123456' });
  const c = await call('POST', `/api/operator/test-mode/workspaces/${o3}/cleanup`, { code: '123456' });
  assert.equal(c.status, 409); assert.match(c.body.error, /shared with another workspace/);
  assert.ok(fs.existsSync(path.join(uploadRoot, 'studio', safe, 'subscriber.txt')), 'a genuine subscriber file is never deleted');
  assert.equal(db.prepare('SELECT COUNT(*) n FROM organisations WHERE id=?').get(o3).n, 1, 'nothing was removed');
});

test('payment webhooks refuse a test workspace before provider verification, and unknown workspaces too', async () => {
  const r = await call('POST', '/api/operator/test-mode/workspaces', { name: 'Hook', code: '123456' });
  const o4 = r.body.organisation_id;
  for (const p of ['stripe', 'paypal']) {
    const t = await call('POST', `/api/webhooks/payments/${p}/${o4}`, { id: 'evt_1', type: 'x' });
    assert.equal(t.status, 403, p + ' test workspace');
    assert.equal((await call('POST', `/api/webhooks/payments/${p}/ghost-org`, { id: 'evt_1' })).status, 400, p + ' unknown workspace');
    assert.equal((await call('POST', `/api/webhooks/payments/${p}/org-real`, { id: 'evt_1' })).status, 400, p + ' genuine workspace without credentials still fails verification');
  }
  assert.equal(db.prepare('SELECT COUNT(*) n FROM payment_events WHERE organisation_id=?').get(o4).n, 0);
});

// CENTRAL-277 F02: negative coverage for ownership, unreadable folders and an unverifiable upload root.
const freshRevoked = async (name) => {
  const r = await call('POST', '/api/operator/test-mode/workspaces', { name, code: '123456' }); const o = r.body.organisation_id;
  await call('POST', `/api/operator/test-mode/workspaces/${o}/revoke`, { code: '123456' }); return o;
};
const addWorker = (id, o) => db.prepare('INSERT INTO workers(id,organisation_id,full_name,created_at,updated_at) VALUES (?,?,?,?,?)').run(id, o, 'W ' + id, at, at);
const stateOf = (o) => db.prepare('SELECT cleanup_state FROM organisation_test_mode WHERE organisation_id=?').get(o).cleanup_state;

test('cleanup stops when two sanitised worker identifiers collide, inside or across workspaces, and deletes nothing', async () => {
  const o = await freshRevoked('Collide');
  addWorker('wk_1', o); addWorker('wk1', o);
  fs.mkdirSync(path.join(uploadRoot, 'workforce', 'wk1'), { recursive: true }); fs.writeFileSync(path.join(uploadRoot, 'workforce', 'wk1', 'keep.txt'), 'x');
  let c = await call('POST', `/api/operator/test-mode/workspaces/${o}/cleanup`, { code: '123456' });
  assert.equal(c.status, 409); assert.match(c.body.error, /worker folder names collide/);
  assert.ok(fs.existsSync(path.join(uploadRoot, 'workforce', 'wk1', 'keep.txt'))); assert.equal(stateOf(o), 'blocked');
  db.prepare('DELETE FROM workers WHERE organisation_id=?').run(o);
  addWorker('gw_9', 'org-real'); addWorker('gw9', o); // a genuine subscriber's worker maps to the same folder
  fs.mkdirSync(path.join(uploadRoot, 'workforce', 'gw9'), { recursive: true }); fs.writeFileSync(path.join(uploadRoot, 'workforce', 'gw9', 'subscriber.txt'), 'keep');
  c = await call('POST', `/api/operator/test-mode/workspaces/${o}/cleanup`, { code: '123456' });
  assert.equal(c.status, 409); assert.match(c.body.error, /worker folder names collide/);
  assert.ok(fs.existsSync(path.join(uploadRoot, 'workforce', 'gw9', 'subscriber.txt')), 'a genuine subscriber file is never deleted');
  db.prepare('DELETE FROM workers').run();
});

test('cleanup does not treat an unreadable upload folder as absent', { skip: process.getuid?.() === 0 }, async () => {
  const o = await freshRevoked('Unreadable');
  fs.mkdirSync(path.join(uploadRoot, 'studio'), { recursive: true }); fs.chmodSync(path.join(uploadRoot, 'studio'), 0o000);
  try {
    const c = await call('POST', `/api/operator/test-mode/workspaces/${o}/cleanup`, { code: '123456' });
    assert.equal(c.status, 409); assert.match(c.body.error, /cannot be read/); assert.equal(stateOf(o), 'blocked');
    assert.equal(db.prepare('SELECT COUNT(*) n FROM organisations WHERE id=?').get(o).n, 1, 'nothing was removed');
  } finally { fs.chmodSync(path.join(uploadRoot, 'studio'), 0o755); }
});

test('cleanup does not treat ENOTDIR (a file where an upload folder should be) as absence', async () => {
  const o = await freshRevoked('NotDir');
  fs.rmSync(path.join(uploadRoot, 'studio'), { recursive: true, force: true }); fs.writeFileSync(path.join(uploadRoot, 'studio'), 'not a folder');
  try {
    const c = await call('POST', `/api/operator/test-mode/workspaces/${o}/cleanup`, { code: '123456' });
    assert.equal(c.status, 409); assert.match(c.body.error, /cannot be read \(ENOTDIR\)/); assert.equal(stateOf(o), 'blocked');
    assert.equal(db.prepare('SELECT COUNT(*) n FROM organisations WHERE id=?').get(o).n, 1, 'nothing was removed');
    assert.equal(fs.readFileSync(path.join(uploadRoot, 'studio'), 'utf8'), 'not a folder', 'the unexpected entry is untouched');
  } finally { fs.rmSync(path.join(uploadRoot, 'studio'), { force: true }); }
});

test('cleanup is never marked complete when the upload root cannot be verified', async () => {
  const o = await freshRevoked('NoRoot');
  for (const bad of [null, path.join(dir, 'does-not-exist'), path.join(dir, 'oprun.db')]) {
    const r = cleanupTestWorkspace(db, o, { uploadRoot: bad });
    assert.equal(r.ok, false); assert.equal(r.status, 409); assert.match(r.error, /upload folder/);
    assert.notEqual(stateOf(o), 'cleaned');
  }
  assert.equal(db.prepare('SELECT COUNT(*) n FROM memberships WHERE organisation_id=?').get(o).n > 0, true, 'no record was removed');
});


test('appointment cleanup preserves foreign tenants and unresolved delivery', async () => {
  const created=await call(
    'POST',
    '/api/operator/test-mode/workspaces',
    {name:'Appointment cleanup',code:'123456'}
  );

  assert.equal(created.status,201);

  const o=created.body.organisation_id;
  const actor=db.prepare(
    'SELECT user_id FROM memberships WHERE organisation_id=?'
  ).get(o).user_id;

  const seed=(tenant,id,user)=>{
    db.prepare(`
      INSERT INTO appointments(
        id,organisation_id,title,starts_at,
        created_at,updated_at
      ) VALUES(?,?,?,?,?,?)
    `).run(id,tenant,'Cleanup fixture',at,at,at);

    db.prepare(`
      INSERT INTO appointment_approval_consumptions(
        token_hash,organisation_id,actor_id,
        appointment_id,consumed_at,expires_at
      ) VALUES(?,?,?,?,?,?)
    `).run('token-'+id,tenant,user,id,at,Date.now()+60000);

    db.prepare(`
      INSERT INTO appointment_reminder_attempts(
        id,organisation_id,appointment_id,
        appointment_revision,channel,state,claimed_at
      ) VALUES(?,?,?,?,?,'claimed',?)
    `).run('attempt-'+id,tenant,id,at,'email',at);
  };

  seed(o,'cleanup-test-appt',actor);
  seed('org-real','cleanup-real-appt','u-real');

  const cleanup=()=>call(
    'POST',
    '/api/operator/test-mode/workspaces/'+o+'/cleanup',
    {code:'123456'}
  );

  const tables=[
    'appointments',
    'appointment_approval_consumptions',
    'appointment_reminder_attempts'
  ];

  const snapshot=tenant=>tables.map(table=>
    db.prepare(
      'SELECT * FROM '+table+' WHERE organisation_id=?'
    ).all(tenant)
  );

  const realBefore=snapshot('org-real');

  assert.equal((await cleanup()).status,409);
  assert.deepEqual(snapshot(o).map(x=>x.length),[1,1,1]);

  const revoked=await call(
    'POST',
    '/api/operator/test-mode/workspaces/'+o+'/revoke',
    {code:'123456'}
  );

  assert.equal(revoked.status,200);

  for(const state of ['claimed','uncertain']){
    db.prepare(`
      UPDATE appointment_reminder_attempts
      SET state=? WHERE organisation_id=?
    `).run(state,o);

    const before=snapshot(o);
    const blocked=await cleanup();

    assert.equal(blocked.status,409);
    assert.match(blocked.body.error,/appointment reminder/);
    assert.deepEqual(snapshot(o),before);
    assert.deepEqual(snapshot('org-real'),realBefore);
  }

  // Synthetic fixture settlement only.
  db.prepare(`
    UPDATE appointment_reminder_attempts
    SET state='submitted',resolved_at=?,
        provider_reference='simulated-cleanup-fixture'
    WHERE organisation_id=?
  `).run(at,o);

  const cleaned=await cleanup();

  assert.equal(cleaned.status,200,JSON.stringify(cleaned.body));
  assert.deepEqual(snapshot(o),[[],[],[]]);
  assert.deepEqual(snapshot('org-real'),realBefore);

  assert.equal(
    db.prepare(`
      SELECT cleanup_state FROM organisation_test_mode
      WHERE organisation_id=?
    `).get(o).cleanup_state,
    'cleaned'
  );

  assert.equal((await cleanup()).status,200);
});
