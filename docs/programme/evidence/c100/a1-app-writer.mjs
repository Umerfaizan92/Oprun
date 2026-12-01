// CP100 ordinary application writer process (Claude-owned). Plain better-sqlite3 connection with the existing
// 50 ms busy timeout and no identity capability. On {sql,holdMs} it runs BEGIN IMMEDIATE, the statement,
// announces {holding}, sleeps holdMs inside the transaction and commits; replies {result}.
import Database from 'better-sqlite3';
const db = new Database(process.argv[2], { fileMustExist: true, timeout: 50 });
db.pragma('foreign_keys=ON');
const sleep = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
process.on('message', m => {
  if (m === 'exit') { db.close(); process.disconnect(); return; }
  const t0 = Date.now();
  try {
    db.transaction(() => { db.prepare(m.sql).run(); if (m.holdMs) { process.send({ holding: true }); sleep(m.holdMs); } }).immediate();
    process.send({ result: true, ok: true, started: t0, ended: Date.now() });
  } catch (e) { process.send({ result: true, ok: false, error: e.message, started: t0, ended: Date.now() }); }
});
process.send({ ready: true });
