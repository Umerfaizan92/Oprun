// CP098 durable-gate adapter for the ACTUAL CP097 engineered service (unchanged).
// It uses only the exported API: openWorkerIdentityScratch (isolated scratch on ROOT), createWorkerIdentityService,
// closeRoster(), stage() and publish(). Every publication is decided by the service and its SQLite guards.
// Adapter additions, none of which alters service behaviour:
//  - connection settings: synchronous=NORMAL and wal_autocheckpoint=1000 on the service connection (WAL and
//    busy_timeout=50 come unchanged from createDb/openWorkerIdentityScratch);
//  - a separate unrelated-writer process (CP092A semantics: 200 successful writes per phase) on the same file,
//    updating a non-material column of the tenant row (organisations.timezone), which the identity tracking trigger
//    is required to ignore;
//  - a synthetic material roster change before each capture: an ordinary application UPDATE of workers.status,
//    which the identity tracking trigger must count;
//  - optional racer process (RACE=1) issuing material workers.status updates at 2/s during the capture phase;
//  - timing: the gate's identity lock-hold measure is the whole service-call duration (a conservative upper bound:
//    BEGIN IMMEDIATE wait + exact-schema verification + work + COMMIT). The trusted authenticatedContext callback,
//    which the service calls inside the transaction after its schema verification, gives a secondary split
//    (preWork = start..callback, work = callback..end);
//  - end-of-run verification of count, digest, exact roster, sequence, current rule, FK and integrity.
// Usage: node gate-adapter.mjs ROOT RATE [RACE]
import { fork } from 'node:child_process';
import { once } from 'node:events';
import { openSync, readSync, closeSync, existsSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';

const mode = process.argv[2];
const now = () => performance.now(), wall = t => performance.timeOrigin + t;
const summary = v => { const s = v.toSorted((a, b) => a - b); return { n: s.length, ...Object.fromEntries([.5, .95, .99, 1].map(p => [p, s[Math.ceil(p * s.length) - 1] ?? null])) }; };
const raw = path => { const d = new Database(path); d.pragma('foreign_keys=ON'); d.pragma('recursive_triggers=ON'); d.pragma('busy_timeout=50'); d.pragma('synchronous=NORMAL'); return d; };

if (mode === 'writer') {
  const [, , path, rateText] = process.argv.slice(1);
  const db = raw(path); const rate = Number(rateText);
  const update = db.prepare("UPDATE organisations SET timezone=? WHERE id='t'");
  let phase = 'baseline', k = 0; const data = { baseline: [], capture: [] }, failures = { baseline: [], capture: [] }, stamps = { baseline: [], capture: [] }, phases = { baseline: wall(now()) };
  process.on('message', m => {
    if (m === 'capture') { phase = 'capture'; phases.capture = wall(now()); }
    if (m === 'stop') { clearInterval(timer); phases.stop = wall(now()); db.close(); process.send({ data, failures, stamps, phases }, () => process.disconnect()); }
  });
  const timer = setInterval(() => {
    const s = now();
    try { update.run(k++ % 2 ? 'Australia/Perth' : 'Australia/Sydney'); data[phase].push(now() - s); stamps[phase].push([wall(s), now() - s]); }
    catch (e) { failures[phase].push({ at: wall(s), elapsed: now() - s, code: e.code, message: e.message }); }
    if (data[phase].length === 200) process.send({ phase });
  }, 1000 / rate);
  process.send({ phase: 'ready' });
} else if (mode === 'racer') {
  const [, , path, intervalText] = process.argv.slice(1);
  const interval = Number(intervalText ?? 500);
  const db = raw(path); const upd = db.prepare("UPDATE workers SET status=CASE status WHEN 'active' THEN 'onboarding' ELSE 'active' END WHERE id=?");
  const log = []; let i = 0;
  const timer = setInterval(() => { const s = now(); try { upd.run('w' + String(100 + (i++ % 100)).padStart(3, '0')); log.push({ at: wall(s), ok: true }); } catch (e) { log.push({ at: wall(s), ok: false, message: e.message }); } }, interval);
  process.on('message', m => { if (m === 'stop') { clearInterval(timer); db.close(); process.send({ log }, () => process.disconnect()); } });
  process.send({ ready: true });
} else {
  const [root, rateText, raceText, raceIntervalText = '500'] = process.argv.slice(2);
  const rate = Number(rateText), race = raceText === 'RACE';
  const { openWorkerIdentityScratch, verifyWorkerIdentitySchema } = await import('../../../../src/worker-identity-schema.js');
  const { createWorkerIdentityService } = await import('../../../../src/worker-identity.js');
  const { verifyAuditChain } = await import('../../../../src/db.js');
  const scratch = openWorkerIdentityScratch(root, { isolatedTest: true });
  const db = scratch.db; let writer, racer;
  try {
    db.pragma('synchronous=NORMAL'); db.pragma('wal_autocheckpoint=1000');
    db.exec(`INSERT INTO organisations(id,name,slug,created_at,updated_at) VALUES('t','t','t','now','now');
     INSERT INTO users(id,email,full_name,password_hash,password_salt,created_at,updated_at) VALUES('owner','o@example.test','o','x','x','now','now');
     INSERT INTO memberships(organisation_id,user_id,role,created_at) VALUES('t','owner','owner','now');
     INSERT INTO user_sessions(id,user_id,token_hash,expires_at,created_at,last_seen_at) VALUES('owner','owner','owner','2099-01-01T00:00:00.000Z','now','now');`);
    const put = db.prepare("INSERT INTO workers(id,organisation_id,full_name,status,created_at,updated_at) VALUES(?,'t','synthetic','active','now','now')");
    db.transaction(() => { for (let i = 0; i < 200; i++) put.run('w' + String(i).padStart(3, '0')); })();
    const ids = db.prepare("SELECT id FROM workers WHERE organisation_id='t' ORDER BY id").pluck().all();
    let acquired = null;
    const service = createWorkerIdentityService(db, { enabled: true,
      authenticatedContext: () => { acquired = now(); return { session_id: 'owner', user_id: 'owner', organisation_id: 't' }; },
      readiness: () => ({ writerCoverage: true, privacy: true, recovery: true }) });
    const walPath = scratch.path + '-wal';
    const salt = () => { if (!existsSync(walPath)) return null; const b = Buffer.alloc(8), fd = openSync(walPath, 'r'); readSync(fd, b, 0, 8, 16); closeSync(fd); return b.toString('hex'); };
    const locks = [], waits = [], mutate = [];
    const timed = (kind, f) => { const s = now(); acquired = null; try { return f(); } finally { const e = now(); waits.push(acquired === null ? null : acquired - s); locks.push({ kind, at: wall(s), hold: e - s, work: acquired === null ? null : e - acquired, salt: salt() }); } };
    const clock = () => db.prepare("SELECT revision FROM wi_clock WHERE tenant='t'").get()?.revision ?? 0;
    const seq = () => db.prepare("SELECT coalesce(max(seq),0) n FROM wi_publication WHERE tenant='t'").get().n;
    const material = db.prepare("UPDATE workers SET status=CASE status WHEN 'active' THEN 'onboarding' ELSE 'active' END WHERE id=?");

    const child = (m, ...a) => fork(fileURLToPath(import.meta.url), [m, scratch.path, ...a], { stdio: ['ignore', 'inherit', 'inherit', 'ipc'] });
    writer = child('writer', rateText);
    const receive = (proc, pred) => new Promise((res, rej) => { const l = m => { if (pred(m)) { proc.off('message', l); res(m); } }; proc.on('message', l); proc.once('exit', c => rej(Error('child exited early: ' + c))); });
    const baseline = receive(writer, m => m.phase === 'baseline'), capturePhase = receive(writer, m => m.phase === 'capture'), result = receive(writer, m => !!m.data);
    await receive(writer, m => m.phase === 'ready'); await baseline;
    if (race) { racer = child('racer', raceIntervalText); await receive(racer, m => m.ready); }
    writer.send('capture');
    const captures = [], invalidations = [], errors = [], persistence = [];
    const spacing = 1000 / rate, start = now();
    for (let i = 1; i <= 200; i++) {
      const s0 = now(); let success = false, attempts = 0;
      { const m0 = now(); try { material.run(ids[i % 100]); } catch (e) { errors.push({ i, phase: 'material', message: e.message }); } mutate.push([wall(m0), now() - m0]); }
      await sleep(4);
      for (let attempt = 0; attempt < 3 && !success; attempt++) {
        attempts++;
        const id = `cap${i}-${attempt}`;
        let rev, before;
        try {
          rev = timed('closeRoster', () => service.closeRoster());
          timed('stage', () => service.stage({ id, revision: rev, workers: ids }));
          before = seq();
          timed('publish', () => service.publish({ id, expectedSequence: before }));
          success = true; persistence.push(now() - s0);
        } catch (e) {
          if (/stale/.test(e.message) || /identity roster count or revision/.test(e.message) || /FOREIGN KEY/.test(e.message)) {
            invalidations.push({ i, attempt, message: e.message.slice(0, 60), reason: clock() !== rev ? 'roster_revision' : seq() !== before ? 'publisher' : 'unrelated_writer' });
            continue;
          }
          if (/locked|busy/i.test(e.message)) { errors.push({ i, attempt, message: e.message }); await sleep(4); continue; }
          throw e;
        }
      }
      captures.push({ i, success, attempts });
      await sleep(Math.max(0, start + i * spacing - now()));
    }
    const schedulingEnd = wall(now());
    let racerLog = null;
    if (racer) { racer.send('stop'); racerLog = (await receive(racer, m => !!m.log)).log; }
    await capturePhase; writer.send('stop'); const writes = await result; await once(writer, 'exit');

    // verification
    const pubs = db.prepare("SELECT p.seq,p.capture,p.revision,c.count,c.digest FROM wi_publication p JOIN wi_roster_closed c USING(tenant,revision) WHERE p.tenant='t' ORDER BY seq").all();
    const { identityDigest } = await import('../../../../src/worker-identity-schema.js');
    pubs.forEach((p, k) => {
      assert.equal(p.seq, k + 1, 'contiguous sequence');
      const staged = db.prepare("SELECT worker FROM wi_stage WHERE (tenant,capture)=('t',?) ORDER BY worker").all(p.capture);
      const roster = db.prepare("SELECT worker FROM wi_roster WHERE (tenant,revision)=('t',?) ORDER BY worker").all(p.revision);
      assert.equal(staged.length, p.count); assert.equal(p.count, 200);
      assert.equal(identityDigest(staged), p.digest, 'staged digest'); assert.equal(identityDigest(roster), p.digest, 'exact closed roster');
    });
    const cur = db.prepare("SELECT seq,revision FROM wi_current WHERE tenant='t'").get();
    const expectCurrent = pubs.length && pubs.at(-1).revision === clock() ? pubs.at(-1).seq : null;
    assert.equal(cur?.seq ?? null, expectCurrent, 'current rule');
    assert.equal(db.pragma('foreign_key_check').length, 0); assert.equal(db.pragma('integrity_check', { simple: true }), 'ok');
    verifyWorkerIdentitySchema(db);
    const metadata = { sqlite: db.prepare('select sqlite_version() v').get().v, journal: db.pragma('journal_mode', { simple: true }), synchronous: db.pragma('synchronous', { simple: true }), busyTimeout: db.pragma('busy_timeout', { simple: true }), checkpoint: db.pragma('wal_checkpoint(PASSIVE)')[0] };
    const idHold = locks.map(l => l.hold);
    console.log(JSON.stringify({ adapter: 'c98', service: 'CP097 src/worker-identity.js (unchanged)', size: 200, rate, race, node: process.version, metadata,
      published: pubs.length, captures, errors, invalidations, preWork: summary(waits.filter(x => x !== null)), work: summary(locks.map(l => l.work).filter(x => x !== null)), hold: summary(idHold),
      holdByKind: Object.fromEntries(['closeRoster', 'stage', 'publish'].map(k => [k, summary(locks.filter(l => l.kind === k).map(l => l.hold))])),
      materialChange: summary(mutate.map(m => m[1])), persistence: summary(persistence),
      writes: { baseline: summary(writes.data.baseline), capture: summary(writes.data.capture), failures: writes.failures },
      racer: racerLog && { intervalMs: Number(raceIntervalText), updates: racerLog.length, failed: racerLog.filter(x => !x.ok).length, failures: racerLog.filter(x => !x.ok) },
      verification: { publications: pubs.length, contiguous: true, staged: 'count+digest+exact roster', current: cur ?? null, integrity: 'ok', foreignKeys: 'ok', schema: 'ok' },
      instrumentation: { root, schedulingEnd, writerPhases: writes.phases, writerStamps: writes.stamps, trace: { locks, mutate } } }));
  } finally {
    for (const c of [writer, racer]) if (c && c.exitCode === null) c.kill();
    scratch.close();
  }
}
