// CP094A independent publication-integrity and adversarial probes.
// Schemas are sliced verbatim from the unchanged CP093A sources (load.mjs, authority.test.mjs,
// candidates.test.mjs) and executed against disposable files under C94_ROOT (default /tmp).
// A passing test that records "accepted" documents an observed gap, not a guarantee.
import nodeTest from 'node:test';
const test = process.env.C94_CHILD ? Object.assign(() => {}, { after: () => {} }) : nodeTest;
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fork } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';

const src = f => readFileSync(new URL('../c93a/' + f, import.meta.url), 'utf8');
const between = (s, a, b) => { const i = s.indexOf(a); assert.ok(i >= 0, a); const j = s.indexOf(b, i + a.length); return s.slice(i + a.length, j); };
const loadSrc = src('load.mjs');
const BASE = 'PRAGMA journal_mode=WAL;' + between(loadSrc, "db.exec(`PRAGMA journal_mode=WAL;", '`);');
const STAGED = between(loadSrc, "if(variant!=='baseline') db.exec(`", '`);');
const hash = rows => createHash('sha256').update(JSON.stringify(rows)).digest('hex');
const H = s => createHash('sha256').update(s).digest('hex');
const results = {};
const ROOT = process.env.C94_ROOT ?? '/tmp';

function stagedDb(size) {
  const dir = mkdtempSync(join(ROOT, 'c94-int-')), path = join(dir, 'test.db');
  const db = new DatabaseSync(path);
  db.exec('PRAGMA busy_timeout=50; PRAGMA wal_autocheckpoint=1000; PRAGMA synchronous=NORMAL');
  db.exec(BASE);
  const put = db.prepare('INSERT INTO roster VALUES(?,?,?)');
  db.exec('BEGIN');
  for (let i = 0; i < size; i++) put.run(hash(['worker', i]).slice(0, 32), hash(['engagement', i]).slice(0, 32), hash(['revision', i]));
  db.exec('COMMIT');
  db.exec(STAGED);
  return { dir, path, db, close() { db.close(); rmSync(dir, { recursive: true, force: true }); } };
}
// Mirrors load.mjs staged publication: chunk transactions with fence, digest verified outside the lock,
// publish transaction with fence + count only.
function makePublisher(db, size) {
  const clock = () => db.prepare('SELECT n FROM roster_clock').get().n;
  const read = db.prepare('SELECT worker,engagement,revision FROM roster ORDER BY worker');
  const version = db.prepare('INSERT INTO version VALUES(?,?)');
  const member = db.prepare('INSERT INTO captured VALUES(?,?,?,?)');
  const tx = f => { db.exec('BEGIN IMMEDIATE'); try { f(); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; } };
  return {
    snapshot() { db.exec('BEGIN'); const before = clock(); const rows = read.all(); db.exec('COMMIT'); return { before, rows, digest: hash(rows) }; },
    stage(id, s, from = 0, to = s.rows.length, between) {
      const fence = () => { if (clock() !== s.before) throw Error('revision fence'); };
      for (let off = from; off < to; off += 500) {
        tx(() => { fence(); if (off === 0) version.run(id, s.digest); for (const r of s.rows.slice(off, Math.min(off + 500, to))) member.run(id, r.worker, r.engagement, r.revision); });
        between?.(off);
      }
    },
    verifyOutsideLock(id, s) { const v = db.prepare('SELECT worker,engagement,revision FROM captured WHERE version=? ORDER BY worker').all(id); assert.equal(v.length, size); assert.equal(hash(v), s.digest); },
    publish(id, s) { tx(() => { if (clock() !== s.before) throw Error('revision fence'); assert.equal(db.prepare('SELECT count(*) n FROM captured WHERE version=?').get(id).n, size); db.prepare('INSERT INTO publication VALUES(?)').run(id); }); },
    visible: (conn, id) => conn.prepare('SELECT count(*) n FROM published_rows WHERE version=?').get(id).n,
  };
}

test('P1 partial staging is invisible through the publication view but visible in raw staging tables', () => {
  const f = stagedDb(2000); const p = makePublisher(f.db, 2000); const obs = new DatabaseSync(f.path, { readOnly: true });
  const s = p.snapshot(); p.stage(1, s, 0, 1000);
  results.P1 = { viewRows: p.visible(obs, 1), rawRows: obs.prepare('SELECT count(*) n FROM captured WHERE version=1').get().n, versionRowVisible: !!obs.prepare('SELECT 1 FROM version WHERE id=1').get() };
  assert.equal(results.P1.viewRows, 0); assert.equal(results.P1.rawRows, 1000);
  obs.close(); f.close();
});

test('P2 missing and duplicate chunks cannot publish', () => {
  const f = stagedDb(2000); const p = makePublisher(f.db, 2000); const s = p.snapshot();
  p.stage(1, s, 0, 1500);
  let missing; try { p.publish(1, s); missing = 'accepted'; } catch (e) { missing = 'refused: ' + e.message.slice(0, 60); }
  let duplicate; try { p.stage(1, s, 1000, 1500); duplicate = 'accepted'; } catch (e) { duplicate = 'refused: ' + e.message.slice(0, 60); }
  results.P2 = { missing, duplicate, published: f.db.prepare('SELECT count(*) n FROM publication').get().n };
  assert.match(missing, /refused/); assert.match(duplicate, /refused/); assert.equal(results.P2.published, 0);
  f.close();
});

test('P3 material roster change during staging prevents stale publication; unrelated writes do not', () => {
  const f = stagedDb(2000); const p = makePublisher(f.db, 2000); const w = new DatabaseSync(f.path); w.exec('PRAGMA busy_timeout=50');
  const s = p.snapshot();
  p.stage(1, s, 0, 2000, off => { w.exec('UPDATE other SET revision=revision+1'); });
  p.verifyOutsideLock(1, s); p.publish(1, s);
  const s2 = p.snapshot(); let stale;
  try { p.stage(2, s2, 0, 2000, off => { if (off === 500) w.exec("UPDATE roster SET revision='changed' WHERE worker=(SELECT min(worker) FROM roster)"); }); stale = 'staged'; }
  catch (e) { stale = 'refused: ' + e.message; }
  let pub2; try { p.publish(2, s2); pub2 = 'accepted'; } catch (e) { pub2 = 'refused: ' + e.message.slice(0, 40); }
  results.P3 = { unrelatedPublished: !!f.db.prepare('SELECT 1 FROM publication WHERE id=1').get(), staleStaging: stale, stalePublish: pub2, orphanRowsLeft: f.db.prepare('SELECT count(*) n FROM captured WHERE version=2').get().n };
  assert.equal(results.P3.unrelatedPublished, true); assert.match(stale, /revision fence/); assert.match(pub2, /refused/);
  w.close(); f.close();
});

test('P4 digest is not rechecked under the publication lock: a raw-table writer can substitute staged content', () => {
  const f = stagedDb(2000); const p = makePublisher(f.db, 2000); const w = new DatabaseSync(f.path); w.exec('PRAGMA busy_timeout=50');
  const s = p.snapshot(); p.stage(1, s); p.verifyOutsideLock(1, s);
  w.exec("UPDATE captured SET revision='substituted' WHERE version=1 AND worker=(SELECT min(worker) FROM captured WHERE version=1)");
  let outcome; try { p.publish(1, s); outcome = 'accepted'; } catch (e) { outcome = 'refused: ' + e.message; }
  const served = f.db.prepare('SELECT worker,engagement,revision FROM published_rows WHERE version=1 ORDER BY worker').all();
  results.P4 = { publish: outcome, servedMatchesDigest: hash(served) === s.digest, rosterClockChanged: f.db.prepare('SELECT n FROM roster_clock').get().n !== s.before };
  assert.equal(outcome, 'accepted'); assert.equal(results.P4.servedMatchesDigest, false);
  w.close(); f.close();
});

test('P5 concurrent publishers: each published version is self-consistent but publication carries no roster-clock ordering', () => {
  const f = stagedDb(1000); const p = makePublisher(f.db, 1000); const w = new DatabaseSync(f.path); w.exec('PRAGMA busy_timeout=50');
  const a = p.snapshot(); p.stage(20, a); p.verifyOutsideLock(20, a); p.publish(20, a);
  w.exec("UPDATE roster SET revision='v2' WHERE worker=(SELECT min(worker) FROM roster)");
  const b = p.snapshot(); p.stage(10, b); p.verifyOutsideLock(10, b); p.publish(10, b);
  const latestById = f.db.prepare('SELECT max(id) id FROM publication').get().id;
  const current = hash(f.db.prepare('SELECT worker,engagement,revision FROM roster ORDER BY worker').all());
  const served = hash(f.db.prepare('SELECT worker,engagement,revision FROM published_rows WHERE version=? ORDER BY worker').all(latestById));
  results.P5 = { publishedIds: f.db.prepare('SELECT id FROM publication ORDER BY id').all().map(r => r.id), latestById, latestByIdIsCurrentRoster: served === current, publicationHasClockColumn: /clock|revision/i.test(f.db.prepare("SELECT sql FROM sqlite_schema WHERE name='publication'").get().sql) };
  assert.equal(results.P5.latestByIdIsCurrentRoster, false);
  w.close(); f.close();
});

test('P6 SIGKILL during staging: no publication, chunk atomicity, integrity ok, orphan rows remain', async () => {
  const trials = [];
  for (let t = 0; t < 5; t++) {
    const f = stagedDb(10000); f.db.close();
    const child = fork(fileURLToPath(import.meta.url), [], { env: { ...process.env, C94_CHILD: f.path }, stdio: ['ignore', 'inherit', 'inherit', 'ipc'] });
    const exit = once(child, 'exit');
    await once(child, 'message');
    await new Promise(r => setTimeout(r, 5 + t * 7));
    child.kill('SIGKILL'); await exit;
    const db = new DatabaseSync(f.path);
    const raw = db.prepare('SELECT count(*) n FROM captured').get().n;
    trials.push({ rawRows: raw, chunkAligned: raw % 500 === 0, published: db.prepare('SELECT count(*) n FROM publication').get().n, viewRows: db.prepare('SELECT count(*) n FROM published_rows').get().n, integrity: db.prepare('PRAGMA integrity_check').get().integrity_check });
    db.close(); rmSync(join(f.path, '..'), { recursive: true, force: true });
  }
  results.P6 = trials;
  for (const r of trials) { assert.equal(r.published, 0); assert.equal(r.viewRows, 0); assert.equal(r.chunkAligned, true); assert.equal(r.integrity, 'ok'); }
});

// ---- authority (CP093A fixture, file-backed copy so a second connection can be opened) ----
const authSrc = src('authority.test.mjs');
const fixtureSrc = between(authSrc, '', 'const negatives=');
function authFixture(path) {
  const body = fixtureSrc.replace('import test from \'node:test\';', '').replace("import assert from 'node:assert/strict';", '').replace("import { DatabaseSync } from 'node:sqlite';", '')
    .replace("new DatabaseSync(':memory:')", 'new DatabaseSync(PATH)');
  assert.ok(body.includes('new DatabaseSync(PATH)'));
  return new Function('DatabaseSync', 'PATH', body + '\nreturn fixture();')(DatabaseSync, path);
}
test('AU authority boundaries: clock normalisation, trusted-clock and trusted-writer assumptions', () => {
  const dir = mkdtempSync(join(ROOT, 'c94-auth-')), path = join(dir, 'a.db');
  const out = {};
  try {
    { const f = authFixture(path + '1'); f.time(10.5); f.audit(); try { f.insert(); out.fractionalClock = 'accepted'; } catch { out.fractionalClock = 'refused (fail-closed)'; } f.db.close(); }
    { const f = authFixture(path + '2'); f.audit(); f.insert(); out.positiveControl = 'accepted';
      const other = new DatabaseSync(path + '2');
      try { other.exec("INSERT INTO decision VALUES('t','d2','w','r',1,'a',1,'g','i',1,'evt2')"); out.noClockConnection = 'accepted'; } catch (e) { out.noClockConnection = 'refused: ' + e.message.slice(0, 50); }
      let fake = 5; other.function('trusted_time', () => fake);
      f.time(25); // the real trusted clock is now past expiry/review (20)
      other.prepare('INSERT INTO audit VALUES(?,?,?)').run('t', 'evt3', JSON.stringify(['t', 'd3', 'w', 'r', 1, 'a', 1, 'g', 'i', 1, 'evt3', 5]));
      try { other.exec("INSERT INTO decision VALUES('t','d3','w','r',1,'a',1,'g','i',1,'evt3')"); out.backdatedClockConnection = 'accepted'; } catch (e) { out.backdatedClockConnection = 'refused: ' + e.message.slice(0, 50); }
      try { f.db.exec("INSERT OR REPLACE INTO decision VALUES('t','d','w','r',1,'a',1,'g','i',1,'evt')"); out.decisionReplace = 'accepted'; } catch (e) { out.decisionReplace = 'refused: ' + e.message.slice(0, 40); }
      other.close(); f.db.close(); }
    { const f = authFixture(path + '3');
      f.db.exec("INSERT INTO appointment VALUES('t','forged','a',1,'i',1,999,999)");
      const row = ['t', 'df', 'worker', 'r', 1, 'a', 1, 'forged', 'i', 1, 'evtf']; f.audit(row);
      try { f.insert(row); out.appointmentInsertedWithoutIssuerAction = 'decision accepted'; } catch { out.appointmentInsertedWithoutIssuerAction = 'refused'; }
      f.db.exec("INSERT INTO period VALUES('t','r2',2,'owner'); INSERT INTO appointment VALUES('t','self','a',1,'r2',2,999,999)");
      const row2 = ['t', 'ds', 'worker', 'r', 1, 'a', 1, 'self', 'r2', 2, 'evts']; f.audit(row2);
      try { f.insert(row2); out.periodInsertedGrantsIssuerAuthority = 'decision accepted'; } catch { out.periodInsertedGrantsIssuerAuthority = 'refused'; }
      f.db.close(); }
  } finally { rmSync(dir, { recursive: true, force: true }); }
  results.AU = out;
  assert.equal(out.positiveControl, 'accepted'); assert.match(out.noClockConnection, /refused/); assert.match(out.decisionReplace, /refused/);
});

// ---- candidates (CP093A schema sliced verbatim) ----
const candSrc = src('candidates.test.mjs');
const CAND = between(candSrc, "db.exec(`PRAGMA foreign_keys=ON;", '`);');
test('CA finalised review: dispositions and pinned candidates remain mutable; result unconstrained', () => {
  const db = new DatabaseSync(':memory:'); db.exec('PRAGMA foreign_keys=ON;' + CAND);
  for (const w of ['a', 'b', 'c']) db.prepare("INSERT INTO disposition VALUES(1,1,?,'reviewed')").run(w);
  db.prepare("INSERT INTO disposition VALUES(1,1,'d','')").run();
  db.exec('INSERT INTO final VALUES(1)');
  const out = { emptyResultCounted: true };
  try { db.exec("DELETE FROM disposition WHERE worker='b'"); out.dispositionDeleteAfterFinal = 'accepted'; } catch { out.dispositionDeleteAfterFinal = 'refused'; }
  try { db.exec("INSERT INTO candidate VALUES(1,'late',0)"); out.candidateAddedAfterFinal = 'accepted'; } catch { out.candidateAddedAfterFinal = 'refused'; }
  out.finalisedButIncompleteNow = db.prepare(`SELECT count(*) n FROM candidate c WHERE version=1 AND NOT EXISTS(SELECT 1 FROM disposition d WHERE d.review=1 AND d.worker=c.worker)`).get().n;
  results.CA = out; db.close();
});

// ---- B2 (CP093A reconstruction query and wrapper sliced verbatim) ----
const b2Src = src('candidates.test.mjs');
const B2SQL = between(b2Src, 'const sql=`', '`;');
test('B2 continuity wrapper does not detect a missing B2 change row; insertion is represented, deletion is not', () => {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE history(version INTEGER PRIMARY KEY);
   CREATE TABLE b2(worker TEXT, version INTEGER, hash TEXT, PRIMARY KEY(worker,version)) WITHOUT ROWID;
   INSERT INTO history VALUES(1),(2),(3),(4);`);
  const put = db.prepare('INSERT INTO b2 VALUES(?,?,?)'); const truth = new Map(); const snap = [];
  for (let w = 0; w < 200; w++) { const k = w.toString(16).padStart(8, '0'); truth.set(k, H(k)); put.run(k, 1, H(k)); }
  snap[1] = new Map(truth);
  for (let v = 2; v <= 4; v++) { const k = (v * 3).toString(16).padStart(8, '0'); truth.set(k, H(k + v)); put.run(k, v, H(k + v)); snap[v] = new Map(truth); }
  const rebuild = v => { const n = db.prepare('SELECT count(*) n FROM history WHERE version BETWEEN 1 AND ?').get(v).n; if (n !== v) throw Error('missing version'); return db.prepare(B2SQL).all(v); };
  const asRows = m => [...m].sort((a, b) => a[0] < b[0] ? -1 : 1).map(([worker, hash]) => ({ worker, hash }));
  const before = JSON.stringify(rebuild(3)) === JSON.stringify(asRows(snap[3]));
  db.exec("DELETE FROM b2 WHERE worker='00000009' AND version=3");
  let after; try { after = JSON.stringify(rebuild(3)) === JSON.stringify(asRows(snap[3])) ? 'equal' : 'silently different'; } catch (e) { after = 'refused: ' + e.message; }
  put.run('ffffffff', 4, H('new'));
  const inserted = { absentAtV3: !rebuild(3).some(r => r.worker === 'ffffffff'), presentAtV4: rebuild(4).some(r => r.worker === 'ffffffff') };
  results.B2 = { equalBeforeTamper: before, afterMissingChangeRow: after, insertion: inserted, deletionRepresentable: /deleted|tombstone|removed/i.test(B2SQL) };
  assert.equal(before, true); assert.equal(after, 'silently different');
  db.close();
});

test.after(() => { console.log('# CP094A-RESULTS ' + JSON.stringify(results)); });

if (process.env.C94_CHILD) {
  // child: stage chunks of a 10,000-row snapshot repeatedly until killed (never publishes)
  const db = new DatabaseSync(process.env.C94_CHILD); db.exec('PRAGMA busy_timeout=50');
  const p = makePublisher(db, 10000); const s = p.snapshot(); let id = 1;
  process.send('ready');
  for (;;) { try { p.stage(id++, s); } catch { /* fence or busy: continue */ } }
}
