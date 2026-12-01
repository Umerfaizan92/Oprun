// CP096A disposable timing adapter for CP095A's corrected publication mechanism.
// It imports ../c95a/publication.mjs UNCHANGED and calls its install() and publish(); every
// publication is decided solely by publish() (exact clock revision, expected predecessor sequence,
// count, digest and exact roster equality under BEGIN IMMEDIATE, plus the SQL order/immutability triggers).
// The adapter adds only: a separate unrelated-writer process (CP092A writer semantics), a synthetic
// material roster change before each capture, staging in one transaction, timing via a pass-through
// Proxy around the connection (records BEGIN IMMEDIATE acquisition and COMMIT/ROLLBACK release), and
// end-of-run verification. Usage: node adapter.mjs SIZE ROOT RATE SYNC
import { fork } from 'node:child_process';
import { mkdtempSync, rmSync, openSync, readSync, closeSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { once } from 'node:events';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { open, install, publish, digest } from '../c95a/publication.mjs';

const [mode, arg, rateText, syncText] = process.argv.slice(2);
const rate = Number(rateText);
const now = () => performance.now(), wall = t => performance.timeOrigin + t;
const summary = v => { const s = v.toSorted((a, b) => a - b); return { n: s.length, ...Object.fromEntries([.5, .95, .99, 1].map(p => [p, s[Math.ceil(p * s.length) - 1] ?? null])) }; };
const conn = path => { const db = open(path); db.exec('PRAGMA wal_autocheckpoint=1000; PRAGMA synchronous=' + syncText); return db; };
assert.ok(['NORMAL', 'FULL'].includes(syncText));

if (mode === 'writer') {
  const db = conn(arg); const update = db.prepare('UPDATE other SET n=n+1');
  let phase = 'baseline'; const data = { baseline: [], capture: [] }, failures = { baseline: [], capture: [] }, stamps = { baseline: [], capture: [] }, phases = { baseline: wall(now()) };
  process.on('message', m => {
    if (m === 'capture') { phase = 'capture'; phases.capture = wall(now()); }
    if (m === 'stop') { clearInterval(timer); phases.stop = wall(now()); db.close(); process.send({ data, failures, stamps, phases }, () => process.disconnect()); }
  });
  const timer = setInterval(() => {
    const s = now();
    try { update.run(); data[phase].push(now() - s); stamps[phase].push([wall(s), now() - s]); }
    catch (e) { failures[phase].push({ at: wall(s), elapsed: now() - s, errcode: e.errcode, message: e.message }); }
    if (data[phase].length === 200) process.send({ phase });
  }, 1000 / rate);
  process.send({ phase: 'ready' });
} else {
  const size = Number(mode); assert.equal(size, 200);
  const root = mkdtempSync(join(arg, 'c96-'));
  let child;
  try {
    const path = join(root, 'test.db');
    const raw = conn(path);
    install(raw); // CP095A schema, unchanged (sets WAL)
    raw.exec('CREATE TABLE other(n INTEGER); INSERT INTO other VALUES(0)'); // unrelated, non-roster table
    const row = (i, rev) => ({ worker: 'w' + String(i).padStart(5, '0'), data: rev === 1 || i !== (rev % size) ? 'd' + i : 'd' + i + '@' + rev });
    const putRoster = raw.prepare('INSERT INTO roster VALUES(?,?,?,?)');
    raw.exec('BEGIN'); for (let i = 0; i < size; i++) { const r = row(i, 1); putRoster.run('t', 1, r.worker, r.data); } raw.exec("INSERT INTO clock VALUES('t',1)"); raw.exec('COMMIT');

    // pass-through Proxy: records lock acquisition/release around publish()'s own BEGIN IMMEDIATE/COMMIT/ROLLBACK
    const locks = [], waits = []; let pending = null;
    const timed = (kind) => new Proxy(raw, { get(t, k) {
      if (k !== 'exec') { const v = t[k]; return typeof v === 'function' ? v.bind(t) : v; }
      return sql => {
        if (sql === 'BEGIN IMMEDIATE') { const r0 = now(); t.exec(sql); const a = now(); waits.push(a - r0); pending = { kind, at: a }; return; }
        if (sql === 'COMMIT' || sql === 'ROLLBACK') { const c0 = now(); try { t.exec(sql); } finally { const e = now(); if (pending) { locks.push({ kind, outcome: sql, at: wall(pending.at), hold: e - pending.at, commit: e - c0, salt: salt() }); pending = null; } } return; }
        return t.exec(sql);
      };
    } });
    const walPath = path + '-wal';
    const salt = () => { if (!existsSync(walPath)) return null; const b = Buffer.alloc(8), fd = openSync(walPath, 'r'); readSync(fd, b, 0, 8, 16); closeSync(fd); return b.toString('hex'); };
    const tx = (kind, fn) => { const db = timed(kind); db.exec('BEGIN IMMEDIATE'); try { fn(); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; } };

    let baseline, capture, output;
    child = fork(fileURLToPath(import.meta.url), ['writer', path, rateText, syncText], { stdio: ['ignore', 'inherit', 'inherit', 'ipc'] });
    const receive = phase => new Promise((res, rej) => { const l = m => { if (m.phase === phase || (phase === 'result' && m.data)) { child.off('message', l); res(m); } }; child.on('message', l); child.once('exit', c => rej(Error('writer exited early: ' + c))); });
    baseline = receive('baseline'); capture = receive('capture'); output = receive('result');
    await receive('ready'); await baseline; child.send('capture');

    const readClock = raw.prepare("SELECT rev FROM clock WHERE tenant='t'");
    const readRoster = raw.prepare("SELECT worker,data FROM roster WHERE tenant='t' AND rev=? ORDER BY worker");
    const readSeq = raw.prepare("SELECT coalesce(max(seq),0) n FROM publication WHERE tenant='t'");
    const putCapture = raw.prepare("INSERT INTO capture VALUES('t',?,?,?,?)"), putStaged = raw.prepare("INSERT INTO staged VALUES('t',?,?,?)");
    const captures = [], prep = [], persistence = [], invalidations = [], errors = [], mutate = [];
    const spacing = 1000 / rate, phaseStart = now(); let rev = 1;
    for (let i = 1; i <= 200; i++) {
      const start = now(); let success = false, attempts = 0;
      // synthetic material roster change: a new immutable revision with one changed worker, and the tenant clock advanced
      { const m0 = now(); const next = rev + 1;
        try { tx('roster', () => { for (let w = 0; w < size; w++) { const r = row(w, next); putRoster.run('t', next, r.worker, r.data); } raw.exec(`UPDATE clock SET rev=${next} WHERE tenant='t'`); }); rev = next; }
        catch (e) { errors.push({ i, phase: 'roster', message: e.message }); }
        mutate.push([wall(m0), now() - m0]); }
      await sleep(4);
      for (let attempt = 0; attempt < 3; attempt++) {
        attempts++;
        const id = `c${i}-${attempt}`;
        try {
          const t0 = now();
          raw.exec('BEGIN'); const r = readClock.get().rev; const rows = readRoster.all(r); const seq = readSeq.get().n; raw.exec('COMMIT');
          const d = digest(rows); prep.push(now() - t0);
          tx('stage', () => { putCapture.run(id, r, rows.length, d); for (const x of rows) putStaged.run(id, x.worker, x.data); });
          const clockBefore = r, seqBefore = seq;
          try { publish(timed('publish'), 't', id, seq); }
          catch (e) {
            if (e.message === 'stale publication') {
              const nowRev = readClock.get().rev, nowSeq = readSeq.get().n;
              invalidations.push({ i, attempt, reason: nowRev !== clockBefore ? 'roster_revision' : nowSeq !== seqBefore ? 'publisher' : 'unrelated_writer' });
              continue;
            }
            throw e;
          }
          persistence.push(now() - start); success = true; break;
        } catch (e) {
          if (!/locked|busy/i.test(e.message)) throw e;
          errors.push({ i, attempt, message: e.message }); await sleep(4);
        }
      }
      captures.push({ i, success, attempts });
      await sleep(Math.max(0, phaseStart + i * spacing - now()));
    }
    const schedulingEnd = wall(now());
    await capture; child.send('stop'); const writes = await output; const [code] = await once(child, 'exit'); assert.equal(code, 0);

    // verification: every publication matches its count, digest and exact historical roster; current is the latest; integrity ok
    const pubs = raw.prepare("SELECT p.seq,p.id,c.rev,c.n,c.digest FROM publication p JOIN capture c USING(tenant,id) WHERE p.tenant='t' ORDER BY seq").all();
    pubs.forEach((p, k) => {
      assert.equal(p.seq, k + 1);
      const served = raw.prepare("SELECT worker,data FROM published WHERE tenant='t' AND id=? ORDER BY worker").all(p.id);
      assert.equal(served.length, p.n); assert.equal(served.length, size);
      assert.equal(digest(served), p.digest); assert.equal(digest(served), digest(readRoster.all(p.rev)));
    });
    const current = raw.prepare("SELECT id,seq FROM current WHERE tenant='t'").get();
    assert.equal(current?.seq, pubs.at(-1).seq);
    assert.equal(raw.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
    const metadata = { sqlite: raw.prepare('select sqlite_version() v').get().v, journal: raw.prepare('PRAGMA journal_mode').get().journal_mode, synchronous: raw.prepare('PRAGMA synchronous').get().synchronous, busyTimeout: raw.prepare('PRAGMA busy_timeout').get().timeout, checkpoint: raw.prepare('PRAGMA wal_checkpoint(PASSIVE)').get() };
    raw.close();
    const idHold = locks.filter(l => l.kind !== 'roster').map(l => l.hold);
    console.log(JSON.stringify({ adapter: 'c96a', size, rate, sync: syncText, node: process.version, metadata, published: pubs.length, captures, errors, invalidations,
      preparation: summary(prep), wait: summary(waits), hold: summary(idHold), holdAll: summary(locks.map(l => l.hold)), persistence: summary(persistence), commit: summary(locks.map(l => l.commit)),
      writes: { baseline: summary(writes.data.baseline), capture: summary(writes.data.capture), failures: writes.failures },
      instrumentation: { root: arg, schedulingEnd, writerPhases: writes.phases, writerStamps: writes.stamps, trace: { locks, mutate } } }));
  } finally { if (child?.exitCode === null) child.kill(); rmSync(root, { recursive: true, force: true }); }
}
