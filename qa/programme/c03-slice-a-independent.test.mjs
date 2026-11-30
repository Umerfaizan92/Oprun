// Claude independent PRG-05C-C03 Slice A acceptance (Checkpoint 078). Tests run on the exact candidate 42f2a75 (runtime
// of 8fa22fc). C01 configuration, workers, quotes and evidence are created through authenticated routes. A database fixture
// is used only where no route can produce the state, and each one says so: the C03 installer (deliberately never run at
// startup), worker archival and inactivity, membership and subscription changes, passage of time, injected failures and an
// unrestricted external writer. All data is synthetic and local. Environment: NODE_ENV and OPRUN_TEST_STRIPE_COMPAT unset.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto, { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import Database from 'better-sqlite3';
import { installC03Schema, validateC03Startup, verifyC03Schema, hasC03Subject } from '../../src/c03-schema.js';
import { createC03EvidenceService } from '../../src/c03-evidence.js';
import { verifyC02Schema, validateC02Startup, installC02Schema } from '../../src/c02-schema.js';
import { verifyAuditChain } from '../../src/db.js';
import { ACTIONS } from '../../src/automation/catalogue.js';
import { startServer } from '../../scripts/test-server.mjs';
import { seedOwner } from '../../scripts/visual/session.mjs';

const ROOT = new URL('../../', import.meta.url).pathname;
const EV = '/api/saas/c03/evidence';
const CFG = '/api/saas/workspace-configuration';
const open = (file) => { const d = new Database(file); d.pragma('foreign_keys = ON'); d.pragma('recursive_triggers = ON'); return d; };
const expected = (row) => ({ expected_revision: row.revision, expected_context: row.context });
const C03_TABLES = ['c03_subjects', 'c03_evidence', 'c03_evidence_revisions', 'c03_commands'];
const c03Rows = (db) => JSON.stringify(['c03_schema', ...C03_TABLES].map((t) => db.prepare(`SELECT * FROM ${t} ORDER BY rowid`).all()));
const NONE = { status: 'not_supplied', method: 'none' };
const DECLARED = { status: 'declared', method: 'owner_attestation', issuer: 'Synthetic Licensing Board', maskedReference: '****A2', issuedOn: '2024-02-29', effectiveOn: '2024-03-01', expiresOn: '2028-02-29', conditionCodes: ['supervision_reported', 'scope_limited'] };
const SUBMITTED = { ...DECLARED, status: 'submitted', sourceRef: 'subscriber_statement' };

function member(dbPath, org, role, email, status = 'active') {
  const d = new Database(dbPath), now = new Date().toISOString(), uid = randomUUID(), token = crypto.randomBytes(24).toString('hex');
  try {
    d.prepare('INSERT INTO users (id,email,full_name,password_hash,password_salt,created_at,updated_at) VALUES (?,?,?,?,?,?,?)').run(uid, email, role + ' member', 'x', 'x', now, now);
    try { d.prepare('UPDATE users SET email_verified=1,phone_verified=1 WHERE id=?').run(uid); } catch { /* older schema */ }
    d.prepare('INSERT INTO memberships (organisation_id,user_id,role,created_at,status) VALUES (?,?,?,?,?)').run(org, uid, role, now, status);
    d.prepare('INSERT INTO user_sessions (id,user_id,token_hash,expires_at,created_at,last_seen_at) VALUES (?,?,?,?,?,?)').run(randomUUID(), uid, crypto.createHash('sha256').update(token).digest('hex'), new Date(Date.now() + 3600000).toISOString(), now, now);
  } finally { d.close(); }
  return { uid, cookie: 'fp_session=' + token, org };
}

// A tenant with a C01 configuration approved through the interview, adaptive proposal and operating-context routes.
async function tenant(s, email, label = 'A') {
  const o = await seedOwner(s, { email, business: `Synthetic Evidence ${label} Pty Ltd` });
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
  const worker = async (name, employment_type = 'full_time') => {
    const r = await call('POST', '/api/saas/workers', { full_name: name, role_title: 'Technician', employment_type, work_status: 'australian_citizen' });
    assert.equal(r.status, 201, r.text);
    return r.json.id;
  };
  const post = (body, key = randomUUID(), actor = o, headers = {}) => call('POST', EV, body, actor, { 'Idempotency-Key': key, ...headers }).then((r) => Object.assign(r, { key }));
  const read = (id, revision, actor = o, headers = {}) => call('GET', EV + '/' + id + (revision === undefined ? '' : '?revision=' + revision), undefined, actor, headers);
  return { o, call, db, activities, locate, rollback, worker, post, read, label };
}
const site = (code, country = 'AU', region = 'WA', mode = 'premises', state = 'reported') => ({ code, mode, state, country, region });
const create = (configRevision, over = {}) => ({ action: 'create', subject: { kind: 'organisation' }, category: 'licence', configRevision, activityKey: null, locationCode: null, metadata: NONE, ...over });
const revise = (evidenceId, expectedRevision, metadata) => ({ action: 'revise', evidenceId, expectedRevision, metadata });

// ---------------------------------------------------------------- schema
test('Schema: the installer adds exactly five C03 tables, two tenant-qualified parent indexes and the sequence, audit and immutability triggers, with a separate version 1 marker and no registry, grant, attachment, provider or allocation object; C02 stays at version 7 and verifies unchanged; writer pragmas are required; direct UPDATE, DELETE, REPLACE and UPSERT and cross-tenant or cross-kind references are refused for authorised writers; an unrestricted writer without pragmas can rewrite receipts and identities (D1)', { timeout: 300000 }, async (t) => {
  const s = await startServer(); t.after(() => s.stop());
  const A = await tenant(s, 'c78-schema@c78.example.test');
  const B = await tenant(s, 'c78-schema-b@c78.example.test', 'B');
  const ra = await A.activities('services: Repairs'), rb = await B.activities('services: Repairs');
  // C02 at version 7 first, as accepted.
  const c02 = installC02Schema(A.db); assert.equal(c02, 7);
  const c02defs = A.db.prepare("SELECT name,sql FROM sqlite_schema WHERE name GLOB 'c02_*' ORDER BY name").all();
  // Writer pragmas are required.
  const loose = new Database(s.dbPath);
  assert.throws(() => installC03Schema(loose), /foreign_keys|recursive_triggers/);
  loose.close();
  assert.equal((await A.post(create(ra.revision))).status, 404, 'routes are unavailable before installation');
  assert.equal(installC03Schema(A.db), 1);
  assert.equal(installC03Schema(A.db), 1, 'idempotent');
  const objs = A.db.prepare("SELECT type,name,tbl_name FROM sqlite_schema WHERE name GLOB 'c03_*' ORDER BY type,name").all();
  assert.deepEqual(objs.filter((o) => o.type === 'table').map((o) => o.name), ['c03_commands', 'c03_evidence', 'c03_evidence_revisions', 'c03_schema', 'c03_subjects']);
  assert.deepEqual(objs.filter((o) => o.type === 'index').map((o) => o.name + '@' + o.tbl_name), ['c03_audit_tenant@audit_logs', 'c03_worker_tenant@workers']);
  assert.deepEqual(objs.filter((o) => o.type === 'trigger').map((o) => o.name).sort(), ['c03_commands_no_delete', 'c03_commands_no_update', 'c03_evidence_no_delete', 'c03_evidence_no_update',
    'c03_evidence_revision_audit', 'c03_evidence_revision_sequence', 'c03_evidence_revisions_no_delete', 'c03_evidence_revisions_no_update', 'c03_subjects_no_delete', 'c03_subjects_no_update']);
  const sql = fs.readFileSync(path.join(ROOT, 'src/c03-schema-v1.sql'), 'utf8');
  assert.doesNotMatch(sql, /requirement|grant|attachment|object_key|storage|provider|allocation|\boffer|\beligib|verified|reviewer/i, 'no deferred structure');
  assert.deepEqual(A.db.prepare('SELECT component,version FROM c03_schema').all(), [{ component: 'c03', version: 1 }]);
  assert.equal(verifyC02Schema(A.db), 7);
  assert.deepEqual(A.db.prepare("SELECT name,sql FROM sqlite_schema WHERE name GLOB 'c02_*' ORDER BY name").all(), c02defs, 'no C02 amendment');
  assert.equal(fs.readFileSync(path.join(ROOT, 'src/c02-invoice-withdrawal-v7.sql'), 'utf8').includes('c03'), false);
  // Populate through the route.
  const wa = await A.worker('Schema worker'), wb = await B.worker('Foreign schema worker');
  const e = await A.post(create(ra.revision, { subject: { kind: 'worker', workerId: wa }, metadata: DECLARED }));
  assert.equal(e.status, 201, e.text);
  const r2 = await A.post(revise(e.json.evidence_id, 1, SUBMITTED)); assert.equal(r2.status, 200, r2.text);
  const eb = await B.post(create(rb.revision)); assert.equal(eb.status, 201);
  const before = c03Rows(A.db);
  const refused = (label, sqlText, ...args) => assert.throws(() => A.db.prepare(sqlText).run(...args), /immutable|invalid evidence revision|missing evidence audit|constraint|FOREIGN KEY|CHECK/i, label);
  const ev = A.db.prepare('SELECT * FROM c03_evidence WHERE evidence_id=?').get(e.json.evidence_id);
  const rv = A.db.prepare('SELECT * FROM c03_evidence_revisions WHERE evidence_id=? AND revision=2').get(e.json.evidence_id);
  const sj = A.db.prepare('SELECT * FROM c03_subjects WHERE subject_id=?').get('worker:' + wa);
  const cm = A.db.prepare('SELECT * FROM c03_commands WHERE command_key=?').get(r2.key);
  const ins = (tbl, row, verb = 'INSERT OR REPLACE') => [`${verb} INTO ${tbl} (${Object.keys(row).join(',')}) VALUES (${Object.keys(row).map(() => '?').join(',')})`, ...Object.values(row)];
  for (const [label, ...args] of [
    ['update subject', "UPDATE c03_subjects SET worker_id=NULL"], ['delete subject', 'DELETE FROM c03_subjects'],
    ['update evidence', "UPDATE c03_evidence SET category='insurance'"], ['delete evidence', 'DELETE FROM c03_evidence'],
    ['update revision', "UPDATE c03_evidence_revisions SET issuer='Rewritten'"], ['delete revision', 'DELETE FROM c03_evidence_revisions'],
    ['update receipt', 'UPDATE c03_commands SET revision=1'], ['delete receipt', 'DELETE FROM c03_commands'],
    ['replace subject', ...ins('c03_subjects', sj)], ['replace evidence', ...ins('c03_evidence', { ...ev, category: 'insurance' })],
    ['replace revision', ...ins('c03_evidence_revisions', { ...rv, issuer: 'Rewritten' })], ['replace receipt', ...ins('c03_commands', { ...cm, revision: 1 })],
    ['upsert evidence', `INSERT INTO c03_evidence SELECT * FROM c03_evidence WHERE true ON CONFLICT DO UPDATE SET category='insurance'`],
    ['upsert revision', `INSERT INTO c03_evidence_revisions SELECT * FROM c03_evidence_revisions WHERE true ON CONFLICT DO UPDATE SET issuer='Rewritten'`],
    ['upsert receipt', `INSERT INTO c03_commands SELECT * FROM c03_commands WHERE true ON CONFLICT DO UPDATE SET revision=1`],
    ['upsert subject', `INSERT INTO c03_subjects SELECT * FROM c03_subjects WHERE true ON CONFLICT DO UPDATE SET worker_id=NULL`],
    ['revision gap', ...ins('c03_evidence_revisions', { ...rv, revision: 4, based_on: 3, audit_id: randomUUID() }, 'INSERT')],
    ['downgrade after submission', ...ins('c03_evidence_revisions', { ...rv, revision: 3, based_on: 2, status: 'declared', source_ref: null, audit_id: rv.audit_id }, 'INSERT')],
    ['revision without its own audit', ...ins('c03_evidence_revisions', { ...rv, revision: 3, based_on: 2, audit_id: rv.audit_id }, 'INSERT')],
    ['cross-tenant subject worker', ...ins('c03_subjects', { organisation_id: A.o.org, subject_id: 'worker:' + wb, kind: 'worker', worker_id: wb }, 'INSERT')],
    ['cross-kind alias: organisation key for a worker', ...ins('c03_subjects', { organisation_id: A.o.org, subject_id: A.o.org, kind: 'worker', worker_id: wa }, 'INSERT')],
    ['cross-kind alias: worker key as organisation', ...ins('c03_subjects', { organisation_id: A.o.org, subject_id: 'worker:' + wa, kind: 'organisation', worker_id: null }, 'INSERT')],
    ['organisation subject for another tenant', ...ins('c03_subjects', { organisation_id: A.o.org, subject_id: B.o.org, kind: 'organisation', worker_id: null }, 'INSERT')],
    ['evidence on a foreign subject', ...ins('c03_evidence', { ...ev, evidence_id: randomUUID(), subject_id: B.o.org }, 'INSERT')],
    ['evidence on a foreign configuration revision', ...ins('c03_evidence', { ...ev, evidence_id: randomUUID(), config_revision: 99 }, 'INSERT')],
    ['receipt for a foreign revision', ...ins('c03_commands', { ...cm, command_key: randomUUID(), evidence_id: eb.json.evidence_id, revision: 1 }, 'INSERT')],
  ]) refused(label, ...args);
  // A revision whose audit row belongs to another tenant.
  const foreignAudit = A.db.prepare("SELECT id FROM audit_logs WHERE organisation_id=? AND module='c03'").pluck().get(B.o.org);
  refused('foreign audit association', ...ins('c03_evidence_revisions', { ...rv, revision: 3, based_on: 2, audit_id: foreignAudit }, 'INSERT'));
  assert.equal(c03Rows(A.db), before, 'nothing changed');
  // The marker has no immutability trigger; changing it fails closed at verification (and so at startup).
  const marker = A.db.prepare('SELECT installed_at FROM c03_schema').pluck().get();
  A.db.prepare("UPDATE c03_schema SET installed_at='not a date'").run();
  assert.throws(() => verifyC03Schema(A.db), /incompatible marker/);
  A.db.prepare('UPDATE c03_schema SET installed_at=?').run(marker);
  assert.equal(verifyC03Schema(A.db), 1);
  // D1: without the writer pragmas an unrestricted client can silently replace a receipt and an evidence identity.
  A.db.pragma('wal_checkpoint(TRUNCATE)');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'c78-d1-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const f = path.join(dir, 'copy.sqlite'); await A.db.backup(f);
  const X = new Database(f); // no pragmas
  X.prepare(ins('c03_commands', { ...cm, revision: 1 })[0]).run(...ins('c03_commands', { ...cm, revision: 1 }).slice(1));
  assert.equal(X.prepare('SELECT revision FROM c03_commands WHERE command_key=?').pluck().get(r2.key), 1, 'receipt silently replaced (D1)');
  X.close();
  t.diagnostic('D1: without foreign_keys and recursive_triggers an external writer replaced a receipt; authorised writers are refused');
});

// ---------------------------------------------------------------- subject and scope
test('Subject and scope: organisation subjects are the tenant; worker subjects are the exact tenant-qualified worker (active employees and individual contractors; not archived, inactive or foreign); external businesses are refused; the exact current C01 revision, activity and location bind the scope; stale, unknown, foreign, removed, location-without-activity and conflicting inputs are refused; removed, reused and changed locations, changed jurisdiction and rollback never rewrite history; unresolved jurisdiction stays unresolved; a correction keeps the original scope and a reassessment needs a new identity', { timeout: 300000 }, async (t) => {
  const s = await startServer(); t.after(() => s.stop());
  const A = await tenant(s, 'c78-scope@c78.example.test');
  const B = await tenant(s, 'c78-scope-b@c78.example.test', 'B');
  const plan = await A.activities('services: Repairs\nproducts: Retail parts');
  const repairs = plan.configuration.activities.find((x) => x.label === 'Repairs').key;
  const retail = plan.configuration.activities.find((x) => x.label === 'Retail parts').key;
  const bplan = await B.activities('services: Foreign repairs\nservices: Foreign cleaning\nproducts: Foreign parts');
  const foreignKey = bplan.configuration.activities.map((x) => x.key).find((k) => !plan.configuration.activities.some((y) => y.key === k));
  assert.ok(foreignKey, 'an activity key that exists only in the other tenant');
  const r2 = await A.locate(repairs, [site('Main depot', 'AU', 'WA'), site('Mobile crew', 'AU', null, 'mobile'), site('Unknown site', null, null, 'unknown', 'unknown'), site('Disputed', null, null, 'premises', 'conflicting')]);
  installC03Schema(A.db); installC03Schema(B.db);
  const emp = await A.worker('Active employee'), con = await A.worker('Individual contractor', 'contractor');
  const arch = await A.worker('Archived worker'), inact = await A.worker('Inactive worker'), fw = await B.worker('Foreign worker');
  A.db.prepare("UPDATE workers SET status='archived' WHERE id=?").run(arch); // fixture: no archival route
  A.db.prepare("UPDATE workers SET status='inactive' WHERE id=?").run(inact);
  const ok = async (body, status = 201) => { const r = await A.post(body); assert.equal(r.status, status, JSON.stringify(body) + ' ' + r.text); return r.json; };
  const no = async (label, body, status, code) => { const before = c03Rows(A.db); const r = await A.post(body); assert.equal(r.status, status, label + ': ' + r.text); if (code) assert.equal(r.json.code, code, label); assert.equal(c03Rows(A.db), before, label); };
  const org = await ok(create(r2.revision));
  assert.deepEqual([org.kind, org.worker_id, org.config_revision, org.jurisdiction_status, org.country_code], ['organisation', null, r2.revision, 'unresolved', null]);
  assert.equal(A.db.prepare('SELECT subject_id FROM c03_evidence WHERE evidence_id=?').pluck().get(org.evidence_id), A.o.org, 'the subject is the tenant itself');
  const depot = await ok(create(r2.revision, { subject: { kind: 'worker', workerId: emp }, activityKey: repairs, locationCode: 'Main depot' }));
  assert.deepEqual([depot.kind, depot.worker_id, depot.activity_key, depot.location_key, depot.jurisdiction_status, depot.country_code, depot.subdivision_code], ['worker', emp, repairs, 'Main depot', 'declared', 'AU', 'WA']);
  const mobile = await ok(create(r2.revision, { subject: { kind: 'worker', workerId: con }, activityKey: repairs, locationCode: 'Mobile crew' }));
  assert.deepEqual([mobile.jurisdiction_status, mobile.country_code, mobile.subdivision_code], ['declared', 'AU', null]);
  const unk = await ok(create(r2.revision, { activityKey: repairs, locationCode: 'Unknown site' }));
  assert.deepEqual([unk.jurisdiction_status, unk.country_code], ['unresolved', null], 'unknown location stays unresolved');
  const act = await ok(create(r2.revision, { activityKey: retail }));
  assert.equal(act.jurisdiction_status, 'unresolved', 'no registered-address default');
  await no('archived worker', create(r2.revision, { subject: { kind: 'worker', workerId: arch } }), 404, 'C03_UNAVAILABLE');
  await no('inactive worker', create(r2.revision, { subject: { kind: 'worker', workerId: inact } }), 404, 'C03_UNAVAILABLE');
  await no('foreign worker', create(r2.revision, { subject: { kind: 'worker', workerId: fw } }), 404, 'C03_UNAVAILABLE');
  await no('unknown worker', create(r2.revision, { subject: { kind: 'worker', workerId: randomUUID() } }), 404);
  await no('external contractor business', create(r2.revision, { subject: { kind: 'business', abn: '51824753556' } }), 400);
  await no('organisation subject naming another tenant', create(r2.revision, { subject: { kind: 'organisation', organisationId: B.o.org } }), 400);
  await no('stale revision', create(r2.revision - 1), 409, 'C03_REVISION_CONFLICT');
  await no('future revision', create(r2.revision + 1), 409);
  await no('unknown activity', create(r2.revision, { activityKey: 'not-an-activity' }), 409);
  await no('foreign activity', create(r2.revision, { activityKey: foreignKey }), 409);
  await no('unknown location', create(r2.revision, { activityKey: repairs, locationCode: 'Head office' }), 409);
  await no('location of another activity', create(r2.revision, { activityKey: retail, locationCode: 'Main depot' }), 409);
  await no('location without activity', create(r2.revision, { locationCode: 'Main depot' }), 409);
  await no('conflicting location', create(r2.revision, { activityKey: repairs, locationCode: 'Disputed' }), 409);
  // Changed jurisdiction and a reused location code under a new revision; a removed location.
  const r3 = await A.locate(repairs, [site('Main depot', 'NZ', null)]);
  await no('removed location', create(r3.revision, { activityKey: repairs, locationCode: 'Mobile crew' }), 409);
  await no('old revision after change', create(r2.revision, { activityKey: repairs, locationCode: 'Main depot' }), 409);
  const reused = await ok(create(r3.revision, { subject: { kind: 'worker', workerId: emp }, activityKey: repairs, locationCode: 'Main depot' }));
  assert.deepEqual([reused.country_code, reused.subdivision_code, reused.config_revision], ['NZ', null, r3.revision], 'reassessed scope is a new identity');
  assert.notEqual(reused.evidence_id, depot.evidence_id);
  // Removed activity.
  const r4 = await A.activities('products: Retail parts');
  if (!r4.configuration.activities.some((x) => x.key === repairs)) await no('removed activity', create(r4.revision, { activityKey: repairs }), 409);
  else t.diagnostic('the interview kept the earlier activity key: ' + JSON.stringify(r4.configuration.activities.map((x) => x.label)));
  // Rollback to revision 2 creates a new revision; earlier evidence keeps its scope.
  const r5 = await A.rollback(r2.revision);
  assert.ok(r5.revision > r4.revision);
  await no('rolled-back revision number', create(r2.revision, { activityKey: repairs, locationCode: 'Main depot' }), 409);
  const again = await ok(create(r5.revision, { subject: { kind: 'worker', workerId: emp }, activityKey: repairs, locationCode: 'Main depot' }));
  assert.deepEqual([again.country_code, again.subdivision_code], ['AU', 'WA']);
  // Corrections keep the original scope, whatever the current configuration.
  const corr = await A.post(revise(depot.evidence_id, 1, DECLARED));
  assert.equal(corr.status, 200, corr.text);
  for (const k of ['config_revision', 'activity_key', 'location_key', 'jurisdiction_status', 'country_code', 'subdivision_code', 'kind', 'worker_id']) assert.equal(corr.json[k], depot[k], k);
  assert.deepEqual((await A.read(depot.evidence_id, 1)).json.country_code, 'AU', 'historical revision read keeps scope');
  // Correction of an archived worker's existing identity is allowed (no new identity).
  A.db.prepare("UPDATE workers SET status='archived' WHERE id=?").run(con);
  const arcCorr = await A.post(revise(mobile.evidence_id, 1, DECLARED));
  assert.equal(arcCorr.status, 200, 'historical identity correction after archival');
  await no('new identity for the now archived worker', create(r5.revision, { subject: { kind: 'worker', workerId: con } }), 404);
  // Scope fields cannot be changed through a revision.
  await no('scope in a revision', { ...revise(depot.evidence_id, 2, DECLARED), activityKey: retail }, 400);
  assert.equal(A.db.prepare('SELECT COUNT(DISTINCT subject_id) FROM c03_evidence WHERE subject_id=?').pluck().get('worker:' + emp), 1, 'one subject per worker');
});

// ---------------------------------------------------------------- lifecycle and verification boundary
test('Lifecycle: initial not_supplied, declared and submitted only; not_supplied carries no metadata; declared can be corrected or submitted; submitted can only be corrected as submitted; no downgrade to not_supplied or declared; verification statuses, review methods and verification-like fields are refused; a declaration, attestation or submission never establishes verification and implies no upload', { timeout: 300000 }, async (t) => {
  const s = await startServer(); t.after(() => s.stop());
  const A = await tenant(s, 'c78-life@c78.example.test');
  const r = await A.activities('services: Repairs');
  installC03Schema(A.db);
  const make = async (metadata, status = 201) => { const x = await A.post(create(r.revision, { metadata })); assert.equal(x.status, status, JSON.stringify(metadata) + ' ' + x.text); return x.json; };
  const ns = await make(NONE), dc = await make(DECLARED), sb = await make(SUBMITTED);
  assert.deepEqual([ns.status, ns.method, dc.status, dc.method, sb.status, sb.source_ref], ['not_supplied', 'none', 'declared', 'owner_attestation', 'submitted', 'subscriber_statement']);
  assert.deepEqual(dc.condition_codes, ['scope_limited', 'supervision_reported'], 'conditions are sorted and deduplicated');
  for (const [label, m] of [['not_supplied with issuer', { ...NONE, issuer: 'Synthetic Board' }], ['not_supplied with reference', { ...NONE, maskedReference: '****A1' }],
    ['not_supplied with dates', { ...NONE, expiresOn: '2030-01-01' }], ['not_supplied with conditions', { ...NONE, conditionCodes: ['scope_limited'] }],
    ['not_supplied with a source', { ...NONE, sourceRef: 'subscriber_statement' }], ['not_supplied with a method', { ...NONE, method: 'owner_declaration' }],
    ['declared without a method', { ...DECLARED, method: 'none' }], ['submitted without a source', { ...DECLARED, status: 'submitted' }],
    ['worker statement for an organisation', { ...SUBMITTED, sourceRef: 'worker_statement_reported' }]]) await make(m, 400).catch((e) => { throw new Error(label + ': ' + e.message); });
  const rv = async (id, exp, m, status, label) => { const x = await A.post(revise(id, exp, m)); assert.equal(x.status, status, label + ': ' + x.text); return x.json; };
  const a = await rv(ns.evidence_id, 1, { ...DECLARED, method: 'owner_declaration' }, 200, 'not_supplied to declared');
  assert.deepEqual([a.revision, a.status, a.method, a.reason_code], [2, 'declared', 'owner_declaration', 'metadata_corrected']);
  const b = await rv(ns.evidence_id, 2, { ...DECLARED, issuer: 'Corrected Board' }, 200, 'declared correction');
  assert.deepEqual([b.revision, b.issuer, b.reason_code], [3, 'Corrected Board', 'metadata_corrected']);
  const c = await rv(ns.evidence_id, 3, SUBMITTED, 200, 'declared to submitted');
  assert.deepEqual([c.revision, c.status, c.reason_code], [4, 'submitted', 'metadata_submitted']);
  const d = await rv(ns.evidence_id, 4, { ...SUBMITTED, issuer: 'Submitted Correction Board' }, 200, 'submitted correction');
  assert.deepEqual([d.revision, d.status, d.reason_code], [5, 'submitted', 'metadata_corrected']);
  await rv(ns.evidence_id, 5, DECLARED, 409, 'submitted to declared');
  await rv(ns.evidence_id, 5, NONE, 409, 'submitted to not_supplied');
  await rv(dc.evidence_id, 1, NONE, 409, 'declared to not_supplied');
  await rv(ns.evidence_id, 4, SUBMITTED, 409, 'stale expected revision');
  await rv(ns.evidence_id, 6, SUBMITTED, 409, 'future expected revision');
  const before = c03Rows(A.db);
  for (const [label, m] of [['verified', { ...DECLARED, status: 'verified' }], ['revoked', { ...DECLARED, status: 'revoked' }], ['superseded', { ...DECLARED, status: 'superseded' }],
    ['not_applicable', { ...DECLARED, status: 'not_applicable' }], ['manual_official', { ...DECLARED, method: 'manual_official' }], ['manual_insurer', { ...DECLARED, method: 'manual_insurer' }],
    ['provider', { ...DECLARED, method: 'provider' }], ['verified flag', { ...DECLARED, verified: true }], ['reviewer', { ...DECLARED, reviewerId: randomUUID() }],
    ['verified at', { ...DECLARED, verifiedAt: '2026-01-01' }], ['attachment', { ...SUBMITTED, attachment: 'licence.pdf' }], ['document id', { ...SUBMITTED, documentId: randomUUID() }],
    ['object key', { ...SUBMITTED, objectKey: 'tenant/abc/licence.pdf' }], ['source as URL', { ...SUBMITTED, sourceRef: 'https://registry.example.test/check' }]]) {
    for (const body of [create(r.revision, { metadata: m }), revise(dc.evidence_id, 1, m)]) {
      const x = await A.post(body);
      assert.equal(x.status, 400, label + ': ' + x.text);
    }
  }
  for (const extra of [{ status: 'verified' }, { reasonCode: 'verified' }, { verifiedBy: A.o.uid }]) assert.equal((await A.post({ ...revise(dc.evidence_id, 1, DECLARED), ...extra })).status, 400);
  assert.equal(c03Rows(A.db), before, 'no write');
  // The stored and returned shape has no verification or document field, and the statuses are only the three.
  const view = (await A.read(ns.evidence_id)).json;
  assert.deepEqual(Object.keys(view).filter((k) => /verif|review|document|file|attach|upload|url|object/i.test(k)), []);
  assert.deepEqual(A.db.prepare('SELECT DISTINCT status FROM c03_evidence_revisions ORDER BY status').pluck().all(), ['declared', 'not_supplied', 'submitted']);
  assert.deepEqual(A.db.prepare('SELECT DISTINCT method FROM c03_evidence_revisions ORDER BY method').pluck().all(), ['none', 'owner_attestation', 'owner_declaration']);
  assert.throws(() => A.db.prepare("UPDATE c03_evidence_revisions SET status='verified'").run(), /immutable/);
});

// ---------------------------------------------------------------- owner authority and privacy
test('Authority and privacy: only an active owner with a current session in an unlocked tenant can read or write; administrators, managers, staff, workers, contractors, the platform operator, suspended, invited and revoked members, expired sessions, locked tenants, foreign owners and manipulated tenant selection are refused with no private data and no existence disclosure; historical revision reads need current authority; responses are no-store; no worker-facing route exists', { timeout: 300000 }, async (t) => {
  const s = await startServer(); t.after(() => s.stop());
  const A = await tenant(s, 'c78-auth@c78.example.test');
  const B = await tenant(s, 'c78-auth-b@c78.example.test', 'B');
  const r = await A.activities('services: Repairs'); const rb = await B.activities('services: Repairs');
  installC03Schema(A.db);
  const e = await A.post(create(r.revision, { metadata: { ...DECLARED, issuer: 'Qorvex Licensing Office' } }));
  assert.equal(e.status, 201);
  const id = e.json.evidence_id;
  assert.equal((await A.post(revise(id, 1, { ...DECLARED, issuer: 'Qorvex Licensing Office' }))).status, 200);
  const raw = await fetch(s.base + EV + '/' + id, { headers: { cookie: A.o.cookie } });
  assert.deepEqual([raw.status, raw.headers.get('cache-control')], [200, 'no-store']); await raw.arrayBuffer();
  const rawPost = await fetch(s.base + EV, { method: 'POST', headers: { cookie: A.o.cookie, origin: s.base, 'content-type': 'application/json', 'Idempotency-Key': randomUUID() }, body: JSON.stringify(revise(id, 2, DECLARED)) });
  assert.equal(rawPost.headers.get('cache-control'), 'no-store'); await rawPost.arrayBuffer();
  const rawNo = await fetch(s.base + EV + '/' + randomUUID(), { headers: { cookie: A.o.cookie } });
  assert.deepEqual([rawNo.status, rawNo.headers.get('cache-control')], [404, 'no-store']); await rawNo.arrayBuffer();
  const leak = (x) => /Qorvex|evidence_id|issuer|masked_reference/.test(x.text);
  const both = async (label, actor, headers = {}) => {
    const before = c03Rows(A.db);
    const reads = [await A.read(id, undefined, actor, headers), await A.read(id, 1, actor, headers)];
    const writes = [await A.post(revise(id, 3, DECLARED), randomUUID(), actor, headers), await A.post(create(r.revision), randomUUID(), actor, headers)];
    for (const x of [...reads, ...writes]) { assert.ok(x.status >= 400, `${label}: ${x.status} ${x.text}`); assert.ok(!leak(x), label + ': no private data'); }
    assert.equal(c03Rows(A.db), before, label + ': no write');
    return reads[0];
  };
  for (const role of ['admin', 'manager', 'staff', 'worker', 'contractor', 'super_admin']) await both(role, member(s.dbPath, A.o.org, role, `c78-${role}@c78.example.test`));
  for (const st of ['invited', 'suspended', 'revoked']) await both('owner ' + st, member(s.dbPath, A.o.org, 'owner', `c78-owner-${st}@c78.example.test`, st));
  // The platform operator signs in separately; the operator session is not a SaaS session.
  const op = await fetch(s.base + '/api/operator/login', { method: 'POST', headers: { origin: s.base, 'content-type': 'application/json' }, body: JSON.stringify({ key: s.adminKey }) });
  const opCookie = (op.headers.get('set-cookie') || '').split(';')[0];
  t.diagnostic('operator login ' + op.status + (opCookie ? ' with a session cookie' : ' without a cookie'));
  await op.arrayBuffer();
  for (const x of [await s.call('GET', EV + '/' + id, { cookie: opCookie }), await s.call('POST', EV, { cookie: opCookie, body: revise(id, 2, DECLARED), headers: { 'Idempotency-Key': randomUUID() } }),
    await s.call('GET', EV + '/' + id, { headers: { 'x-admin-key': s.adminKey } })]) {
    assert.ok([401, 403].includes(x.status), 'operator refused: ' + x.status); assert.ok(!leak(x));
  }
  // Foreign owner: same response for an existing and an unknown identifier.
  const fr = await A.read(id, undefined, B.o), fu = await A.read(randomUUID(), undefined, B.o);
  assert.deepEqual([fr.status, fr.json], [fu.status, fu.json], 'no existence disclosure');
  assert.equal((await A.post(revise(id, 2, DECLARED), randomUUID(), B.o)).json.code, 'C03_UNAVAILABLE');
  // Manipulated tenant selector: a session for B cannot select A; a user who is owner in B and admin in A selects A as admin.
  const sel = await A.read(id, undefined, B.o, { 'X-Organisation-Id': A.o.org });
  assert.equal(sel.status, 403); assert.ok(!leak(sel));
  A.db.prepare("INSERT INTO memberships (organisation_id,user_id,role,created_at,status) VALUES (?,?,'admin',?,'active')").run(A.o.org, B.o.uid, new Date().toISOString());
  const asAdmin = await A.read(id, undefined, B.o, { 'X-Organisation-Id': A.o.org });
  assert.equal(asAdmin.status, 403); assert.ok(!leak(asAdmin));
  A.db.prepare("UPDATE memberships SET role='owner' WHERE organisation_id=? AND user_id=?").run(A.o.org, B.o.uid); // fixture: B's user becomes an owner of A
  assert.equal((await A.read(id, undefined, B.o, { 'X-Organisation-Id': A.o.org })).status, 200, 'a real second owner selecting A is allowed');
  assert.equal((await A.read(id, undefined, B.o)).status, 404, 'without selection the session stays on B');
  A.db.prepare('DELETE FROM memberships WHERE organisation_id=? AND user_id=?').run(A.o.org, B.o.uid);
  // Suspended owner, expired session and locked tenant for the original owner, including historical reads.
  const toggles = [
    ['suspended owner', () => A.db.prepare("UPDATE memberships SET status='suspended' WHERE organisation_id=? AND user_id=?").run(A.o.org, A.o.uid), () => A.db.prepare("UPDATE memberships SET status='active' WHERE organisation_id=? AND user_id=?").run(A.o.org, A.o.uid)],
    ['expired session', () => A.db.prepare("UPDATE user_sessions SET expires_at='2000-01-01T00:00:00.000Z' WHERE user_id=?").run(A.o.uid), () => A.db.prepare('UPDATE user_sessions SET expires_at=? WHERE user_id=?').run(new Date(Date.now() + 3600000).toISOString(), A.o.uid)],
    ['locked tenant', () => A.db.prepare("UPDATE organisation_subscriptions SET status='expired',trial_ends_at='2000-01-01' WHERE organisation_id=?").run(A.o.org), () => A.db.prepare("UPDATE organisation_subscriptions SET status='trialing',trial_ends_at=? WHERE organisation_id=?").run(new Date(Date.now() + 5 * 86400000).toISOString(), A.o.org)],
  ];
  for (const [label, off, on] of toggles) { off(); try { await both(label, A.o); } finally { on(); } }
  assert.equal((await A.read(id, 1)).status, 200, 'restored authority reads history again');
  // No worker-facing or other C03 route.
  const src = fs.readFileSync(path.join(ROOT, 'src/c03-evidence.js'), 'utf8');
  assert.deepEqual([...src.matchAll(/app\.(get|post|put|patch|delete)\(\s*'([^']+)',\s*\.\.\.(\w+)/g)].map((m) => [m[1], m[2], m[3]]), [['post', '/api/saas/c03/evidence', 'owner'], ['get', '/api/saas/c03/evidence/:id', 'owner']]);
  assert.match(src, /const owner=\[requireSaasUser,requireSaasRole\('owner'\)\];/);
  void rb;
});

// ---------------------------------------------------------------- private field validation
test('Private field validation: the strict schema refuses full or unmasked identifiers, licence, passport and visa numbers, invalid masked suffixes, credentials, URLs and signed URLs, paths and object keys, notes, unexpected properties, unknown condition and reason codes, invalid calendar dates and contradictory ranges, without echoing values in responses or logs; Unicode issuer names and masked references survive canonically; letters-only identifiers and personal names in the issuer field are a heuristic limit', { timeout: 300000 }, async (t) => {
  const s = await startServer(); t.after(() => s.stop());
  const A = await tenant(s, 'c78-priv@c78.example.test');
  const r = await A.activities('services: Repairs');
  installC03Schema(A.db);
  const bad = [
    ['maskedReference', '123456789'], ['maskedReference', 'NSW1234567'], ['maskedReference', '****12345'], ['maskedReference', '****a2'], ['maskedReference', '**A2'],
    ['maskedReference', 'XXXX1234'], ['maskedReference', '****A'], ['maskedReference', 'PA1234567'],
    ['issuer', 'Licence 12345678'], ['issuer', 'Passport N1234567'], ['issuer', 'Visa subclass 482'], ['issuer', 'VEVO ref 2468013579'],
    ['issuer', 'https://registry.example.test/check?id=9'], ['issuer', 'https://bucket.example.test/x?X-Amz-Signature=abcdef'], ['issuer', 'registry.example.com'], ['issuer', 'licence.pdf'],
    ['issuer', 'C:/private/licence'], ['issuer', '/var/data/uploads/licence'], ['issuer', 'tenant/abc/objects/key'], ['issuer', 'ghp_' + 'A1b2C3d4E5f6G7h8I9j0K1l2'],
    ['issuer', 'password is hunter2xyz'], ['issuer', 'Board, see notes'], ['issuer', 'X'], ['issuer', 'a'.repeat(151)], ['issuer', '12 Board'],
    ['issuedOn', '2025-02-29'], ['issuedOn', '2024-13-01'], ['issuedOn', '2024-1-1'], ['issuedOn', '0999-01-01'], ['issuedOn', '2024-02-30T00:00:00Z'], ['expiresOn', '31/12/2030'],
    ['conditionCodes', ['permit:123456']], ['conditionCodes', ['verified']], ['conditionCodes', 'scope_limited'], ['sourceRef', 'registry_record'],
    ['notes', 'private note'], ['licenceNumber', 'ABC123456'], ['reasonCode', 'initial'], ['dateOfBirth', '1990-01-01'],
  ];
  const before = c03Rows(A.db);
  for (const [field, value] of bad) {
    const x = await A.post(create(r.revision, { metadata: { ...DECLARED, [field]: value } }));
    assert.equal(x.status, 400, `${field}=${JSON.stringify(value)}: ${x.text}`);
    assert.deepEqual(x.json.code, 'C03_INVALID_METADATA');
    const shown = typeof value === 'string' ? value : JSON.stringify(value);
    if (shown.length > 3) assert.ok(!x.text.includes(shown), 'value not echoed: ' + shown);
  }
  for (const [label, m] of [['expiry before effective', { ...DECLARED, effectiveOn: '2025-01-02', expiresOn: '2025-01-01' }], ['expiry before issue', { ...DECLARED, issuedOn: '2025-01-02', effectiveOn: null, expiresOn: '2025-01-01' }],
    ['effective before issue', { ...DECLARED, issuedOn: '2025-01-02', effectiveOn: '2025-01-01' }]]) assert.equal((await A.post(create(r.revision, { metadata: m }))).status, 400, label);
  assert.equal((await A.post({ ...create(r.revision), extra: 1 })).status, 400, 'unexpected top-level property');
  assert.equal((await A.post({ ...create(r.revision), subject: { kind: 'organisation', id: A.o.org } })).status, 400, 'unexpected subject property');
  assert.equal((await A.post(create(r.revision), 'not-a-uuid')).status, 400, 'malformed key');
  assert.equal(c03Rows(A.db), before, 'nothing stored');
  const log = s.log();
  for (const [, value] of bad) if (typeof value === 'string' && value.length > 6) assert.ok(!log.includes(value), 'not logged: ' + value);
  // Permitted values survive canonical processing.
  for (const issuer of ['Ordre des Ingénieurs du Québec', 'هيئة الترخيص المهني', 'लाइसेंस प्राधिकरण', "O'Brien Licensing - Western Region", 'Ålands Tillståndsmyndighet']) {
    const x = await A.post(create(r.revision, { metadata: { ...DECLARED, issuer: '  ' + issuer + '  ', maskedReference: '****Z9X1' } }));
    assert.equal(x.status, 201, issuer + ': ' + x.text);
    assert.deepEqual([x.json.issuer, x.json.masked_reference], [issuer, '****Z9X1']);
  }
  const typographic = await A.post(create(r.revision, { metadata: { ...DECLARED, issuer: 'Conseil de l’Ordre' } }));
  t.diagnostic('typographic apostrophe issuer: ' + typographic.status);
  const nfd = 'Que\u0301bec Licensing', nfc = 'Qu\u00e9bec Licensing';
  const a1 = await A.post(create(r.revision, { metadata: { ...DECLARED, issuer: nfd } })), a2 = await A.post(create(r.revision, { metadata: { ...DECLARED, issuer: nfc } }));
  t.diagnostic('Unicode normalisation: decomposed stored as ' + JSON.stringify(a1.json?.issuer) + ', composed as ' + JSON.stringify(a2.json?.issuer) + ', equal=' + (a1.json?.issuer === a2.json?.issuer));
  // Heuristic limit: a letters-only identifier or a personal name passes the issuer field.
  for (const disguised of ['ABCDEFGHJK', 'Jane Example Citizen']) assert.equal((await A.post(create(r.revision, { metadata: { ...DECLARED, issuer: disguised } }))).status, 201, 'accepted (heuristic limit): ' + disguised);
});

// ---------------------------------------------------------------- receipts, replay and contention
const WORKER = `
import Database from 'better-sqlite3';
import { createC03EvidenceService } from './src/c03-evidence.js';
const [file, org, actor, key, raw, start] = process.argv.slice(1);
const db = new Database(file, { timeout: 10000 }); db.pragma('foreign_keys=ON'); db.pragma('recursive_triggers=ON');
const svc = createC03EvidenceService(db);
while (Date.now() < Number(start)) { /* common start */ }
let r; try { r = svc.execute({ organisationId: org, actorId: actor }, key, JSON.parse(raw), () => true); } catch (e) { r = { status: 500, body: { error: e.message } }; }
console.log(JSON.stringify({ status: r.status, body: r.body })); db.close();`;
function race(dbPath, org, actor, jobs) {
  const start = Date.now() + 700;
  return Promise.all(jobs.map(([key, body, delay = 0]) => new Promise((resolve, reject) => {
    const p = spawn(process.execPath, ['--input-type=module', '-e', WORKER, dbPath, org, actor, key, JSON.stringify(body), String(start + delay)], { cwd: ROOT, stdio: ['ignore', 'pipe', 'inherit'] });
    let out = ''; p.stdout.on('data', (d) => { out += d; }); p.on('exit', (c) => { try { resolve(JSON.parse(out.trim())); } catch { reject(new Error('worker exit ' + c + ' ' + out)); } });
  })));
}
const strip = ({ ok, data, ...rest }) => rest;

test('Receipts and replay: fingerprint v1 binds action, tenant, actor, subject, evidence identity, expected revision and the canonical payload; duplicates replay the original result (not the latest state) after later revisions, configuration changes and worker archival; conflicting payloads, another actor and malformed keys are refused; the same key in another tenant is independent; authority is revalidated before receipt lookup; a lost acknowledgement replays; subject, evidence, revision, audit and receipt commit together; independent processes let exactly one adjacent revision win', { timeout: 600000 }, async (t) => {
  const s = await startServer(); t.after(() => s.stop());
  const A = await tenant(s, 'c78-rcpt@c78.example.test');
  const B = await tenant(s, 'c78-rcpt-b@c78.example.test', 'B');
  const r = await A.activities('services: Repairs'); const rb = await B.activities('services: Repairs');
  installC03Schema(A.db);
  const owner2 = member(s.dbPath, A.o.org, 'owner', 'c78-rcpt-owner2@c78.example.test');
  const w = await A.worker('Receipt worker');
  const K1 = randomUUID(), body1 = create(r.revision, { subject: { kind: 'worker', workerId: w }, metadata: DECLARED });
  const c1 = await A.post(body1, K1); assert.equal(c1.status, 201, c1.text);
  const id = c1.json.evidence_id;
  const K2 = randomUUID(), body2 = revise(id, 1, SUBMITTED);
  const c2 = await A.post(body2, K2); assert.equal(c2.status, 200);
  const counts = () => C03_TABLES.map((tb) => A.db.prepare(`SELECT COUNT(*) FROM ${tb}`).pluck().get()).concat(A.db.prepare("SELECT COUNT(*) FROM audit_logs WHERE module='c03'").pluck().get());
  assert.deepEqual(counts(), [1, 1, 2, 2, 2], 'one subject, one identity, two revisions, two receipts, two audit rows');
  const n0 = counts();
  // Canonical payload: reordered keys and reordered, duplicated conditions replay the same receipt.
  const reordered = { metadata: { ...SUBMITTED, conditionCodes: ['scope_limited', 'supervision_reported', 'scope_limited'] }, expectedRevision: 1, evidenceId: id.toUpperCase(), action: 'revise' };
  assert.deepEqual(strip((await A.post(reordered, K2)).json), strip(c2.json), 'canonical payload replays');
  assert.deepEqual(strip((await A.post(body1, K1.toUpperCase())).json), strip(c1.json), 'key case is canonical');
  // Later revision, configuration change and worker archival: the original results replay.
  const c3 = await A.post(revise(id, 2, { ...SUBMITTED, issuer: 'Later Board' })); assert.equal(c3.status, 200);
  await A.activities('services: Repairs\nproducts: Retail parts');
  A.db.prepare("UPDATE workers SET status='archived' WHERE id=?").run(w); // fixture
  const rp1 = await A.post(body1, K1), rp2 = await A.post(body2, K2);
  assert.deepEqual([rp1.status, strip(rp1.json)], [201, strip(c1.json)], 'original creation at revision 1');
  assert.deepEqual([rp2.status, strip(rp2.json)], [200, strip(c2.json)], 'original revision 2, not the later revision 3');
  assert.equal(rp2.json.revision, 2);
  assert.deepEqual(counts(), [1, 1, 3, 3, 3], 'replays write nothing');
  // Conflicts.
  for (const [label, body, key, actor] of [['conflicting payload', revise(id, 1, DECLARED), K2, A.o], ['other action under the key', body1, K2, A.o], ['another owner with the key', body2, K2, owner2]]) {
    const x = await A.post(body, key, actor); assert.deepEqual([x.status, x.json.code], [409, 'C03_COMMAND_CONFLICT'], label);
  }
  // Same key in another tenant is a different command.
  installC03Schema(B.db);
  const bx = await B.post(create(rb.revision), K1); assert.equal(bx.status, 201, 'independent tenant namespace');
  // Authority before receipt lookup.
  A.db.prepare("UPDATE memberships SET status='suspended' WHERE organisation_id=? AND user_id=?").run(A.o.org, A.o.uid);
  const blocked = await A.post(body2, K2);
  assert.ok(blocked.status >= 400 && !/Later Board|Synthetic Licensing/.test(blocked.text), 'revoked authority cannot replay');
  A.db.prepare("UPDATE memberships SET status='active' WHERE organisation_id=? AND user_id=?").run(A.o.org, A.o.uid);
  const svc = createC03EvidenceService(A.db);
  let asked = false;
  const denied = svc.execute({ organisationId: A.o.org, actorId: A.o.uid }, K2, body2, () => { asked = true; return false; });
  assert.deepEqual([asked, denied.status], [true, 404], 'the authority callback runs and refuses before the receipt is read');
  // Lost acknowledgement: a separate client process sends and discards; the replay returns the same result once.
  const K4 = randomUUID();
  await new Promise((res) => { const p = spawn(process.execPath, ['-e', `fetch(${JSON.stringify(s.base + EV)},{method:'POST',headers:{origin:${JSON.stringify(s.base)},cookie:${JSON.stringify(A.o.cookie)},'content-type':'application/json','Idempotency-Key':${JSON.stringify(K4)}},body:${JSON.stringify(JSON.stringify(create(r.revision + 1)))}}).then(()=>process.exit(0))`]); p.on('exit', res); });
  const n1 = counts();
  const lost = await A.post(create(r.revision + 1), K4);
  assert.equal(lost.status, 201); assert.deepEqual(counts(), n1, 'lost acknowledgement replays without a second write');
  // Independent processes.
  const H = await A.post(create(r.revision + 1, { metadata: DECLARED })); assert.equal(H.status, 201);
  const out = await race(A.s?.dbPath ?? s.dbPath, A.o.org, A.o.uid, [[randomUUID(), revise(H.json.evidence_id, 1, { ...DECLARED, issuer: 'Racer One' })], [randomUUID(), revise(H.json.evidence_id, 1, { ...DECLARED, issuer: 'Racer Two' })]]);
  assert.deepEqual(out.map((o) => o.status).sort(), [200, 409], JSON.stringify(out));
  assert.equal(A.db.prepare('SELECT MAX(revision) FROM c03_evidence_revisions WHERE evidence_id=?').pluck().get(H.json.evidence_id), 2);
  const same = randomUUID(), sameBody = revise(H.json.evidence_id, 2, SUBMITTED);
  const dup = await race(s.dbPath, A.o.org, A.o.uid, [[same, sameBody], [same, sameBody]]);
  assert.deepEqual(dup.map((o) => o.status), [200, 200], 'one executes, the other replays');
  assert.deepEqual(dup[0].body, dup[1].body);
  assert.equal(A.db.prepare('SELECT COUNT(*) FROM c03_commands WHERE command_key=?').pluck().get(same), 1);
  const cr = randomUUID(), crBody = create(r.revision + 1, { category: 'insurance' });
  const created = await race(s.dbPath, A.o.org, A.o.uid, [[cr, crBody], [cr, crBody]]);
  assert.deepEqual(created.map((o) => o.status), [201, 201]); assert.equal(created[0].body.evidence_id, created[1].body.evidence_id);
  void n0;
});

// ---------------------------------------------------------------- audit integrity and rollback
test('Audit: each revision has exactly one hash-chained owner audit row with the tenant, actor, entity, module, action, role and revision; metadata holds only revision, status and reason; missing, foreign, unrelated and contradictory audit references are refused; failures injected after the audit, subject, evidence, revision and receipt writes roll everything back; a valid-looking forged hash is accepted by SQL and caught only by chain verification (D1)', { timeout: 300000 }, async (t) => {
  const s = await startServer(); t.after(() => s.stop());
  const A = await tenant(s, 'c78-audit@c78.example.test');
  const B = await tenant(s, 'c78-audit-b@c78.example.test', 'B');
  const r = await A.activities('services: Repairs'); const rb = await B.activities('services: Repairs');
  installC03Schema(A.db);
  const w = await A.worker('Audit worker');
  const e = await A.post(create(r.revision, { subject: { kind: 'worker', workerId: w }, metadata: { ...SUBMITTED, issuer: 'Vantrel Licensing Authority', maskedReference: '****QZ7' } }));
  assert.equal(e.status, 201);
  const id = e.json.evidence_id;
  const rev = A.db.prepare('SELECT * FROM c03_evidence_revisions WHERE evidence_id=?').get(id);
  const a = A.db.prepare('SELECT * FROM audit_logs WHERE id=?').get(rev.audit_id);
  assert.deepEqual([a.organisation_id, a.user_id, a.user_role, a.module, a.action, a.entity_type, a.entity_id], [A.o.org, A.o.uid, 'owner', 'c03', 'c03.evidence_revised', 'c03_evidence', id]);
  assert.deepEqual(JSON.parse(a.metadata_json), { revision: 1, status: 'submitted', reason_code: 'initial' });
  assert.equal(A.db.prepare("SELECT COUNT(*) FROM audit_logs WHERE metadata_json LIKE '%Vantrel%' OR metadata_json LIKE '%QZ7%' OR metadata_json LIKE '%2028-02-29%'").pluck().get(), 0, 'no private value in any audit metadata');
  assert.equal(verifyAuditChain(A.db, A.o.org).ok, true);
  installC03Schema(B.db);
  assert.equal((await B.post(create(rb.revision))).status, 201);
  const foreign = A.db.prepare("SELECT id FROM audit_logs WHERE organisation_id=? AND module='c03'").pluck().get(B.o.org);
  const unrelated = A.db.prepare("SELECT id FROM audit_logs WHERE organisation_id=? AND module<>'c03' LIMIT 1").pluck().get(A.o.org);
  const append = (over) => { // an audit row written like the application, with chosen fields
    const created = new Date().toISOString(), aid = randomUUID(), meta = JSON.stringify(over.meta ?? { revision: 2, status: 'submitted', reason_code: 'metadata_corrected' });
    A.db.prepare(`INSERT INTO audit_logs (id,organisation_id,user_id,user_role,action,module,entity_type,entity_id,metadata_json,created_at,retention_until,prev_hash,event_hash) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(aid, A.o.org, over.user ?? A.o.uid, over.role ?? 'owner', over.action ?? 'c03.evidence_revised', over.module ?? 'c03', 'c03_evidence', over.entity ?? id, meta, created, '2099-01-01T00:00:00.000Z', null, over.hash ?? crypto.randomBytes(32).toString('hex'));
    return aid;
  };
  const tryRevision = (auditId) => { try { A.db.prepare('INSERT INTO c03_evidence_revisions VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(A.o.org, id, 2, 1, 'submitted', 'Forged Board', null, null, null, null, '[]', 'owner_declaration', 'subscriber_statement', A.o.uid, new Date().toISOString(), 'metadata_corrected', auditId); return 'accepted'; } catch (x) { return x.message; } };
  const before = c03Rows(A.db);
  A.db.exec('SAVEPOINT refusals'); // the synthetic audit rows below are discarded afterwards
  for (const [label, aid] of [['missing', randomUUID()], ['foreign tenant', foreign], ['unrelated application event', unrelated], ['revision 1 audit reused', rev.audit_id],
    ['another entity', append({ entity: randomUUID() })], ['another actor', append({ user: randomUUID() })], ['non-owner role', append({ role: 'admin' })],
    ['another module', append({ module: 'finance' })], ['another action', append({ action: 'c03.something' })], ['wrong revision', append({ meta: { revision: 3 } })],
    ['malformed metadata', append({ meta: 'x' })], ['short hash', append({ hash: 'abc' })]]) assert.notEqual(tryRevision(aid), 'accepted', label);
  assert.equal(c03Rows(A.db), before);
  A.db.exec('ROLLBACK TO refusals; RELEASE refusals');
  A.db.exec('SAVEPOINT d1');
  assert.equal(tryRevision(append({ hash: 'f'.repeat(64) })), 'accepted', 'a valid-looking forged hash is not authenticated by SQL (D1)');
  assert.equal(verifyAuditChain(A.db, A.o.org).ok, false, 'chain verification reports the forged row');
  A.db.exec('ROLLBACK TO d1; RELEASE d1');
  // Injected failures through a separate connection with connection-local triggers.
  const conn = open(s.dbPath), svc = createC03EvidenceService(conn); t.after(() => conn.close());
  for (const [label, when] of [['after the audit insert', "AFTER INSERT ON audit_logs WHEN NEW.module='c03'"], ['after the subject insert', 'AFTER INSERT ON c03_subjects'],
    ['after the evidence insert', 'AFTER INSERT ON c03_evidence'], ['after the revision insert', 'AFTER INSERT ON c03_evidence_revisions'], ['at the receipt', 'AFTER INSERT ON c03_commands']]) {
    const w2 = await A.worker('Injection ' + label);
    conn.exec(`CREATE TEMP TRIGGER c78_inject ${when} BEGIN SELECT RAISE(ABORT,'c78 injected'); END`);
    const snap = c03Rows(A.db), audits = A.db.prepare('SELECT COUNT(*) FROM audit_logs').pluck().get(), key = randomUUID();
    try { assert.throws(() => svc.execute({ organisationId: A.o.org, actorId: A.o.uid }, key, create(r.revision, { subject: { kind: 'worker', workerId: w2 } }), () => true), /c78 injected/, label); }
    finally { conn.exec('DROP TRIGGER temp.c78_inject'); }
    assert.equal(c03Rows(A.db), snap, label + ': rolled back');
    assert.equal(A.db.prepare('SELECT COUNT(*) FROM audit_logs').pluck().get(), audits, label + ': no audit row');
    assert.equal(svc.execute({ organisationId: A.o.org, actorId: A.o.uid }, key, create(r.revision, { subject: { kind: 'worker', workerId: w2 } }), () => true).status, 201, label + ': the same key then succeeds');
  }
  // The route maps an unexpected failure to a generic retry without detail.
  A.db.exec(`CREATE TRIGGER c78_route_inject AFTER INSERT ON c03_commands BEGIN SELECT RAISE(ABORT,'c78 route secret'); END`);
  try { const x = await A.post(create(r.revision)); assert.deepEqual([x.status, x.json.code], [500, 'C03_RETRY']); assert.ok(!x.text.includes('c78 route secret')); }
  finally { A.db.exec('DROP TRIGGER c78_route_inject'); }
  assert.equal(verifyAuditChain(A.db, A.o.org).ok, true);
});

// ---------------------------------------------------------------- visibility exclusions
test('Visibility: C03 evidence and its audit rows stay out of ordinary JSON and CSV export, general audit export, live and team activity, the governance overview, automation event aggregates, general search and workforce, compliance and job allocation responses, which are otherwise unchanged; no non-C03 source reads the C03 tables except the retention guards; C03 confers no eligibility', { timeout: 300000 }, async (t) => {
  const s = await startServer(); t.after(() => s.stop());
  const A = await tenant(s, 'c78-vis@c78.example.test');
  const r = await A.activities('services: Repairs');
  const w = await A.worker('Vismark Technician', 'contractor');
  const job = await A.call('POST', '/api/saas/work-orders', { title: 'Vismark site job', start_at: new Date(Date.now() + 86400000).toISOString(), required_workers: 1, required_level: 1 });
  assert.equal(job.status, 201, job.text);
  const probes = { workers: '/api/saas/workers', compliance: `/api/saas/workers/${w}/compliance`, eligible: `/api/saas/work-orders/${job.json.id}/eligible`, searchWorker: '/api/saas/search?q=Vismark', searchIssuer: '/api/saas/search?q=Zentrovar' };
  const volatile = (x) => JSON.parse(JSON.stringify(x, (k, v) => (/_at$|^at$|generated|now|checked/.test(k) ? undefined : v)));
  const snapshot = async () => Object.fromEntries(await Promise.all(Object.entries(probes).map(async ([k, u]) => { const x = await A.call('GET', u); assert.equal(x.status, 200, k + ' ' + x.text); return [k, volatile(x.json)]; })));
  const before = await snapshot();
  installC03Schema(A.db);
  const e = await A.post(create(r.revision, { subject: { kind: 'worker', workerId: w }, category: 'work_eligibility', metadata: { ...SUBMITTED, issuer: 'Zentrovar Visa Registry', maskedReference: '****VZ9', sourceRef: 'worker_statement_reported' } }));
  assert.equal(e.status, 201, e.text);
  const o = await A.post(create(r.revision, { category: 'licence', metadata: { ...DECLARED, issuer: 'Zentrovar Licensing Office' } }));
  assert.equal(o.status, 201);
  const after = await snapshot();
  assert.deepEqual(after, before, 'workforce, compliance, allocation and search responses unchanged');
  // 'c03' as a token only: a bare substring also occurs at random inside hexadecimal identifiers and hashes.
  const C03_TOKEN = '(?<![0-9a-f])c03(?![0-9a-f])';
  const secret = new RegExp([e.json.evidence_id, o.json.evidence_id, 'Zentrovar', 'VZ9', C03_TOKEN].join('|'), 'i');
  const checks = {
    exportJson: await A.call('GET', '/api/saas/data-export'),
    exportAudit: await A.call('GET', '/api/saas/data-export?table=audit_logs'),
    exportCsv: await A.call('GET', '/api/saas/data-export?format=csv&table=audit_logs'),
    live: await A.call('GET', '/api/saas/live-activity'),
    governance: await A.call('GET', '/api/saas/governance/overview'),
    team: await A.call('GET', `/api/saas/team-accounts/members/${A.o.uid}/activity`),
  };
  for (const [k, x] of Object.entries(checks)) { assert.equal(x.status, 200, k + ' ' + x.status); assert.doesNotMatch(x.text, secret, k + ' excludes C03'); }
  assert.ok(checks.exportJson.json.tables && !Object.keys(checks.exportJson.json.tables).some((k) => /c03/.test(k)), 'no C03 table in the export allowlist');
  assert.ok(checks.live.json.events.length > 0 && checks.governance.json.audit.length > 0, 'ordinary activity still listed');
  const summary = ACTIONS.summarise_events.analyse({ db: A.db, org: A.o.org });
  assert.doesNotMatch(JSON.stringify(summary), new RegExp(C03_TOKEN, 'i'), 'automation aggregate');
  assert.match(JSON.stringify(summary), /recorded/, 'ordinary aggregate still produced');
  // Static: the C03 tables are read only by the C03 modules and the retention guard.
  const readers = [...fs.readdirSync(path.join(ROOT, 'src'), { recursive: true })].filter((f) => /\.m?js$/.test(f))
    .filter((f) => /c03_(subjects|evidence|commands)/.test(fs.readFileSync(path.join(ROOT, 'src', f), 'utf8')));
  assert.deepEqual(readers.sort(), ['c03-evidence.js', 'c03-schema.js']);
  const uses = [...fs.readdirSync(path.join(ROOT, 'src'), { recursive: true })].filter((f) => /\.m?js$/.test(f) && !/^c03-/.test(f))
    .filter((f) => /c03/i.test(fs.readFileSync(path.join(ROOT, 'src', f), 'utf8')));
  assert.deepEqual(uses.sort(), ['automation/catalogue.js', 'reliability/monitor.js', 'saas-platform.js', 'server.js', 'staff-access.js']);
  // Indirect: the owner-only governance list may show a prev_hash that refers to a hidden C03 event.
  const hashes = new Set(checks.governance.json.audit.map((x) => x.event_hash));
  t.diagnostic('governance overview rows whose predecessor is not listed: ' + checks.governance.json.audit.filter((x) => x.prev_hash && !hashes.has(x.prev_hash)).length + ' (owner-only; the list is also truncated to 30)');
});

// ---------------------------------------------------------------- retention and deletion safeguards
test('Retention: account deletion start refuses before any verification request when C03 subjects exist and the completion path rechecks inside its transaction before session or tenant deletion; worker erasure refuses before anonymisation or document deletion when the worker is a C03 subject, after legal-hold handling, and unreferenced workers and accounts keep their previous behaviour; referenced audit rows cannot be deleted even by a writer that bypasses the retention trigger', { timeout: 300000 }, async (t) => {
  const s = await startServer(); t.after(() => s.stop());
  const A = await tenant(s, 'c78-ret@c78.example.test');
  const C = await tenant(s, 'c78-ret-c@c78.example.test', 'C');
  const r = await A.activities('services: Repairs'); await C.activities('services: Repairs');
  installC03Schema(A.db);
  const ref = await A.worker('Referenced worker'), held = await A.worker('Held worker'), plain = await A.worker('Plain worker');
  for (const wk of [ref, held]) assert.equal((await A.post(create(r.revision, { subject: { kind: 'worker', workerId: wk } }))).status, 201);
  A.db.prepare('UPDATE workers SET legal_hold=1 WHERE id=?').run(held); // fixture: existing legal hold
  const request = async (worker) => { const x = await A.call('POST', '/api/saas/privacy/requests', { request_type: 'deletion', worker_id: worker, subject_name: 'Synthetic subject' }); assert.equal(x.status, 201, x.text); return x.json.id; };
  const erase = (id) => A.call('POST', `/api/saas/privacy/requests/${id}/erase`, {});
  const workerRow = (id) => JSON.stringify([A.db.prepare('SELECT * FROM workers WHERE id=?').get(id), A.db.prepare('SELECT COUNT(*) FROM worker_documents WHERE worker_id=?').pluck().get(id)]);
  const refR = await request(ref), w0 = workerRow(ref);
  const x1 = await erase(refR);
  assert.deepEqual([x1.status, x1.json.error], [409, 'Evidence retention review is required before worker erasure.']);
  assert.equal(workerRow(ref), w0, 'not anonymised; documents kept');
  assert.equal(A.db.prepare('SELECT status FROM privacy_governance WHERE id=?').pluck().get(refR), 'open');
  const x2 = await erase(await request(held));
  assert.equal(x2.json.outcome, 'retained_by_law', 'legal hold handled first, unchanged');
  const x3 = await erase(await request(plain));
  assert.deepEqual([x3.status, x3.json.outcome], [200, 'erased'], 'unreferenced worker erasure unchanged');
  assert.equal(A.db.prepare('SELECT full_name FROM workers WHERE id=?').pluck().get(plain), 'Erased worker');
  // Account deletion start.
  const reqs = (org) => A.db.prepare('SELECT COUNT(*) FROM account_deletion_requests WHERE organisation_id=?').pluck().get(org);
  const logs = () => A.db.prepare('SELECT COUNT(*) FROM verification_deliveries').pluck().get();
  let delivered; try { delivered = logs(); } catch { delivered = null; }
  const d1 = await A.call('POST', '/api/saas/account/deletion/start', {});
  assert.deepEqual([d1.status, d1.json.error, reqs(A.o.org)], [409, 'Evidence retention review is required before account deletion.', 0]);
  if (delivered !== null) assert.equal(logs(), delivered, 'no verification message attempted');
  const d2 = await C.call('POST', '/api/saas/account/deletion/start', {});
  assert.notEqual(d2.status, 409, 'an unreferenced tenant keeps the previous path');
  t.diagnostic('unreferenced tenant deletion start: ' + d2.status + ' (no email provider in the test server)');
  assert.equal((await C.call('POST', '/api/saas/account/deletion/cancel', {})).status < 500, true);
  // Completion: the guard is the first statement of the transaction, before session and tenant deletion (source order).
  const server = fs.readFileSync(path.join(ROOT, 'src/server.js'), 'utf8');
  const body = server.slice(server.indexOf('function completeScheduledAccountDeletion('), server.indexOf('function processEligibleAccountDeletions('));
  const tx = body.indexOf('db.transaction(()=>{'), guard = body.indexOf("if (hasC03Subject(db,organisationId)) throw new Error('C03 retention review required');");
  assert.ok(tx > 0 && guard > tx && guard < body.indexOf('DELETE FROM user_sessions') && guard < body.indexOf('DELETE FROM organisations'), 'completion rechecks first inside the transaction');
  const caller = server.slice(server.indexOf('function processEligibleAccountDeletions('), server.indexOf('function processEligibleAccountDeletions(') + 900);
  assert.match(caller, /catch\(err\)\{[\s\S]*Deletion completion failed and will retry/, 'a refusal is logged per request and the loop continues');
  // A referenced audit row cannot be deleted, even after the retention trigger is bypassed (disposable copy).
  A.db.pragma('wal_checkpoint(TRUNCATE)');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'c78-ret-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const f = path.join(dir, 'copy.sqlite'); await A.db.backup(f);
  const X = open(f);
  X.exec('DROP TRIGGER audit_logs_no_delete');
  const aid = X.prepare('SELECT audit_id FROM c03_evidence_revisions LIMIT 1').pluck().get();
  assert.throws(() => X.prepare('DELETE FROM audit_logs WHERE id=?').run(aid), /FOREIGN KEY/);
  assert.throws(() => X.prepare('DELETE FROM workers WHERE id=?').run(ref), /FOREIGN KEY/, 'a referenced worker row cannot be deleted');
  X.close();
  assert.equal(hasC03Subject(A.db, A.o.org, plain), false);
  assert.equal(hasC03Subject(A.db, C.o.org), false);
});

// ---------------------------------------------------------------- migration, startup and restore
test('Migration, startup and restore: the private installer is exact, idempotent and transactional (parent schema, drift, unknown version and injected failures leave nothing), is never run at startup and backfills nothing; empty installed C03 starts; populated C03 and populated C02 refuse startup; SQLite-backup and pinned Litestream restores keep history and receipts, replay returns the original result without writes, and the restored database is fenced', { timeout: 600000 }, async (t) => {
  const s = await startServer(); t.after(() => s.stop());
  const A = await tenant(s, 'c78-mig@c78.example.test');
  const r = await A.activities('services: Repairs');
  const legacyWorker = await A.worker('Legacy worker with documents');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'c78-mig-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  A.db.pragma('wal_checkpoint(TRUNCATE)');
  const base = path.join(dir, 'base.sqlite'); await A.db.backup(base);
  const copy = (n) => { const f = path.join(dir, n + '.sqlite'); fs.copyFileSync(base, f); return [open(f), f]; };
  const objects = (d) => d.prepare("SELECT type,name,sql FROM sqlite_schema ORDER BY type,name").all();
  // Startup never installs.
  { const [d] = copy('never'); assert.equal(d.prepare("SELECT COUNT(*) FROM sqlite_schema WHERE name GLOB 'c03_*'").pluck().get(), 0, 'a started server has no C03 objects'); d.close(); }
  // Injected failures.
  for (const stage of ['before-create', 'created', 'before-verify']) {
    const [d] = copy('fail-' + stage); const o = objects(d);
    assert.throws(() => installC03Schema(d, (x) => { if (x === stage) throw new Error('c78 injected ' + stage); }), /c78 injected/);
    assert.deepEqual(objects(d), o, stage); d.close();
  }
  // Drift and unknown version.
  { const [d] = copy('drift'); installC03Schema(d); d.exec('CREATE INDEX c03_unexpected ON c03_evidence(category)'); assert.throws(() => installC03Schema(d), /drift/); assert.throws(() => verifyC03Schema(d), /drift/); d.close(); }
  { const [d] = copy('trigger'); installC03Schema(d); d.exec('DROP TRIGGER c03_commands_no_delete'); assert.throws(() => verifyC03Schema(d), /drift/); d.close(); }
  { const [d] = copy('version'); installC03Schema(d); d.exec('PRAGMA ignore_check_constraints=ON; UPDATE c03_schema SET version=2; PRAGMA ignore_check_constraints=OFF'); assert.throws(() => verifyC03Schema(d), /marker/); assert.throws(() => installC03Schema(d), /marker/); d.close(); }
  { const [d] = copy('two-markers'); installC03Schema(d); d.exec("PRAGMA ignore_check_constraints=ON; INSERT INTO c03_schema VALUES ('c03x',1,'2026-01-01'); PRAGMA ignore_check_constraints=OFF"); assert.throws(() => verifyC03Schema(d), /marker/); d.close(); }
  // Missing or incompatible parent schema.
  { const d = open(path.join(dir, 'empty.sqlite')); d.exec('CREATE TABLE organisations (id TEXT PRIMARY KEY)'); assert.throws(() => installC03Schema(d), /incompatible parent/); assert.equal(d.prepare("SELECT COUNT(*) FROM sqlite_schema WHERE name GLOB 'c03_*'").pluck().get(), 0); d.close(); }
  { const [d] = copy('parent'); d.exec('ALTER TABLE workspace_configuration_revisions RENAME COLUMN configuration_json TO configuration_body'); assert.throws(() => installC03Schema(d), /incompatible parent/); d.close(); }
  // Fresh, repeated, no backfill, C02 untouched.
  const [fresh, freshFile] = copy('fresh');
  assert.equal(installC03Schema(fresh), 1); assert.equal(installC03Schema(fresh), 1);
  assert.deepEqual(C03_TABLES.map((tb) => fresh.prepare(`SELECT COUNT(*) FROM ${tb}`).pluck().get()), [0, 0, 0, 0], 'no backfill from existing workers or documents');
  assert.ok(fresh.prepare('SELECT COUNT(*) FROM worker_documents WHERE worker_id=?').pluck().get(legacyWorker) >= 0);
  fresh.close();
  const ok = await startServer({ DATABASE_PATH: freshFile }); await ok.stop();
  // Populate through the running server, then restore.
  installC03Schema(A.db);
  const K = randomUUID(), body = create(r.revision, { metadata: DECLARED });
  const c = await A.post(body, K); assert.equal(c.status, 201);
  const K2 = randomUUID(), b2 = revise(c.json.evidence_id, 1, SUBMITTED);
  const c2 = await A.post(b2, K2); assert.equal(c2.status, 200);
  A.db.pragma('wal_checkpoint(TRUNCATE)');
  const sqliteCopy = path.join(dir, 'restored-backup.sqlite'); await A.db.backup(sqliteCopy);
  const restores = [['SQLite backup API', sqliteCopy]];
  const bin = process.env.LITESTREAM_BIN;
  if (bin && fs.existsSync(bin)) {
    assert.equal(crypto.createHash('sha256').update(fs.readFileSync(bin)).digest('hex'), 'bbd8b9baa5bd9ae35318bececace384247b71fed4269a3e3cb8a8ac3f6c957bb', 'pinned Litestream v0.3.13');
    const replica = path.join(dir, 'replica'), target = path.join(dir, 'restored-litestream.sqlite');
    const rep = spawn(bin, ['replicate', s.dbPath, 'file://' + replica], { stdio: 'ignore' });
    try {
      await new Promise((res) => setTimeout(res, 2500));
      const { spawnSync } = await import('node:child_process');
      let rr; for (let i = 0; i < 60; i++) { await new Promise((res) => setTimeout(res, 250)); rr = spawnSync(bin, ['restore', '-if-replica-exists', '-o', target, 'file://' + replica], { encoding: 'utf8' }); if (rr.status === 0 && fs.existsSync(target)) break; }
      assert.equal(rr.status, 0, rr.stderr);
    } finally { rep.kill('SIGTERM'); await new Promise((res) => rep.once('exit', res)); }
    restores.push(['pinned Litestream', target]);
  } else t.diagnostic('LITESTREAM_BIN not set: SQLite backup restore only');
  for (const [label, file] of restores) {
    const R = open(file);
    try {
      assert.equal(verifyC03Schema(R), 1, label);
      assert.equal(c03Rows(R), c03Rows(A.db), label + ': identical C03 history and receipts');
      assert.equal(verifyAuditChain(R, A.o.org).ok, true);
      const rows = c03Rows(R), audits = R.prepare('SELECT COUNT(*) FROM audit_logs').pluck().get();
      const svc = createC03EvidenceService(R);
      const again = svc.execute({ organisationId: A.o.org, actorId: A.o.uid }, K, body, () => true), again2 = svc.execute({ organisationId: A.o.org, actorId: A.o.uid }, K2, b2, () => true);
      assert.deepEqual([again.status, again.body.revision, again.body.status, again2.status, again2.body.revision], [201, 1, 'declared', 200, 2], label + ': original results');
      assert.equal(c03Rows(R), rows); assert.equal(R.prepare('SELECT COUNT(*) FROM audit_logs').pluck().get(), audits, label + ': no duplicate effects');
      assert.throws(() => validateC03Startup(R), /approved writer cutover/, label);
    } finally { R.close(); }
    await assert.rejects(startServer({ DATABASE_PATH: file }), /approved writer cutover/, label + ': a server refuses the populated database');
  }
  // Populated C02 with empty C03 is still refused by the C02 fence.
  { const cust = (await A.call('POST', '/api/saas/customers', { name: 'Fence customer' })).json.id;
    const q = (await A.call('POST', '/api/saas/finance/documents', { kind: 'quote', title: 'Fence quote', customer_id: cust, lines: [{ description: 'Item', quantity: 1, unit_price: 10, tax_code: 'GST' }] })).json.document.id;
    A.db.pragma('wal_checkpoint(TRUNCATE)');
    const f = path.join(dir, 'c02.sqlite'); await A.db.backup(f);
    const d = open(f);
    if (!d.prepare("SELECT 1 FROM sqlite_schema WHERE name='c02_schema'").get()) assert.equal(installC02Schema(d), 7);
    const at = new Date().toISOString(); // fixture: one valid operational C02 row so the C02 fence applies
    d.prepare("INSERT INTO c02_orders(organisation_id,id,quote_id,customer_id,state,created_at,updated_at) VALUES(?,?,?,?,'draft',?,?)").run(A.o.org, randomUUID(), q, cust, at, at);
    assert.deepEqual(d.pragma('foreign_key_check'), []);
    assert.throws(() => validateC02Startup(d), /completed writer cutover/, 'C02 fence (checked first at startup)');
    d.close(); await assert.rejects(startServer({ DATABASE_PATH: f }), /completed writer cutover/, 'a server refuses populated C02');
  }
});
