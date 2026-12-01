// CP100 SUCCESSOR of docs/programme/evidence/c98/independent.test.mjs (the original is preserved unchanged).
// Differences, all confined to the CP099 A4 contract (explicit case outcome intent bound to candidate evidence):
//  S1 decide() accepts an optional outcome intent and per-candidate support list (default behaviour unchanged).
//  S2 J/K case-bound decisions pass the outcome their lifecycle step consumes, with candidate evidence consistent
//     with it (distinct/correct_distinct: no supported peer; continuity: w000 supports X; correct to Y: w002 supports Y;
//     reaffirm: no supported peer). The original recorded every candidate 'supported' for every review.
//  S3 J continuityUnanchored: the refusal is now asserted at finalisation of a continuity→NOPE intent (separate review
//     rv-e2bad-cont); rv-e2bad carries the distinct→Y intent later consumed by distinctY.
//  S4 Results and scratch root read C100_RESULTS / C100_ROOT; the SIGKILL child and writer-sql.json are the unchanged CP098 files.
// Every original assertion is retained with the same expected verdict.
// CP098 independent probes against the ACTUAL CP097 engineered service (src/worker-identity*.js, unchanged).
// Every probe uses createDb + installWorkerIdentityTestSchema / openWorkerIdentityScratch and
// createWorkerIdentityService exactly as exported. Raw SQL is used only to (a) seed synthetic application rows,
// (b) run verbatim application writer statements from src at the accepted baseline (see writer-sql.json), or
// (c) probe database guards, labelled RAW (other connection, no capability) or AUTHORISED (the test-only
// workerIdentityTestWriter capability, i.e. a trusted-connection holder; D1). Results are recorded as observed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { readFileSync, writeFileSync } from 'node:fs';
import { createDb, verifyAuditChain, appendAuditLog } from '../../../../src/db.js';
import { installWorkerIdentityTestSchema, verifyWorkerIdentitySchema, workerIdentityTestWriter, openWorkerIdentityScratch } from '../../../../src/worker-identity-schema.js';
import { createWorkerIdentityService } from '../../../../src/worker-identity.js';

const R = {};
const attempt = f => { try { const v = f(); return v === undefined ? 'accepted' : 'accepted: ' + JSON.stringify(v); } catch (e) { return 'refused: ' + String(e.message).split('\n')[0].slice(0, 90); } };
const ROOT = process.env.C100_ROOT ?? '/tmp';
const T = Date.parse('2026-12-01T00:00:00Z');

function seed(db, { workers = 1, extraUsers = [] } = {}) {
  const users = ['owner', 'rev1', 'rev2', 'admin1', 'member1', ...extraUsers];
  db.exec(`INSERT INTO organisations(id,name,slug,created_at,updated_at) VALUES('t','t','t','now','now'),('other','other','other','now','now')`);
  const u = db.prepare("INSERT INTO users(id,email,full_name,password_hash,password_salt,created_at,updated_at) VALUES(?,?,?,?,?,'now','now')");
  const m = db.prepare("INSERT INTO memberships(organisation_id,user_id,role,created_at) VALUES(?,?,?,'now')");
  const s = db.prepare("INSERT INTO user_sessions(id,user_id,token_hash,expires_at,created_at,last_seen_at) VALUES(?,?,?,'2099-01-01T00:00:00.000Z','now','now')");
  const w = db.prepare("INSERT INTO workers(id,organisation_id,user_id,full_name,created_at,updated_at) VALUES(?,'t',?,'synthetic','now','now')");
  for (const id of users) { u.run(id, id + '@example.test', id, 'x', 'x'); s.run(id, id, id); }
  for (const [id, role] of [['owner', 'owner'], ['rev1', 'manager'], ['rev2', 'manager'], ['admin1', 'admin'], ['member1', 'member']]) m.run('t', id, role);
  for (let i = 0; i < workers; i++) {
    const req = 'req' + i; u.run(req, req + '@example.test', req, 'x', 'x'); s.run(req, req, req); m.run('t', req, 'member');
    w.run('w' + String(i).padStart(3, '0'), req);
  }
}
function fixture(opts = {}) {
  const db = opts.db ?? createDb(':memory:');
  if (!opts.db) installWorkerIdentityTestSchema(db, { isolatedTest: true });
  seed(db, opts);
  const ctx = { actor: 'owner', tenant: 't', session: null, ready: true };
  const service = createWorkerIdentityService(db, { enabled: true,
    authenticatedContext: () => ({ session_id: ctx.session ?? ctx.actor, user_id: ctx.actor, organisation_id: ctx.tenant }),
    readiness: () => ({ writerCoverage: ctx.ready, privacy: true, recovery: true }) });
  const as = (actor, f) => { const p = ctx.actor; ctx.actor = actor; try { return f(); } finally { ctx.actor = p; } };
  const clock = () => db.prepare("SELECT revision FROM wi_clock WHERE tenant='t'").get()?.revision ?? null;
  const workers = () => db.prepare("SELECT id FROM workers WHERE organisation_id='t' ORDER BY id").pluck().all();
  const publishAll = (id = 'cap' + Math.random().toString(36).slice(2, 8)) => as('owner', () => {
    const revision = service.closeRoster(); service.stage({ id, revision, workers: workers() });
    const seq = db.prepare("SELECT coalesce(max(seq),0) n FROM wi_publication WHERE tenant='t'").get().n;
    return service.publish({ id, expectedSequence: seq });
  });
  const appoint = (id, reviewer, ms = 3_600_000, dueMs = ms) => as('owner', () => service.issueAppointment({ id, reviewer, expires: Date.now() + ms, reviewDue: Date.now() + dueMs }));
  // CP100 successor adaptation (A4 contract): optional explicit outcome intent and per-candidate support list.
  const decide = (reviewer, review, subject, appointment, caseId = null, result = 'supported', disposition = 'supported', outcome = null, support = null) => as(reviewer, () => {
    service.openReview({ id: review, subject, appointment, caseId });
    for (const w of workers()) service.recordDisposition({ review, worker: w, result: support ? (support.includes(w) ? 'supported' : 'refused') : result });
    return outcome ? service.finalise({ review, disposition, outcome }) : service.finalise({ review, disposition });
  });
  return { db, service, ctx, as, clock, workers, publishAll, appoint, decide, authorised: workerIdentityTestWriter(db) };
}

// ---------------------------------------------------------------- F. installer and disabled boundary
test('F installer and disabled boundary', () => {
  const out = {};
  const plain = createDb(':memory:');
  out.defaultDisabled = attempt(() => createWorkerIdentityService(plain).closeRoster());
  out.enabledWithoutInstall = attempt(() => createWorkerIdentityService(plain, { enabled: true, authenticatedContext: () => ({}), readiness: () => ({}) }).closeRoster());
  out.noWiTablesInApplicationDb = plain.prepare("SELECT count(*) n FROM sqlite_schema WHERE name GLOB 'wi_*'").get().n;
  out.installWithoutFlag = attempt(() => installWorkerIdentityTestSchema(plain));
  plain.exec("INSERT INTO organisations(id,name,slug,created_at,updated_at) VALUES('x','x','x','now','now')");
  out.installNonEmpty = attempt(() => installWorkerIdentityTestSchema(plain, { isolatedTest: true }));
  plain.close();
  const dir = mkdtempSync(join(ROOT, 'c98-existing-'));
  try {
    const existing = createDb(join(dir, 'existing.sqlite'));
    out.installArbitraryExistingFile = attempt(() => installWorkerIdentityTestSchema(existing, { isolatedTest: true }));
    existing.close();
    const mem = createDb(':memory:'); mem.exec(`ATTACH DATABASE '${join(dir, 'att.sqlite')}' AS side`);
    out.installWithAttached = attempt(() => installWorkerIdentityTestSchema(mem, { isolatedTest: true }));
    mem.exec('DETACH DATABASE side'); mem.exec('CREATE TEMP TABLE scratch(x)');
    out.installWithTempObject = attempt(() => installWorkerIdentityTestSchema(mem, { isolatedTest: true }));
    mem.exec('DROP TABLE temp.scratch'); mem.exec('BEGIN');
    out.installInsideTransaction = attempt(() => installWorkerIdentityTestSchema(mem, { isolatedTest: true }));
    mem.exec('ROLLBACK');
    installWorkerIdentityTestSchema(mem, { isolatedTest: true });
    out.secondInstallSameConnection = attempt(() => installWorkerIdentityTestSchema(mem, { isolatedTest: true }));
    out.foreignKeyCheck = mem.pragma('foreign_key_check').length; out.integrity = mem.pragma('integrity_check', { simple: true });
    mem.exec(`ATTACH DATABASE '${join(dir, 'att2.sqlite')}' AS side2`);
    out.verifyWithAttachedAfterInstall = attempt(() => verifyWorkerIdentitySchema(mem));
    mem.close();
    out.scratchWithoutFlag = attempt(() => openWorkerIdentityScratch(dir));
  } finally { rmSync(dir, { recursive: true, force: true }); }
  R.F = out;
  for (const k of ['defaultDisabled', 'enabledWithoutInstall', 'installWithoutFlag', 'installNonEmpty', 'installArbitraryExistingFile', 'installWithAttached', 'installWithTempObject', 'installInsideTransaction', 'secondInstallSameConnection', 'verifyWithAttachedAfterInstall', 'scratchWithoutFlag']) assert.match(out[k], /refused/, k);
});

test('F drift: altered, missing and unexpected instrumentation fails identity closed; ordinary writes continue', () => {
  const out = {};
  const cases = {
    alteredTracking: db => { const sql = db.prepare("SELECT sql FROM sqlite_schema WHERE name='wi_track_workers_update'").get().sql; db.exec('DROP TRIGGER wi_track_workers_update'); db.exec(sql.replace('revision=revision+1', 'revision=revision')); },
    missingTracking: db => db.exec('DROP TRIGGER wi_track_memberships_delete'),
    unexpectedMainTrigger: db => db.exec('CREATE TRIGGER sneaky AFTER UPDATE ON work_orders BEGIN SELECT 1; END'),
    tempTrigger: db => db.exec('CREATE TEMP TRIGGER cancel AFTER UPDATE ON workers BEGIN SELECT 1; END'),
    tempTable: db => db.exec('CREATE TEMP TABLE helper(x)'),
    indirectClockWriter: db => db.exec("CREATE TRIGGER rewind AFTER INSERT ON work_orders BEGIN UPDATE wi_clock SET revision=revision+1 WHERE tenant='t'; END"),
    applicationColumnMigration: db => db.exec('ALTER TABLE workers ADD COLUMN data_ack_at TEXT'),
  };
  for (const [name, mutate] of Object.entries(cases)) {
    const f = fixture(); f.publishAll('p');
    try { mutate(f.db); } catch (e) { out[name] = 'mutation failed: ' + e.message; continue; }
    const identity = attempt(() => f.service.current());
    const ordinary = attempt(() => f.db.prepare("UPDATE workers SET phone='0400' WHERE id='w000'").run().changes);
    const material = attempt(() => f.db.prepare("UPDATE workers SET status='inactive' WHERE id='w000'").run().changes);
    out[name] = { identity, ordinary, material };
    f.db.close();
  }
  R.Fdrift = out;
  for (const [k, v] of Object.entries(out)) { assert.match(v.identity, /refused: .*(instrumentation|drift)/, k); assert.match(v.ordinary, /accepted/, k); }
});

// ---------------------------------------------------------------- G. publication integrity
test('G publication integrity (P1–P6, PB1–PB3) on the actual publisher', () => {
  const f = fixture({ workers: 3 }); const { db, service, as, authorised, workers } = f; const out = {};
  const rev = as('owner', () => service.closeRoster());
  as('owner', () => service.stage({ id: 'partial', revision: rev, workers: workers().slice(0, 2) }));
  out.P1_partialPublish = attempt(() => as('owner', () => service.publish({ id: 'partial', expectedSequence: 0 })));
  out.P1_current = as('owner', () => service.current());
  out.P1_reviewOnUnpublished = (() => { f.appoint('g0', 'rev1'); return attempt(() => as('rev1', () => service.openReview({ id: 'r0', subject: 'w000', appointment: 'g0' }))); })();
  out.P2_duplicate = attempt(() => as('owner', () => service.stage({ id: 'dup', revision: rev, workers: ['w000', 'w000'] })));
  out.P2_foreign = attempt(() => as('owner', () => service.stage({ id: 'foreign', revision: rev, workers: ['ghost'] })));
  out.P2_wrongRevision = attempt(() => as('owner', () => service.stage({ id: 'partial', revision: rev + 1, workers: ['w002'] })));
  as('owner', () => service.stage({ id: 'full', revision: rev, workers: workers() }));
  db.exec("UPDATE workers SET phone='0411', approved_for_scheduling=1 WHERE id='w001'"); // non-material
  db.exec("UPDATE organisations SET timezone='Australia/Perth' WHERE id='t'"); // non-material tenant write
  out.P3_nonMaterialBeforePublish = attempt(() => as('owner', () => service.publish({ id: 'full', expectedSequence: 0 })));
  as('owner', () => service.stage({ id: 'next', revision: rev, workers: workers() }));
  db.exec("UPDATE workers SET status='inactive' WHERE id='w001'"); // material
  out.P3_materialBeforePublish = attempt(() => as('owner', () => service.publish({ id: 'next', expectedSequence: 1 })));
  out.noStaleFallbackCurrent = as('owner', () => service.current());
  out.P4_rawUpdateStaged = attempt(() => db.exec("UPDATE wi_stage SET worker='w002' WHERE capture='full' AND worker='w000'"));
  out.P4_authorisedUpdateStaged = attempt(() => authorised(() => db.exec("UPDATE wi_stage SET worker='w002' WHERE capture='full' AND worker='w000'")));
  out.P4_appendAfterPublication = attempt(() => authorised(() => db.exec("INSERT INTO wi_stage VALUES('t','full',1,'w001')")));
  out.PB1_appendClosedRoster = attempt(() => authorised(() => db.exec(`INSERT INTO wi_roster VALUES('t',${rev},'w999')`)));
  const c = f.clock();
  out.PB2_clockRegress = attempt(() => db.exec(`UPDATE wi_clock SET revision=${c - 1} WHERE tenant='t'`));
  out.PB2_clockSkip = attempt(() => db.exec(`UPDATE wi_clock SET revision=${c + 2} WHERE tenant='t'`));
  out.PB2_clockDelete = attempt(() => db.exec("DELETE FROM wi_clock"));
  out.PB3_rawPublicationMarker = attempt(() => db.exec(`INSERT INTO wi_publication VALUES('t',2,'next',${rev})`));
  out.PB3_authorisedStaleMarker = attempt(() => authorised(() => db.exec(`INSERT INTO wi_publication VALUES('t',2,'next',${rev})`)));
  out.PB3_authorisedPartialMarker = (() => {
    const r2 = as('owner', () => service.closeRoster());
    as('owner', () => service.stage({ id: 'p2', revision: r2, workers: workers().slice(0, 1) }));
    return attempt(() => authorised(() => db.exec(`INSERT INTO wi_publication VALUES('t',2,'p2',${r2})`)));
  })();
  as('owner', () => service.stage({ id: 'p3', revision: f.clock(), workers: workers() }));
  out.PB3_authorisedSkippedSequence = attempt(() => authorised(() => db.exec(`INSERT INTO wi_publication VALUES('t',5,'p3',${f.clock()})`)));
  out.publishAfterAll = attempt(() => as('owner', () => service.publish({ id: 'p3', expectedSequence: 1 })));
  out.currentAfter = as('owner', () => service.current())?.capture ?? null;
  // omitted deterministic guards (AUTHORISED capability holder, D1)
  db.exec("UPDATE workers SET status='active' WHERE id='w002'");
  const r3 = f.clock();
  out.omittedGuard_closeRosterWithFabricatedWorker = attempt(() => authorised(() => db.exec(`INSERT INTO wi_roster VALUES('t',${r3},'ghost-a'),('t',${r3},'ghost-b'),('t',${r3},'ghost-c'); INSERT INTO wi_roster_closed VALUES('t',${r3},3,'${'0'.repeat(64)}')`)));
  out.serviceRefusesFabricatedClosedRoster = attempt(() => as('owner', () => service.closeRoster()));
  out.tenantOther_currentAsOtherOwner = (() => { db.exec("INSERT INTO memberships(organisation_id,user_id,role,created_at) VALUES('other','owner','owner','now')"); f.ctx.tenant = 'other'; const v = attempt(() => service.current()); f.ctx.tenant = 't'; return v; })();
  out.auditChain = verifyAuditChain(db, 't').ok;
  R.G = out; db.close();
  assert.match(out.P1_partialPublish, /refused/); assert.equal(out.P1_current, null); assert.match(out.P1_reviewOnUnpublished, /refused/);
  assert.match(out.P3_nonMaterialBeforePublish, /accepted/); assert.match(out.P3_materialBeforePublish, /refused: .*stale/); assert.equal(out.noStaleFallbackCurrent, null);
  for (const k of ['P2_duplicate', 'P2_foreign', 'P2_wrongRevision', 'P4_rawUpdateStaged', 'P4_authorisedUpdateStaged', 'P4_appendAfterPublication', 'PB1_appendClosedRoster', 'PB2_clockRegress', 'PB2_clockSkip', 'PB2_clockDelete', 'PB3_rawPublicationMarker', 'PB3_authorisedStaleMarker', 'PB3_authorisedPartialMarker', 'PB3_authorisedSkippedSequence']) assert.match(out[k], /refused/, k);
});

// ---------------------------------------------------------------- G. process interruption inside identity transactions
test('G SIGKILL inside staging and inside publication transactions on the actual service', async () => {
  const out = [];
  for (const mode of ['stage', 'publish']) {
    const child = fork(fileURLToPath(new URL('../c98/interrupt-child.mjs', import.meta.url)), [ROOT, mode], { stdio: ['ignore', 'pipe', 'inherit', 'ipc'] });
    const [msg] = await once(child, 'message');
    await new Promise(r => setTimeout(r, 150));
    child.kill('SIGKILL'); await once(child, 'exit');
    const db = new Database(msg.path, { readonly: true });
    out.push({ mode, blockedAt: msg.at, stagedRowsForCapture: db.prepare("SELECT count(*) n FROM wi_stage WHERE capture='victim'").get().n,
      captureRow: db.prepare("SELECT count(*) n FROM wi_capture WHERE id='victim'").get().n, publications: db.prepare('SELECT count(*) n FROM wi_publication').get().n,
      current: db.prepare("SELECT capture FROM wi_current WHERE tenant='t'").get()?.capture ?? null, integrity: db.pragma('integrity_check', { simple: true }),
      priorPublicationPreserved: db.prepare("SELECT capture FROM wi_publication WHERE seq=1").get()?.capture ?? null });
    db.close();
    const w = new Database(msg.path); w.pragma('busy_timeout=50');
    out.at(-1).writeLockFreeAfterKill = attempt(() => w.prepare("UPDATE organisations SET timezone='UTC' WHERE id='t'").run().changes);
    w.close(); rmSync(msg.dir, { recursive: true, force: true });
  }
  R.Ginterrupt = out;
  for (const o of out) { assert.equal(o.integrity, 'ok'); assert.equal(o.priorPublicationPreserved, 'seed'); assert.match(o.writeLockFreeAfterKill, /accepted/); }
  assert.equal(out[0].stagedRowsForCapture, 0); assert.equal(out[0].captureRow, 0); assert.equal(out[1].publications, 1);
});

test('G-race: a second process or connection cannot obtain the identity writer for an existing fixture (supported API)', async () => {
  const scratch = openWorkerIdentityScratch(ROOT, { isolatedTest: true });
  try {
    const out = {};
    const second = createDb(scratch.path);
    out.secondConnectionInstall = attempt(() => installWorkerIdentityTestSchema(second, { isolatedTest: true }));
    out.secondConnectionService = attempt(() => createWorkerIdentityService(second, { enabled: true, authenticatedContext: () => ({}), readiness: () => ({}) }).closeRoster());
    out.secondConnectionRawIdentityInsert = attempt(() => second.exec("INSERT INTO wi_clock VALUES('t',1)"));
    second.close();
    const code = `import {createDb} from '${new URL('../../../../src/db.js', import.meta.url).pathname}';
      import {installWorkerIdentityTestSchema} from '${new URL('../../../../src/worker-identity-schema.js', import.meta.url).pathname}';
      const db=createDb(process.argv[1]); try{installWorkerIdentityTestSchema(db,{isolatedTest:true});console.log('accepted')}catch(e){console.log('refused: '+e.message)}`;
    const { spawnSync } = await import('node:child_process');
    out.secondProcessInstall = spawnSync(process.execPath, ['--input-type=module', '-e', code, scratch.path], { encoding: 'utf8' }).stdout.trim();
    R.Grace = out;
    for (const v of Object.values(out)) assert.match(v, /refused/);
  } finally { scratch.close(); }
});

// ---------------------------------------------------------------- H. authority and audit
test('H authority, sessions, incarnations, expiry, replay and typed decisions', async () => {
  const f = fixture({ workers: 2 }); const { db, service, as, appoint, decide, authorised, ctx } = f; const out = {};
  f.publishAll('c1');
  ctx.tenant = 'other'; out.foreignTenantContext = attempt(() => service.current()); ctx.tenant = 't';
  db.exec("UPDATE user_sessions SET expires_at='2000-01-01T00:00:00.000Z' WHERE id='member1'");
  out.expiredSession = attempt(() => as('member1', () => service.current()));
  ctx.session = 'rev1'; out.sessionOfAnotherUser = attempt(() => as('owner', () => service.current())); ctx.session = null;
  db.exec("UPDATE user_sessions SET created_at='2000-01-01T00:00:00.000Z' WHERE id='owner'");
  out.ancientSessionStillAccepted = attempt(() => as('owner', () => service.current()));
  out.issuanceExtraTimeField = attempt(() => as('owner', () => service.issueAppointment({ id: 'x', reviewer: 'rev1', expires: Date.now() + 1e5, reviewDue: Date.now() + 1e5, issued: 0 })));
  out.issuanceByManager = attempt(() => as('rev1', () => service.issueAppointment({ id: 'x', reviewer: 'rev2', expires: Date.now() + 1e5, reviewDue: Date.now() + 1e5 })));
  out.issuanceToMember = attempt(() => appoint('x', 'member1'));
  out.issuanceToSelf = attempt(() => appoint('x', 'owner'));
  out.issuanceDueAfterExpiry = attempt(() => as('owner', () => service.issueAppointment({ id: 'x', reviewer: 'rev1', expires: Date.now() + 1e5, reviewDue: Date.now() + 2e5 })));
  out.issuanceOverOneYear = attempt(() => appoint('x', 'rev1', 367 * 86400000));
  out.issuanceToAdmin = attempt(() => appoint('gA', 'admin1'));
  appoint('g1', 'rev1');
  // R ≠ A: a reviewer cannot review the subject they are linked to (service), and the database CHECK refuses it
  db.exec("UPDATE workers SET user_id='rev1' WHERE id='w001'"); f.publishAll('c-link');
  out.reviewOwnLinkedSubject = attempt(() => as('rev1', () => service.openReview({ id: 'rSelf', subject: 'w001', appointment: 'g1' })));
  // membership deletion and reinstatement
  db.exec("DELETE FROM memberships WHERE organisation_id='t' AND user_id='rev1'");
  out.afterMembershipDelete = attempt(() => as('rev1', () => service.openReview({ id: 'rA', subject: 'w000', appointment: 'g1' })));
  db.exec("INSERT INTO memberships(organisation_id,user_id,role,created_at) VALUES('t','rev1','manager','now')");
  out.oldAppointmentAfterReinstatement = attempt(() => as('rev1', () => service.openReview({ id: 'rA', subject: 'w000', appointment: 'g1' })));
  appoint('g1b', 'rev1');
  out.newAppointmentGeneration = db.prepare("SELECT reviewer_generation g FROM wi_appointment WHERE id='g1b'").get().g;
  // role change ends incarnation
  appoint('g2', 'rev2'); db.exec("UPDATE memberships SET role='admin' WHERE organisation_id='t' AND user_id='rev2'");
  out.afterRoleChange = attempt(() => as('rev2', () => service.openReview({ id: 'rB', subject: 'w000', appointment: 'g2' })));
  // organisation status loss
  db.exec("UPDATE organisations SET status='suspended' WHERE id='t'");
  out.suspendedOrganisation = attempt(() => as('owner', () => service.current()));
  out.periodsEndedByOrganisation = db.prepare("SELECT count(*) n FROM wi_period p WHERE tenant='t' AND EXISTS(SELECT 1 FROM wi_period_end e WHERE (e.tenant,e.actor,e.generation)=(p.tenant,p.actor,p.generation))").get().n === db.prepare("SELECT count(*) n FROM wi_period WHERE tenant='t'").get().n;
  db.exec("UPDATE organisations SET status='active' WHERE id='t'");
  out.oldAppointmentAfterOrgReactivation = attempt(() => as('rev1', () => service.openReview({ id: 'rC', subject: 'w000', appointment: 'g1b' })));
  f.publishAll('c-after-reactivation'); // organisation status and membership changes are material: the clock advanced
  appoint('g3', 'rev1'); appoint('g4', 'rev2');
  // expiry and review due
  appoint('short', 'rev1', 80); await new Promise(r => setTimeout(r, 120));
  out.expiredAppointment = attempt(() => as('rev1', () => service.openReview({ id: 'rD', subject: 'w000', appointment: 'short' })));
  appoint('due', 'rev1', 3_600_000, 80); await new Promise(r => setTimeout(r, 120));
  out.reviewDueBeforeExpiry = attempt(() => as('rev1', () => service.openReview({ id: 'rE', subject: 'w000', appointment: 'due' })));
  // typed decisions, per-subject generation, replay
  out.decision1 = decide('rev1', 'd1', 'w000', 'g3');
  out.decisionOtherSubject = decide('rev2', 'd2', 'w001', 'g4');
  out.decision2SameSubject = decide('rev2', 'd3', 'w000', 'g4');
  out.replaySame = attempt(() => as('rev1', () => service.finalise({ review: 'd1', disposition: 'supported' })));
  out.replayConflicting = attempt(() => as('rev1', () => service.finalise({ review: 'd1', disposition: 'refused' })));
  out.decisionAllCandidatesRefusedButSupported = attempt(() => decide('rev1', 'd4', 'w000', 'g3', null, 'refused', 'supported'));
  db.exec("UPDATE users SET status='suspended' WHERE id='rev1'");
  out.replayAfterAccountLoss = attempt(() => as('rev1', () => service.finalise({ review: 'd1', disposition: 'supported' })));
  out.historicalDecisionSurvives = db.prepare("SELECT count(*) n FROM wi_decision WHERE review='d1'").get().n;
  // direct relational substitutions (AUTHORISED capability holder)
  const d = db.prepare("SELECT * FROM wi_decision WHERE review='d2'").get();
  const vals = r => Object.values(r);
  out.sub_decisionWrongAuditAction = attempt(() => authorised(() => db.prepare('INSERT INTO wi_decision VALUES(' + Array(15).fill('?').join(',') + ')').run(...vals({ ...d, generation: 2, audit: db.prepare("SELECT audit FROM wi_appointment WHERE id='g4'").get().audit }))));
  out.sub_decisionWrongReviewerGeneration = attempt(() => authorised(() => db.prepare('INSERT INTO wi_decision VALUES(' + Array(15).fill('?').join(',') + ')').run(...vals({ ...d, generation: 2, reviewer_generation: 9 }))));
  out.sub_decisionIssuerMismatch = attempt(() => authorised(() => db.prepare('INSERT INTO wi_decision VALUES(' + Array(15).fill('?').join(',') + ')').run(...vals({ ...d, generation: 2, issuer: 'rev2' }))));
  out.sub_appointmentByNonOwner = attempt(() => authorised(() => db.exec("INSERT INTO wi_appointment SELECT tenant,'forged',reviewer,reviewer_generation,issuer,issuer_generation,scope,issued,expires,review_due,audit FROM wi_appointment WHERE id='g4'")));
  out.sub_appointmentReusedAudit = attempt(() => authorised(() => db.exec("INSERT INTO wi_appointment SELECT tenant,'forged2',issuer,issuer_generation,reviewer,reviewer_generation,scope,issued,expires,review_due,audit FROM wi_appointment WHERE id='g4'")));
  out.sub_appointmentUpdateImmutable = attempt(() => authorised(() => db.prepare("UPDATE wi_appointment SET issued=0 WHERE id='g4'").run()));
  out.sub_backdatedAppointmentInsertViaAuthorised = attempt(() => authorised(() => {
    const a = db.prepare("SELECT * FROM wi_appointment WHERE id='g4'").get();
    const ev = appendAuditLog(db, { organisation_id: 't', user_id: a.issuer, user_role: 'owner', module: 'worker_identity', action: 'worker_identity.appointment', entity_type: 'worker_identity', entity_id: 'backdated', metadata: {} }).id;
    db.prepare('INSERT INTO wi_appointment VALUES(?,?,?,?,?,?,?,?,?,?,?)').run('t', 'backdated', a.issuer, a.issuer_generation, a.reviewer, a.reviewer_generation, 'identity_review', 0, a.expires, a.review_due, ev);
  }));
  out.sub_reviewRequesterEqualsReviewer = attempt(() => authorised(() => db.exec("INSERT INTO wi_review SELECT tenant,'rr',subject,publication,capture,revision,reviewer,reviewer_generation,appointment,reviewer,reviewer_generation,NULL FROM wi_review WHERE id='d1'")));
  out.rawDecisionUpdate = attempt(() => db.exec("UPDATE wi_decision SET disposition='refused'"));
  out.auditChain = verifyAuditChain(db, 't').ok;
  R.H = out; db.close();
  for (const k of ['foreignTenantContext', 'expiredSession', 'sessionOfAnotherUser', 'issuanceExtraTimeField', 'issuanceByManager', 'issuanceToMember', 'issuanceToSelf', 'issuanceDueAfterExpiry', 'issuanceOverOneYear', 'afterMembershipDelete', 'oldAppointmentAfterReinstatement', 'afterRoleChange', 'suspendedOrganisation', 'oldAppointmentAfterOrgReactivation', 'expiredAppointment', 'reviewDueBeforeExpiry', 'replayConflicting', 'replayAfterAccountLoss', 'sub_decisionWrongAuditAction', 'sub_decisionWrongReviewerGeneration', 'sub_decisionIssuerMismatch', 'sub_appointmentByNonOwner', 'sub_appointmentReusedAudit', 'sub_appointmentUpdateImmutable', 'sub_reviewRequesterEqualsReviewer', 'rawDecisionUpdate', 'reviewOwnLinkedSubject']) assert.match(out[k], /refused/, k);
  assert.equal(out.decision1, 1); assert.equal(out.decisionOtherSubject, 1); assert.equal(out.decision2SameSubject, 2); assert.equal(out.newAppointmentGeneration, 2);
  assert.equal(out.historicalDecisionSurvives, 1); assert.equal(out.auditChain, true);
});

// ---------------------------------------------------------------- I. candidate accounting
test('I candidate accounting bound to the published roster', () => {
  const f = fixture({ workers: 3 }); const { db, service, as, appoint, authorised, workers } = f; const out = {};
  f.publishAll('c'); appoint('g1', 'rev1'); appoint('g2', 'rev2');
  as('rev1', () => service.openReview({ id: 'r1', subject: 'w000', appointment: 'g1' }));
  out.foreignCandidate = attempt(() => as('rev1', () => service.recordDisposition({ review: 'r1', worker: 'ghost', result: 'supported' })));
  out.invalidVocabulary = attempt(() => as('rev1', () => service.recordDisposition({ review: 'r1', worker: 'w000', result: '' })));
  for (const w of workers().slice(0, 2)) as('rev1', () => service.recordDisposition({ review: 'r1', worker: w, result: 'supported' }));
  out.missingCandidate = attempt(() => as('rev1', () => service.finalise({ review: 'r1', disposition: 'supported' })));
  as('rev1', () => service.recordDisposition({ review: 'r1', worker: 'w002', result: 'unresolved' }));
  out.unresolvedCandidate = attempt(() => as('rev1', () => service.finalise({ review: 'r1', disposition: 'supported' })));
  as('rev1', () => service.recordDisposition({ review: 'r1', worker: 'w002', result: 'refused' }));
  out.successorBeforeFinal = attempt(() => as('rev2', () => service.openReview({ id: 'r2', subject: 'w000', appointment: 'g2', prior: 'r1' })));
  out.finalise = attempt(() => as('rev1', () => service.finalise({ review: 'r1', disposition: 'supported' })));
  out.postFinalServiceUpsert = attempt(() => as('rev1', () => service.recordDisposition({ review: 'r1', worker: 'w000', result: 'refused' })));
  for (const [k, sql] of [['INSERT', "INSERT INTO wi_disposition SELECT tenant,review,publication,capture,revision,'w9',result FROM wi_disposition LIMIT 1"],
    ['UPDATE', "UPDATE wi_disposition SET result='refused'"], ['DELETE', 'DELETE FROM wi_disposition'],
    ['REPLACE', 'INSERT OR REPLACE INTO wi_disposition SELECT * FROM wi_disposition'],
    ['UPSERT', "INSERT INTO wi_disposition SELECT * FROM wi_disposition WHERE true ON CONFLICT DO UPDATE SET result='refused'"],
    ['finalDelete', 'DELETE FROM wi_final'], ['reviewUpdate', "UPDATE wi_review SET subject='w001'"]])
    out['postFinalAuthorised_' + k] = attempt(() => authorised(() => db.exec(sql)));
  out.successorSameReviewer = attempt(() => as('rev1', () => service.openReview({ id: 'r3', subject: 'w000', appointment: 'g1', prior: 'r1' })));
  out.successorOtherSubject = attempt(() => as('rev2', () => service.openReview({ id: 'r4', subject: 'w001', appointment: 'g2', prior: 'r1' })));
  out.successorValid = attempt(() => as('rev2', () => service.openReview({ id: 'r5', subject: 'w000', appointment: 'g2', prior: 'r1' })));
  out.successorPriorColumn = db.prepare("SELECT prior FROM wi_review WHERE id='r5'").get()?.prior ?? null;
  // omitted DB guard: successor whose prior is not finalised, via AUTHORISED capability
  as('rev2', () => service.openReview({ id: 'open1', subject: 'w001', appointment: 'g2' }));
  out.omittedGuard_successorOfUnfinalisedPrior = attempt(() => authorised(() => db.exec("INSERT INTO wi_review SELECT tenant,'r6',subject,publication,capture,revision,requester,requester_generation,appointment,reviewer,reviewer_generation,'r5' FROM wi_review WHERE id='open1'")));
  // material roster change: candidate universe no longer current
  db.exec("INSERT INTO workers(id,organisation_id,full_name,created_at,updated_at) VALUES('w003','t','new','now','now')");
  out.reviewAfterRosterGrows = attempt(() => as('rev2', () => service.recordDisposition({ review: 'r5', worker: 'w000', result: 'supported' })));
  out.dispositionForPostPublicationWorker = attempt(() => authorised(() => db.exec("INSERT INTO wi_disposition SELECT tenant,'r5',publication,capture,revision,'w003','supported' FROM wi_review WHERE id='r5'")));
  // authority loss before finalisation
  f.publishAll('c2'); appoint('g5', 'rev2');
  as('rev2', () => service.openReview({ id: 'r7', subject: 'w001', appointment: 'g5' }));
  for (const w of workers()) as('rev2', () => service.recordDisposition({ review: 'r7', worker: w, result: 'supported' }));
  db.exec("UPDATE memberships SET status='suspended' WHERE organisation_id='t' AND user_id='rev2'");
  out.finaliseAfterAuthorityLoss = attempt(() => as('rev2', () => service.finalise({ review: 'r7', disposition: 'supported' })));
  R.I = out; db.close();
  for (const k of ['foreignCandidate', 'invalidVocabulary', 'missingCandidate', 'unresolvedCandidate', 'successorBeforeFinal', 'postFinalServiceUpsert', 'successorSameReviewer', 'successorOtherSubject', 'reviewAfterRosterGrows', 'dispositionForPostPublicationWorker', 'finaliseAfterAuthorityLoss']) assert.match(out[k], /refused/, k);
  for (const k of Object.keys(out).filter(k => k.startsWith('postFinalAuthorised_'))) assert.match(out[k], /refused/, k);
  assert.match(out.finalise, /accepted/); assert.match(out.successorValid, /accepted/);
});

// ---------------------------------------------------------------- J. lifecycle and representative restrictions
test('J lifecycle edges, case-scoped retirement, privacy across U/C/D and representative refusal', () => {
  const f = fixture({ workers: 4 }); const { db, service, as, appoint, decide } = f; const out = {};
  f.publishAll('c'); appoint('g1', 'rev1'); appoint('g2', 'rev2');
  const tr = (actor, req) => attempt(() => as(actor, () => service.transition({ appointment: actor === 'rev1' ? 'g1' : 'g2', ...req })));
  const head = s => db.prepare("SELECT revision,identity,status FROM wi_head WHERE tenant='t' AND subject=?").get(s) ?? null;
  const cs = c => db.prepare("SELECT revision,status FROM wi_case_event WHERE case_id=? ORDER BY revision DESC").get(c);
  out.representativeReceive = attempt(() => as('req1', () => service.receive({ id: 'x', subject: 'w000' })));
  // inadmissible and withdrawal paths
  as('req3', () => service.receive({ id: 'ia', subject: 'w003' })); out.inadmissible = tr('rev1', { caseId: 'ia', expected: 1, expectedHead: null, action: 'inadmissible' });
  as('req3', () => service.receive({ id: 'wd', subject: 'w003' })); out.withdrawIntake = attempt(() => as('req3', () => service.transition({ caseId: 'wd', expected: 1, expectedHead: null, action: 'withdraw' })));
  as('req3', () => service.receive({ id: 'wo', subject: 'w003' })); tr('rev1', { caseId: 'wo', expected: 1, expectedHead: null, action: 'admit' });
  out.withdrawOpen = attempt(() => as('req3', () => service.transition({ caseId: 'wo', expected: 2, expectedHead: null, action: 'withdraw' })));
  out.withdrawByOther = (() => { as('req3', () => service.receive({ id: 'wx', subject: 'w003' })); return attempt(() => as('req2', () => service.transition({ caseId: 'wx', expected: 1, expectedHead: null, action: 'withdraw' }))); })();
  // distinct for w000 -> X, continuity for w001 -> X
  const establish = (req, subject, caseId, action, target, reviewer = 'rev1') => {
    as(req, () => service.receive({ id: caseId, subject }));
    tr(reviewer, { caseId, expected: 1, expectedHead: null, action: 'admit' });
    decide(reviewer, 'rv-' + caseId, subject, reviewer === 'rev1' ? 'g1' : 'g2', caseId, undefined, undefined, { action, target }, action === 'continuity' ? ['w000'] : []);
    return tr(reviewer, { caseId, expected: 2, expectedHead: null, action, target, review: 'rv-' + caseId });
  };
  out.distinct = establish('req0', 'w000', 'e0', 'distinct', 'X');
  // CP100: an unanchored continuity intent is now refused at finalisation (no supported peer anchors NOPE); the
  // distinct-Y review is a separate review because intent pins one action and target.
  out.continuityUnanchored = (() => { as('req2', () => service.receive({ id: 'e2bad', subject: 'w002' })); tr('rev1', { caseId: 'e2bad', expected: 1, expectedHead: null, action: 'admit' }); return attempt(() => decide('rev1', 'rv-e2bad-cont', 'w002', 'g1', 'e2bad', undefined, undefined, { action: 'continuity', target: 'NOPE' }, [])); })();
  decide('rev1', 'rv-e2bad', 'w002', 'g1', 'e2bad', undefined, undefined, { action: 'distinct', target: 'Y' }, []);
  out.continuity = establish('req1', 'w001', 'e1', 'continuity', 'X');
  out.distinctWithoutReview = (() => { as('req3', () => service.receive({ id: 'nr', subject: 'w003' })); tr('rev1', { caseId: 'nr', expected: 1, expectedHead: null, action: 'admit' }); return tr('rev1', { caseId: 'nr', expected: 2, expectedHead: null, action: 'distinct', target: 'Q', review: 'rv-e0' }); })();
  // second establishment of w002 distinct Y as anchor for corrections
  out.distinctY = tr('rev1', { caseId: 'e2bad', expected: 2, expectedHead: null, action: 'distinct', target: 'Y', review: 'rv-e2bad' });
  // dispute w000 on X, receive while disputed, withdraw keeps hold
  as('req0', () => service.receive({ id: 'd0', subject: 'w000' }));
  out.disputeWrongTarget = tr('rev2', { caseId: 'd0', expected: 1, expectedHead: 1, action: 'dispute', target: 'Y' });
  out.dispute = tr('rev2', { caseId: 'd0', expected: 1, expectedHead: 1, action: 'dispute', target: 'X' });
  out.receiveWhileDisputed = attempt(() => as('req0', () => service.receive({ id: 'd0b', subject: 'w000' })));
  out.join = attempt(() => as('req0', () => service.transition({ caseId: 'd0', expected: 2, expectedHead: 2, action: 'join' })));
  out.withdrawDisputed = attempt(() => as('req0', () => service.transition({ caseId: 'd0', expected: 3, expectedHead: 2, action: 'withdraw' })));
  out.holdSurvivesWithdrawal = db.prepare("SELECT count(*) n FROM wi_outstanding WHERE case_id='d0'").get().n;
  out.caseStatusAfterWithdrawal = cs('d0').status;
  // X also held? w001 continuity on X is not disputed; single-case adjudication allowed
  decide('rev1', 'rv-d0', 'w000', 'g1', 'd0', undefined, undefined, { action: 'reaffirm', target: 'X' }, []);
  out.reaffirmByEstablishingAdjudicator = tr('rev1', { caseId: 'd0', expected: 4, expectedHead: 2, action: 'reaffirm', target: 'X', review: 'rv-d0' });
  decide('rev2', 'rv2-d0', 'w000', 'g2', 'd0', undefined, undefined, { action: 'correct', target: 'Y' }, ['w002']);
  out.correctToExistingAnchor = tr('rev2', { caseId: 'd0', expected: 4, expectedHead: 2, action: 'correct', target: 'Y', review: 'rv2-d0' });
  out.releaseAfterOutcome = db.prepare("SELECT count(*) n FROM wi_outstanding WHERE case_id='d0'").get().n;
  // dispute w001 on X then correct_distinct to new Z; X then unheld and no longer any head -> retire via that case only
  as('req1', () => service.receive({ id: 'd1', subject: 'w001' }));
  tr('rev2', { caseId: 'd1', expected: 1, expectedHead: 1, action: 'dispute', target: 'X' });
  decide('rev2', 'rv-d1', 'w001', 'g2', 'd1', undefined, undefined, { action: 'correct_distinct', target: 'Z' }, []);
  out.correctDistinctNewIdentity = tr('rev2', { caseId: 'd1', expected: 2, expectedHead: 2, action: 'correct_distinct', target: 'Z', review: 'rv-d1' });
  out.retireViaUnrelatedResolvedCase = attempt(() => as('rev1', () => service.supersede({ caseId: 'e0', revision: 3, identity: 'X', appointment: 'g1' })));
  out.retireViaOtherSubjectsEstablishment = attempt(() => as('rev1', () => service.supersede({ caseId: 'e1', revision: 3, identity: 'X', appointment: 'g1' })));
  out.retireCurrentHeadIdentity = attempt(() => as('rev2', () => service.supersede({ caseId: 'd1', revision: 3, identity: 'Z', appointment: 'g2' })));
  out.retireByNonOutcomeReviewer = attempt(() => as('rev1', () => service.supersede({ caseId: 'd1', revision: 3, identity: 'X', appointment: 'g1' })));
  out.retireCaseScoped = attempt(() => as('rev2', () => service.supersede({ caseId: 'd1', revision: 3, identity: 'X', appointment: 'g2' })));
  out.retireAgainViaOtherScopedCase = attempt(() => as('rev2', () => service.supersede({ caseId: 'd0', revision: 5, identity: 'X', appointment: 'g2' })));
  // privacy: suppressed on a confirmed subject, unknown on an unresolved subject
  as('req3', () => service.receive({ id: 'pu', subject: 'w003' })); tr('rev1', { caseId: 'pu', expected: 1, expectedHead: null, action: 'admit' });
  out.privacyByManager = attempt(() => as('rev1', () => service.restrictPrivacy({ subject: 'w003', status: 'unknown' })));
  out.privacyUnknownU = attempt(() => as('owner', () => service.restrictPrivacy({ subject: 'w003', status: 'unknown' })));
  out.establishUnderUnknown = tr('rev1', { caseId: 'pu', expected: 2, expectedHead: null, action: 'distinct', target: 'W', review: 'rv-e0' });
  out.reviewUnderUnknownTenantWide = attempt(() => as('rev1', () => service.openReview({ id: 'pr', subject: 'w002', appointment: 'g1' })));
  out.closeRosterAfterAnyPrivacyRow = attempt(() => as('owner', () => service.closeRoster()));
  out.privacySuppressedC = attempt(() => as('owner', () => service.restrictPrivacy({ subject: 'w002', status: 'suppressed' })));
  out.privacyAfterSuppressed = attempt(() => as('owner', () => service.restrictPrivacy({ subject: 'w002', status: 'unknown' })));
  as('req2', () => service.receive({ id: 'pd', subject: 'w002' }));
  out.disputeUnderSuppressed = tr('rev2', { caseId: 'pd', expected: 1, expectedHead: 1, action: 'dispute', target: 'Y' });
  out.reaffirmUnderSuppressed = tr('rev1', { caseId: 'pd', expected: 2, expectedHead: 2, action: 'reaffirm', target: 'Y', review: 'rv-e0' });
  out.headsAfterPrivacy = { w002: head('w002'), w003: head('w003') };
  out.rawCaseEventByNonAdjudicator = attempt(() => f.authorised(() => db.exec("INSERT INTO wi_case_event VALUES('t','pd',3,2,'member1',1,'reaffirm','resolved')")));
  out.auditChain = verifyAuditChain(db, 't').ok;
  R.J = out; db.close();
  for (const k of ['representativeReceive', 'withdrawByOther', 'continuityUnanchored', 'distinctWithoutReview', 'disputeWrongTarget', 'receiveWhileDisputed', 'reaffirmByEstablishingAdjudicator', 'retireViaUnrelatedResolvedCase', 'retireViaOtherSubjectsEstablishment', 'retireCurrentHeadIdentity', 'retireByNonOutcomeReviewer', 'retireAgainViaOtherScopedCase', 'closeRosterAfterAnyPrivacyRow', 'privacyByManager', 'establishUnderUnknown', 'reviewUnderUnknownTenantWide', 'privacyAfterSuppressed', 'reaffirmUnderSuppressed', 'rawCaseEventByNonAdjudicator']) assert.match(out[k], /refused/, k);
  for (const k of ['inadmissible', 'withdrawIntake', 'withdrawOpen', 'distinct', 'continuity', 'distinctY', 'dispute', 'join', 'withdrawDisputed', 'correctToExistingAnchor', 'correctDistinctNewIdentity', 'retireCaseScoped', 'privacyUnknownU', 'privacySuppressedC']) assert.match(out[k], /accepted/, k);
  assert.equal(out.holdSurvivesWithdrawal, 1); assert.equal(out.caseStatusAfterWithdrawal, 'disputed'); assert.equal(out.releaseAfterOutcome, 0);
});

// ---------------------------------------------------------------- K. overlapping cases
test('K overlapping-case component resolution on the actual service', () => {
  const f = fixture({ workers: 4 }); const { db, service, as, appoint, decide } = f; const out = {};
  f.publishAll('c'); appoint('g1', 'rev1'); appoint('g2', 'rev2');
  const tr = (actor, req) => attempt(() => as(actor, () => service.transition({ appointment: actor === 'rev1' ? 'g1' : 'g2', ...req })));
  const establish = (req, subject, caseId, action, target) => { as(req, () => service.receive({ id: caseId, subject })); tr('rev1', { caseId, expected: 1, expectedHead: null, action: 'admit' }); decide('rev1', 'rv-' + caseId, subject, 'g1', caseId, undefined, undefined, { action, target }, action === 'continuity' ? ['w000'] : []); return tr('rev1', { caseId, expected: 2, expectedHead: null, action, target, review: 'rv-' + caseId }); };
  establish('req0', 'w000', 'e0', 'distinct', 'X'); establish('req1', 'w001', 'e1', 'continuity', 'X'); establish('req2', 'w002', 'e2', 'continuity', 'X'); establish('req3', 'w003', 'e3', 'distinct', 'W');
  for (const [req, s, c, id] of [['req0', 'w000', 'd0', 'X'], ['req1', 'w001', 'd1', 'X'], ['req3', 'w003', 'd3', 'W']]) { as(req, () => service.receive({ id: c, subject: s })); tr('rev1', { caseId: c, expected: 1, expectedHead: 1, action: 'dispute', target: id }); }
  for (const [s, c] of [['w000', 'd0'], ['w001', 'd1']]) decide('rev2', 'rv-' + c, s, 'g2', c, undefined, undefined, { action: 'reaffirm', target: 'X' }, []);
  const items = ['d0', 'd1'].map(c => ({ caseId: c, expected: 2, expectedHead: 2, action: 'reaffirm', target: 'X', review: 'rv-' + c }));
  out.singleCaseWhileOverlapping = tr('rev2', { ...items[0] });
  out.missingMember = attempt(() => as('rev2', () => service.resolveComponent({ seed: 'd0', items: items.slice(0, 1).map(i => ({ ...i, appointment: 'g2' })) })));
  out.coordinatorWithoutAppointment = attempt(() => as('admin1', () => service.resolveComponent({ seed: 'd0', items: items.map(i => ({ ...i, appointment: 'g2' })) })));
  out.establishingAdjudicatorResolves = attempt(() => as('rev1', () => service.resolveComponent({ seed: 'd0', items: items.map(i => ({ ...i, appointment: 'g1' })) })));
  // newly overlapping case during preparation: w002 (also on X) disputed after items were prepared
  as('req2', () => service.receive({ id: 'd2', subject: 'w002' })); tr('rev1', { caseId: 'd2', expected: 1, expectedHead: 1, action: 'dispute', target: 'X' });
  out.newOverlapDuringPreparation = attempt(() => as('rev2', () => service.resolveComponent({ seed: 'd0', items: items.map(i => ({ ...i, appointment: 'g2' })) })));
  decide('rev2', 'rv-d2', 'w002', 'g2', 'd2', undefined, undefined, { action: 'reaffirm', target: 'X' }, []);
  const all3 = [...items, { caseId: 'd2', expected: 2, expectedHead: 2, action: 'reaffirm', target: 'X', review: 'rv-d2' }].map(i => ({ ...i, appointment: 'g2' }));
  out.staleMemberRollsBackBatch = attempt(() => as('rev2', () => service.resolveComponent({ seed: 'd0', items: [all3[0], all3[1], { ...all3[2], expected: 1 }] })));
  out.noPartialEffects = { releases: db.prepare('SELECT count(*) n FROM wi_release').get().n, outcomes: db.prepare("SELECT count(*) n FROM wi_case_outcome WHERE case_id IN ('d0','d1','d2')").get().n, resolvedEvents: db.prepare("SELECT count(*) n FROM wi_case_event WHERE status='resolved' AND case_id IN ('d0','d1','d2')").get().n };
  out.resolve = attempt(() => as('rev2', () => service.resolveComponent({ seed: 'd0', items: all3 })));
  out.after = { releases: db.prepare('SELECT count(*) n FROM wi_release').get().n, perCaseOutcomes: db.prepare("SELECT count(*) n FROM wi_case_outcome WHERE case_id IN ('d0','d1','d2')").get().n, independentHoldKept: db.prepare("SELECT count(*) n FROM wi_outstanding WHERE case_id='d3' AND identity='W'").get().n };
  out.secondAdjudicatorAfterResolution = attempt(() => as('rev1', () => service.resolveComponent({ seed: 'd0', items: all3.map(i => ({ ...i, appointment: 'g1' })) })));
  out.rawReleaseWithoutOutcome = attempt(() => f.authorised(() => db.exec("INSERT INTO wi_release SELECT tenant,case_id,identity,1 FROM wi_hold WHERE case_id='d3'")));
  out.noDeadlineColumns = db.prepare("SELECT count(*) n FROM pragma_table_info('wi_case') WHERE name LIKE '%due%' OR name LIKE '%deadline%'").get().n;
  R.K = out; db.close();
  for (const k of ['singleCaseWhileOverlapping', 'missingMember', 'coordinatorWithoutAppointment', 'newOverlapDuringPreparation', 'staleMemberRollsBackBatch', 'secondAdjudicatorAfterResolution', 'rawReleaseWithoutOutcome']) assert.match(out[k], /refused/, k);
  assert.deepEqual(out.noPartialEffects, { releases: 0, outcomes: 0, resolvedEvents: 0 }); assert.match(out.resolve, /accepted/);
  assert.deepEqual(out.after, { releases: 3, perCaseOutcomes: 3, independentHoldKept: 1 });
});

// ---------------------------------------------------------------- L. representative application writers (verbatim src SQL)
test('L verbatim application writer statements advance the identity clock only when material', () => {
  const f = fixture({ workers: 2 }); const { db } = f; f.publishAll('c');
  const now = 'now'; const out = {};
  const run = (label, sql, ...args) => { const before = f.clock(); let r; try { r = db.prepare(sql).run(...args).changes; } catch (e) { out[label] = { error: e.message.slice(0, 80) }; return; } out[label] = { changes: r, clockDelta: f.clock() - before }; };
  const S = JSON.parse(readFileSync(new URL('../c98/writer-sql.json', import.meta.url), 'utf8'));
  const q = loc => S[loc][0];
  run('server.js:3994 worker insert', q('src/server.js:3994'), 'w100', 't', 'n', 'e@x', 'p', 'r', 'employee', 'L1', 'onboarding', 'citizen', now, now);
  run('saas-platform.js:860 contact (non-material)', q('src/saas-platform.js:860'), 'Lead', '0411', null, now, 'w000', 't');
  run('server.js:3942 work-rights status', q('src/server.js:3942'), 'verified', 100, 1, 'active', 'verified', now, now, 'w000', 't');
  run('server.js:4281 self-onboarding (material)', q('src/server.js:4281'), 'n', 'e', 'p', 'citizen', null, null, null, now, now, now, 'w001', 't');
  run('team-accounts.js:63 team removal', q('src/team-accounts.js:63'), now, 't', 'req1');
  run('team-accounts.js:103 invite acceptance link', q('src/team-accounts.js:103'), 'member1', 'm@x', now, 'w100', 't');
  run('server.js:4000 document insert', q('src/server.js:4000'), 'doc1', 'w000', 'passport', 1, now, now);
  run('server.js:4104 document review', q('src/server.js:4104'), 'verified', 'ref', null, null, null, null, 'owner', now, now, 'doc1');
  run('server.js:3889 compliance insert', q('src/server.js:3889'), 'cr1', 't', 'w000', 'id_check', 'identity', 'ID', 'manual', null, null, null, '{}', now, now);
  run('server.js:4047 compliance update', q('src/server.js:4047'), 'verified', 'r', null, null, null, null, 'owner', now, now, now, 'cr1');
  run('server.js:4284 compliance reset', q('src/server.js:4284'), 'w000');
  run('server.js:3572 organisation address (non-material)', S['src/server.js:3572'][1], 'u', '1', 'st', 'sub', 'WA', '6000', 'f', 'manual', now, 't');
  run('server.js:2734 password reset (non-material)', S['src/server.js:2734'][0], 'h', 's', now, 'rev2');
  run('server.js:3169 MFA reset (non-material)', q('src/server.js:3169'), null, now, 'rev2');
  run('team-accounts.js:51 role change', q('src/team-accounts.js:51'), 'admin', 't', 'rev2');
  run('team-accounts.js:62 membership removal', q('src/team-accounts.js:62'), 't', 'rev2');
  run('saas-platform.js:256 erasure', q('src/saas-platform.js:256'), now, 'w001', 't');
  run('saas-platform.js:257 document deletion', q('src/saas-platform.js:257'), 'w000');
  run('business-ops.js:47 data acknowledgement (optional columns absent in core bootstrap)', q('src/business-ops.js:47'), now, 'owner', 'n', now, 'w000', 't');
  run('server.js:2802 account deletion', q('src/server.js:2802'), 'member1');
  run('server.js:2799 organisation deletion', q('src/server.js:2799'), 't');
  out.periodEnds = db.prepare('SELECT count(*) n FROM wi_period_end').get().n;
  R.L = out; db.close();
  for (const k of ['saas-platform.js:860 contact (non-material)', 'server.js:3572 organisation address (non-material)', 'server.js:2734 password reset (non-material)', 'server.js:3169 MFA reset (non-material)']) assert.equal(out[k].clockDelta, 0, k);
  for (const k of ['server.js:3994 worker insert', 'server.js:3942 work-rights status', 'server.js:4281 self-onboarding (material)', 'team-accounts.js:63 team removal', 'server.js:4000 document insert', 'server.js:4104 document review', 'server.js:3889 compliance insert', 'server.js:4047 compliance update', 'saas-platform.js:256 erasure']) assert.ok(out[k].clockDelta >= 1, k);
});

// ---------------------------------------------------------------- M. roster boundary 199/200/201
test('M full roster boundary 199/200/201 with no truncation; ordinary operations continue above 200', () => {
  const out = {};
  for (const n of [199, 200, 201]) {
    const f = fixture({ workers: 0 }); const { db, service, as, appoint } = f;
    const put = db.prepare("INSERT INTO workers(id,organisation_id,user_id,full_name,status,created_at,updated_at) VALUES(?,'t',?,'s',?,'now','now')");
    db.exec("INSERT INTO users(id,email,full_name,password_hash,password_salt,created_at,updated_at) VALUES('subj','s@e','s','x','x','now','now'); INSERT INTO memberships(organisation_id,user_id,role,created_at) VALUES('t','subj','member','now')");
    for (let i = 0; i < n; i++) put.run('w' + String(i).padStart(3, '0'), i === 0 ? 'subj' : null, ['active', 'inactive', 'onboarding', 'archived'][i % 4]);
    const close = attempt(() => as('owner', () => service.closeRoster()));
    const r = { close };
    if (/accepted/.test(close)) {
      const rev = f.clock(); const ids = f.workers();
      r.stagedSubsetRefused = attempt(() => as('owner', () => { service.stage({ id: 's', revision: rev, workers: ids.slice(0, -1) }); return service.publish({ id: 's', expectedSequence: 0 }); }));
      as('owner', () => { service.stage({ id: 'f', revision: rev, workers: ids }); service.publish({ id: 'f', expectedSequence: 0 }); });
      appoint('g', 'rev1');
      as('rev1', () => service.openReview({ id: 'r', subject: 'w000', appointment: 'g' }));
      for (const w of ids.slice(0, -1)) as('rev1', () => service.recordDisposition({ review: 'r', worker: w, result: 'supported' }));
      r.finaliseMissingOne = attempt(() => as('rev1', () => service.finalise({ review: 'r', disposition: 'supported' })));
      as('rev1', () => service.recordDisposition({ review: 'r', worker: ids.at(-1), result: 'refused' }));
      r.finaliseComplete = attempt(() => as('rev1', () => service.finalise({ review: 'r', disposition: 'supported' })));
      r.rosterCount = db.prepare('SELECT count FROM wi_roster_closed').get().count;
      r.inactiveIncluded = db.prepare("SELECT count(*) n FROM wi_roster r JOIN workers w ON w.id=r.worker WHERE w.status IN ('inactive','archived')").get().n;
    }
    r.ordinaryInsertAbove = attempt(() => db.prepare("INSERT INTO workers(id,organisation_id,full_name,created_at,updated_at) VALUES('extra','t','s','now','now')").run().changes);
    r.ordinaryUpdateAbove = attempt(() => db.prepare("UPDATE workers SET status='active' WHERE id='w001'").run().changes);
    r.identityAbove = attempt(() => as('owner', () => service.closeRoster()));
    out[n] = r; db.close();
  }
  R.M = out;
  assert.match(out[199].close, /accepted/); assert.match(out[200].close, /accepted/); assert.match(out[201].close, /refused: .*exceeds 200/);
  for (const n of [199, 200]) { assert.equal(out[n].rosterCount, n); assert.match(out[n].finaliseMissingOne, /refused/); assert.match(out[n].finaliseComplete, /accepted/); assert.match(out[n].stagedSubsetRefused, /refused/); }
  for (const n of [199, 200, 201]) { assert.match(out[n].ordinaryInsertAbove, /accepted/); assert.match(out[n].ordinaryUpdateAbove, /accepted/); }
});

test.after(() => { if (process.env.C100_RESULTS) writeFileSync(process.env.C100_RESULTS, JSON.stringify({ node: process.version, results: R }, null, 1)); });
