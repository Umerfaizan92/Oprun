#!/usr/bin/env node
// Run with loopback-only networking and a private writable temporary directory.
// Args: snapshot.sqlite.gz snapshot.manifest.json expected-source-commit rollback-db-module
// The rollback module must come from the checked-out previous live executable.
import { copyFileSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';
import Database from 'better-sqlite3';
import { createDb, verifyAuditChain } from '../src/db.js';
import { createBackups } from '../src/reliability/backup.js';

const [snapshot, manifestFile, expectedCommit, rollbackModule] = process.argv.slice(2);
if (!snapshot || !manifestFile || !/^[a-f0-9]{40}$/.test(expectedCommit || '') || !rollbackModule) {
  console.error('Provide a snapshot, its manifest, the expected source commit and the previous live src/db.js.');
  process.exit(1);
}
const work = mkdtempSync(path.join(os.tmpdir(), 'oprun-release-restore-'));
const state = new Database(':memory:');
let step = 'snapshot manifest';
try {
  const manifest = JSON.parse(readFileSync(manifestFile, 'utf8'));
  const match = /^([\w.-]+(?:\/[\w.-]+)*)\/[\w.-]+\.sqlite\.gz$/.exec(manifest.key || '');
  if (!match || manifest.key.split('/').some(part => part === '..' || part === '.') || manifest.app_commit !== expectedCommit) {
    throw new Error('Unexpected snapshot source.');
  }

  const staged = path.join(work, manifest.key);
  mkdirSync(path.dirname(staged), { recursive: true, mode: 0o700 });
  copyFileSync(snapshot, staged);
  copyFileSync(manifestFile, staged.replace(/\.sqlite\.gz$/, '.manifest.json'));
  step = 'snapshot checksum, integrity and audit chain';
  const backups = createBackups({
    db: state,
    env: { BACKUP_SNAPSHOT_DIR: work, BACKUP_S3_SNAPSHOTS_PREFIX: match[1] },
  });
  // `state` is an empty scratch store for the verifier's own bookkeeping, not a live database. Its empty
  // reliability tables would trip the live-versus-snapshot data-loss comparison, which has no meaning offline.
  // Only that comparison is set aside, and only for those scratch tables; every other finding fails.
  const scratchTables = new Set(state.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(row => row.name));
  const report = await backups.verify({ key: manifest.key });
  const findings = (report.gaps || []).filter(gap =>
    !(scratchTables.has(gap.table) && /^live has \d+ rows, snapshot had \d+$/.test(gap.problem)));
  if (report.checksum_ok !== true || report.integrity !== 'ok' || report.audit_ok !== true || findings.length) {
    throw new Error('Snapshot verification did not pass.');
  }

  const copy = path.join(work, 'migration.sqlite');
  writeFileSync(copy, gunzipSync(readFileSync(staged), { maxOutputLength: manifest.raw_bytes }), { mode: 0o600 });
  function checkDatabase(open) {
    const db = open(copy);
    try {
      const audit = verifyAuditChain(db);
      if (db.pragma('integrity_check', { simple: true }) !== 'ok' || !audit.ok || audit.truncated) {
        throw new Error('Database checks did not pass.');
      }
      for (const [table, expected] of Object.entries(manifest.tables)) {
        const identifier = table.replaceAll('"', '""');
        if (db.prepare(`SELECT COUNT(*) AS count FROM "${identifier}"`).get().count < expected) {
          throw new Error('A table lost rows.');
        }
      }
    } finally {
      db.close();
    }
  }

  step = 'candidate database startup';
  checkDatabase(createDb);
  step = 'previous executable database startup against the upgraded copy';
  const rollback = await import(pathToFileURL(path.resolve(rollbackModule)).href);
  checkDatabase(rollback.createDb);
  console.log(JSON.stringify({
    snapshotCreatedAt: manifest.created_at, sourceCommit: expectedCommit,
    checksum: 'passed', snapshotIntegrity: 'passed', candidateDatabase: 'passed', rollbackDatabase: 'passed',
  }));
} catch {
  console.error(`Release snapshot qualification failed at ${step}.`);
  process.exitCode = 1;
} finally {
  state.close();
  rmSync(work, { recursive: true, force: true });
}
