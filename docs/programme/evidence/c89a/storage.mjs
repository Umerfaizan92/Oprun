import { DatabaseSync, backup } from 'node:sqlite';
import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir, cpus, totalmem, release } from 'node:os';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';

const root = mkdtempSync(join(tmpdir(), 'c89a-'));
const duration = fn => { const start = performance.now(); fn(); return performance.now() - start; };
const distribution = items => {
  items.sort((a, b) => a - b);
  return Object.fromEntries([0.5, 0.95, 1].map(p => [p, items[Math.ceil(p * items.length) - 1]]));
};
const bytes = (db, path) => ({
  physical: statSync(path).size,
  pageSize: db.prepare('PRAGMA page_size').get().page_size,
  pages: db.prepare('PRAGMA page_count').get().page_count,
  objects: db.prepare('SELECT name, sum(pgsize) allocated, sum(payload) payload FROM dbstat GROUP BY name ORDER BY name').all(),
});
const environment = new DatabaseSync(':memory:');
console.log(JSON.stringify({ node: process.version, sqlite: environment.prepare('SELECT sqlite_version() version').get().version,
  platform: process.platform, architecture: process.arch, release: release(), cpu: cpus()[0].model, logicalCpus: cpus().length, osReportedMemory: totalmem() }));
environment.close();
try {
  for (const size of [100, 200, 1000, 10000]) for (const model of ['A', 'B1', 'B2']) {
    const file = join(root, 'main.db');
    const db = new DatabaseSync(file);
    db.exec(`CREATE TABLE roster (id INTEGER PRIMARY KEY, version INTEGER NOT NULL);
      CREATE TABLE captured (generation INTEGER, worker INTEGER, version INTEGER, PRIMARY KEY(generation,worker)) WITHOUT ROWID;
      CREATE INDEX captured_by_worker ON captured(worker,generation);
      CREATE TABLE decision (id INTEGER PRIMARY KEY, generation INTEGER NOT NULL);
      WITH RECURSIVE n(i) AS (VALUES (1) UNION ALL SELECT i+1 FROM n WHERE i<${size})
      INSERT INTO roster SELECT i, 1 FROM n;`);
    const copy = db.prepare('INSERT INTO captured SELECT ?, id, version FROM roster');
    const delta = db.prepare('INSERT INTO captured SELECT ?, id, version FROM roster WHERE id=?');
    const mutate = db.prepare('UPDATE roster SET version=version+1 WHERE id=?');
    const decision = db.prepare('INSERT INTO decision VALUES (?,?)');
    const captureTimes = [];
    const transaction = [];
    let generation = 1;
    let initial;
    for (let i = 1; i <= 1000; i++) {
      transaction.push(duration(() => {
        db.exec('BEGIN IMMEDIATE');
        if (i > 1 && i % 10 === 0) {
          generation++;
          const id = 1 + (i / 10) % size;
          mutate.run(id);
          if (model === 'B2') captureTimes.push(duration(() => delta.run(generation, id)));
        }
        if (model === 'A' || i === 1 || (model === 'B1' && i % 10 === 0))
          captureTimes.push(duration(() => copy.run(model === 'A' ? i : generation)));
        decision.run(i, model === 'A' ? i : generation);
        db.exec('COMMIT');
      }));
      if (i === 1) initial = bytes(db, file);
    }
    const query = model === 'B2'
      ? 'SELECT version FROM captured WHERE worker=? AND generation<=? ORDER BY generation DESC LIMIT 1'
      : 'SELECT version FROM captured WHERE worker=? AND generation=?';
    const max = model === 'A' ? 1000 : generation;
    const queryPlan = db.prepare('EXPLAIN QUERY PLAN ' + query).all();
    const warm = db.prepare(query);
    const warmTimes = Array.from({ length: 200 }, (_, i) => duration(() => warm.get(1 + i % size, max)));
    const reopenedTimes = Array.from({ length: 20 }, (_, i) => {
      const reader = new DatabaseSync(file, { readOnly: true });
      const elapsed = duration(() => reader.prepare(query).get(1 + i % size, max));
      reader.close();
      return elapsed;
    });
    const physical = bytes(db, file);
    const backupStart = performance.now();
    await backup(db, join(root, 'backup.db'));
    const backupMs = performance.now() - backupStart;
    db.close();
    const restoreStart = performance.now();
    const source = new DatabaseSync(join(root, 'backup.db'));
    await backup(source, join(root, 'restore.db'));
    source.close();
    const restored = new DatabaseSync(join(root, 'restore.db'));
    if (restored.prepare('SELECT count(*) n FROM decision').get().n !== 1000 ||
      restored.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok') throw Error('restore mismatch');
    restored.close();
    console.log(JSON.stringify({ size, model, decisions: 1000, mutations: 100, initial, physical,
      captureSamples: captureTimes.length, captureMs: distribution(captureTimes), transactionMs: distribution(transaction),
      warmLookupMs: distribution(warmTimes), reopenedLookupMs: distribution(reopenedTimes), queryPlan, backupMs,
      restoreAndCheckMs: performance.now() - restoreStart }));
    for (const name of ['main.db', 'backup.db', 'restore.db']) rmSync(join(root, name));
  }
} finally { rmSync(root, { recursive: true, force: true }); }
