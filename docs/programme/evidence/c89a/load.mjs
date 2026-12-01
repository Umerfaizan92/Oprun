import { DatabaseSync } from 'node:sqlite';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { performance } from 'node:perf_hooks';

const epoch = db => db.prepare('PRAGMA data_version').get().data_version;
const stats = samples => {
  const a = samples.slice().sort((x, y) => x - y);
  return { n: a.length, p50: a[Math.ceil(a.length * .5)-1] ?? null,
    p95: a[Math.ceil(a.length * .95)-1] ?? null, max: a.at(-1) ?? null };
};
if (!isMainThread) {
  const { path, rate } = workerData;
  const shop = new DatabaseSync(path);
  shop.exec('PRAGMA busy_timeout=20');
  const put = shop.prepare('UPDATE unrelated SET version=version+1');
  let active = false;
  let failures = 0;
  let timer;
  const times = { baseline: [], capture: [] };
  parentPort.on('message', message => {
    clearInterval(timer);
    if (message === 'stop') {
      shop.close();
      parentPort.postMessage({ failures, baseline: stats(times.baseline), capture: stats(times.capture) });
      parentPort.close();
      return;
    }
    active = message === 'capture';
    if (rate) timer = setInterval(() => {
      const before = performance.now();
      try { put.run(); } catch (error) {
        if (!/locked|busy/i.test(error.message)) throw error;
        failures++;
      }
      times[active ? 'capture' : 'baseline'].push(performance.now() - before);
    }, 1000 / rate);
    parentPort.postMessage('ready');
  });
} else {
  const message = worker => new Promise((resolve, reject) => {
    worker.once('message', resolve);
    worker.once('error', reject);
  });
  const root = mkdtempSync(join(tmpdir(), 'c89a-load-'));
  try {
    for (const size of [100, 200, 1000, 10000]) for (const rate of [0, 1, 10]) {
      const path = join(root, size + '-' + rate + '.db');
      const db = new DatabaseSync(path);
      db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=20;
        CREATE TABLE unrelated(version INTEGER); INSERT INTO unrelated VALUES(0);
        CREATE TABLE roster(id INTEGER PRIMARY KEY, version INTEGER NOT NULL);
        CREATE TABLE capture(digest TEXT PRIMARY KEY);
        WITH RECURSIVE n(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM n WHERE i<${size})
        INSERT INTO roster SELECT i,1 FROM n;`);
      const worker = new Worker(new URL(import.meta.url), { workerData: { path, rate } });
      worker.postMessage('baseline');
      await message(worker);
      await delay(2200);
      worker.postMessage('capture');
      await message(worker);
      const locks = [], lockWaits = [], preparations = [];
      let failed = 0, retries = 0;
      const started = performance.now();
      const select = db.prepare('SELECT id,version FROM roster ORDER BY id');
      const save = db.prepare('INSERT OR IGNORE INTO capture VALUES(?)');
      for (let i = 0; i < 40; i++) {
        let captured = false;
        for (let attempt = 0; attempt < 3; attempt++) {
          if (attempt) retries++;
          const start = performance.now();
          const before = epoch(db);
          db.exec('BEGIN');
          const rows = select.all();
          db.exec('COMMIT');
          const hash = createHash('sha256').update(JSON.stringify(rows)).digest('hex');
          const after = epoch(db);
          preparations.push(performance.now() - start);
          if (before !== after) continue;
          const acquire = performance.now();
          try { db.exec('BEGIN IMMEDIATE'); } catch (error) {
            if (/locked|busy/i.test(error.message)) continue;
            throw error;
          }
          const locked = performance.now();
          lockWaits.push(locked - acquire);
          captured = before === epoch(db);
          if (captured) save.run(hash);
          db.exec(captured ? 'COMMIT' : 'ROLLBACK');
          locks.push(performance.now() - locked);
          if (captured) break;
        }
        if (!captured) failed++;
        await delay(56);
      }
      worker.postMessage('stop');
      const writes = await message(worker);
      console.log(JSON.stringify({ size, rate, attempts: 40, failed, retries, durationMs: performance.now()-started,
        preparations: stats(preparations), locks: stats(locks), lockWaits: stats(lockWaits), writes }));
      db.close();
    }
  } finally { rmSync(root, { recursive: true, force: true }); }
}
