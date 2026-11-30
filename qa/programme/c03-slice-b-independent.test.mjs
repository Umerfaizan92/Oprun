// Claude independent PRG-05C-C03 Slice B acceptance (Checkpoint 080). Tests run on the review tree from eb64189, whose runtime
// is byte-identical to the tested executable 526df6f. C01 configuration, workers, team role changes and evidence are created
// through authenticated routes. The Slice B service is private (no route exists), so it is called in-process with a
// live-session authorizer fixture modelled on server.js authorizeActiveWorkspaceSession; production route guarantees
// (cookie, session age, plan lock) cannot be tested until a route exists. Direct database fixtures are used only where no
// route can produce the state, and each one says so. All data is synthetic and local.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto, { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import Database from 'better-sqlite3';
import { installC03Schema, installC03ReviewSchema, validateC03Startup, verifyC03Schema } from '../../src/c03-schema.js';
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
  const A = await tenant(s, `c80-${label}@c80.example.test`, label);
  const plan = await A.activities('services: Repairs\nproducts: Retail parts');
  const repairs = plan.configuration.activities.find((x) => x.label === 'Repairs').key;
  const retail = plan.configuration.activities.find((x) => x.label === 'Retail parts').key;
  const cfg = await A.locate(repairs, [site('Perth depot', 'AU', 'WA'), site('Sydney depot', 'AU', 'NSW'), site('Unknown site', null, null, 'unknown', 'unknown')]);
  assert.equal(installC03ReviewSchema(A.db), 2);
  const m = (role, tag, status) => member(A.db.name, A.o.org, role, `c80-${label}-${tag}@c80.example.test`, status);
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

// ---------------------------------------------------------------- grant authority
test('Grant authority: only an active owner grants, to an active administrator or manager of the same tenant; owners, the grantor, staff, workers, contractors, invited, suspended, foreign users and the linked worker user cannot receive authority; organisation subjects, archived, inactive and foreign workers are refused; the scope binds one subject, candidate category, country, optional subdivision and the fixed manual_official method; reviewers cannot grant or delegate', { timeout: 300000 }, async (t) => {
  const s = await startServer(); t.after(() => s.stop());
  const W = await world(s, 'auth'), B = await world(s, 'authb');
  const { A, R, owner, staff, grant, id } = W;
  const w1 = await A.worker('Quorvane contractor'), linked = await A.worker('Linked worker'), arch = await A.worker('Archived worker'), inact = await A.worker('Inactive worker');
  for (const w of [w1, linked, arch, inact]) await W.ev(w);
  A.db.prepare('UPDATE workers SET user_id=? WHERE id=?').run(staff.manager2.uid, linked); // fixture: worker linked to a staff login
  A.db.prepare("UPDATE workers SET status='archived' WHERE id=?").run(arch); // fixture: no archival route
  A.db.prepare("UPDATE workers SET status='inactive' WHERE id=?").run(inact);
  const fw = await B.A.worker('Foreign worker'); await B.ev(fw);
  const noEvidence = await A.worker('No evidence worker');
  const refuse = (label, actor, body, status) => {
    const before = rows(A.db), n = audits(A.db), r = R.execute(actor, randomUUID(), body);
    assert.equal(r.status, status, label + ' ' + JSON.stringify(r.body));
    assert.equal(rows(A.db), before, label + ': no write'); assert.equal(audits(A.db), n, label + ': no audit');
  };
  const ok1 = R.execute(owner, randomUUID(), grant(staff.manager, w1));
  assert.equal(ok1.status, 201); assert.deepEqual(Object.keys(ok1.body).sort(), ['disposition', 'effectiveAt', 'expiresAt', 'grantId', 'reason', 'revision']);
  assert.equal(R.execute(id(staff.owner2), randomUUID(), grant(staff.admin, w1)).status, 201, 'another active owner can grant to an administrator');
  for (const [label, who] of [['owner as reviewer', staff.owner2], ['grantor as reviewer', A.o], ['employee', staff.employee], ['contractor', staff.contractor], ['invited manager', staff.invited], ['suspended manager', staff.suspended], ['foreign manager', B.staff.manager], ['unknown user', { uid: randomUUID() }], ['linked worker user', staff.manager2]]) {
    refuse(label, owner, grant(who, label === 'linked worker user' ? linked : w1, { category: 'professional_registration' }), 404);
  }
  for (const [label, w] of [['archived worker', arch], ['inactive worker', inact], ['foreign worker', fw], ['worker without a C03 subject', noEvidence], ['unknown worker', randomUUID()]]) refuse(label, owner, grant(staff.manager, w, { category: 'business_identity' }), 404);
  for (const [label, who] of [['administrator', staff.admin], ['manager reviewer (delegation)', staff.manager], ['employee', staff.employee], ['suspended', staff.suspended], ['foreign owner', B.A.o]]) refuse(label + ' cannot grant', id(who), grant(staff.manager2, w1, { category: 'business_identity' }), 404);
  refuse('foreign owner in own identity', { organisationId: B.A.o.org, actorId: B.A.o.uid }, grant(staff.manager, w1), 404);
  // Exact binding: enumerated category and method; no organisation subject, URL, provider or extra field.
  for (const [label, over] of [['work eligibility', { category: 'work_eligibility' }], ['insurance', { category: 'insurance' }], ['lower-case country', { country: 'au' }], ['unknown country', { country: 'ZZ' }], ['bad subdivision', { subdivision: 'wa' }], ['method', { method: 'manual_insurer' }], ['source URL', { sourceUrl: 'https://register.example.test' }], ['provider', { provider: 'vevo' }], ['organisation subject', { subject: { kind: 'organisation' } }], ['missing worker', { workerId: undefined }]]) refuse(label, owner, grant(staff.manager, w1, over), 400);
  // Organisation subjects cannot be granted even by an authorised writer inserting directly (schema trigger).
  const orgEv = await A.post({ action: 'create', subject: { kind: 'organisation' }, category: 'licence', configRevision: W.cfg.revision, activityKey: W.repairs, locationCode: 'Perth depot', metadata: SUBMITTED });
  assert.equal(orgEv.status, 201);
  A.db.exec('SAVEPOINT direct');
  try {
    const a = A.db.prepare("SELECT id FROM audit_logs WHERE organisation_id=? ORDER BY rowid DESC LIMIT 1").pluck().get(A.o.org);
    assert.throws(() => A.db.prepare("INSERT INTO c03_review_grants VALUES (?,?,?,?,?,?,?,?,?,?)").run(A.o.org, randomUUID(), staff.manager.uid, A.o.uid, A.o.org, 'licence', 'AU', 'WA', 'manual_official', a), /refused/, 'organisation subject');
    assert.throws(() => A.db.prepare("INSERT INTO c03_review_grants VALUES (?,?,?,?,?,?,?,?,?,?)").run(A.o.org, randomUUID(), A.o.uid, A.o.uid, 'worker:' + w1, 'licence', 'AU', 'WA', 'manual_official', a), /CHECK|refused/, 'self-grant');
  } finally { A.db.exec('ROLLBACK TO direct; RELEASE direct'); }
  // Stored scope equals the request exactly.
  const g = A.db.prepare('SELECT * FROM c03_review_grants WHERE grant_id=?').get(ok1.body.grantId);
  assert.deepEqual([g.reviewer_user_id, g.granted_by, g.subject_id, g.category, g.country_code, g.subdivision_code, g.method], [staff.manager.uid, A.o.uid, 'worker:' + w1, 'licence', 'AU', 'WA', 'manual_official']);
  assert.equal(verifyAuditChain(A.db, A.o.org).ok, true);
});

// ---------------------------------------------------------------- intervals, shortening and revocation
test('Intervals: canonical UTC milliseconds only; effective intervals are half-open with an exact 366-day maximum in the service and the schema; overlapping current or future grants for the same tuple are refused while adjacent intervals and other tuples are allowed; a revision can only shorten or terminally revoke, never extend, reactivate or move the start, and must name the current revision', { timeout: 300000 }, async (t) => {
  const s = await startServer(); t.after(() => s.stop());
  const W = await world(s, 'int');
  const { A, R, owner, staff, grant } = W;
  const w1 = await A.worker('Interval worker'); await W.ev(w1);
  const x = (body, key = randomUUID()) => R.execute(owner, key, body);
  // Timestamps.
  for (const bad of ['2026-12-01T00:00:00Z', '2026-12-01T00:00:00.000+00:00', '2026-12-01t00:00:00.000z', '2026-02-30T00:00:00.000Z', '2026-12-01T24:00:00.000Z', '1999-12-01T00:00:00.000Z', '2026-12-01 00:00:00.000Z', '2026-12-01T00:00:00.0000Z']) {
    assert.equal(x(grant(staff.manager, w1, { expiresAt: bad })).status, 400, 'non-canonical expiry ' + bad);
    assert.equal(x(grant(staff.manager, w1, { effectiveAt: bad })).status, 400, 'non-canonical start ' + bad);
  }
  const start = new Date(Math.floor(Date.now() / 1000) * 1000 - 5000);
  const at = (ms) => new Date(start.getTime() + ms).toISOString();
  assert.equal(x(grant(staff.manager, w1, { effectiveAt: at(0), expiresAt: at(0) })).status, 400, 'empty interval');
  assert.equal(x(grant(staff.manager, w1, { effectiveAt: at(10), expiresAt: at(0) })).status, 400, 'reversed interval');
  assert.equal(x(grant(staff.manager, w1, { effectiveAt: at(0), expiresAt: at(366 * DAY + 1) })).status, 400, '366 days and 1 ms');
  assert.equal(x(grant(staff.manager, w1, { effectiveAt: iso(-2 * DAY), expiresAt: iso(-DAY) })).status, 400, 'already expired');
  const max = x(grant(staff.manager, w1, { effectiveAt: at(0), expiresAt: at(366 * DAY) }));
  assert.equal(max.status, 201, 'exactly 366 days');
  // The schema bound agrees with exact millisecond arithmetic at the boundary for many start times.
  const q = A.db.prepare('SELECT round((julianday(?)-julianday(?))*86400000)<=31622400000');
  for (let i = 0; i < 2000; i++) {
    const s0 = Date.UTC(2026, 0, 1) + Math.floor(Math.random() * 3e11) + (i % 1000);
    const a0 = new Date(s0).toISOString();
    assert.equal(q.pluck().get(new Date(s0 + 366 * DAY).toISOString(), a0), 1, 'boundary allowed ' + a0);
    assert.equal(q.pluck().get(new Date(s0 + 366 * DAY + 1).toISOString(), a0), 0, 'boundary +1 ms refused ' + a0);
  }
  // Overlap: the same tuple cannot hold two intersecting active grants, current or future.
  const tuple = { category: 'business_identity' };
  const g1 = x(grant(staff.manager, w1, { ...tuple, effectiveAt: at(0), expiresAt: at(DAY) })); assert.equal(g1.status, 201);
  assert.equal(x(grant(staff.manager, w1, { ...tuple, effectiveAt: at(DAY - 1), expiresAt: at(2 * DAY) })).status, 409, 'overlap by 1 ms');
  assert.equal(x(grant(staff.manager, w1, { ...tuple, effectiveAt: at(-DAY / 2), expiresAt: at(DAY / 4) })).status, 409, 'overlap at the start');
  const g2 = x(grant(staff.manager, w1, { ...tuple, effectiveAt: at(DAY), expiresAt: at(2 * DAY) })); assert.equal(g2.status, 201, 'adjacent half-open interval');
  assert.equal(x(grant(staff.manager, w1, { ...tuple, effectiveAt: at(2 * DAY - 1), expiresAt: at(3 * DAY) })).status, 409, 'overlaps the future grant');
  assert.equal(x(grant(staff.manager, w1, { ...tuple, effectiveAt: at(10 * DAY), expiresAt: at(11 * DAY) })).status, 201, 'disjoint future grant');
  assert.equal(x(grant(staff.manager, w1, { ...tuple, subdivision: 'NSW', effectiveAt: at(0), expiresAt: at(DAY) })).status, 201, 'another tuple (subdivision)');
  assert.equal(x(grant(staff.manager, w1, { ...tuple, subdivision: null, effectiveAt: at(0), expiresAt: at(DAY) })).status, 201, 'another tuple (no subdivision)');
  assert.equal(x(grant(staff.admin, w1, { ...tuple, effectiveAt: at(0), expiresAt: at(DAY) })).status, 201, 'another reviewer');
  assert.equal(x(grant(staff.manager, w1, { ...tuple, effectiveAt: at(0), expiresAt: at(DAY) }), randomUUID()).status, 409, 'another owner key cannot bypass the overlap');
  assert.equal(R.execute(W.id(staff.owner2), randomUUID(), grant(staff.manager, w1, { ...tuple, effectiveAt: at(0), expiresAt: at(DAY) })).status, 409, 'another owner cannot bypass the overlap');
  // Shortening and revocation.
  const gid = g1.body.grantId;
  const sh = (rev, exp, key) => x({ action: 'shorten', grantId: gid, expectedRevision: rev, expiresAt: exp }, key);
  assert.equal(sh(1, at(DAY)).status, 409, 'same expiry');
  assert.equal(sh(1, at(DAY + 1)).status, 409, 'extension');
  assert.equal(sh(1, at(0)).status, 400, 'to the start');
  assert.equal(sh(2, at(DAY / 2)).status, 409, 'wrong expected revision');
  assert.equal(x({ action: 'shorten', grantId: gid, expectedRevision: 1, expiresAt: at(DAY / 2), effectiveAt: at(1) }).status, 400, 'start cannot move');
  const s2 = sh(1, at(DAY / 2)); assert.deepEqual([s2.status, s2.body.revision, s2.body.reason, s2.body.effectiveAt], [200, 2, 'shortened', at(0)]);
  assert.equal(sh(1, at(DAY / 4)).status, 409, 'stale revision');
  // Shortening frees the remainder for a new adjacent grant.
  assert.equal(x(grant(staff.manager, w1, { ...tuple, effectiveAt: at(DAY / 2), expiresAt: at(DAY) })).status, 201, 'adjacent to the shortened interval');
  const rv = x({ action: 'revoke', grantId: gid, expectedRevision: 2, reason: 'revoked_by_owner' }); assert.deepEqual([rv.status, rv.body.disposition, rv.body.revision], [200, 'revoked', 3]);
  for (const [label, body] of [['shorten after revoke', { action: 'shorten', grantId: gid, expectedRevision: 3, expiresAt: at(DAY / 4) }], ['revoke twice', { action: 'revoke', grantId: gid, expectedRevision: 3, reason: 'revoked_conflict' }], ['revoke with an invented reason', { action: 'revoke', grantId: gid, expectedRevision: 3, reason: 'expired' }]]) {
    const r = x(body); assert.ok([400, 409].includes(r.status), label + ' ' + r.status);
  }
  // A direct reactivation or extension by an authorised writer is refused by the schema.
  A.db.exec('SAVEPOINT direct');
  try {
    const a = A.db.prepare("SELECT id FROM audit_logs WHERE organisation_id=? ORDER BY rowid DESC LIMIT 1").pluck().get(A.o.org);
    assert.throws(() => A.db.prepare('INSERT INTO c03_review_grant_revisions VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(A.o.org, gid, 4, 3, 'active', at(0), at(DAY / 4), 'shortened', A.o.uid, new Date().toISOString(), a), /refused/, 'reactivation');
    assert.throws(() => A.db.prepare('INSERT INTO c03_review_grant_revisions VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(A.o.org, g2.body.grantId, 2, 1, 'active', at(DAY), at(3 * DAY), 'shortened', A.o.uid, new Date().toISOString(), a), /refused/, 'extension');
  } finally { A.db.exec('ROLLBACK TO direct; RELEASE direct'); }
  // Revocation ends the identity; the same reviewer can only receive a new grant identity.
  const again = x(grant(staff.manager, w1, { ...tuple, effectiveAt: at(0), expiresAt: at(DAY / 2) }));
  assert.equal(again.status, 201); assert.notEqual(again.body.grantId, gid);
  t.diagnostic('after revocation, a new grant identity for the same reviewer and tuple is permitted (no cooling-off or conflict memory)');
});

// ---------------------------------------------------------------- session, role and membership changes
test('Current authority: every command, replay, inspection and recusal consults the live-session authorizer with the database role; a refused session, locked tenant, expired session, role change, membership removal, user deactivation or promotion to owner removes authority before any receipt lookup; grantor authority is not rechecked at use and a reviewer re-admitted as administrator or manager regains an unexpired grant (finding)', { timeout: 300000 }, async (t) => {
  const s = await startServer(); t.after(() => s.stop());
  const W = await world(s, 'sess');
  const { A, R, auth, owner, staff, grant, target, id } = W;
  const w1 = await A.worker('Session worker'); const e = await W.ev(w1);
  const gk = randomUUID(), body = grant(staff.manager, w1), g = R.execute(owner, gk, body); assert.equal(g.status, 201);
  const req = { ...target(g, e), conflict: 'none_declared' };
  const insp = (who = staff.manager) => R.inspect(id(who), req).status;
  assert.equal(insp(), 200);
  const calls = auth.state.calls.length; R.execute(owner, gk, body); R.inspect(id(staff.manager), req);
  assert.deepEqual(auth.state.calls.slice(calls).map((c) => c.role), ['owner', 'manager'], 'the authorizer is called for replays and inspections with the database role');
  // Refused session: no replay of a receipt, no inspection.
  auth.state.expired.add(A.o.uid);
  assert.equal(R.execute(owner, gk, body).status, 404, 'expired owner session: no receipt');
  auth.state.expired.delete(A.o.uid); auth.state.locked = true;
  assert.equal(R.execute(owner, gk, body).status, 404, 'locked tenant: no receipt'); assert.equal(insp(), 404, 'locked tenant: no inspection');
  auth.state.locked = false; auth.state.expired.add(staff.manager.uid);
  assert.equal(insp(), 404, 'expired reviewer session'); auth.state.expired.delete(staff.manager.uid);
  // Role changes through the team route.
  assert.equal((await A.role(staff.manager.uid, 'employee')).status, 200);
  assert.equal(insp(), 404, 'demoted reviewer');
  assert.equal(R.recuse(id(staff.manager), randomUUID(), { ...target(g, e), reason: 'other_conflict' }).status, 404, 'demoted reviewer cannot recuse');
  assert.equal((await A.role(staff.manager.uid, 'admin')).status, 200);
  const regained = insp(); assert.equal(regained, 200, 'promoted again to administrator: the unexpired grant applies again');
  // Removal through the team route, then re-admission (fixture: no direct re-admission route without email).
  assert.equal((await A.call('DELETE', `/api/saas/team-accounts/members/${staff.manager.uid}`)).status, 200);
  assert.equal(insp(), 404, 'removed reviewer');
  A.db.prepare("INSERT INTO memberships (organisation_id,user_id,role,created_at,status) VALUES (?,?,'manager',?,'active')").run(A.o.org, staff.manager.uid, new Date().toISOString());
  const readmitted = insp(); assert.equal(readmitted, 200, 'finding: a re-admitted reviewer regains the old grant without a new grant');
  t.diagnostic(`role change and re-admission: inspection ${regained}/${readmitted} after re-promotion/re-admission (grant not revoked on membership change)`);
  // User deactivation and promotion to owner (fixtures: no routes).
  A.db.prepare("UPDATE users SET status='disabled' WHERE id=?").run(staff.manager.uid); assert.equal(insp(), 404, 'inactive user');
  A.db.prepare("UPDATE users SET status='active' WHERE id=?").run(staff.manager.uid);
  A.db.prepare("UPDATE memberships SET role='owner' WHERE organisation_id=? AND user_id=?").run(A.o.org, staff.manager.uid);
  assert.equal(insp(), 404, 'reviewer promoted to owner cannot inspect');
  for (const action of [{ action: 'shorten', grantId: g.body.grantId, expectedRevision: 1, expiresAt: iso(60000) }, { action: 'revoke', grantId: g.body.grantId, expectedRevision: 1, reason: 'revoked_by_owner' }]) assert.equal(R.execute(id(staff.manager), randomUUID(), action).status, 409, 'a reviewer turned owner cannot alter its own grant: ' + action.action);
  assert.equal(R.execute(id(staff.manager), randomUUID(), grant(staff.admin, w1, { category: 'professional_registration' })).status, 201, 'a new owner can grant to others (ordinary owner authority)');
  assert.equal(R.execute(owner, randomUUID(), grant(staff.manager, w1, { category: 'business_identity' })).status, 404, 'an owner cannot receive a grant (no reciprocal authority)');
  A.db.prepare("UPDATE memberships SET role='manager' WHERE organisation_id=? AND user_id=?").run(A.o.org, staff.manager.uid);
  // Authority before receipt lookup: a former owner cannot replay its own grant receipt.
  A.db.prepare("UPDATE memberships SET role='admin' WHERE organisation_id=? AND user_id=?").run(A.o.org, staff.owner2.uid); // fixture: owner authority cannot be changed by route
  const o2 = id(staff.owner2);
  A.db.prepare("UPDATE memberships SET role='owner' WHERE organisation_id=? AND user_id=?").run(A.o.org, staff.owner2.uid);
  const k2 = randomUUID(), b2 = grant(staff.admin, w1, { category: 'business_identity' }), first = R.execute(o2, k2, b2); assert.equal(first.status, 201);
  A.db.prepare("UPDATE memberships SET role='admin' WHERE organisation_id=? AND user_id=?").run(A.o.org, staff.owner2.uid);
  assert.equal(R.execute(o2, k2, b2).status, 404, 'demoted owner: authority checked before receipt lookup');
  // Grantor authority is not revalidated at use: the grant made by owner2 still lets the administrator inspect.
  const e2 = await W.ev(w1, { category: 'business_identity' });
  const useAfterGrantorDemotion = R.inspect(id(staff.admin), { ...target(first, e2), conflict: 'none_declared' }).status;
  t.diagnostic('inspection under a grant whose grantor is no longer an owner: ' + useAfterGrantorDemotion);
  assert.equal(useAfterGrantorDemotion, 200);
});

// ---------------------------------------------------------------- scoped inspection
test('Scoped inspection: only the exact current grant revision and the exact latest submitted evidence revision for the granted worker, category and declared jurisdiction are returned, with the allowlisted scope only and reviewAvailability source_applicability_required for every candidate category; stale, declared, foreign-subject, foreign-tenant, mismatched, unresolved, future, expired, revoked and archived targets reveal nothing', { timeout: 300000 }, async (t) => {
  const s = await startServer(); t.after(() => s.stop());
  const W = await world(s, 'insp'), B = await world(s, 'inspb');
  const { A, R, owner, staff, grant, target, id } = W;
  const w1 = await A.worker('Inspection worker'), w2 = await A.worker('Other worker');
  const e = await W.ev(w1), other = await W.ev(w2), nsw = await W.ev(w1, { locationCode: 'Sydney depot' }), unres = await W.ev(w1, { locationCode: 'Unknown site' });
  const decl = await W.ev(w1, { metadata: DECLARED }), reg = await W.ev(w1, { category: 'professional_registration' });
  const bw = await B.A.worker('Foreign'), be = await B.ev(bw);
  const g = R.execute(owner, randomUUID(), grant(staff.manager, w1)); assert.equal(g.status, 201);
  const ins = (tg, who = staff.manager, conflict = 'none_declared') => R.inspect(id(who), { ...tg, conflict });
  const ok = ins(target(g, e));
  assert.equal(ok.status, 200);
  assert.deepEqual(Object.keys(ok.body).sort(), ['activity_key', 'category', 'config_revision', 'country_code', 'evidence_id', 'location_key', 'reviewAvailability', 'revision', 'subdivision_code']);
  assert.equal(ok.body.reviewAvailability, 'source_applicability_required');
  const text = JSON.stringify(ok.body);
  for (const secret of ['Quorvane', '****Q7', 'Q7', 'subscriber_statement', 'owner_attestation', 'scope_limited', '2024-', 'Inspection worker', w1, A.o.uid]) assert.ok(!text.includes(secret), 'no ' + secret);
  for (const [label, tg, who, conflict] of [
    ['missing conflict declaration', target(g, e), staff.manager, undefined], ['other conflict value', target(g, e), staff.manager, 'conflict'],
    ['another worker', target(g, other)], ['other subdivision', target(g, nsw)], ['unresolved jurisdiction', target(g, unres)], ['declared not submitted', target(g, decl)], ['other category', target(g, reg)],
    ['foreign tenant evidence', target(g, be)], ['unknown evidence', target(g, { evidence_id: randomUUID(), revision: 1 })], ['wrong grant revision', target(g, e, { grantRevision: 2 })],
    ['wrong evidence revision', target(g, e, { evidenceRevision: 2 })], ['another manager', target(g, e), staff.manager2], ['owner', target(g, e), A.o], ['foreign manager', target(g, e), B.staff.manager]]) {
    const r = conflict === undefined && label.startsWith('missing') ? R.inspect(id(who ?? staff.manager), tg) : ins(tg, who, conflict);
    assert.deepEqual([r.status, r.body], [404, { code: 'C03_UNAVAILABLE' }], label);
  }
  assert.equal(R.inspect({ organisationId: B.A.o.org, actorId: staff.manager.uid }, { ...target(g, e), conflict: 'none_declared' }).status, 404, 'selector manipulation');
  // Every candidate category returns the same fail-closed availability; none is approved.
  for (const category of ['business_identity', 'professional_registration']) {
    const ce = await W.ev(w1, { category }), cg = R.execute(owner, randomUUID(), grant(staff.manager, w1, { category }));
    const r = ins(target(cg, ce)); assert.deepEqual([r.status, r.body.reviewAvailability], [200, 'source_applicability_required'], category);
  }
  // Evidence revision binding: a correction makes the previous revision stale.
  const c = await A.post({ action: 'revise', evidenceId: e.evidence_id, expectedRevision: 1, metadata: { ...SUBMITTED, maskedReference: '****Q8' } });
  assert.equal(c.status, 200, c.text);
  assert.equal(ins(target(g, e)).status, 404, 'stale evidence revision');
  assert.equal(ins(target(g, { evidence_id: e.evidence_id, revision: 2 })).status, 200, 'the new revision');
  // Historical scope: a C01 rollback and activity removal do not rewrite or hide the stored scope.
  const before = ins(target(g, { evidence_id: e.evidence_id, revision: 2 })).body;
  await A.activities('products: Retail parts');
  const after = ins(target(g, { evidence_id: e.evidence_id, revision: 2 }));
  assert.deepEqual([after.status, after.body], [200, before], 'historical scope kept after the activity was removed from the current configuration');
  t.diagnostic('inspection reports the stored historical scope; it does not say whether the activity is still current');
  // Grant revision binding, future and expired grants, revocation and worker archival.
  const sh = R.execute(owner, randomUUID(), { action: 'shorten', grantId: g.body.grantId, expectedRevision: 1, expiresAt: iso(1800000) }); assert.equal(sh.status, 200);
  assert.equal(ins(target(g, { evidence_id: e.evidence_id, revision: 2 })).status, 404, 'stale grant revision');
  assert.equal(ins(target(sh, { evidence_id: e.evidence_id, revision: 2 })).status, 200);
  const fut = R.execute(owner, randomUUID(), grant(staff.admin, w1, { effectiveAt: iso(DAY), expiresAt: iso(2 * DAY) })); assert.equal(fut.status, 201);
  assert.equal(ins(target(fut, { evidence_id: e.evidence_id, revision: 2 }), staff.admin).status, 404, 'future grant');
  const past = R.execute(owner, randomUUID(), grant(staff.admin, w1, { effectiveAt: iso(-5000), expiresAt: iso(1500) })); assert.equal(past.status, 201);
  await new Promise((r) => setTimeout(r, 1600));
  assert.equal(ins(target(past, { evidence_id: e.evidence_id, revision: 2 }), staff.admin).status, 404, 'expired at the half-open end');
  const rv = R.execute(owner, randomUUID(), { action: 'revoke', grantId: g.body.grantId, expectedRevision: 2, reason: 'revoked_by_owner' }); assert.equal(rv.status, 200);
  assert.equal(ins(target(rv, { evidence_id: e.evidence_id, revision: 2 })).status, 404, 'revoked');
  assert.equal(ins(target(sh, { evidence_id: e.evidence_id, revision: 2 })).status, 404, 'previous active revision after revocation');
  const g3 = R.execute(owner, randomUUID(), grant(staff.manager2, w1, { category: 'professional_registration', expiresAt: iso(7200000) })); assert.equal(g3.status, 201);
  const regTarget = target(g3, reg); assert.equal(ins(regTarget, staff.manager2).status, 200);
  A.db.prepare("UPDATE workers SET status='archived' WHERE id=?").run(w1); // fixture: no archival route
  assert.equal(ins(regTarget, staff.manager2).status, 404, 'archived worker');
});

// ---------------------------------------------------------------- conflict and recusal
test('Conflict and recusal: evidence authors, the linked worker user, the grantor and owners are excluded; recusal needs a structured reason and the exact current revisions, is immutable, creates no outcome and blocks later inspection of that evidence under any grant or later revision; a reassessment under a new evidence identity is not covered by the earlier recusal (finding); there is no owner override', { timeout: 300000 }, async (t) => {
  const s = await startServer(); t.after(() => s.stop());
  const W = await world(s, 'rec');
  const { A, R, owner, staff, grant, target, id } = W;
  const w1 = await A.worker('Recusal worker'), w2 = await A.worker('Linked worker');
  const e = await W.ev(w1), linkedEv = await W.ev(w2);
  // An evidence author: owner2 writes a revision, is later made a manager (fixture: no owner-demotion route), then granted.
  const o2 = W.id(staff.owner2);
  const svc = createC03EvidenceService(A.db);
  const auth2 = await W.ev(w1, { category: 'business_identity' });
  const rev = svc.execute(o2, randomUUID(), { action: 'revise', evidenceId: auth2.evidence_id, expectedRevision: 1, metadata: { ...SUBMITTED, maskedReference: '****Q9' } }, () => true);
  assert.equal(rev.status, 200, JSON.stringify(rev.body));
  A.db.prepare("UPDATE memberships SET role='manager' WHERE organisation_id=? AND user_id=?").run(A.o.org, staff.owner2.uid);
  const ga = R.execute(owner, randomUUID(), grant(staff.owner2, w1, { category: 'business_identity' })); assert.equal(ga.status, 201);
  assert.equal(R.inspect(id(staff.owner2), { ...target(ga, rev.body), conflict: 'none_declared' }).status, 404, 'an author of any revision cannot inspect');
  assert.equal(R.recuse(id(staff.owner2), randomUUID(), { ...target(ga, rev.body), reason: 'other_conflict' }).status, 404, 'nor record a recusal through the service');
  // Linked worker user, added after the grant.
  const gl = R.execute(owner, randomUUID(), grant(staff.manager2, w2)); assert.equal(gl.status, 201);
  assert.equal(R.inspect(id(staff.manager2), { ...target(gl, linkedEv), conflict: 'none_declared' }).status, 200);
  A.db.prepare('UPDATE workers SET user_id=? WHERE id=?').run(staff.manager2.uid, w2); // fixture: login linking
  assert.equal(R.inspect(id(staff.manager2), { ...target(gl, linkedEv), conflict: 'none_declared' }).status, 404, 'linked worker user');
  // Recusal.
  const g = R.execute(owner, randomUUID(), grant(staff.manager, w1)); assert.equal(g.status, 201);
  const tg = target(g, e);
  for (const reason of [undefined, 'personal', 'none_declared']) assert.equal(R.recuse(id(staff.manager), randomUUID(), { ...tg, reason }).status, 400, 'reason ' + reason);
  assert.equal(R.recuse(id(staff.manager), randomUUID(), { ...tg, reason: 'other_conflict', note: 'free text' }).status, 400, 'no free text');
  assert.equal(R.recuse(id(staff.manager), randomUUID(), { ...tg, evidenceRevision: 2, reason: 'other_conflict' }).status, 404, 'exact revision');
  assert.equal(R.recuse(id(A.o), randomUUID(), { ...tg, reason: 'other_conflict' }).status, 404, 'owner cannot recuse or act');
  const tables0 = A.db.prepare("SELECT name FROM sqlite_schema WHERE type='table' AND name GLOB 'c03_*' ORDER BY name").pluck().all();
  const rk = randomUUID(), rb = { ...tg, reason: 'representative_interest' };
  const rr = R.recuse(id(staff.manager), rk, rb); assert.deepEqual([rr.status, rr.body], [201, { recused: true }]);
  assert.deepEqual(R.recuse(id(staff.manager), rk, rb), rr, 'replay');
  assert.equal(R.recuse(id(staff.manager), rk, { ...rb, reason: 'other_conflict' }).status, 409, 'same key, other payload');
  assert.equal(R.recuse(id(staff.manager), randomUUID(), rb).status, 409, 'second recusal for the same grant and evidence');
  assert.equal(R.inspect(id(staff.manager), { ...tg, conflict: 'none_declared' }).status, 404, 'recused');
  assert.deepEqual(A.db.prepare("SELECT name FROM sqlite_schema WHERE type='table' AND name GLOB 'c03_*' ORDER BY name").pluck().all(), tables0, 'no outcome object created');
  const row = A.db.prepare('SELECT * FROM c03_review_recusals WHERE command_key=?').get(rk);
  assert.deepEqual([row.grant_revision, row.evidence_revision, row.reason_code, row.actor_id], [1, 1, 'representative_interest', staff.manager.uid]);
  assert.throws(() => A.db.prepare('UPDATE c03_review_recusals SET reason_code=? WHERE command_key=?').run('other_conflict', rk), /immutable/);
  assert.throws(() => A.db.prepare('DELETE FROM c03_review_recusals WHERE command_key=?').run(rk), /immutable/);
  // No bypass: shortened grant, a new grant identity after revocation, or a later evidence revision.
  const sh = R.execute(owner, randomUUID(), { action: 'shorten', grantId: g.body.grantId, expectedRevision: 1, expiresAt: iso(1800000) });
  assert.equal(R.inspect(id(staff.manager), { ...target(sh, e), conflict: 'none_declared' }).status, 404, 'shortened grant');
  R.execute(owner, randomUUID(), { action: 'revoke', grantId: g.body.grantId, expectedRevision: 2, reason: 'revoked_conflict' });
  const g2 = R.execute(owner, randomUUID(), grant(staff.manager, w1)); assert.equal(g2.status, 201);
  assert.equal(R.inspect(id(staff.manager), { ...target(g2, e), conflict: 'none_declared' }).status, 404, 'new grant identity');
  const c = await A.post({ action: 'revise', evidenceId: e.evidence_id, expectedRevision: 1, metadata: { ...SUBMITTED, maskedReference: '****Q6' } });
  assert.equal(c.status, 200);
  assert.equal(R.inspect(id(staff.manager), { ...target(g2, c.json), conflict: 'none_declared' }).status, 404, 'later evidence revision');
  // Reassessment: a new evidence identity for the same worker and scope is not covered by the evidence-level recusal.
  const re = await W.ev(w1);
  const reassess = R.inspect(id(staff.manager), { ...target(g2, re), conflict: 'none_declared' }).status;
  t.diagnostic('inspection of a reassessment identity by the reviewer who recused on the earlier identity: ' + reassess);
  assert.equal(reassess, 200, 'finding: recusal is per evidence identity');
  // A different eligible reviewer is unaffected; no owner override exists in the service.
  const g3 = R.execute(owner, randomUUID(), grant(staff.admin, w1, { expiresAt: iso(7200000) }));
  assert.equal(R.inspect(id(staff.admin), { ...target(g3, c.json), conflict: 'none_declared' }).status, 200, 'a different reviewer can continue');
  assert.deepEqual(Object.keys(R).sort(), ['execute', 'inspect', 'recuse'], 'no decision, override or withdrawal command');
  assert.equal(verifyAuditChain(A.db, A.o.org).ok, true);
});

// ---------------------------------------------------------------- verification boundary, routes and static inventory
test('Official verification boundary and inventory: no decision writer, decision table, verified or exemption outcome, trusted URL, provider, attachment, AI ingestion or eligibility change; the review service is not imported by any runtime module and no route changed since the accepted Slice A executable; non-C03 sources are unchanged and only C03 modules and the retention guards read C03 tables', { timeout: 120000 }, async () => {
  const sql = fs.readFileSync(path.join(ROOT, 'src/c03-schema-v2.sql'), 'utf8'), svc = fs.readFileSync(path.join(ROOT, 'src/c03-review.js'), 'utf8');
  assert.doesNotMatch(sql, /verified|decision|outcome|exempt|url|https?:|provider|attachment|object_key|storage|eligib|override/i, 'schema v2');
  assert.doesNotMatch(svc, /verified|decision|outcome|exempt|https?:|provider|attachment|fetch\(|eligib|override/i, 'service');
  assert.match(svc, /reviewAvailability:'source_applicability_required'/);
  const tables = [...sql.matchAll(/CREATE TABLE (\w+)/g)].map((m) => m[1]);
  assert.deepEqual(tables, ['c03_review_grants', 'c03_review_grant_revisions', 'c03_review_commands', 'c03_review_recusals']);
  // No runtime importer; the only importer is the CP079 test.
  const files = (dir) => fs.readdirSync(path.join(ROOT, dir), { recursive: true }).filter((f) => /\.(m?js)$/.test(f)).map((f) => path.join(dir, f));
  const importers = [...files('src'), ...files('scripts'), 'server.js'].filter((f) => fs.existsSync(path.join(ROOT, f)) && /c03-review/.test(fs.readFileSync(path.join(ROOT, f), 'utf8')));
  assert.deepEqual(importers, [], 'no runtime or script importer');
  // Routes and non-C03 sources unchanged since the accepted Slice A executable 42f2a75.
  const git = (...a) => spawnSync('git', a, { cwd: ROOT, encoding: 'utf8' });
  if (git('cat-file', '-e', '42f2a75decbac7312ae50a4ed7e7cda85bc1d9eb').status !== 0) throw new Error('42f2a75 not available');
  const changed = git('diff', '--name-only', '42f2a75decbac7312ae50a4ed7e7cda85bc1d9eb', '--', 'src', 'server.js', 'saas', 'scripts').stdout.trim().split('\n').filter(Boolean).sort();
  assert.deepEqual(changed, ['src/c03-evidence.js', 'src/c03-review.js', 'src/c03-schema-v2.sql', 'src/c03-schema.js']);
  const evDiff = git('diff', '-U0', '42f2a75decbac7312ae50a4ed7e7cda85bc1d9eb', '--', 'src/c03-evidence.js').stdout.split('\n').filter((l) => /^[+-][^+-]/.test(l));
  assert.deepEqual(evDiff, ['-  const ready = () => verifyC03Schema(db) === 1;', '+  const ready = () => Boolean(verifyC03Schema(db));'], 'the Slice A route changes only its schema readiness check');
  const routes = (text) => [...text.matchAll(/\bapp\.(get|post|put|patch|delete|all|use)\(\s*(['"`])([^'"`]+)\2/g)].map((m) => m[1] + ' ' + m[3]).sort();
  const at = (rev) => files('src').map((f) => git('show', `${rev}:${f}`).stdout || '').join('\n');
  assert.deepEqual(routes(at('HEAD')), routes(at('42f2a75decbac7312ae50a4ed7e7cda85bc1d9eb')), 'identical route declarations');
  // Readers of C03 tables.
  const readers = files('src').filter((f) => /c03_(subjects|evidence|commands|review)/.test(fs.readFileSync(path.join(ROOT, f), 'utf8'))).map((f) => path.basename(f)).sort();
  assert.deepEqual(readers, ['c03-evidence.js', 'c03-review.js', 'c03-schema.js']);
  const uses = files('src').filter((f) => !/\/c03-/.test(f) && /c03/i.test(fs.readFileSync(path.join(ROOT, f), 'utf8'))).map((f) => f.replace(/^src\//, '')).sort();
  assert.deepEqual(uses, ['src/automation/catalogue.js', 'src/reliability/monitor.js', 'src/saas-platform.js', 'src/server.js', 'src/staff-access.js'].map((f) => f.replace(/^src\//, '')));
  // AI tools and eligibility code never mention C03.
  for (const f of files('src').filter((x) => /(^|\/)(ai|assistant|allocation|eligib|scheduling)/i.test(x))) assert.doesNotMatch(fs.readFileSync(path.join(ROOT, f), 'utf8'), /c03/i, f);
});

// ---------------------------------------------------------------- receipts and audit
test('Receipts and audit: grant receipts replay the original result after later shortening and revocation and after a lost acknowledgement; conflicting payloads, malformed keys and another owner are refused; keys are tenant-scoped and separate from the recusal namespace; audit rows are owner or reviewer rows with counter-only metadata and an intact chain; failures injected at the revision, receipt, grant and recusal writes roll back every row and audit; an unrestricted external writer can still replace receipts (D1)', { timeout: 300000 }, async (t) => {
  const s = await startServer(); t.after(() => s.stop());
  const W = await world(s, 'rcpt'), B = await world(s, 'rcptb');
  const { A, R, owner, staff, grant, target, id } = W;
  const w1 = await A.worker('Receipt worker'); const e = await W.ev(w1);
  const key = randomUUID(), body = grant(staff.manager, w1), first = R.execute(owner, key, body);
  assert.equal(first.status, 201);
  assert.deepEqual(R.execute(owner, key, JSON.parse(JSON.stringify(body))), first, 'lost acknowledgement');
  assert.deepEqual(R.execute(owner, key.toUpperCase(), body), first, 'key case canonicalised');
  const shk = randomUUID(), shb = { action: 'shorten', grantId: first.body.grantId, expectedRevision: 1, expiresAt: iso(1800000) };
  const sh = R.execute(owner, shk, shb); assert.equal(sh.status, 200);
  R.execute(owner, randomUUID(), { action: 'revoke', grantId: first.body.grantId, expectedRevision: 2, reason: 'revoked_by_owner' });
  assert.deepEqual(R.execute(owner, key, body), first, 'original grant result after revocation');
  assert.deepEqual(R.execute(owner, shk, shb), sh, 'original shortening result after revocation');
  assert.equal(R.execute(owner, key, { ...body, category: 'business_identity' }).status, 409, 'conflicting payload');
  assert.equal(R.execute(owner, 'not-a-uuid', body).status, 400, 'malformed key');
  assert.equal(R.execute(id(staff.owner2), key, body).status, 409, 'another owner with the same key');
  const bw = await B.A.worker('B worker'); await B.ev(bw);
  assert.equal(B.R.execute(B.owner, key, B.grant(B.staff.manager, bw)).status, 201, 'the same key in another tenant is independent');
  // Separate namespaces: a grant key may be reused as a recusal key.
  const g2 = R.execute(owner, randomUUID(), grant(staff.admin, w1));
  assert.equal(R.recuse(id(staff.admin), key, { ...target(g2, e), reason: 'other_conflict' }).status, 201, 'recusal namespace is separate');
  // Audit.
  const rowsA = A.db.prepare("SELECT action,user_role,entity_type,metadata_json FROM audit_logs WHERE organisation_id=? AND module='c03' AND action LIKE 'c03.review%' ORDER BY rowid").all(A.o.org);
  assert.deepEqual([...new Set(rowsA.map((r) => r.action))].sort(), ['c03.review_grant_created', 'c03.review_grant_revised', 'c03.review_recused']);
  for (const r of rowsA) {
    const m = JSON.parse(r.metadata_json || '{}');
    if (r.action === 'c03.review_recused') { assert.deepEqual(Object.keys(m).sort(), ['evidence_revision', 'grant_revision']); assert.equal(r.user_role, 'admin'); }
    else { assert.ok(Object.keys(m).every((k) => k === 'revision'), r.metadata_json); assert.equal(r.user_role, 'owner'); }
  }
  assert.equal(verifyAuditChain(A.db, A.o.org).ok, true);
  // Injected failures (temporary triggers on this connection; the main schema is unchanged).
  const tryInject = (table, fn) => {
    const before = rows(A.db), n = audits(A.db);
    A.db.exec(`CREATE TEMP TRIGGER c80_inject BEFORE INSERT ON main.${table} BEGIN SELECT RAISE(ABORT,'c80 injected'); END`);
    try { assert.throws(fn, /c80 injected/, table); } finally { A.db.exec('DROP TRIGGER temp.c80_inject'); }
    assert.equal(rows(A.db), before, table + ': rows rolled back'); assert.equal(audits(A.db), n, table + ': audit rolled back');
  };
  tryInject('c03_review_grants', () => R.execute(owner, randomUUID(), grant(staff.manager2, w1)));
  tryInject('c03_review_grant_revisions', () => R.execute(owner, randomUUID(), grant(staff.manager2, w1)));
  tryInject('c03_review_commands', () => R.execute(owner, randomUUID(), grant(staff.manager2, w1)));
  const g3 = R.execute(owner, randomUUID(), grant(staff.manager2, w1)); assert.equal(g3.status, 201);
  tryInject('c03_review_grant_revisions', () => R.execute(owner, randomUUID(), { action: 'revoke', grantId: g3.body.grantId, expectedRevision: 1, reason: 'revoked_by_owner' }));
  tryInject('c03_review_recusals', () => R.recuse(id(staff.manager2), randomUUID(), { ...target(g3, e), reason: 'other_conflict' }));
  assert.equal(verifyAuditChain(A.db, A.o.org).ok, true, 'chain intact after rollbacks');
  // D1: on a disposable copy, a writer without the pragmas replaces a receipt; the schema does not authenticate writers.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'c80-d1-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const copy = path.join(dir, 'd1.sqlite'); A.db.pragma('wal_checkpoint(TRUNCATE)'); await A.db.backup(copy);
  const raw = new Database(copy);
  const rc = raw.prepare('SELECT * FROM c03_review_commands WHERE organisation_id=? AND command_key=?').get(A.o.org, key);
  raw.prepare('INSERT OR REPLACE INTO c03_review_commands VALUES (?,?,?,?,?,?,?)').run(rc.organisation_id, rc.command_key, rc.actor_id, 1, 'f'.repeat(64), rc.grant_id, rc.revision);
  assert.equal(raw.prepare('SELECT fingerprint FROM c03_review_commands WHERE organisation_id=? AND command_key=?').pluck().get(A.o.org, key), 'f'.repeat(64), 'D1: receipt replaced without pragmas');
  raw.close();
});

// ---------------------------------------------------------------- OS-process contention
const WORKER = `
import Database from 'better-sqlite3';
import { createC03ReviewService } from './src/c03-review.js';
const [file, org, actor, method, key, raw, start] = process.argv.slice(1);
const db = new Database(file, { timeout: 15000 }); db.pragma('foreign_keys=ON'); db.pragma('recursive_triggers=ON');
const svc = createC03ReviewService(db, () => true);
while (Date.now() < Number(start)) { /* common start */ }
let r; try { r = method === 'inspect' ? svc.inspect({ organisationId: org, actorId: actor }, JSON.parse(raw)) : svc[method]({ organisationId: org, actorId: actor }, key, JSON.parse(raw)); } catch (e) { r = { status: 500, body: { error: e.message } }; }
console.log(JSON.stringify({ status: r.status, body: r.body })); db.close();`;
function race(dbPath, org, jobs) {
  const start = Date.now() + 900;
  return Promise.all(jobs.map(([actor, method, key, body]) => new Promise((resolve, reject) => {
    const p = spawn(process.execPath, ['--input-type=module', '-e', WORKER, dbPath, org, actor, method, key, JSON.stringify(body), String(start)], { cwd: ROOT, stdio: ['ignore', 'pipe', 'inherit'] });
    let out = ''; p.stdout.on('data', (d) => { out += d; }); p.on('exit', (c) => { try { resolve(JSON.parse(out.trim())); } catch { reject(new Error('worker exit ' + c + ' ' + out)); } });
  })));
}

test('Contention in independent OS processes: overlapping grants, duplicate keys, concurrent shortening and revocation, concurrent recusal and inspection, and stale revisions resolve to exactly one durable outcome with an intact audit chain', { timeout: 600000 }, async (t) => {
  const s = await startServer(); t.after(() => s.stop());
  const W = await world(s, 'race');
  const { A, R, owner, staff, grant, target } = W;
  const w1 = await A.worker('Race worker'); const e = await W.ev(w1);
  const f = A.db.name, org = A.o.org, own = A.o.uid;
  const sorted = (xs) => xs.map((x) => x.status).sort();
  for (let round = 0; round < 3; round++) {
    const cat = ['licence', 'business_identity', 'professional_registration'][round];
    const r1 = await race(f, org, [[own, 'execute', randomUUID(), grant(staff.manager, w1, { category: cat })], [own, 'execute', randomUUID(), grant(staff.manager, w1, { category: cat, effectiveAt: iso(-5000) })]]);
    assert.deepEqual(sorted(r1), [201, 409], 'overlapping grants round ' + round + ' ' + JSON.stringify(r1));
  }
  const k = randomUUID(), b = grant(staff.admin, w1);
  const r2 = await race(f, org, [[own, 'execute', k, b], [own, 'execute', k, b], [own, 'execute', k, b]]);
  assert.deepEqual(sorted(r2), [201, 201, 201]); assert.equal(new Set(r2.map((x) => x.body.grantId)).size, 1, 'one identity for one key');
  const gid = r2[0].body.grantId;
  const r3 = await race(f, org, [[own, 'execute', randomUUID(), { action: 'shorten', grantId: gid, expectedRevision: 1, expiresAt: iso(1800000) }], [own, 'execute', randomUUID(), { action: 'revoke', grantId: gid, expectedRevision: 1, reason: 'revoked_by_owner' }]]);
  assert.deepEqual(sorted(r3), [200, 409], 'shorten versus revoke');
  assert.equal(A.db.prepare('SELECT COUNT(*) FROM c03_review_grant_revisions WHERE grant_id=?').pluck().get(gid), 2);
  const g = R.execute(owner, randomUUID(), grant(staff.manager2, w1)); assert.equal(g.status, 201);
  const tg = target(g, e);
  const r4 = await race(f, org, [[staff.manager2.uid, 'recuse', randomUUID(), { ...tg, reason: 'other_conflict' }], [staff.manager2.uid, 'recuse', randomUUID(), { ...tg, reason: 'representative_interest' }], [staff.manager2.uid, 'inspect', '', { ...tg, conflict: 'none_declared' }]]);
  const recs = r4.slice(0, 2).map((x) => x.status).sort();
  assert.deepEqual(recs, [201, 409], 'one recusal ' + JSON.stringify(r4));
  assert.ok([200, 404].includes(r4[2].status), 'inspection sees either the state before or after the recusal');
  assert.equal(R.inspect(W.id(staff.manager2), { ...tg, conflict: 'none_declared' }).status, 404, 'afterwards always refused');
  const ek = randomUUID();
  const r5 = await race(f, org, [[own, 'execute', ek, { action: 'shorten', grantId: g.body.grantId, expectedRevision: 1, expiresAt: iso(1700000) }], [own, 'execute', randomUUID(), { action: 'shorten', grantId: g.body.grantId, expectedRevision: 1, expiresAt: iso(1600000) }]]);
  assert.deepEqual(sorted(r5), [200, 409], 'stale revision');
  assert.equal(verifyAuditChain(A.db, org).ok, true);
});

// ---------------------------------------------------------------- privacy and visibility
test('Privacy and visibility: grants, revisions, recusals, inspections and their audit rows stay out of ordinary and audit exports, live and team activity, governance, automation aggregates, search and workforce, compliance and allocation responses, which are otherwise unchanged', { timeout: 300000 }, async (t) => {
  const s = await startServer(); t.after(() => s.stop());
  const W = await world(s, 'vis');
  const { A, R, owner, staff, grant, target, id } = W;
  const w = await A.worker('Vismark Reviewer Subject');
  const job = await A.call('POST', '/api/saas/work-orders', { title: 'Vismark site job', start_at: new Date(Date.now() + DAY).toISOString(), required_workers: 1, required_level: 1 });
  assert.equal(job.status, 201, job.text);
  const e = await W.ev(w);
  const probes = { workers: '/api/saas/workers', compliance: `/api/saas/workers/${w}/compliance`, eligible: `/api/saas/work-orders/${job.json.id}/eligible`, search: '/api/saas/search?q=Vismark', searchIssuer: '/api/saas/search?q=Quorvane' };
  const volatile = (x) => JSON.parse(JSON.stringify(x, (k, v) => (/_at$|^at$|generated|now|checked/.test(k) ? undefined : v)));
  const snapshot = async () => Object.fromEntries(await Promise.all(Object.entries(probes).map(async ([k, u]) => { const x = await A.call('GET', u); assert.equal(x.status, 200, k + ' ' + x.text); return [k, volatile(x.json)]; })));
  const before = await snapshot();
  const g = R.execute(owner, randomUUID(), grant(staff.manager, w)); assert.equal(g.status, 201);
  assert.equal(R.inspect(id(staff.manager), { ...target(g, e), conflict: 'none_declared' }).status, 200);
  const g2 = R.execute(owner, randomUUID(), grant(staff.admin, w));
  assert.equal(R.recuse(id(staff.admin), randomUUID(), { ...target(g2, e), reason: 'representative_interest' }).status, 201);
  R.execute(owner, randomUUID(), { action: 'shorten', grantId: g.body.grantId, expectedRevision: 1, expiresAt: iso(1800000) });
  assert.deepEqual(await snapshot(), before, 'workforce, compliance, allocation and search unchanged');
  const secret = new RegExp([g.body.grantId, g2.body.grantId, e.evidence_id, 'Quorvane', 'Q7', 'review_grant', 'recus', 'representative_interest', C03_TOKEN].join('|'), 'i');
  const checks = {
    exportJson: await A.call('GET', '/api/saas/data-export'),
    exportAudit: await A.call('GET', '/api/saas/data-export?table=audit_logs'),
    exportCsv: await A.call('GET', '/api/saas/data-export?format=csv&table=audit_logs'),
    live: await A.call('GET', '/api/saas/live-activity'),
    governance: await A.call('GET', '/api/saas/governance/overview'),
    teamOwner: await A.call('GET', `/api/saas/team-accounts/members/${A.o.uid}/activity`),
    teamReviewer: await A.call('GET', `/api/saas/team-accounts/members/${staff.admin.uid}/activity`),
  };
  for (const [k, x] of Object.entries(checks)) { assert.equal(x.status, 200, k + ' ' + x.status); assert.doesNotMatch(x.text, secret, k + ' excludes C03 review'); }
  assert.ok(!Object.keys(checks.exportJson.json.tables || {}).some((k) => /c03/.test(k)), 'no C03 table exported');
  const summary = ACTIONS.summarise_events.analyse({ db: A.db, org: A.o.org });
  assert.doesNotMatch(JSON.stringify(summary), new RegExp(C03_TOKEN + '|review_grant|recus', 'i'), 'automation aggregate');
  // Staff-facing routes for the reviewer show nothing about the grant.
  for (const u of ['/api/saas/live-activity', '/api/saas/workers', '/api/saas/search?q=Quorvane']) {
    const x = await A.call('GET', u, undefined, staff.manager);
    if (x.status === 200) assert.doesNotMatch(x.text, secret, 'reviewer view ' + u);
  }
});

// ---------------------------------------------------------------- schema v2, migration, startup, restore, retention
test('Schema v2, migration, startup, restore and retention: exact fresh install and v1-to-v2 migration preserving Slice A history, receipts and installation time; parent drift, unknown version, missing or altered triggers and indexes and injected failures leave nothing; old writers and the Slice A installer refuse v2; populated v1 and v2 and populated C02 refuse startup while empty v2 starts; SQLite backup and pinned Litestream restores keep every row, verify the chain and replay original results without writes; retention guards still apply', { timeout: 900000 }, async (t) => {
  const s = await startServer(); t.after(() => s.stop());
  const A = await tenant(s, 'c80-mig@c80.example.test');
  const plan = await A.activities('services: Repairs');
  const repairs = plan.configuration.activities[0].key;
  const cfg = await A.locate(repairs, [site('Perth depot', 'AU', 'WA')]);
  const mgr = member(s.dbPath, A.o.org, 'manager', 'c80-mig-mgr@c80.example.test');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'c80-mig-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const snap = async (n) => { A.db.pragma('wal_checkpoint(TRUNCATE)'); const f = path.join(dir, n + '.sqlite'); await A.db.backup(f); return f; };
  const objects = (d) => JSON.stringify(d.prepare("SELECT type,name,tbl_name,sql FROM sqlite_schema ORDER BY type,name").all());
  const base = await snap('base');
  const copy = (n, from = base) => { const f = path.join(dir, n + '.sqlite'); fs.copyFileSync(from, f); return [open(f), f]; };
  // Fresh install: exact objects.
  { const [d] = copy('fresh'); assert.equal(installC03ReviewSchema(d), 2); assert.equal(installC03ReviewSchema(d), 2, 'idempotent');
    const names = d.prepare("SELECT type||':'||name FROM sqlite_schema WHERE name GLOB 'c03_*' ORDER BY 1").pluck().all();
    assert.deepEqual(names.filter((x) => x.startsWith('table:')), ['table:c03_commands', 'table:c03_evidence', 'table:c03_evidence_revisions', 'table:c03_review_commands', 'table:c03_review_grant_revisions', 'table:c03_review_grants', 'table:c03_review_recusals', 'table:c03_schema', 'table:c03_subjects']);
    assert.equal(names.filter((x) => x.startsWith('trigger:')).length, 10 + 12, 'ten Slice A triggers plus twelve review triggers');
    assert.deepEqual(names.filter((x) => x.startsWith('index:') && !/autoindex/.test(x)), ['index:c03_audit_tenant', 'index:c03_worker_tenant']);
    assert.deepEqual(d.prepare('SELECT component,version FROM c03_schema').get(), { component: 'c03', version: 2 });
    assert.throws(() => installC03Schema(d), /refuses version 2/, 'the Slice A installer refuses v2');
    d.close(); }
  // Populated v1 through the running server, then migrate a copy.
  installC03Schema(A.db);
  const w1 = (await A.call('POST', '/api/saas/workers', { full_name: 'Migration worker', role_title: 'Tech', employment_type: 'contractor', work_status: 'australian_citizen' })).json.id;
  const K = randomUUID(), body = { action: 'create', subject: { kind: 'worker', workerId: w1 }, category: 'licence', configRevision: cfg.revision, activityKey: repairs, locationCode: 'Perth depot', metadata: SUBMITTED };
  const c1 = await A.call('POST', EV, body, A.o, { 'Idempotency-Key': K }); assert.equal(c1.status, 201, c1.text);
  const v1file = await snap('v1');
  await assert.rejects(startServer({ DATABASE_PATH: v1file }), /approved writer cutover/, 'populated v1 refuses startup');
  const [m, mfile] = copy('migrate', v1file);
  const sliceA = rows(m, A_TABLES), installedAt = m.prepare('SELECT installed_at FROM c03_schema').pluck().get(), auditBefore = audits(m);
  for (const stage of ['before-create', 'created', 'before-verify']) {
    const o = objects(m);
    assert.throws(() => installC03ReviewSchema(m, (x) => { if (x === stage) throw new Error('c80 injected ' + stage); }), /c80 injected/);
    assert.equal(objects(m), o, 'interrupted migration rolls back: ' + stage); assert.equal(verifyC03Schema(m), 1);
  }
  assert.equal(installC03ReviewSchema(m), 2);
  assert.equal(rows(m, A_TABLES.slice(1)), JSON.stringify(JSON.parse(sliceA).slice(1)), 'Slice A history and receipts preserved');
  assert.equal(m.prepare('SELECT installed_at FROM c03_schema').pluck().get(), installedAt, 'installation time preserved');
  assert.equal(audits(m), auditBefore, 'no backfill or audit'); assert.deepEqual(B_TABLES.map((x) => m.prepare(`SELECT COUNT(*) FROM ${x}`).pluck().get()), [0, 0, 0, 0]);
  const replay = createC03EvidenceService(m).execute({ organisationId: A.o.org, actorId: A.o.uid }, K, body, () => true);
  assert.deepEqual([replay.status, replay.body.evidence_id], [201, c1.json.evidence_id], 'Slice A receipt replays after migration');
  // Old writer refusal: the accepted Slice A executable treats v2 as drift.
  const oldTree = process.env.OPRUN_C03_SLICE_A_TREE || '/home/claude/cand42f';
  if (fs.existsSync(path.join(oldTree, 'src/c03-schema.js'))) {
    const old = await import(path.join(oldTree, 'src/c03-schema.js'));
    assert.throws(() => old.verifyC03Schema(m), /drift/, 'Slice A writer refuses v2');
    assert.throws(() => old.installC03Schema(m), /drift/);
  } else t.diagnostic('Slice A tree not available: old-writer refusal not executed');
  m.close();
  await assert.rejects(startServer({ DATABASE_PATH: mfile }), /approved writer cutover/, 'populated v2 (Slice A rows) refuses startup');
  // Drift, version and parent checks on v2.
  const v2 = path.join(dir, 'v2.sqlite'); { const [d, f] = copy('v2src'); installC03ReviewSchema(d); d.close(); fs.copyFileSync(f, v2); }
  const startsEmpty = await startServer({ DATABASE_PATH: v2 }); await startsEmpty.stop();
  for (const [label, mutate, re] of [
    ['missing trigger', 'DROP TRIGGER c03_review_recusals_no_delete', /drift/], ['altered trigger', "DROP TRIGGER c03_review_command_actor; CREATE TRIGGER c03_review_command_actor BEFORE INSERT ON c03_review_commands BEGIN SELECT 1; END", /drift/],
    ['extra index', 'CREATE INDEX c03_review_extra ON c03_review_grants(category)', /drift/], ['missing index', 'DROP INDEX c03_worker_tenant', /drift/],
    ['unknown version', 'PRAGMA ignore_check_constraints=ON; UPDATE c03_schema SET version=3; PRAGMA ignore_check_constraints=OFF', /marker/],
    ['v1 marker on v2 objects', 'PRAGMA ignore_check_constraints=ON; UPDATE c03_schema SET version=1; PRAGMA ignore_check_constraints=OFF', /marker/]]) {
    const [d] = copy('drift-' + label.replace(/\W/g, ''), v2); d.exec(mutate);
    assert.throws(() => verifyC03Schema(d), re, label); assert.throws(() => installC03ReviewSchema(d), re, label + ' (installer)'); d.close();
  }
  { const [d] = copy('parent', base); d.exec('ALTER TABLE workers RENAME COLUMN user_id TO login_user_id'); const o = objects(d);
    assert.throws(() => installC03ReviewSchema(d), /incompatible (review )?parent/); assert.equal(objects(d), o, 'parent drift leaves nothing'); d.close(); }
  // Populated v2 with review rows; restore; replay without writes; fencing.
  installC03ReviewSchema(A.db);
  const R = createC03ReviewService(A.db, () => true);
  const gk = randomUUID(), gb = { action: 'grant', reviewerId: mgr.uid, workerId: w1, category: 'licence', country: 'AU', subdivision: 'WA', effectiveAt: iso(-5000), expiresAt: iso(DAY) };
  const g = R.execute({ organisationId: A.o.org, actorId: A.o.uid }, gk, gb); assert.equal(g.status, 201);
  const rk = randomUUID(), rb = { grantId: g.body.grantId, grantRevision: 1, evidenceId: c1.json.evidence_id, evidenceRevision: 1, reason: 'other_conflict' };
  assert.equal(R.recuse({ organisationId: A.o.org, actorId: mgr.uid }, rk, rb).status, 201);
  const restores = [['SQLite backup API', await snap('restored-backup')]];
  const bin = process.env.LITESTREAM_BIN;
  if (bin && fs.existsSync(bin)) {
    assert.equal(crypto.createHash('sha256').update(fs.readFileSync(bin)).digest('hex'), 'bbd8b9baa5bd9ae35318bececace384247b71fed4269a3e3cb8a8ac3f6c957bb', 'pinned Litestream v0.3.13');
    const replica = path.join(dir, 'replica'), target = path.join(dir, 'restored-litestream.sqlite');
    const rep = spawn(bin, ['replicate', s.dbPath, 'file://' + replica], { stdio: 'ignore' });
    try {
      await new Promise((res) => setTimeout(res, 2500));
      let rr; for (let i = 0; i < 60; i++) { await new Promise((res) => setTimeout(res, 250)); rr = spawnSync(bin, ['restore', '-if-replica-exists', '-o', target, 'file://' + replica], { encoding: 'utf8' }); if (rr.status === 0 && fs.existsSync(target)) break; }
      assert.equal(rr.status, 0, rr.stderr);
    } finally { rep.kill('SIGTERM'); await new Promise((res) => rep.once('exit', res)); }
    restores.push(['pinned Litestream', target]);
  } else t.diagnostic('LITESTREAM_BIN not set: SQLite backup restore only');
  for (const [label, file] of restores) {
    const D = open(file);
    try {
      assert.equal(verifyC03Schema(D), 2, label);
      assert.equal(rows(D), rows(A.db), label + ': identical rows');
      assert.equal(verifyAuditChain(D, A.o.org).ok, true, label);
      const before = rows(D), n = audits(D), RS = createC03ReviewService(D, () => true);
      assert.deepEqual(RS.execute({ organisationId: A.o.org, actorId: A.o.uid }, gk, gb), g, label + ': grant replay');
      assert.deepEqual(RS.recuse({ organisationId: A.o.org, actorId: mgr.uid }, rk, rb), { status: 201, body: { recused: true } }, label + ': recusal replay');
      assert.equal(rows(D), before); assert.equal(audits(D), n, label + ': no writes');
      assert.throws(() => validateC03Startup(D), /approved writer cutover/, label);
    } finally { D.close(); }
    await assert.rejects(startServer({ DATABASE_PATH: file }), /approved writer cutover/, label + ': restored file is fenced');
  }
  // Retention guards: worker erasure and account deletion still refuse; grant and recusal rows survive member removal.
  const reqId = (await A.call('POST', '/api/saas/privacy/requests', { request_type: 'deletion', worker_id: w1, subject_name: 'Synthetic subject' })).json.id;
  const er = await A.call('POST', `/api/saas/privacy/requests/${reqId}/erase`, {});
  assert.deepEqual([er.status, er.json.error], [409, 'Evidence retention review is required before worker erasure.']);
  const del = await A.call('POST', '/api/saas/account/deletion/start', {});
  assert.equal(del.status, 409);
  const keep = rows(A.db, B_TABLES);
  assert.equal((await A.call('DELETE', `/api/saas/team-accounts/members/${mgr.uid}`)).status, 200);
  assert.equal(rows(A.db, B_TABLES), keep, 'grant and recusal history survive membership removal (users are referenced, not memberships)');
  assert.throws(() => A.db.prepare('DELETE FROM users WHERE id=?').run(mgr.uid), /FOREIGN KEY/, 'a referenced reviewer user cannot be deleted by an authorised writer');
});
