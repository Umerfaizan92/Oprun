// Claude independent PRG-05C-C03 v3 authority and conflict hardening acceptance (Checkpoint 082). Runs on the review tree
// from bf41793, whose runtime is byte-identical to the frozen executable e170d39. Team role changes and removals use the
// real team routes; other authority changes execute the exact statements the application uses, or authorised database
// mutations where no route exists, each marked. The review service is private and is called in-process. Synthetic data only.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto, { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import Database from 'better-sqlite3';
import { installC03Schema, installC03ReviewSchema, installC03AuthoritySchema, validateC03Startup, verifyC03Schema } from '../../src/c03-schema.js';
import { createC03EvidenceService } from '../../src/c03-evidence.js';
import { createC03ReviewService } from '../../src/c03-review.js';
import { verifyAuditChain } from '../../src/db.js';
import { ACTIONS } from '../../src/automation/catalogue.js';
import { startServer } from '../../scripts/test-server.mjs';
import { seedOwner } from '../../scripts/visual/session.mjs';

const ROOT = new URL('../../', import.meta.url).pathname;
const EV = '/api/saas/c03/evidence';
const CFG = '/api/saas/workspace-configuration';
const open = (file) => { const d = new Database(file, { timeout: 10000 }); d.pragma('foreign_keys = ON'); d.pragma('recursive_triggers = ON'); return d; };
const expected = (row) => ({ expected_revision: row.revision, expected_context: row.context });
const A_TABLES = ['c03_schema', 'c03_subjects', 'c03_evidence', 'c03_evidence_revisions', 'c03_commands'];
const B_TABLES = ['c03_review_grants', 'c03_review_grant_revisions', 'c03_review_commands', 'c03_review_recusals'];
const V3_TABLES = [...B_TABLES, 'c03_grant_authority_events'];
const rows = (db, tables = [...A_TABLES, ...B_TABLES]) => JSON.stringify(tables.map((t) => db.prepare(`SELECT * FROM ${t} ORDER BY rowid`).all()));
const audits = (db) => db.prepare('SELECT COUNT(*) FROM audit_logs').pluck().get();
const iso = (ms) => new Date(Date.now() + ms).toISOString();
const DAY = 86400000;
const SUBMITTED = { status: 'submitted', method: 'owner_attestation', issuer: 'Quorvane Licensing Board', maskedReference: '****Q7', issuedOn: '2024-02-29', effectiveOn: '2024-03-01', expiresOn: '2028-02-29', conditionCodes: ['scope_limited'], sourceRef: 'subscriber_statement' };
const DECLARED = { ...SUBMITTED, status: 'declared', sourceRef: undefined };
const C03_TOKEN = '(?<![0-9a-f])c03(?![0-9a-f])';

function member(dbPath, org, role, email, status = 'active') {
  const d = new Database(dbPath), now = new Date().toISOString(), uid = randomUUID(), token = crypto.randomBytes(24).toString('hex');
  try {
    d.prepare('INSERT INTO users (id,email,full_name,password_hash,password_salt,created_at,updated_at) VALUES (?,?,?,?,?,?,?)').run(uid, email, 'Synthetic ' + role, 'x', 'x', now, now);
    try { d.prepare('UPDATE users SET email_verified=1,phone_verified=1 WHERE id=?').run(uid); } catch { /* older schema */ }
    d.prepare('INSERT INTO memberships (organisation_id,user_id,role,created_at,status) VALUES (?,?,?,?,?)').run(org, uid, role, now, status);
    d.prepare('INSERT INTO user_sessions (id,user_id,token_hash,expires_at,created_at,last_seen_at) VALUES (?,?,?,?,?,?)').run(randomUUID(), uid, crypto.createHash('sha256').update(token).digest('hex'), new Date(Date.now() + 3600000).toISOString(), now, now);
  } finally { d.close(); }
  return { uid, cookie: 'fp_session=' + token, org };
}

// Fixture modelled on authorizeActiveWorkspaceSession: active user, active membership whose role equals the role the
// service resolved, no expired session, no locked plan. Every call is recorded.
function authorizer(db) {
  const state = { locked: false, expired: new Set(), calls: [] };
  const fn = (ctx) => {
    state.calls.push(ctx);
    if (state.locked || state.expired.has(ctx.actorId)) return false;
    const row = db.prepare("SELECT m.role FROM memberships m JOIN users u ON u.id=m.user_id WHERE m.organisation_id=? AND m.user_id=? AND m.status='active' AND u.status='active'").get(ctx.organisationId, ctx.actorId);
    return Boolean(row && row.role === ctx.role);
  };
  return Object.assign(fn, { state });
}

async function tenant(s, email, label = 'A') {
  const o = await seedOwner(s, { email, business: `Synthetic Review ${label} Pty Ltd` });
  const call = (m, u, body, actor = o, headers = {}) => s.call(m, u, { cookie: actor.cookie, body, headers });
  const db = open(s.dbPath);
  db.prepare("UPDATE organisations SET country='AU',address_state='WA' WHERE id=?").run(o.org); // registration fixture
  const activities = async (value) => {
    const { session } = (await call('GET', '/api/saas/onboarding/interview')).json;
    const r = await call('PUT', '/api/saas/onboarding/interview/answers/business_activities', { value, state: 'answered', revision: session.revision });
    assert.equal(r.status, 200, r.text);
    const d = (await call('GET', CFG + '/adaptive-proposal')).json;
    const a = await call('POST', CFG + '/adaptive-proposal/approve', { ...expected(d.current), consent: true, proposal_token: d.proposal.proposal_token });
    assert.equal(a.status, 201, a.text);
    return a.json;
  };
  const locate = async (key, locations) => {
    const head = (await call('GET', CFG)).json;
    const input = { ...expected(head), activities: [{ key, declaration: { role: 'primary', model: 'services', payer: 'customer', scope: 'regulated', locations } }] };
    const p = await call('POST', CFG + '/operating-context/preview', input);
    assert.equal(p.status, 200, p.text);
    const a = await call('POST', CFG + '/operating-context/approve', { ...input, consent: true, operating_token: p.json.operating_token });
    assert.equal(a.status, 201, a.text);
    return a.json;
  };
  const rollback = async (target) => {
    const head = (await call('GET', CFG)).json;
    const r = await call('POST', CFG + '/rollback', { ...expected(head), target_revision: target });
    assert.equal(r.status, 201, r.text);
    return r.json;
  };
  const worker = async (name, employment_type = 'contractor') => {
    const r = await call('POST', '/api/saas/workers', { full_name: name, role_title: 'Technician', employment_type, work_status: 'australian_citizen' });
    assert.equal(r.status, 201, r.text);
    return r.json.id;
  };
  const post = async (body, key = randomUUID()) => { const r = await call('POST', EV, body, o, { 'Idempotency-Key': key }); return r; };
  const role = (uid, value) => call('PATCH', `/api/saas/team-accounts/members/${uid}/role`, { role: value });
  return { o, call, db, activities, locate, rollback, worker, post, role, label };
}
const site = (code, country = 'AU', region = 'WA', mode = 'premises', state = 'reported') => ({ code, mode, state, country, region });

// One prepared tenant with C01 locations in WA and NSW, an unknown site, v2 installed and staff of every role.
async function world(s, label) {
  const A = await tenant(s, `c82-${label}@c82.example.test`, label);
  const plan = await A.activities('services: Repairs\nproducts: Retail parts');
  const repairs = plan.configuration.activities.find((x) => x.label === 'Repairs').key;
  const retail = plan.configuration.activities.find((x) => x.label === 'Retail parts').key;
  const cfg = await A.locate(repairs, [site('Perth depot', 'AU', 'WA'), site('Sydney depot', 'AU', 'NSW'), site('Unknown site', null, null, 'unknown', 'unknown')]);
  assert.equal(installC03AuthoritySchema(A.db), 3);
  const m = (role, tag, status) => member(A.db.name, A.o.org, role, `c82-${label}-${tag}@c82.example.test`, status);
  const staff = { manager: m('manager', 'mgr'), admin: m('admin', 'adm'), manager2: m('manager', 'mgr2'), employee: m('employee', 'emp'), contractor: m('contractor', 'con'), owner2: m('owner', 'own2'), invited: m('manager', 'inv', 'invited'), suspended: m('manager', 'sus', 'suspended') };
  const ev = async (worker, over = {}) => {
    const r = await A.post({ action: 'create', subject: { kind: 'worker', workerId: worker }, category: 'licence', configRevision: cfg.revision, activityKey: repairs, locationCode: 'Perth depot', metadata: SUBMITTED, ...over });
    assert.equal(r.status, 201, r.text);
    return r.json;
  };
  const auth = authorizer(A.db);
  const R = createC03ReviewService(A.db, auth);
  const id = (who) => ({ organisationId: A.o.org, actorId: who.uid ?? who });
  const owner = id(A.o);
  const grant = (reviewer, worker, over = {}) => ({ action: 'grant', reviewerId: reviewer.uid ?? reviewer, workerId: worker, category: 'licence', country: 'AU', subdivision: 'WA', effectiveAt: iso(-10000), expiresAt: iso(3600000), ...over });
  const target = (g, e, over = {}) => ({ grantId: g.body?.grantId ?? g.grantId, grantRevision: g.body?.revision ?? 1, evidenceId: e.evidence_id, evidenceRevision: e.revision, ...over });
  return { A, cfg, repairs, retail, staff, ev, auth, R, id, owner, grant, target };
}
// ---------------------------------------------------------------- helpers for v3
const events = (db, gid) => db.prepare('SELECT event FROM c03_grant_authority_events WHERE grant_id=? ORDER BY event').pluck().all(gid);
const authorised = (db, gid) => Boolean(db.prepare('SELECT 1 FROM c03_current_grant_authority WHERE grant_id=?').get(gid));
const memberRow = (db, org, uid) => db.prepare('SELECT * FROM memberships WHERE organisation_id=? AND user_id=?').get(org, uid);
// The exact statements the application uses (src/team-accounts.js:51, 62, 102; src/server.js:2734, 2742, 2749, 3169-3179;
// src/team-accounts.js:87, 106) are executed directly where no route can be driven without e-mail or MFA secrets.
const APP = {
  role: 'UPDATE memberships SET role=? WHERE organisation_id=? AND user_id=?',
  remove: 'DELETE FROM memberships WHERE organisation_id=? AND user_id=?',
  admit: 'INSERT INTO memberships (organisation_id,user_id,role,created_at) VALUES (?,?,?,?)',
  password: 'UPDATE users SET password_hash=?,password_salt=?,failed_login_attempts=0,locked_until=NULL,updated_at=? WHERE id=?',
  failed: 'UPDATE users SET failed_login_attempts=?,locked_until=?,updated_at=? WHERE id=?',
  signin: 'UPDATE users SET failed_login_attempts=0,locked_until=NULL,last_login_at=?,updated_at=? WHERE id=?',
  mfaSecret: 'UPDATE users SET mfa_secret=?,mfa_enabled=0,updated_at=? WHERE id=?',
  mfaOn: 'UPDATE users SET mfa_enabled=1,updated_at=? WHERE id=?',
  mfaOff: 'UPDATE users SET mfa_enabled=0,mfa_secret=NULL,updated_at=? WHERE id=?',
  verified: 'UPDATE users SET email_verified=1,failed_login_attempts=0,locked_until=NULL,updated_at=? WHERE id=?',
};

// ---------------------------------------------------------------- SB-1 reviewer authority
test('SB-1 reviewer authority: role changes through the team route (demotion, administrator to manager, manager to administrator), removal through the team route, suspension, user deactivation, membership replacement, INSERT OR REPLACE, changing UPSERT, promotion to owner and re-admission each permanently invalidate the bound grant atomically; restoring authority never revives it; same-value updates, non-changing UPSERT, other tenants and password, sign-in, lock-out, verification and MFA metadata do not invalidate; a rolled-back authority change leaves no invalidation', { timeout: 600000 }, async (t) => {
  const s = await startServer(); t.after(() => s.stop());
  const W = await world(s, 'sb1'), B = await world(s, 'sb1b');
  const { A, R, owner, staff, grant, target, id } = W;
  const org = A.o.org, now = () => new Date().toISOString();
  const w = await A.worker('SB1 worker'); const e = await W.ev(w);
  const ok = (g, who = staff.manager) => R.inspect(id(who), { ...target(g, e), conflict: 'none_declared' }).status;
  const fresh = (who = staff.manager) => { const g = R.execute(owner, randomUUID(), grant(who, w)); assert.equal(g.status, 201, JSON.stringify(g.body)); assert.deepEqual(events(A.db, g.body.grantId), ['bound']); assert.equal(ok(g, who), 200); return g; };
  const invalidated = (g, label, who = staff.manager) => {
    assert.deepEqual(events(A.db, g.body.grantId), ['bound', 'invalidated'], label + ': one invalidation event');
    assert.equal(authorised(A.db, g.body.grantId), false, label);
    assert.equal(ok(g, who), 404, label + ': no inspection after restoration');
    assert.equal(R.execute(owner, randomUUID(), { action: 'shorten', grantId: g.body.grantId, expectedRevision: 1, expiresAt: iso(60000) }).status, 409, label + ': no shortening');
    assert.equal(R.recuse(id(who), randomUUID(), { ...target(g, e), reason: 'other_conflict' }).status, 404, label + ': no recusal');
  };
  const unchanged = (g, label, who = staff.manager) => { assert.deepEqual(events(A.db, g.body.grantId), ['bound'], label); assert.equal(ok(g, who), 200, label); };
  const sql = (q, ...a) => A.db.prepare(q).run(...a);
  // Route-driven role changes.
  const cases = [
    ['demotion to employee and back (route)', async () => { assert.equal((await A.role(staff.manager.uid, 'employee')).status, 200); assert.equal((await A.role(staff.manager.uid, 'manager')).status, 200); }],
    ['manager to administrator and back (route)', async () => { assert.equal((await A.role(staff.manager.uid, 'admin')).status, 200); assert.equal((await A.role(staff.manager.uid, 'manager')).status, 200); }],
    ['removal (route) and re-admission (application insert)', async () => { assert.equal((await A.call('DELETE', `/api/saas/team-accounts/members/${staff.manager.uid}`)).status, 200); sql(APP.admit, org, staff.manager.uid, 'manager', now()); }],
    ['suspension and reinstatement', async () => { sql("UPDATE memberships SET status='suspended' WHERE organisation_id=? AND user_id=?", org, staff.manager.uid); sql("UPDATE memberships SET status='active' WHERE organisation_id=? AND user_id=?", org, staff.manager.uid); }],
    ['user deactivation and reactivation', async () => { sql("UPDATE users SET status='inactive' WHERE id=?", staff.manager.uid); sql("UPDATE users SET status='active' WHERE id=?", staff.manager.uid); }],
    ['membership replacement with identical values', async () => { const m = memberRow(A.db, org, staff.manager.uid); A.db.transaction(() => { sql(APP.remove, org, staff.manager.uid); sql('INSERT INTO memberships (organisation_id,user_id,role,created_at,status) VALUES (?,?,?,?,?)', m.organisation_id, m.user_id, m.role, m.created_at, m.status); })(); }],
    ['INSERT OR REPLACE with identical values', async () => { const m = memberRow(A.db, org, staff.manager.uid); sql('INSERT OR REPLACE INTO memberships (organisation_id,user_id,role,created_at,status) VALUES (?,?,?,?,?)', m.organisation_id, m.user_id, m.role, m.created_at, m.status); }],
    ['UPSERT changing the role and back', async () => { for (const r of ['admin', 'manager']) sql('INSERT INTO memberships (organisation_id,user_id,role,created_at) VALUES (?,?,?,?) ON CONFLICT(organisation_id,user_id) DO UPDATE SET role=excluded.role', org, staff.manager.uid, r, now()); }],
    ['promotion to owner and back', async () => { sql(APP.role, 'owner', org, staff.manager.uid); sql(APP.role, 'manager', org, staff.manager.uid); }],
    ['membership inception time change', async () => { sql('UPDATE memberships SET created_at=? WHERE organisation_id=? AND user_id=?', now(), org, staff.manager.uid); }],
    ['several changes between two inspections', async () => { A.db.transaction(() => { sql(APP.role, 'admin', org, staff.manager.uid); sql(APP.role, 'manager', org, staff.manager.uid); sql("UPDATE memberships SET status='suspended' WHERE organisation_id=? AND user_id=?", org, staff.manager.uid); sql("UPDATE memberships SET status='active' WHERE organisation_id=? AND user_id=?", org, staff.manager.uid); })(); }],
  ];
  for (const [label, change] of cases) {
    const g = fresh(), n = audits(A.db), auditC03 = A.db.prepare("SELECT COUNT(*) FROM audit_logs WHERE module='c03'").pluck().get();
    await change();
    assert.equal(memberRow(A.db, org, staff.manager.uid)?.role, 'manager', label + ': authority restored'); assert.equal(memberRow(A.db, org, staff.manager.uid)?.status, 'active');
    invalidated(g, label);
    assert.equal(A.db.prepare("SELECT COUNT(*) FROM audit_logs WHERE module='c03'").pluck().get(), auditC03, label + ': derived fact, no C03 audit row');
    t.diagnostic(`${label}: invalidated (team audit rows added by the route: ${audits(A.db) - n})`);
  }
  // Administrator to manager for an administrator reviewer.
  { const g = fresh(staff.admin); assert.equal((await A.role(staff.admin.uid, 'manager')).status, 200); assert.equal((await A.role(staff.admin.uid, 'admin')).status, 200); invalidated(g, 'administrator to manager and back', staff.admin); }
  // Changes that must not invalidate.
  const g = fresh();
  for (const [label, q, args] of [
    ['same-value role update', APP.role, ['manager', org, staff.manager.uid]],
    ['same-value status update', "UPDATE memberships SET status='active' WHERE organisation_id=? AND user_id=?", [org, staff.manager.uid]],
    ['same-value user status update', "UPDATE users SET status='active' WHERE id=?", [staff.manager.uid]],
    ['UPSERT DO NOTHING', 'INSERT INTO memberships (organisation_id,user_id,role,created_at) VALUES (?,?,?,?) ON CONFLICT DO NOTHING', [org, staff.manager.uid, 'admin', now()]],
    ['UPSERT with identical values', 'INSERT INTO memberships (organisation_id,user_id,role,created_at) VALUES (?,?,?,?) ON CONFLICT(organisation_id,user_id) DO UPDATE SET role=excluded.role', [org, staff.manager.uid, 'manager', now()]],
    ['INSERT OR IGNORE', 'INSERT OR IGNORE INTO memberships (organisation_id,user_id,role,created_at) VALUES (?,?,?,?)', [org, staff.manager.uid, 'admin', now()]],
    ['password reset', APP.password, ['h', 's', now(), staff.manager.uid]],
    ['failed sign-in and lock-out', APP.failed, [5, iso(600000), now(), staff.manager.uid]],
    ['successful sign-in', APP.signin, [now(), now(), staff.manager.uid]],
    ['MFA secret', APP.mfaSecret, ['synthetic-secret-[stored separately]', now(), staff.manager.uid]],
    ['MFA enabled', APP.mfaOn, [now(), staff.manager.uid]],
    ['MFA disabled', APP.mfaOff, [now(), staff.manager.uid]],
    ['e-mail verification', APP.verified, [now(), staff.manager.uid]],
    ['profile name and e-mail', 'UPDATE users SET full_name=?,email=?,updated_at=? WHERE id=?', ['Renamed reviewer', 'renamed-c82@c82.example.test', now(), staff.manager.uid]],
  ]) { sql(q, ...args); unchanged(g, label); }
  const login = await s.call('POST', '/api/saas/login', { body: { email: 'renamed-c82@c82.example.test', password: 'wrong-password-c82' } });
  t.diagnostic('failed sign-in through the route: HTTP ' + login.status); unchanged(g, 'failed sign-in through the route');
  // The same user's authority in another tenant does not affect this tenant's grant; a user-level change does.
  const other = memberRow(B.A.db, B.A.o.org, B.staff.manager.uid);
  sql('INSERT INTO memberships (organisation_id,user_id,role,created_at) VALUES (?,?,?,?)', B.A.o.org, staff.manager.uid, 'manager', now());
  sql(APP.role, 'employee', B.A.o.org, staff.manager.uid); sql(APP.remove, B.A.o.org, staff.manager.uid);
  unchanged(g, 'membership changes in another tenant'); assert.ok(other);
  // Atomicity: a rolled-back authority change leaves no invalidation; a committed one is never undone.
  assert.throws(() => A.db.transaction(() => { sql(APP.role, 'employee', org, staff.manager.uid); assert.deepEqual(events(A.db, g.body.grantId), ['bound', 'invalidated'], 'visible inside the transaction'); throw new Error('c82 rollback'); })(), /c82 rollback/);
  unchanged(g, 'rolled-back role change');
  A.db.exec('SAVEPOINT c82'); sql(APP.remove, org, staff.manager.uid); A.db.exec('ROLLBACK TO c82; RELEASE c82');
  unchanged(g, 'rolled-back removal');
  assert.throws(() => sql('UPDATE memberships SET user_id=? WHERE organisation_id=? AND user_id=?', staff.admin.uid, org, staff.manager.uid), /UNIQUE|PRIMARY/);
  unchanged(g, 'statement refused by a uniqueness constraint: its invalidation is rolled back with it');
  assert.throws(() => sql("DELETE FROM c03_grant_authority_events WHERE grant_id=? AND event='bound'", g.body.grantId), /immutable/);
  assert.throws(() => sql("UPDATE c03_grant_authority_events SET event='bound' WHERE grant_id=?", g.body.grantId), /immutable/);
  assert.equal(verifyAuditChain(A.db, org).ok, true);
});

// ---------------------------------------------------------------- SB-2 grantor authority
test('SB-2 grantor authority: demotion, removal, suspension, deactivation, replacement and reinstatement of the granting owner permanently invalidate only that owner\'s grants; another owner\'s grants and fresh eligible grants are unaffected; invalidated grants cannot inspect, shorten or recuse; history and receipts stay intact and an owner receipt confers no reviewer authority', { timeout: 600000 }, async (t) => {
  const s = await startServer(); t.after(() => s.stop());
  const W = await world(s, 'sb2');
  const { A, R, owner, staff, grant, target, id } = W;
  const org = A.o.org, sql = (q, ...a) => A.db.prepare(q).run(...a), now = () => new Date().toISOString();
  const w = await A.worker('SB2 worker'); const e = await W.ev(w);
  const o2 = id(staff.owner2);
  const cases = [
    ['demotion to administrator and reinstatement', () => { sql(APP.role, 'admin', org, staff.owner2.uid); sql(APP.role, 'owner', org, staff.owner2.uid); }],
    ['removal and re-admission', () => { sql(APP.remove, org, staff.owner2.uid); sql(APP.admit, org, staff.owner2.uid, 'owner', now()); }],
    ['suspension and reinstatement', () => { sql("UPDATE memberships SET status='suspended' WHERE organisation_id=? AND user_id=?", org, staff.owner2.uid); sql("UPDATE memberships SET status='active' WHERE organisation_id=? AND user_id=?", org, staff.owner2.uid); }],
    ['user deactivation and reactivation', () => { sql("UPDATE users SET status='inactive' WHERE id=?", staff.owner2.uid); sql("UPDATE users SET status='active' WHERE id=?", staff.owner2.uid); }],
    ['membership replacement', () => { const m = memberRow(A.db, org, staff.owner2.uid); A.db.transaction(() => { sql(APP.remove, org, staff.owner2.uid); sql('INSERT INTO memberships (organisation_id,user_id,role,created_at,status) VALUES (?,?,?,?,?)', m.organisation_id, m.user_id, m.role, m.created_at, m.status); })(); }],
  ];
  for (const [label, change] of cases) {
    const key = randomUUID(), body = grant(staff.manager, w), g = R.execute(o2, key, body); assert.equal(g.status, 201, label);
    const other = R.execute(owner, randomUUID(), grant(staff.admin, w)); assert.equal(other.status, 201, label + ': other owner');
    assert.equal(R.inspect(id(staff.manager), { ...target(g, e), conflict: 'none_declared' }).status, 200);
    const history = rows(A.db, V3_TABLES.filter((x) => x !== 'c03_grant_authority_events'));
    change();
    assert.deepEqual(events(A.db, g.body.grantId), ['bound', 'invalidated'], label);
    assert.deepEqual(events(A.db, other.body.grantId), ['bound'], label + ': another owner\'s grant unaffected');
    assert.equal(R.inspect(id(staff.admin), { ...target(other, e), conflict: 'none_declared' }).status, 200, label + ': other grant usable');
    assert.equal(rows(A.db, V3_TABLES.filter((x) => x !== 'c03_grant_authority_events')), history, label + ': history intact');
    assert.equal(R.inspect(id(staff.manager), { ...target(g, e), conflict: 'none_declared' }).status, 404, label + ': no inspection');
    assert.equal(R.recuse(id(staff.manager), randomUUID(), { ...target(g, e), reason: 'other_conflict' }).status, 404, label + ': no recusal');
    for (const who of [o2, owner]) assert.equal(R.execute(who, randomUUID(), { action: 'shorten', grantId: g.body.grantId, expectedRevision: 1, expiresAt: iso(60000) }).status, 409, label + ': no shortening');
    const replay = R.execute(o2, key, body);
    assert.deepEqual(replay, g, label + ': the reinstated owner replays its original receipt');
    assert.equal(R.inspect(id(staff.manager), { ...target(g, e), conflict: 'none_declared' }).status, 404, label + ': the receipt confers no reviewer authority');
    const fresh = R.execute(o2, randomUUID(), body); assert.equal(fresh.status, 201, label + ': fresh eligible grant'); assert.notEqual(fresh.body.grantId, g.body.grantId);
    assert.equal(R.inspect(id(staff.manager), { ...target(fresh, e), conflict: 'none_declared' }).status, 200, label + ': fresh grant usable');
    // Clean up for the next case: ordinary revocations (no conflict created).
    for (const [who, x] of [[o2, fresh], [owner, other], [owner, g]]) assert.equal(R.execute(who, randomUUID(), { action: 'revoke', grantId: x.body.grantId, expectedRevision: 1, reason: 'revoked_by_owner' }).status, 200, label + ': ordinary revocation (an invalidated grant can still be revoked)');
  }
  assert.equal(R.execute(o2, randomUUID(), grant(staff.manager, w)).status, 201, 'ordinary revocations create no conflict');
  assert.equal(verifyAuditChain(A.db, org).ok, true);
});

// ---------------------------------------------------------------- SB-3 and SB-6 durable conflicts
test('SB-3 and SB-6 durable conflicts: a recusal or a revoked_conflict revision bars the same reviewer from the same worker subject in the same tenant across new evidence identities, revisions, reassessments, categories, jurisdictions, changed activities and locations, new grants, other granting owners and re-admission; other reviewers, other workers and other tenants are unaffected; ordinary revocation creates no conflict; there is no clearance or expiry; worker re-creation is a separate identity (dependency)', { timeout: 600000 }, async (t) => {
  const s = await startServer(); t.after(() => s.stop());
  const W = await world(s, 'sb3'), B = await world(s, 'sb3b');
  const { A, R, owner, staff, grant, target, id } = W;
  const org = A.o.org, sql = (q, ...a) => A.db.prepare(q).run(...a), now = () => new Date().toISOString();
  const w1 = await A.worker('Conflict worker'), w2 = await A.worker('Other worker');
  const e1 = await W.ev(w1), e2 = await W.ev(w2);
  const ins = (g, e, who = staff.manager) => R.inspect(id(who), { ...target(g, e), conflict: 'none_declared' }).status;
  // Two active grants for the same reviewer and worker in different categories before the recusal.
  const reg = await W.ev(w1, { category: 'professional_registration' });
  const gLic = R.execute(owner, randomUUID(), grant(staff.manager, w1)), gReg = R.execute(owner, randomUUID(), grant(staff.manager, w1, { category: 'professional_registration' }));
  assert.equal(ins(gReg, reg), 200);
  assert.equal(R.recuse(id(staff.manager), randomUUID(), { ...target(gLic, e1), reason: 'representative_interest' }).status, 201);
  assert.equal(ins(gReg, reg), 404, 'existing grant in another category is blocked');
  const refusedGrant = (label, body, who = owner) => { const r = R.execute(who, randomUUID(), body); assert.equal(r.status, 409, label + ' ' + JSON.stringify(r.body)); };
  for (const [label, over] of [['same scope', {}], ['other category', { category: 'business_identity' }], ['other jurisdiction', { subdivision: 'NSW' }], ['no subdivision', { subdivision: null }], ['future interval', { effectiveAt: iso(DAY), expiresAt: iso(2 * DAY) }]]) refusedGrant('new grant: ' + label, grant(staff.manager, w1, over));
  refusedGrant('another granting owner', grant(staff.manager, w1), id(staff.owner2));
  // Evidence identities, revisions, reassessments, jurisdictions, activities and locations: no route to inspection without a grant, and no new grant.
  const nsw = await W.ev(w1, { locationCode: 'Sydney depot' }), retail = await W.ev(w1, { activityKey: W.retail, locationCode: undefined });
  assert.ok(nsw && retail);
  const rev = await A.post({ action: 'revise', evidenceId: e1.evidence_id, expectedRevision: 1, metadata: { ...SUBMITTED, maskedReference: '****Q5' } }); assert.equal(rev.status, 200);
  const reassess = await W.ev(w1);
  for (const [label, e] of [['later revision', rev.json], ['reassessment', reassess], ['other jurisdiction', nsw]]) assert.equal(ins(gLic, e), 404, label);
  // Re-admission of the reviewer: grants are invalidated and a fresh grant is still refused.
  assert.equal((await A.call('DELETE', `/api/saas/team-accounts/members/${staff.manager.uid}`)).status, 200);
  sql(APP.admit, org, staff.manager.uid, 'manager', now());
  refusedGrant('after removal and re-admission', grant(staff.manager, w1));
  refusedGrant('after re-admission, other category', grant(staff.manager, w1, { category: 'business_identity' }));
  // Not over-broad: another reviewer for this worker, this reviewer for another worker, and another tenant.
  const gOther = R.execute(owner, randomUUID(), grant(staff.admin, w1)); assert.equal(gOther.status, 201); assert.equal(ins(gOther, reassess, staff.admin), 200, 'another reviewer');
  const gW2 = R.execute(owner, randomUUID(), grant(staff.manager, w2)); assert.equal(gW2.status, 201); assert.equal(ins(gW2, e2), 200, 'another worker');
  const bw = await B.A.worker('Foreign'), be = await B.ev(bw);
  B.A.db.prepare(APP.admit).run(B.A.o.org, staff.manager.uid, 'manager', now());
  const gB = B.R.execute(B.owner, randomUUID(), B.grant(staff.manager, bw)); assert.equal(gB.status, 201, 'the same user in another tenant');
  assert.equal(B.R.inspect(B.id(staff.manager), { ...B.target(gB, be), conflict: 'none_declared' }).status, 200, 'conflict is tenant-bound');
  // SB-6: revoked_conflict, without any recusal, has the same effect; ordinary revocation does not.
  const gc = R.execute(owner, randomUUID(), grant(staff.manager2, w2)); assert.equal(gc.status, 201);
  assert.equal(R.execute(owner, randomUUID(), { action: 'revoke', grantId: gc.body.grantId, expectedRevision: 1, reason: 'revoked_conflict' }).status, 200);
  refusedGrant('after revoked_conflict', grant(staff.manager2, w2, { category: 'business_identity' }));
  const go = R.execute(owner, randomUUID(), grant(staff.admin, w2)); assert.equal(go.status, 201);
  assert.equal(R.execute(owner, randomUUID(), { action: 'revoke', grantId: go.body.grantId, expectedRevision: 1, reason: 'revoked_by_owner' }).status, 200);
  assert.equal(R.execute(owner, randomUUID(), grant(staff.admin, w2)).status, 201, 'ordinary revocation is not a conflict');
  // The schema refuses a conflicted grant even for an authorised writer, and there is no clearance path.
  A.db.exec('SAVEPOINT direct');
  try {
    const a = A.db.prepare('SELECT id FROM audit_logs WHERE organisation_id=? ORDER BY rowid DESC LIMIT 1').pluck().get(org);
    assert.throws(() => A.db.prepare('INSERT INTO c03_review_grants VALUES (?,?,?,?,?,?,?,?,?,?)').run(org, randomUUID(), staff.manager.uid, A.o.uid, 'worker:' + w1, 'business_identity', 'AU', 'WA', 'manual_official', a), /recorded conflict|refused/);
  } finally { A.db.exec('ROLLBACK TO direct; RELEASE direct'); }
  for (const q of ['DELETE FROM c03_review_recusals', "UPDATE c03_review_recusals SET reason_code='other_conflict'", 'DELETE FROM c03_review_grant_revisions', "UPDATE c03_review_grant_revisions SET reason_code='revoked_by_owner' WHERE reason_code='revoked_conflict'"]) assert.throws(() => sql(q), /immutable/, q);
  assert.equal(A.db.prepare("SELECT COUNT(*) FROM sqlite_schema WHERE name GLOB 'c03_*' AND (name LIKE '%clear%' OR name LIKE '%override%' OR sql LIKE '%clear%')").pluck().get(), 0, 'no clearance object');
  assert.deepEqual(Object.keys(R).sort(), ['execute', 'inspect', 'recuse']);
  // Worker identity lifecycle: archival keeps the conflict for the archived identity; a re-created worker record is a new subject.
  sql("UPDATE workers SET status='archived' WHERE id=?", w1); // fixture: no archival route
  const recreated = await A.worker('Conflict worker'); await W.ev(recreated);
  const bypass = R.execute(owner, randomUUID(), grant(staff.manager, recreated)).status;
  t.diagnostic('grant for the recused reviewer on a re-created record for the same person: HTTP ' + bypass);
  assert.equal(bypass, 201, 'dependency: conflicts follow the worker record, not the person');
  assert.equal(A.db.prepare('SELECT COUNT(*) FROM c03_review_conflicts WHERE organisation_id=? AND reviewer_user_id=? AND subject_id=?').pluck().get(org, staff.manager.uid, 'worker:' + w1), 1);
  assert.equal(verifyAuditChain(A.db, org).ok, true);
});

// ---------------------------------------------------------------- SB-5 scope continuity
test('SB-5 scope continuity: unrelated activity changes and location reordering keep current_scope; substantive model, payer, jurisdiction and location changes give historical_or_changed, which a later restoration or rollback cannot erase; removal gives removed_scope; malformed or contradictory history, an unknown pack, unknown site state and conflicting model give unresolved_applicability; the response adds only scopeStatus and never applicability', { timeout: 600000 }, async (t) => {
  const s = await startServer(); t.after(() => s.stop());
  const W = await world(s, 'sb5');
  const { A, R, owner, staff, grant, target, id, repairs, retail } = W;
  const w = await A.worker('Scope worker'); const e = await W.ev(w);
  const g = R.execute(owner, randomUUID(), grant(staff.manager, w, { expiresAt: iso(6 * 3600000) })); assert.equal(g.status, 201);
  const look = (ev = e) => { const r = R.inspect(id(staff.manager), { ...target(g, ev), conflict: 'none_declared' }); assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body; };
  const status = (ev) => look(ev).scopeStatus;
  const base = look();
  assert.deepEqual(Object.keys(base).sort(), ['activity_key', 'category', 'config_revision', 'country_code', 'evidence_id', 'location_key', 'reviewAvailability', 'revision', 'scopeStatus', 'subdivision_code']);
  assert.equal(base.reviewAvailability, 'source_applicability_required');
  const sites = [site('Perth depot', 'AU', 'WA'), site('Sydney depot', 'AU', 'NSW'), site('Unknown site', null, null, 'unknown', 'unknown')];
  const decl = (over = {}, locations = sites) => ({ key: repairs, declaration: { role: 'primary', model: 'services', payer: 'customer', scope: 'regulated', locations, ...over } });
  const approve = async (activities) => {
    const head = (await A.call('GET', CFG)).json;
    const input = { ...expected(head), activities };
    const p = await A.call('POST', CFG + '/operating-context/preview', input); assert.equal(p.status, 200, p.text);
    const a = await A.call('POST', CFG + '/operating-context/approve', { ...input, consent: true, operating_token: p.json.operating_token }); assert.equal(a.status, 201, a.text);
    return a.json;
  };
  const results = {};
  assert.equal((results.initial = status()), 'current_scope');
  const shop = { key: retail, declaration: { role: 'secondary', model: 'products', payer: 'customer', scope: 'ordinary', locations: [site('Shopfront', 'AU', 'WA')] } };
  const both = (r) => [r, shop];
  await approve(both(decl()));
  assert.equal((results.unrelatedActivity = status()), 'current_scope', 'another activity changed');
  await approve(both(decl({}, [sites[2], sites[1], sites[0]])));
  assert.equal((results.reordered = status()), 'current_scope', 'locations reordered');
  const unchangedHead = (await A.call('GET', CFG)).json.revision;
  // Substantive change then exact restoration: the intervening change is not erased.
  await approve(both(decl({ model: 'products' })));
  assert.equal((results.modelChanged = status()), 'historical_or_changed');
  await approve(both(decl()));
  assert.equal((results.modelRestored = status()), 'historical_or_changed', 'restored head does not erase the change');
  // A second evidence identity pinned after the change: jurisdiction change, removal and restoration of the location.
  const e2 = await W.ev(w, { configRevision: (await A.call('GET', CFG)).json.revision });
  const g2 = R.execute(owner, randomUUID(), grant(staff.manager2, w, { expiresAt: iso(6 * 3600000) }));
  const st2 = () => R.inspect(id(staff.manager2), { ...target(g2, e2), conflict: 'none_declared' }).body.scopeStatus;
  assert.equal((results.second = st2()), 'current_scope');
  await approve(both(decl({}, [site('Perth depot', 'AU', 'NSW'), sites[1], sites[2]])));
  assert.equal((results.jurisdictionChanged = st2()), 'historical_or_changed');
  await approve(both(decl({}, [sites[1], sites[2]])));
  assert.equal((results.locationRemoved = st2()), 'removed_scope');
  await approve(both(decl()));
  assert.equal((results.locationRestored = st2()), 'historical_or_changed');
  // A third evidence identity: payer change and C01 rollback to a matching earlier head.
  const head3 = (await A.call('GET', CFG)).json.revision;
  const e3 = await W.ev(w, { configRevision: head3 });
  const g3 = R.execute(owner, randomUUID(), grant(staff.admin, w, { expiresAt: iso(6 * 3600000) }));
  const st3 = () => R.inspect(id(staff.admin), { ...target(g3, e3), conflict: 'none_declared' }).body.scopeStatus;
  assert.equal(st3(), 'current_scope');
  await approve(both(decl({ payer: 'insurer' })));
  assert.equal((results.payerChanged = st3()), 'historical_or_changed');
  await A.rollback(head3);
  assert.equal((results.rolledBack = st3()), 'historical_or_changed', 'rollback to the pinned head does not erase the change');
  // Malformed and ambiguous history on a disposable copy (configuration history is immutable in place). A fresh evidence
  // identity pinned to the current head is current_scope before each corruption, so a non-current result is caused by it.
  const e4 = await W.ev(w, { configRevision: (await A.call('GET', CFG)).json.revision });
  assert.equal(status(e4), 'current_scope');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'c82-scope-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const copy = path.join(dir, 'scope.sqlite'); A.db.pragma('wal_checkpoint(TRUNCATE)'); await A.db.backup(copy);
  const D = open(copy); t.after(() => D.close());
  const RD = createC03ReviewService(D, () => true), pinned = D.prepare('SELECT config_revision FROM c03_evidence WHERE evidence_id=?').pluck().get(e4.evidence_id);
  D.exec('DROP TRIGGER workspace_configuration_no_update');
  const orig = D.prepare('SELECT configuration_json FROM workspace_configuration_revisions WHERE organisation_id=? AND revision=?').pluck().get(A.o.org, pinned);
  const oj = JSON.parse(orig), withRepairs = (fn) => JSON.stringify({ ...oj, activities: oj.activities.map((x) => (x.key === repairs ? fn(x) : x)) });
  const corruptions = [['malformed JSON', '{not json'], ['missing activities', '{"packs":[]}'], ['invalid operating context', withRepairs((x) => ({ ...x, operating_context: { version: 99 } }))],
    ['unknown pack for the activity', withRepairs((x) => ({ ...x, pack_key: 'other-pack-c82' }))], ['site state unknown', withRepairs((x) => ({ ...x, operating_context: { ...x.operating_context, declaration: { ...x.operating_context.declaration, locations: x.operating_context.declaration.locations.map((l) => (l.code === 'Perth depot' ? { ...l, state: 'unknown' } : l)) } } }))],
    ['conflicting model', withRepairs((x) => ({ ...x, operating_context: { ...x.operating_context, declaration: { ...x.operating_context.declaration, model: 'conflicting' } } }))]];
  const malformed = {};
  for (const [label, json] of corruptions) {
    D.prepare('UPDATE workspace_configuration_revisions SET configuration_json=? WHERE organisation_id=? AND revision=?').run(json, A.o.org, pinned);
    const r = RD.inspect(id(staff.manager), { ...target(g, e4), conflict: 'none_declared' });
    malformed[label] = r.status + ' ' + (r.body.scopeStatus ?? r.body.code);
    assert.ok(r.status === 404 || r.body.scopeStatus !== 'current_scope', label + ' fails closed');
    D.prepare('UPDATE workspace_configuration_revisions SET configuration_json=? WHERE organisation_id=? AND revision=?').run(orig, A.o.org, pinned);
    assert.equal(RD.inspect(id(staff.manager), { ...target(g, e4), conflict: 'none_declared' }).body.scopeStatus, 'current_scope', label + ': restored copy');
  }
  t.diagnostic('corrupted history: ' + JSON.stringify(malformed));
  // Activity removal from the configuration.
  await A.activities('products: Retail parts');
  assert.equal((results.activityRemoved = status()), 'removed_scope');
  t.diagnostic('scope statuses: ' + JSON.stringify(results));
  t.diagnostic('unchanged head before substantive change: ' + unchangedHead);
  // No configuration data beyond the stored scope is disclosed in any status.
  for (const body of [look()]) for (const leak of ['Retail', 'Shopfront', 'Sydney', 'insurer', 'packs', 'label']) assert.ok(!JSON.stringify(body).includes(leak), leak);
});

// ---------------------------------------------------------------- receipts, audit, events, D1
test('Receipts, audit and authority events: grant receipts replay original results under current owner authority after invalidation; a demoted owner cannot replay; conflicting and cross-tenant keys behave as in v2; every v3 grant has exactly one bound event and at most one invalidation linked to its immutable grant; events are derived facts outside the audit chain; an authorised writer can still insert a bound event for a predecessor grant (D1 defence-in-depth finding)', { timeout: 600000 }, async (t) => {
  const s = await startServer(); t.after(() => s.stop());
  const W = await world(s, 'rcpt'), B = await world(s, 'rcptb');
  const { A, R, owner, staff, grant, target, id } = W;
  const org = A.o.org, sql = (q, ...a) => A.db.prepare(q).run(...a);
  const w = await A.worker('Receipt worker'); const e = await W.ev(w);
  const key = randomUUID(), body = grant(staff.manager, w), g = R.execute(owner, key, body); assert.equal(g.status, 201);
  sql(APP.role, 'admin', org, staff.manager.uid);
  assert.deepEqual(R.execute(owner, key, body), g, 'original result after invalidation');
  assert.equal(R.execute(owner, key, { ...body, category: 'business_identity' }).status, 409, 'conflicting payload');
  assert.equal(R.execute(id(staff.owner2), key, body).status, 409, 'another owner');
  const bw = await B.A.worker('B tenant worker'); await B.ev(bw);
  assert.equal(B.R.execute(B.owner, key, B.grant(B.staff.manager, bw)).status, 201, 'cross-tenant key independent');
  sql(APP.role, 'admin', org, staff.owner2.uid);
  const k2 = randomUUID(); sql(APP.role, 'owner', org, staff.owner2.uid);
  const g2 = R.execute(id(staff.owner2), k2, grant(staff.admin, w)); assert.equal(g2.status, 201);
  sql(APP.role, 'admin', org, staff.owner2.uid);
  assert.equal(R.execute(id(staff.owner2), k2, grant(staff.admin, w)).status, 404, 'authority before replay');
  // Events.
  const ev = A.db.prepare('SELECT grant_id,event,COUNT(*) n FROM c03_grant_authority_events WHERE organisation_id=? GROUP BY grant_id,event').all(org);
  assert.ok(ev.every((x) => x.n === 1));
  const grants = A.db.prepare('SELECT grant_id FROM c03_review_grants WHERE organisation_id=?').pluck().all(org);
  for (const gid of grants) assert.equal(events(A.db, gid)[0], 'bound', 'every v3 grant is bound once');
  assert.throws(() => sql("INSERT INTO c03_grant_authority_events VALUES (?,?,'bound')", org, randomUUID()), /FOREIGN KEY/, 'events reference an existing grant');
  assert.throws(() => sql("INSERT INTO c03_grant_authority_events VALUES (?,?,'bound')", B.A.o.org, g.body.grantId), /FOREIGN KEY/, 'tenant-qualified');
  assert.throws(() => sql("INSERT INTO c03_grant_authority_events VALUES (?,?,'revived')", org, g.body.grantId), /CHECK/);
  assert.throws(() => sql("INSERT INTO c03_grant_authority_events VALUES (?,?,'invalidated')", org, g.body.grantId), /UNIQUE|PRIMARY/);
  assert.equal(A.db.prepare("SELECT COUNT(*) FROM audit_logs WHERE entity_type LIKE '%authority%' OR action LIKE '%invalidat%'").pluck().get(), 0, 'authority events are not audit records');
  assert.equal(verifyAuditChain(A.db, org).ok, true);
});

// ---------------------------------------------------------------- OS-process contention
const WORKER = `
import Database from 'better-sqlite3';
import { createC03ReviewService } from './src/c03-review.js';
const [file, org, actor, method, key, raw, start] = process.argv.slice(1);
const db = new Database(file, { timeout: 15000 }); db.pragma('foreign_keys=ON'); db.pragma('recursive_triggers=ON');
const svc = createC03ReviewService(db, () => true);
while (Date.now() < Number(start)) { /* common start */ }
let r; try {
  if (method === 'sql') { const q = JSON.parse(raw); db.prepare(q[0]).run(...q.slice(1)); r = { status: 0, body: {} }; }
  else r = method === 'inspect' ? svc.inspect({ organisationId: org, actorId: actor }, JSON.parse(raw)) : svc[method]({ organisationId: org, actorId: actor }, key, JSON.parse(raw));
} catch (e) { r = { status: 500, body: { error: e.message } }; }
console.log(JSON.stringify({ status: r.status, body: r.body })); db.close();`;
function race(dbPath, org, jobs) {
  const start = Date.now() + 900;
  return Promise.all(jobs.map(([actor, method, key, body]) => new Promise((resolve, reject) => {
    const p = spawn(process.execPath, ['--input-type=module', '-e', WORKER, dbPath, org, actor, method, key, JSON.stringify(body), String(start)], { cwd: ROOT, stdio: ['ignore', 'pipe', 'inherit'] });
    let out = ''; p.stdout.on('data', (d) => { out += d; }); p.on('exit', (c) => { try { resolve(JSON.parse(out.trim())); } catch { reject(new Error('worker exit ' + c + ' ' + out)); } });
  })));
}

test('Contention in independent OS processes: grant creation, inspection and shortening against concurrent authority changes; recusal against regrant; conflict revocation against inspection; every outcome is serial, no invalidated grant remains usable and the audit chain verifies', { timeout: 900000 }, async (t) => {
  const s = await startServer(); t.after(() => s.stop());
  const W = await world(s, 'race');
  const { A, R, owner, staff, grant, target, id } = W;
  const f = A.db.name, org = A.o.org, own = A.o.uid;
  const w = await A.worker('Race worker'); const e = await W.ev(w);
  const roleSql = (role, uid) => [APP.role, role, org, uid];
  const outcomes = {};
  for (let round = 0; round < 3; round++) {
    // Grant creation versus reviewer demotion.
    A.db.prepare(APP.role).run('manager', org, staff.manager.uid);
    const [gr] = await race(f, org, [[own, 'execute', randomUUID(), grant(staff.manager, w, { category: ['licence', 'business_identity', 'professional_registration'][round] })], [own, 'sql', '', roleSql('employee', staff.manager.uid)]]);
    const usable = gr.status === 201 ? authorised(A.db, gr.body.grantId) : false;
    (outcomes.grantVsDemotion ??= []).push(gr.status);
    assert.ok([201, 404].includes(gr.status)); assert.equal(usable, false, 'no usable grant after the demotion');
  }
  A.db.prepare(APP.role).run('manager', org, staff.manager.uid);
  // Inspection and shortening versus authority change.
  for (let round = 0; round < 3; round++) {
    const g = R.execute(owner, randomUUID(), grant(staff.manager, w)); assert.equal(g.status, 201);
    const tg = { ...target(g, e), conflict: 'none_declared' };
    const r = await race(f, org, [[staff.manager.uid, 'inspect', '', tg], [own, 'execute', randomUUID(), { action: 'shorten', grantId: g.body.grantId, expectedRevision: 1, expiresAt: iso(1800000) }], [own, 'sql', '', roleSql('admin', staff.manager.uid)]]);
    (outcomes.inspectShortenVsChange ??= []).push([r[0].status, r[1].status]);
    assert.ok([200, 404].includes(r[0].status)); assert.ok([200, 409].includes(r[1].status));
    assert.deepEqual(events(A.db, g.body.grantId), ['bound', 'invalidated']);
    assert.equal(R.inspect(id(staff.manager), tg).status, 404, 'afterwards always refused');
    const revs = A.db.prepare('SELECT COUNT(*) FROM c03_review_grant_revisions WHERE grant_id=?').pluck().get(g.body.grantId);
    assert.equal(revs, r[1].status === 200 ? 2 : 1);
    A.db.prepare(APP.role).run('manager', org, staff.manager.uid);
  }
  // Recusal versus regrant in another category.
  const reg = await W.ev(w, { category: 'business_identity' });
  const g = R.execute(owner, randomUUID(), grant(staff.manager2, w)); assert.equal(g.status, 201);
  const r4 = await race(f, org, [[staff.manager2.uid, 'recuse', randomUUID(), { ...target(g, e), reason: 'other_conflict' }], [own, 'execute', randomUUID(), grant(staff.manager2, w, { category: 'business_identity' })]]);
  outcomes.recusalVsRegrant = r4.map((x) => x.status);
  assert.equal(r4[0].status, 201);
  assert.ok([201, 409].includes(r4[1].status));
  if (r4[1].status === 201) assert.equal(R.inspect(id(staff.manager2), { ...target(r4[1], reg), conflict: 'none_declared' }).status, 404, 'a grant that won the race is blocked by the conflict');
  // Conflict revocation versus inspection.
  const g5 = R.execute(owner, randomUUID(), grant(staff.admin, w)); assert.equal(g5.status, 201);
  const r5 = await race(f, org, [[own, 'execute', randomUUID(), { action: 'revoke', grantId: g5.body.grantId, expectedRevision: 1, reason: 'revoked_conflict' }], [staff.admin.uid, 'inspect', '', { ...target(g5, e), conflict: 'none_declared' }]]);
  outcomes.conflictRevokeVsInspect = r5.map((x) => x.status);
  assert.equal(r5[0].status, 200); assert.ok([200, 404].includes(r5[1].status));
  assert.equal(R.execute(owner, randomUUID(), grant(staff.admin, w, { category: 'professional_registration' })).status, 409);
  t.diagnostic('outcomes: ' + JSON.stringify(outcomes));
  assert.equal(verifyAuditChain(A.db, org).ok, true);
});

// ---------------------------------------------------------------- schema v3, migration, startup, restore
test('Schema v3, migration and restore: exact fresh install; exact v1-to-v3 and v2-to-v3 migration preserving history, receipts and installation time with no fabricated authority; predecessor grants stay unusable while fresh grants work; drift, unknown version, missing or altered views, triggers and indexes refused; interrupted migration rolls back; older writers and installers refuse v3; populated startup refused and empty v3 starts; SQLite backup and pinned Litestream restores replay without writes', { timeout: 900000 }, async (t) => {
  const s = await startServer(); t.after(() => s.stop());
  const A = await tenant(s, 'c82-mig@c82.example.test');
  const plan = await A.activities('services: Repairs');
  const repairs = plan.configuration.activities[0].key;
  const cfg = await A.locate(repairs, [site('Perth depot', 'AU', 'WA')]);
  const mgr = member(s.dbPath, A.o.org, 'manager', 'c82-mig-mgr@c82.example.test');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'c82-mig-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const snap = async (n) => { A.db.pragma('wal_checkpoint(TRUNCATE)'); const f = path.join(dir, n + '.sqlite'); await A.db.backup(f); return f; };
  const objects = (d) => JSON.stringify(d.prepare('SELECT type,name,tbl_name,sql FROM sqlite_schema ORDER BY type,name').all());
  const copy = (n, from) => { const f = path.join(dir, n + '.sqlite'); fs.copyFileSync(from, f); return [open(f), f]; };
  const base = await snap('base');
  { const [d] = copy('fresh', base); assert.equal(installC03AuthoritySchema(d), 3); assert.equal(installC03AuthoritySchema(d), 3, 'idempotent');
    const names = d.prepare("SELECT type||':'||name FROM sqlite_schema WHERE name GLOB 'c03_*' AND name NOT LIKE 'sqlite_autoindex%' ORDER BY 1").pluck().all();
    assert.deepEqual(names.filter((x) => x.startsWith('table:')).length, 10); assert.deepEqual(names.filter((x) => x.startsWith('view:')), ['view:c03_current_grant_authority', 'view:c03_review_conflicts']);
    assert.equal(names.filter((x) => x.startsWith('trigger:')).length, 32); assert.deepEqual(names.filter((x) => x.startsWith('index:')), ['index:c03_audit_tenant', 'index:c03_worker_tenant']);
    assert.equal(d.prepare('SELECT version FROM c03_schema').pluck().get(), 3);
    assert.throws(() => installC03Schema(d), /refuses version 3/); assert.throws(() => installC03ReviewSchema(d), /refuses version 3/);
    d.close(); }
  // Populated v1, then v2 with a predecessor grant (CP080 v2 service), then migrate copies.
  installC03Schema(A.db);
  const w1 = (await A.call('POST', '/api/saas/workers', { full_name: 'Migration worker', role_title: 'Tech', employment_type: 'contractor', work_status: 'australian_citizen' })).json.id;
  const K = randomUUID(), body = { action: 'create', subject: { kind: 'worker', workerId: w1 }, category: 'licence', configRevision: cfg.revision, activityKey: repairs, locationCode: 'Perth depot', metadata: SUBMITTED };
  const c1 = await A.call('POST', EV, body, A.o, { 'Idempotency-Key': K }); assert.equal(c1.status, 201, c1.text);
  const v1file = await snap('v1');
  installC03ReviewSchema(A.db);
  const v2mod = await import(process.env.OPRUN_CP080_REVIEW_MODULE || 'file:///home/claude/c80/src/c03-review.js');
  const gk = randomUUID(), gb = { action: 'grant', reviewerId: mgr.uid, workerId: w1, category: 'licence', country: 'AU', subdivision: 'WA', effectiveAt: iso(-5000), expiresAt: iso(DAY) };
  const pre = v2mod.createC03ReviewService(A.db, () => true).execute({ organisationId: A.o.org, actorId: A.o.uid }, gk, gb); assert.equal(pre.status, 201);
  const v2file = await snap('v2');
  for (const [label, from, ver] of [['v1', v1file, 1], ['v2', v2file, 2]]) {
    const [m, mf] = copy('migrate-' + label, from);
    const hist = rows(m, ver === 1 ? A_TABLES : [...A_TABLES, ...B_TABLES]), at = m.prepare('SELECT installed_at FROM c03_schema').pluck().get(), n = audits(m);
    for (const stage of ['before-create', 'created', 'before-verify']) { const o = objects(m); assert.throws(() => installC03AuthoritySchema(m, (x) => { if (x === stage) throw new Error('c82 injected'); }), /c82 injected/); assert.equal(objects(m), o, label + ' ' + stage); assert.equal(verifyC03Schema(m), ver); }
    assert.equal(installC03AuthoritySchema(m), 3);
    assert.equal(rows(m, ver === 1 ? A_TABLES.slice(1) : [...A_TABLES.slice(1), ...B_TABLES]), JSON.stringify(JSON.parse(hist).slice(1)), label + ': history and receipts preserved');
    assert.equal(m.prepare('SELECT installed_at FROM c03_schema').pluck().get(), at, label + ': installation time');
    assert.equal(audits(m), n, label + ': no audit'); assert.equal(m.prepare('SELECT COUNT(*) FROM c03_grant_authority_events').pluck().get(), 0, label + ': no fabricated authority');
    const RM = createC03ReviewService(m, () => true);
    const ev = createC03EvidenceService(m).execute({ organisationId: A.o.org, actorId: A.o.uid }, K, body, () => true);
    assert.equal(ev.body.evidence_id, c1.json.evidence_id, label + ': Slice A receipt replays');
    if (ver === 2) {
      assert.deepEqual(RM.execute({ organisationId: A.o.org, actorId: A.o.uid }, gk, gb), pre, 'predecessor receipt replays');
      const tg = { grantId: pre.body.grantId, grantRevision: 1, evidenceId: c1.json.evidence_id, evidenceRevision: 1 };
      assert.equal(RM.inspect({ organisationId: A.o.org, actorId: mgr.uid }, { ...tg, conflict: 'none_declared' }).status, 404, 'predecessor grant cannot inspect');
      assert.equal(RM.recuse({ organisationId: A.o.org, actorId: mgr.uid }, randomUUID(), { ...tg, reason: 'other_conflict' }).status, 404, 'predecessor cannot recuse');
      assert.equal(RM.execute({ organisationId: A.o.org, actorId: A.o.uid }, randomUUID(), { action: 'shorten', grantId: pre.body.grantId, expectedRevision: 1, expiresAt: iso(3600000) }).status, 409, 'predecessor cannot be shortened');
      const fresh = RM.execute({ organisationId: A.o.org, actorId: A.o.uid }, randomUUID(), gb); assert.equal(fresh.status, 201, 'fresh grant despite the overlapping predecessor');
      assert.equal(RM.inspect({ organisationId: A.o.org, actorId: mgr.uid }, { ...tg, grantId: fresh.body.grantId, conflict: 'none_declared' }).status, 200);
      // D1: the authority event table has no insert guard, so an authorised direct writer can bind a predecessor grant.
      m.exec('SAVEPOINT d1'); m.prepare("INSERT INTO c03_grant_authority_events VALUES (?,?,'bound')").run(A.o.org, pre.body.grantId);
      const revived = RM.inspect({ organisationId: A.o.org, actorId: mgr.uid }, { ...tg, conflict: 'none_declared' }).status;
      m.exec('ROLLBACK TO d1; RELEASE d1');
      t.diagnostic('direct bound insert for a migrated predecessor grant, then inspection: HTTP ' + revived);
      assert.equal(revived, 200, 'D1 finding: a direct bound insert confers authority');
      assert.equal(RM.execute({ organisationId: A.o.org, actorId: A.o.uid }, randomUUID(), { action: 'revoke', grantId: pre.body.grantId, expectedRevision: 1, reason: 'revoked_by_owner' }).status, 200, 'predecessor can be revoked');
    }
    // Older writers refuse v3.
    const v2s = await import((process.env.OPRUN_CP080_TREE || '/home/claude/c80') + '/src/c03-schema.js');
    assert.throws(() => v2s.verifyC03Schema(m), /drift/, label + ': v2 writer refuses v3');
    const v1s = await import((process.env.OPRUN_C03_SLICE_A_TREE || '/home/claude/cand42f') + '/src/c03-schema.js');
    assert.throws(() => v1s.verifyC03Schema(m), /drift/, label + ': v1 writer refuses v3');
    m.close();
    await assert.rejects(startServer({ DATABASE_PATH: mf }), /approved writer cutover/, label + ': populated v3 refuses startup');
  }
  // Drift checks on an empty v3.
  const [e3, e3f] = copy('emptyv3', base); installC03AuthoritySchema(e3); e3.close();
  const started = await startServer({ DATABASE_PATH: e3f }); await started.stop();
  for (const [label, mutate, re] of [
    ['missing view', 'DROP VIEW c03_review_conflicts', /drift/], ['altered view', 'DROP VIEW c03_current_grant_authority; CREATE VIEW c03_current_grant_authority AS SELECT organisation_id,grant_id FROM c03_review_grants', /drift/],
    ['missing trigger', 'DROP TRIGGER c03_authority_memberships_update', /drift/], ['altered trigger', "DROP TRIGGER c03_authority_users_update; CREATE TRIGGER c03_authority_users_update AFTER UPDATE ON users BEGIN SELECT 1; END", /drift/],
    ['extra index', 'CREATE INDEX c03_authority_extra ON c03_grant_authority_events(event)', /drift/], ['missing index', 'DROP INDEX c03_audit_tenant', /drift/],
    ['unknown version', 'PRAGMA ignore_check_constraints=ON; UPDATE c03_schema SET version=4; PRAGMA ignore_check_constraints=OFF', /marker/],
    ['v2 marker on v3 objects', 'PRAGMA ignore_check_constraints=ON; UPDATE c03_schema SET version=2; PRAGMA ignore_check_constraints=OFF', /marker/]]) {
    const [d] = copy('drift-' + label.replace(/\W/g, ''), e3f); d.exec(mutate);
    assert.throws(() => verifyC03Schema(d), re, label); assert.throws(() => installC03AuthoritySchema(d), re, label + ' installer'); d.close();
  }
  // Restore of a populated v3 database with a bound grant, an invalidation and a recusal.
  installC03AuthoritySchema(A.db);
  const R = createC03ReviewService(A.db, () => true);
  const mgr2 = member(s.dbPath, A.o.org, 'manager', 'c82-mig-mgr2@c82.example.test');
  const g3 = R.execute({ organisationId: A.o.org, actorId: A.o.uid }, randomUUID(), { ...gb, reviewerId: mgr2.uid }); assert.equal(g3.status, 201);
  const rk = randomUUID(), rb = { grantId: g3.body.grantId, grantRevision: 1, evidenceId: c1.json.evidence_id, evidenceRevision: 1, reason: 'other_conflict' };
  assert.equal(R.recuse({ organisationId: A.o.org, actorId: mgr2.uid }, rk, rb).status, 201);
  const gk4 = randomUUID(), g4 = R.execute({ organisationId: A.o.org, actorId: A.o.uid }, gk4, gb); assert.equal(g4.status, 201);
  A.db.prepare(APP.role).run('admin', A.o.org, mgr.uid);
  const restores = [['SQLite backup API', await snap('restored-backup')]];
  const bin = process.env.LITESTREAM_BIN;
  if (bin && fs.existsSync(bin)) {
    assert.equal(crypto.createHash('sha256').update(fs.readFileSync(bin)).digest('hex'), 'bbd8b9baa5bd9ae35318bececace384247b71fed4269a3e3cb8a8ac3f6c957bb');
    const replica = path.join(dir, 'replica'), target = path.join(dir, 'restored-litestream.sqlite');
    const rep = spawn(bin, ['replicate', s.dbPath, 'file://' + replica], { stdio: 'ignore' });
    try {
      await new Promise((res) => setTimeout(res, 2500));
      let rr; for (let i = 0; i < 60; i++) { await new Promise((res) => setTimeout(res, 250)); rr = spawnSync(bin, ['restore', '-if-replica-exists', '-o', target, 'file://' + replica], { encoding: 'utf8' }); if (rr.status === 0 && fs.existsSync(target)) break; }
      assert.equal(rr.status, 0, rr.stderr);
    } finally { rep.kill('SIGTERM'); await new Promise((res) => rep.once('exit', res)); }
    restores.push(['pinned Litestream', target]);
  } else t.diagnostic('LITESTREAM_BIN not set');
  for (const [label, file] of restores) {
    const D = open(file);
    try {
      assert.equal(verifyC03Schema(D), 3, label); assert.equal(rows(D, [...A_TABLES, ...V3_TABLES]), rows(A.db, [...A_TABLES, ...V3_TABLES]), label + ': identical rows and events');
      assert.equal(verifyAuditChain(D, A.o.org).ok, true);
      const before = rows(D, [...A_TABLES, ...V3_TABLES]), n = audits(D), RS = createC03ReviewService(D, () => true);
      assert.deepEqual(RS.execute({ organisationId: A.o.org, actorId: A.o.uid }, gk4, gb), g4, label + ': grant replay');
      assert.equal(RS.inspect({ organisationId: A.o.org, actorId: mgr.uid }, { ...rb, grantId: g4.body.grantId, conflict: 'none_declared' }).status, 404, label + ': invalidation survives restore');
      assert.deepEqual(RS.recuse({ organisationId: A.o.org, actorId: mgr2.uid }, rk, rb), { status: 201, body: { recused: true } }, label + ': recusal replay');
      assert.equal(rows(D, [...A_TABLES, ...V3_TABLES]), before); assert.equal(audits(D), n, label + ': no writes');
      assert.throws(() => validateC03Startup(D), /approved writer cutover/);
    } finally { D.close(); }
    await assert.rejects(startServer({ DATABASE_PATH: file }), /approved writer cutover/, label + ': fenced');
  }
  // Retention guards (P1 stays open).
  const reqId = (await A.call('POST', '/api/saas/privacy/requests', { request_type: 'deletion', worker_id: w1, subject_name: 'Synthetic subject' })).json.id;
  assert.equal((await A.call('POST', `/api/saas/privacy/requests/${reqId}/erase`, {})).status, 409);
  assert.equal((await A.call('POST', '/api/saas/account/deletion/start', {})).status, 409);
  assert.throws(() => A.db.prepare('DELETE FROM users WHERE id=?').run(mgr2.uid), /FOREIGN KEY/);
});

// ---------------------------------------------------------------- inventory successor and fail-closed boundary
test('Current inventory successor (proposed for SB-9) and fail-closed boundary: route declarations identical in multiset to the accepted Slice A executable; source changes since it limited to the C03 modules; since CP080 exactly three files; C03 tables read only by C03 modules; no runtime importer of the review service; no decision, verified outcome, applicability approval, clearance, provider, attachment, eligibility or AI path', { timeout: 120000 }, () => {
  const git = (...a) => spawnSync('git', a, { cwd: ROOT, encoding: 'utf8' });
  for (const c of ['42f2a75decbac7312ae50a4ed7e7cda85bc1d9eb', '5478d385f0d8b2637c3b2ad9c44e86e5edeb0882']) if (git('cat-file', '-e', c).status !== 0) throw new Error(c + ' not available');
  const files = (dir) => fs.readdirSync(path.join(ROOT, dir), { recursive: true }).filter((f) => /\.(m?js)$/.test(f)).map((f) => path.join(dir, f));
  const decl = (text) => [...text.matchAll(/\b(?:app|router)\.(get|post|put|patch|delete|all|use)\(\s*(['"`])([^'"`]+)\2/g)].map((m) => m[1] + ' ' + m[3]);
  const at = (rev) => decl(git('ls-tree', '-r', '--name-only', rev, 'src').stdout.split('\n').filter((f) => /\.m?js$/.test(f)).map((f) => git('show', `${rev}:${f}`).stdout).join('\n')).sort();
  const now = decl(files('src').map((f) => fs.readFileSync(path.join(ROOT, f), 'utf8')).join('\n')).sort();
  assert.deepEqual(now, at('42f2a75decbac7312ae50a4ed7e7cda85bc1d9eb'), 'identical route multiset');
  assert.ok(now.length > 800, 'route inventory size ' + now.length);
  const changedA = git('diff', '--name-only', '42f2a75decbac7312ae50a4ed7e7cda85bc1d9eb', 'HEAD', '--', 'src', 'saas', 'server.js').stdout.trim().split('\n').filter(Boolean).sort();
  assert.deepEqual(changedA, ['src/c03-evidence.js', 'src/c03-review.js', 'src/c03-schema-v2.sql', 'src/c03-schema-v3.sql', 'src/c03-schema.js']);
  const changedB = git('diff', '--name-only', '5478d385f0d8b2637c3b2ad9c44e86e5edeb0882', 'HEAD', '--', 'src', 'saas', 'server.js').stdout.trim().split('\n').filter(Boolean).sort();
  assert.deepEqual(changedB, ['src/c03-review.js', 'src/c03-schema-v3.sql', 'src/c03-schema.js']);
  const readers = files('src').filter((f) => /c03_(subjects|evidence|commands|review|grant_authority|current_grant)/.test(fs.readFileSync(path.join(ROOT, f), 'utf8'))).map((f) => path.basename(f)).sort();
  assert.deepEqual(readers, ['c03-evidence.js', 'c03-review.js', 'c03-schema.js']);
  const uses = files('src').filter((f) => !/\/c03-/.test(f) && /c03/i.test(fs.readFileSync(path.join(ROOT, f), 'utf8'))).map((f) => f.replace(/^src\//, '')).sort();
  assert.deepEqual(uses, ['automation/catalogue.js', 'reliability/monitor.js', 'saas-platform.js', 'server.js', 'staff-access.js']);
  const importers = [...files('src'), ...files('scripts')].filter((f) => /c03-review/.test(fs.readFileSync(path.join(ROOT, f), 'utf8')));
  assert.deepEqual(importers, [], 'no runtime or script importer of the review service');
  const v3 = fs.readFileSync(path.join(ROOT, 'src/c03-schema-v3.sql'), 'utf8'), svc = fs.readFileSync(path.join(ROOT, 'src/c03-review.js'), 'utf8');
  assert.doesNotMatch(v3, /verified|decision|outcome|exempt|https?:|provider|attachment|eligib|override|clear/i);
  assert.doesNotMatch(svc, /verified|decision|outcome|exempt|https?:|provider|attachment|fetch\(|eligib|override|clear/i);
  assert.equal((svc.match(/reviewAvailability:'source_applicability_required'/g) || []).length, 1);
  for (const f of files('src').filter((x) => /(^|\/)(ai|assistant|allocation|eligib|scheduling)/i.test(x))) assert.doesNotMatch(fs.readFileSync(path.join(ROOT, f), 'utf8'), /c03/i, f);
});
