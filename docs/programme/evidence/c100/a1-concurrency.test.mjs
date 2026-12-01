// CP100 independent A1 acceptance (Claude-owned): CP099 scratch-only process enrolment and actual engineered-service
// OS-process races on DURABLE scratch (/tmp on ext4 by default; C100_ROOT overrides). Every racer is a separate OS
// process that connects only through connectWorkerIdentityScratchChild after the parent's authoriseChild handshake.
// Overlap is forced, not hoped for: the first racer announces {holding} from inside its open IMMEDIATE transaction
// (after the service work, before COMMIT) and the second racer is released only after that announcement.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fork, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { mkdtempSync, writeFileSync, copyFileSync, renameSync, statSync, rmSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { createDb, verifyAuditChain } from '../../../../src/db.js';
import { openWorkerIdentityScratch, installWorkerIdentityTestSchema } from '../../../../src/worker-identity-schema.js';
import { createWorkerIdentityService } from '../../../../src/worker-identity.js';

const ROOT = process.env.C100_ROOT ?? '/tmp';
const R = {};
const note = (k, v) => { R[k] = v; };
const CHILD = fileURLToPath(new URL('./a1-child.mjs', import.meta.url));
const APP = fileURLToPath(new URL('./a1-app-writer.mjs', import.meta.url));
const SCHEMA = fileURLToPath(new URL('../../../../src/worker-identity-schema.js', import.meta.url));
const DBJS = fileURLToPath(new URL('../../../../src/db.js', import.meta.url));

function bus(child) {
  const queue = [], waiters = [];
  child.on('message', m => { const i = waiters.findIndex(w => w.pred(m)); if (i >= 0) waiters.splice(i, 1)[0].resolve(m); else queue.push(m); });
  const next = (pred, ms = 20_000) => {
    const i = queue.findIndex(pred); if (i >= 0) return Promise.resolve(queue.splice(i, 1)[0]);
    return new Promise((resolve, reject) => { const w = { pred, resolve }; waiters.push(w); setTimeout(() => { const j = waiters.indexOf(w); if (j >= 0) { waiters.splice(j, 1); reject(new Error('timeout waiting for child message')); } }, ms).unref(); });
  };
  return next;
}
const exited = child => new Promise(r => { if (child.exitCode !== null || child.signalCode !== null) r([child.exitCode, child.signalCode]); else child.once('exit', (c, s) => r([c, s])); });
async function identityChild(scratch) {
  const child = fork(CHILD, [], { stdio: ['ignore', 'inherit', 'inherit', 'ipc'] });
  const next = bus(child);
  scratch.authoriseChild(child);
  const m = await next(x => x.ready || x.connectError);
  if (m.connectError) throw new Error('enrolment refused: ' + m.connectError);
  const run = (c) => { child.send(c); return next(x => x.result); };
  const close = async () => { if (child.connected) child.send('exit'); await exited(child); };
  return { child, next, run, close };
}
async function appWriter(path) {
  const child = fork(APP, [path], { stdio: ['ignore', 'inherit', 'inherit', 'ipc'] });
  const next = bus(child); await next(x => x.ready);
  return { child, next, run: c => { child.send(c); return next(x => x.result); }, close: async () => { if (child.connected) child.send('exit'); await exited(child); } };
}

// Fixture on the parent's scratch connection. P1 (X, distinct), P2 (X, continuity), Q (X, continuity), P3 (Y), P4 (W).
function fixture(scratch) {
  const db = scratch.db;
  db.exec(`INSERT INTO organisations(id,name,slug,created_at,updated_at) VALUES('t','t','t','now','now')`);
  const user = (id, role) => {
    db.prepare("INSERT INTO users(id,email,full_name,password_hash,password_salt,created_at,updated_at) VALUES(?,?,?,'x','x','now','now')").run(id, id + '@example.test', id);
    db.prepare("INSERT INTO memberships(organisation_id,user_id,role,created_at) VALUES('t',?,?,'now')").run(id, role);
    db.prepare("INSERT INTO user_sessions(id,user_id,token_hash,expires_at,created_at,last_seen_at) VALUES(?,?,?,'2099-01-01T00:00:00.000Z','now','now')").run(id, id, id);
  };
  user('owner', 'owner'); for (const r of ['rv1', 'rv2', 'rv3']) user(r, 'manager');
  for (const w of ['S', 'P1', 'P2', 'P3', 'P4', 'Q']) { user('u' + w, 'member'); db.prepare("INSERT INTO workers(id,organisation_id,user_id,full_name,created_at,updated_at) VALUES(?,'t',?,'s','now','now')").run(w, 'u' + w); }
  let actor = 'owner';
  const s = createWorkerIdentityService(db, { enabled: true, authenticatedContext: () => ({ session_id: actor, user_id: actor, organisation_id: 't' }), readiness: () => ({ writerCoverage: true, privacy: true, recovery: true }) });
  const as = (a, f) => { const p = actor; actor = a; try { return f(); } finally { actor = p; } };
  const members = () => db.prepare("SELECT id FROM workers WHERE organisation_id='t' ORDER BY id").pluck().all();
  const exp = Date.now() + 3_600_000;
  const head = w => db.prepare("SELECT * FROM wi_head WHERE tenant='t' AND subject=?").get(w);
  const review = (id, subject, rv, appt, caseId, support, outcome) => as(rv, () => {
    s.openReview({ id, subject, appointment: appt, caseId });
    for (const w of members()) s.recordDisposition({ review: id, worker: w, result: support.includes(w) ? 'supported' : 'refused' });
    if (outcome !== undefined) s.finalise({ review: id, disposition: 'supported', outcome });
  });
  const establish = (subject, caseId, action, target, support = []) => {
    as('u' + subject, () => s.receive({ id: caseId, subject }));
    as('rv1', () => s.transition({ caseId, expected: 1, expectedHead: null, action: 'admit', appointment: 'g1' }));
    review('r-' + caseId, subject, 'rv1', 'g1', caseId, support, { action, target });
    as('rv1', () => s.transition({ caseId, expected: 2, expectedHead: null, action, target, appointment: 'g1', review: 'r-' + caseId }));
  };
  const dispute = (subject, caseId) => { const h = head(subject); as('u' + subject, () => s.receive({ id: caseId, subject })); as('rv1', () => s.transition({ caseId, expected: 1, expectedHead: h.revision, action: 'dispute', target: h.identity, appointment: 'g1' })); };
  const publish = (seq, id) => as('owner', () => { const rev = s.closeRoster(); s.stage({ id, revision: rev, workers: members() }); s.publish({ id, expectedSequence: seq }); });
  const build = () => {
    publish(0, 'cap1');
    as('owner', () => { for (const [g, r] of [['g1', 'rv1'], ['g2', 'rv2'], ['g3', 'rv3']]) s.issueAppointment({ id: g, reviewer: r, expires: exp, reviewDue: exp }); });
    establish('P1', 'c1', 'distinct', 'X'); establish('P2', 'c2', 'continuity', 'X', ['P1']); establish('Q', 'cQ', 'continuity', 'X', ['P1']);
    establish('P3', 'c3', 'distinct', 'Y'); establish('P4', 'c4', 'distinct', 'W');
  };
  return { db, s, as, members, head, review, establish, dispute, publish, build };
}
const integrity = db => { assert.equal(db.pragma('integrity_check', { simple: true }), 'ok'); assert.equal(db.pragma('foreign_key_check').length, 0); };
const count = (db, sql) => db.prepare(sql).get().n;
// The parent can take the write lock at once (no lingering lock from a killed racer).
const lockFree = db => { const t = Date.now(); db.exec('BEGIN IMMEDIATE; ROLLBACK'); return Date.now() - t; };

// ───────────────────────────── Enrolment boundary ─────────────────────────────

test('E enrolment: authorised child connects; forged, mismatched, replaced, tampered and arbitrary files are refused', async () => {
  const out = {};
  // No IPC at all.
  const noIpc = spawnSync(process.execPath, ['--input-type=module', '-e', `import('${SCHEMA}').then(m=>m.connectWorkerIdentityScratchChild()).then(()=>console.log('ACCEPTED'),e=>console.log(e.message))`], { encoding: 'utf8' });
  out.noIpc = noIpc.stdout.trim();
  const scratch = openWorkerIdentityScratch(ROOT, { isolatedTest: true });
  const forge = async evidenceFor => {
    const child = fork(CHILD, [], { stdio: ['ignore', 'inherit', 'inherit', 'ipc'] });
    const next = bus(child);
    child.send({ identityScratchChallenge: 'T1' });
    const reply = await next(m => m.identityScratch === 'T1');
    child.send({ identityScratch: reply.identityScratch, ...evidenceFor() });
    const m = await next(x => x.ready || x.connectError);
    if (m.ready) child.send('exit');
    await exited(child);
    return m.connectError ? 'refused: ' + m.connectError : 'ACCEPTED';
  };
  try {
    const { dev, ino } = statSync(scratch.path);
    const creator = JSON.parse((await import('node:fs')).readFileSync(join(scratch.path, '..', 'creator.json'), 'utf8'));
    const ok = await identityChild(scratch); out.authorised = 'connected'; await ok.close();
    out.wrongInode = await forge(() => ({ path: scratch.path, dev, ino: ino + 1, seal: creator.seal }));
    out.wrongDevice = await forge(() => ({ path: scratch.path, dev: dev + 1, ino, seal: creator.seal }));
    out.wrongSeal = await forge(() => ({ path: scratch.path, dev, ino, seal: 'forged' }));
    // Ticket mismatch: answer with a different ticket.
    out.ticketMismatch = await (async () => {
      const child = fork(CHILD, [], { stdio: ['ignore', 'inherit', 'inherit', 'ipc'] }); const next = bus(child);
      child.send({ identityScratchChallenge: 'T2' }); await next(m => m.identityScratch === 'T2');
      child.send({ identityScratch: 'OTHER', path: scratch.path, dev, ino, seal: creator.seal });
      const m = await Promise.race([next(x => x.ready || x.connectError, 8000).catch(() => ({ connectError: 'no evidence accepted (timeout)' }))]);
      if (m.ready) child.send('exit'); else child.kill('SIGKILL'); await exited(child);
      return m.connectError ? 'refused: ' + m.connectError : 'ACCEPTED';
    })();
    // Arbitrary existing application database (not named/placed like a scratch file).
    const dir = mkdtempSync(join(ROOT, 'c100-arbitrary-'));
    const app = createDb(join(dir, 'app.sqlite')); app.close();
    const a = statSync(join(dir, 'app.sqlite'));
    out.arbitraryFile = await forge(() => ({ path: join(dir, 'app.sqlite'), dev: a.dev, ino: a.ino, seal: 's' }));
    // Arbitrary application database placed and named like a scratch file, with a forged creator record from this parent.
    const fdir = mkdtempSync(join(ROOT, 'oprun-worker-identity-forged-'));
    const fapp = createDb(join(fdir, 'fixture.sqlite')); fapp.close();
    const f = statSync(join(fdir, 'fixture.sqlite'));
    out.forgedNoCreatorRecord = await forge(() => ({ path: join(fdir, 'fixture.sqlite'), dev: f.dev, ino: f.ino, seal: 's' }));
    writeFileSync(join(fdir, 'creator.json'), JSON.stringify({ pid: process.pid, dev: f.dev, ino: f.ino, seal: 's' }));
    out.forgedCreatorOnApplicationDb = await forge(() => ({ path: join(fdir, 'fixture.sqlite'), dev: f.dev, ino: f.ino, seal: 's' }));
    writeFileSync(join(fdir, 'creator.json'), JSON.stringify({ pid: 1, dev: f.dev, ino: f.ino, seal: 's' }));
    out.creatorPidNotParent = await forge(() => ({ path: join(fdir, 'fixture.sqlite'), dev: f.dev, ino: f.ino, seal: 's' }));
    // A byte copy of an installed identity scratch, with a forged creator record written by the (trusted) parent.
    const cdir = mkdtempSync(join(ROOT, 'oprun-worker-identity-copy-'));
    scratch.db.pragma('wal_checkpoint(TRUNCATE)');
    copyFileSync(scratch.path, join(cdir, 'fixture.sqlite'));
    const c = statSync(join(cdir, 'fixture.sqlite'));
    writeFileSync(join(cdir, 'creator.json'), JSON.stringify({ pid: process.pid, dev: c.dev, ino: c.ino, seal: 's' }));
    out.trustedParentForgesCopyOfIdentityScratch = await forge(() => ({ path: join(cdir, 'fixture.sqlite'), dev: c.dev, ino: c.ino, seal: 's' }));
    for (const d of [dir, fdir, cdir]) rmSync(d, { recursive: true, force: true });
    // Scratch file replaced after creation (new inode at the same path).
    const s2 = openWorkerIdentityScratch(ROOT, { isolatedTest: true });
    s2.db.pragma('wal_checkpoint(TRUNCATE)');
    copyFileSync(s2.path, s2.path + '.new'); renameSync(s2.path + '.new', s2.path);
    out.fileReplacedAfterCreation = await identityChild(s2).then(async c2 => { await c2.close(); return 'ACCEPTED'; }, e => 'refused: ' + e.message.replace('enrolment refused: ', ''));
    s2.close();
    // Schema tampered after creation (one identity trigger dropped by the parent's raw connection).
    const s3 = openWorkerIdentityScratch(ROOT, { isolatedTest: true });
    s3.db.exec('DROP TRIGGER wi_review_successor');
    out.schemaTamperedAfterCreation = await identityChild(s3).then(async c3 => { await c3.close(); return 'ACCEPTED'; }, e => 'refused: ' + e.message.replace('enrolment refused: ', ''));
    s3.close();
    // A plain extra connection to a genuine scratch cannot install or obtain the writer.
    const extra = new Database(scratch.path, { fileMustExist: true, timeout: 50 });
    try { installWorkerIdentityTestSchema(extra, { isolatedTest: true }); out.extraConnectionInstaller = 'ACCEPTED'; } catch (e) { out.extraConnectionInstaller = 'refused: ' + e.message; }
    try { createWorkerIdentityService(extra, { enabled: true, authenticatedContext: () => ({}), readiness: () => ({}) }).closeRoster(); out.extraConnectionService = 'ACCEPTED'; } catch (e) { out.extraConnectionService = 'refused: ' + e.message; }
    extra.close();
    // Default-disabled service on an enrolled scratch connection.
    try { createWorkerIdentityService(scratch.db).closeRoster(); out.defaultDisabled = 'ACCEPTED'; } catch (e) { out.defaultDisabled = 'refused: ' + e.message; }
  } finally { scratch.close(); }
  note('E', out);
  assert.equal(out.authorised, 'connected');
  assert.equal(out.noIpc, 'identity scratch IPC required');
  for (const k of ['wrongInode', 'wrongDevice', 'wrongSeal', 'ticketMismatch', 'arbitraryFile', 'forgedNoCreatorRecord', 'forgedCreatorOnApplicationDb', 'creatorPidNotParent', 'fileReplacedAfterCreation', 'schemaTamperedAfterCreation', 'extraConnectionInstaller', 'extraConnectionService', 'defaultDisabled'])
    assert.match(out[k], /^refused/, k);
});

// ───────────────────────────── Publisher races ─────────────────────────────

test('R1 two publisher processes compete for one publication position', async () => {
  const scratch = openWorkerIdentityScratch(ROOT, { isolatedTest: true });
  const out = {};
  try {
    const f = fixture(scratch); const { db, s, as } = f;
    const rev = as('owner', () => s.closeRoster());
    const a = await identityChild(scratch), b = await identityChild(scratch);
    // Forced overlap, holder within the busy window: loser waits, then must be stale.
    as('owner', () => { s.stage({ id: 'a1', revision: rev, workers: f.members() }); s.stage({ id: 'b1', revision: rev, workers: f.members() }); });
    let pa = a.run({ method: 'publish', args: { id: 'a1', expectedSequence: 0 }, holdMs: 15 });
    await a.next(m => m.holding);
    let pb = b.run({ method: 'publish', args: { id: 'b1', expectedSequence: 0 } });
    let [ra, rb] = await Promise.all([pa, pb]);
    out.heldWithinBusyWindow = { winner: ra, loser: rb, loserStartedBeforeWinnerEnded: rb.started < ra.ended };
    assert.ok(ra.ok); assert.ok(!rb.ok); assert.match(rb.error, /stale/); assert.ok(rb.started < ra.ended);
    // Forced overlap, holder beyond the busy window: loser is refused by the lock, then a retry is stale.
    as('owner', () => { s.stage({ id: 'a2', revision: rev, workers: f.members() }); s.stage({ id: 'b2', revision: rev, workers: f.members() }); });
    pa = a.run({ method: 'publish', args: { id: 'a2', expectedSequence: 1 }, holdMs: 150 });
    await a.next(m => m.holding);
    pb = b.run({ method: 'publish', args: { id: 'b2', expectedSequence: 1 } });
    [ra, rb] = await Promise.all([pa, pb]);
    const retry = await b.run({ method: 'publish', args: { id: 'b2', expectedSequence: 1 } });
    out.heldBeyondBusyWindow = { winner: ra, loser: rb, retry };
    assert.ok(ra.ok); assert.ok(!rb.ok); assert.match(rb.error, /locked|busy/i); assert.ok(!retry.ok); assert.match(retry.error, /stale/);
    // Unforced simultaneous release, 10 rounds.
    const rounds = [];
    for (let i = 0; i < 10; i++) {
      const seq = 2 + i;
      as('owner', () => { s.stage({ id: 'ra' + i, revision: rev, workers: f.members() }); s.stage({ id: 'rb' + i, revision: rev, workers: f.members() }); });
      const r = await Promise.all([a.run({ method: 'publish', args: { id: 'ra' + i, expectedSequence: seq } }), b.run({ method: 'publish', args: { id: 'rb' + i, expectedSequence: seq } })]);
      rounds.push({ ok: r.filter(x => x.ok).length, errors: r.filter(x => !x.ok).map(x => x.error), overlap: r[0].started < r[1].ended && r[1].started < r[0].ended });
      assert.equal(r.filter(x => x.ok).length, 1, 'round ' + i);
    }
    out.simultaneousRounds = rounds;
    await a.close(); await b.close();
    assert.equal(as('owner', () => s.current()).seq, 12);
    assert.equal(count(db, 'SELECT count(*) n FROM wi_publication'), 12);
    integrity(db); out.lockFreeMs = lockFree(db);
  } finally { scratch.close(); note('R1', out); }
});

// ───────────────────────────── Material roster change during preparation ─────────────────────────────

test('R2 material workforce changes from an ordinary application process fence preparation across processes', async () => {
  const scratch = openWorkerIdentityScratch(ROOT, { isolatedTest: true });
  const out = {};
  try {
    const f = fixture(scratch); const { db, s, as } = f;
    f.publish(0, 'base');
    const pub = await identityChild(scratch), app = await appWriter(scratch.path);
    // (a) Application writer holds a material write; publisher released during the hold waits, then is stale.
    let rev = as('owner', () => s.closeRoster()); as('owner', () => s.stage({ id: 'p1', revision: rev, workers: f.members() }));
    let pa = app.run({ sql: "UPDATE workers SET status='inactive' WHERE id='Q'", holdMs: 15 });
    await app.next(m => m.holding);
    let pp = pub.run({ method: 'publish', args: { id: 'p1', expectedSequence: 1 } });
    let [ra, rp] = await Promise.all([pa, pp]);
    out.appHoldsThenPublish = { app: ra, publish: rp };
    assert.ok(ra.ok); assert.ok(!rp.ok); assert.match(rp.error, /stale/);
    // (b) Publisher holds; application material write released during the hold waits and commits; publication is then fenced.
    rev = as('owner', () => s.closeRoster()); as('owner', () => s.stage({ id: 'p2', revision: rev, workers: f.members() }));
    pp = pub.run({ method: 'publish', args: { id: 'p2', expectedSequence: 1 }, holdMs: 15 });
    await pub.next(m => m.holding);
    pa = app.run({ sql: "UPDATE workers SET status='active' WHERE id='Q'" });
    [rp, ra] = await Promise.all([pp, pa]);
    out.publishHoldsThenApp = { publish: rp, app: ra, currentAfter: as('owner', () => s.current()) };
    assert.ok(rp.ok); assert.ok(ra.ok, 'ordinary write must not fail because of identity'); assert.equal(as('owner', () => s.current()), null);
    // (c) Stage holds in one process while the application writes; the subsequent publish is stale.
    rev = as('owner', () => s.closeRoster());
    const pst = pub.run({ method: 'stage', args: { id: 'p3', revision: rev, workers: f.members() }, holdMs: 15 });
    await pub.next(m => m.holding);
    pa = app.run({ sql: "UPDATE workers SET status='inactive' WHERE id='Q'" });
    const [rs, ra2] = await Promise.all([pst, pa]);
    const rp3 = await pub.run({ method: 'publish', args: { id: 'p3', expectedSequence: 2 } });
    out.stageHoldsThenAppThenPublish = { stage: rs, app: ra2, publish: rp3 };
    assert.ok(rs.ok); assert.ok(ra2.ok); assert.ok(!rp3.ok); assert.match(rp3.error, /stale/);
    // (d) closeRoster in a process while an application insert is queued: closure counts exactly the committed workers.
    const pcl = pub.run({ method: 'closeRoster', args: undefined, holdMs: 15 });
    await pub.next(m => m.holding);
    pa = app.run({ sql: "INSERT INTO workers(id,organisation_id,full_name,created_at,updated_at) VALUES('late','t','s','now','now')" });
    const [rc, ra3] = await Promise.all([pcl, pa]);
    out.closeHoldsThenInsert = { close: rc, app: ra3, closedCount: db.prepare("SELECT count FROM wi_roster_closed WHERE tenant='t' AND revision=?").pluck().get(rc.value), workersNow: f.members().length };
    assert.ok(rc.ok); assert.ok(ra3.ok); assert.equal(out.closeHoldsThenInsert.closedCount, f.members().length - 1);
    await pub.close(); await app.close();
    integrity(db); out.lockFreeMs = lockFree(db);
  } finally { scratch.close(); note('R2', out); }
});

// ───────────────────────────── Adjudicator races ─────────────────────────────

function component(f) {
  f.build();
  for (const [w, c] of [['P1', 'd1'], ['P2', 'd2'], ['Q', 'dQ']]) f.dispute(w, c);
  f.dispute('P4', 'd4'); // independent hold on W
  const items = rv => ['d1', 'd2', 'dQ'].map(c => ({ caseId: c, expected: 2, expectedHead: 2, action: 'reaffirm', target: 'X', appointment: rv === 'rv2' ? 'g2' : 'g3', review: rv + '-' + c }));
  for (const rv of ['rv2', 'rv3']) for (const [w, c] of [['P1', 'd1'], ['P2', 'd2'], ['Q', 'dQ']]) f.review(rv + '-' + c, w, rv, rv === 'rv2' ? 'g2' : 'g3', c, [], { action: 'reaffirm', target: 'X' });
  return items;
}

test('R3 two independently authorised adjudicator processes resolve the same overlapping component', async () => {
  const scratch = openWorkerIdentityScratch(ROOT, { isolatedTest: true });
  const out = {};
  try {
    const f = fixture(scratch); const { db } = f;
    const items = component(f);
    assert.equal(count(db, "SELECT count(*) n FROM wi_outstanding WHERE identity='X'"), 3);
    const a = await identityChild(scratch), b = await identityChild(scratch);
    const pa = a.run({ method: 'resolveComponent', args: { seed: 'd1', items: items('rv2') }, actor: 'rv2', holdMs: 15 });
    await a.next(m => m.holding);
    const pb = b.run({ method: 'resolveComponent', args: { seed: 'd2', items: items('rv3') }, actor: 'rv3' });
    const [ra, rb] = await Promise.all([pa, pb]);
    out.forced = { winner: ra, loser: rb, loserStartedBeforeWinnerEnded: rb.started < ra.ended };
    assert.ok(ra.ok); assert.ok(!rb.ok); assert.ok(rb.started < ra.ended);
    out.releases = db.prepare("SELECT case_id,identity FROM wi_release ORDER BY case_id").all();
    out.outcomes = db.prepare("SELECT case_id,review FROM wi_case_outcome WHERE case_id GLOB 'd*' ORDER BY case_id").all();
    out.outstanding = db.prepare('SELECT case_id,identity FROM wi_outstanding ORDER BY case_id').all();
    assert.equal(out.releases.length, 3); assert.ok(out.outcomes.every(o => o.review.startsWith('rv2-')));
    assert.deepEqual(out.outstanding, [{ case_id: 'd4', identity: 'W' }]);
    // The loser cannot replay into a duplicate release.
    const again = await b.run({ method: 'resolveComponent', args: { seed: 'd1', items: items('rv3') }, actor: 'rv3' });
    out.loserRetry = again; assert.ok(!again.ok); assert.equal(count(db, 'SELECT count(*) n FROM wi_release'), 3);
    await a.close(); await b.close();
    integrity(db); out.lockFreeMs = lockFree(db); assert.ok(verifyAuditChain(db, 't').ok);
  } finally { scratch.close(); note('R3', out); }
});

test('R3b unforced simultaneous adjudicator release (5 fresh scratches): exactly one winner, three releases', async () => {
  const rounds = [];
  for (let i = 0; i < 5; i++) {
    const scratch = openWorkerIdentityScratch(ROOT, { isolatedTest: true });
    try {
      const f = fixture(scratch); const items = component(f);
      const a = await identityChild(scratch), b = await identityChild(scratch);
      const r = await Promise.all([a.run({ method: 'resolveComponent', args: { seed: 'd1', items: items('rv2') }, actor: 'rv2' }), b.run({ method: 'resolveComponent', args: { seed: 'dQ', items: items('rv3') }, actor: 'rv3' })]);
      await a.close(); await b.close();
      const rel = count(f.db, 'SELECT count(*) n FROM wi_release');
      rounds.push({ ok: r.filter(x => x.ok).length, errors: r.filter(x => !x.ok).map(x => x.error), releases: rel, overlap: r[0].started < r[1].ended && r[1].started < r[0].ended });
      assert.equal(r.filter(x => x.ok).length, 1); assert.equal(rel, 3); integrity(f.db);
    } finally { scratch.close(); }
  }
  note('R3b', rounds);
});

// ───────────────────────────── Newly overlapping case during preparation ─────────────────────────────

test('R4 a newly overlapping case created by other processes during preparation refuses the stale component', async () => {
  const scratch = openWorkerIdentityScratch(ROOT, { isolatedTest: true });
  const out = {};
  try {
    const f = fixture(scratch); const { db, s, as } = f;
    f.build();
    f.dispute('P1', 'd1'); f.dispute('P2', 'd2');
    for (const [w, c] of [['P1', 'd1'], ['P2', 'd2']]) f.review('rv2-' + c, w, 'rv2', 'g2', c, [], { action: 'reaffirm', target: 'X' });
    const prepared = ['d1', 'd2'].map(c => ({ caseId: c, expected: 2, expectedHead: 2, action: 'reaffirm', target: 'X', appointment: 'g2', review: 'rv2-' + c }));
    const requester = await identityChild(scratch), disputer = await identityChild(scratch), adj = await identityChild(scratch);
    const hq = f.head('Q').revision;
    const rr = await requester.run({ method: 'receive', args: { id: 'dQ', subject: 'Q' }, actor: 'uQ' });
    const pd = disputer.run({ method: 'transition', args: { caseId: 'dQ', expected: 1, expectedHead: hq, action: 'dispute', target: 'X', appointment: 'g1' }, actor: 'rv1', holdMs: 15 });
    await disputer.next(m => m.holding);
    const pr = adj.run({ method: 'resolveComponent', args: { seed: 'd1', items: prepared }, actor: 'rv2' });
    const [rd, ra] = await Promise.all([pd, pr]);
    out.forced = { receive: rr, dispute: rd, resolve: ra, resolveStartedBeforeDisputeEnded: ra.started < rd.ended };
    assert.ok(rr.ok); assert.ok(rd.ok); assert.ok(!ra.ok); assert.match(ra.error, /component changed/);
    assert.equal(count(db, 'SELECT count(*) n FROM wi_release'), 0);
    assert.equal(count(db, "SELECT count(*) n FROM wi_case_outcome WHERE case_id GLOB 'd*'"), 0);
    // Re-prepared with the enlarged component (rv2 adds a decision for dQ) it resolves all three.
    f.review('rv2-dQ', 'Q', 'rv2', 'g2', 'dQ', [], { action: 'reaffirm', target: 'X' });
    const ok = await adj.run({ method: 'resolveComponent', args: { seed: 'd1', items: [...prepared, { ...prepared[0], caseId: 'dQ', review: 'rv2-dQ' }] }, actor: 'rv2' });
    out.reprepared = ok; assert.ok(ok.ok); assert.equal(count(db, 'SELECT count(*) n FROM wi_release'), 3);
    for (const c of [requester, disputer, adj]) await c.close();
    integrity(db); out.lockFreeMs = lockFree(db);
  } finally { scratch.close(); note('R4', out); }
});

// ───────────────────────────── Process interruption inside transactions ─────────────────────────────

test('R5 SIGKILL inside closeRoster, stage, publish, finalise, lifecycle and adjudication transactions rolls back completely', async () => {
  const out = {};
  const kill = async (scratch, cmd) => {
    const c = await identityChild(scratch);
    c.child.send({ ...cmd, interrupt: true });
    await c.next(m => m.beforeCommit);
    c.child.kill('SIGKILL');
    const [code, sig] = await exited(c.child);
    return sig;
  };
  const scratch = openWorkerIdentityScratch(ROOT, { isolatedTest: true });
  try {
    const f = fixture(scratch); const { db, s, as } = f;
    const snap = () => Object.fromEntries(['wi_clock', 'wi_roster', 'wi_roster_closed', 'wi_capture', 'wi_stage', 'wi_publication', 'wi_review', 'wi_final', 'wi_intent', 'wi_decision', 'wi_case_event', 'wi_link', 'wi_hold', 'wi_release', 'wi_case_outcome', 'audit_logs']
      .map(t => [t, count(db, `SELECT count(*) n FROM ${t}`)]));
    const check = (k, before) => { const after = snap(); out[k].unchanged = JSON.stringify(after) === JSON.stringify(before); integrity(db); out[k].lockFreeMs = lockFree(db); assert.ok(out[k].unchanged, k + ' left partial rows'); };
    let before = snap();
    out.closeRoster = { signal: await kill(scratch, { method: 'closeRoster', args: undefined }) }; check('closeRoster', before);
    f.build();
    const rev = as('owner', () => s.closeRoster());
    before = snap();
    out.stage = { signal: await kill(scratch, { method: 'stage', args: { id: 'k', revision: rev, workers: f.members() } }) }; check('stage', before);
    as('owner', () => s.stage({ id: 'k', revision: rev, workers: f.members() }));
    before = snap();
    out.publish = { signal: await kill(scratch, { method: 'publish', args: { id: 'k', expectedSequence: 1 } }) }; check('publish', before);
    // Finalise (writes wi_final, wi_intent, wi_decision, audit) for a continuity on S.
    as('uS', () => s.receive({ id: 'cS', subject: 'S' })); as('rv1', () => s.transition({ caseId: 'cS', expected: 1, expectedHead: null, action: 'admit', appointment: 'g1' }));
    f.review('rS', 'S', 'rv1', 'g1', 'cS', ['P1']);
    before = snap();
    out.finalise = { signal: await kill(scratch, { method: 'finalise', args: { review: 'rS', disposition: 'supported', outcome: { action: 'continuity', target: 'X' } }, actor: 'rv1' }) }; check('finalise', before);
    as('rv1', () => s.finalise({ review: 'rS', disposition: 'supported', outcome: { action: 'continuity', target: 'X' } }));
    before = snap();
    out.lifecycle = { signal: await kill(scratch, { method: 'transition', args: { caseId: 'cS', expected: 2, expectedHead: null, action: 'continuity', target: 'X', appointment: 'g1', review: 'rS' }, actor: 'rv1' }) }; check('lifecycle', before);
    assert.equal(as('rv1', () => s.transition({ caseId: 'cS', expected: 2, expectedHead: null, action: 'continuity', target: 'X', appointment: 'g1', review: 'rS' })), 3);
    // Adjudication of a three-case component with an independent hold.
    for (const [w, c] of [['P1', 'd1'], ['P2', 'd2'], ['Q', 'dQ']]) f.dispute(w, c);
    f.dispute('P4', 'd4');
    for (const [w, c] of [['P1', 'd1'], ['P2', 'd2'], ['Q', 'dQ']]) f.review('rv2-' + c, w, 'rv2', 'g2', c, [], { action: 'reaffirm', target: 'X' });
    const items = ['d1', 'd2', 'dQ'].map(c => ({ caseId: c, expected: 2, expectedHead: 2, action: 'reaffirm', target: 'X', appointment: 'g2', review: 'rv2-' + c }));
    before = snap();
    out.adjudication = { signal: await kill(scratch, { method: 'resolveComponent', args: { seed: 'd1', items }, actor: 'rv2' }) }; check('adjudication', before);
    assert.equal(count(db, 'SELECT count(*) n FROM wi_outstanding'), 4);
    const c = await identityChild(scratch);
    const r = await c.run({ method: 'resolveComponent', args: { seed: 'd1', items }, actor: 'rv2' }); await c.close();
    out.adjudicationAfterKill = r; assert.ok(r.ok);
    assert.deepEqual(db.prepare('SELECT case_id FROM wi_outstanding').pluck().all(), ['d4']);
    assert.ok(verifyAuditChain(db, 't').ok);
  } finally { scratch.close(); note('R5', out); }
});

test.after(() => { if (process.env.C100_RESULTS) writeFileSync(process.env.C100_RESULTS, JSON.stringify({ node: process.version, root: ROOT, results: R }, null, 1)); });
