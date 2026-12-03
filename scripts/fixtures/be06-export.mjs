// An isolated synthetic export. Application bootstrap and HTTP routes do not import it.
import { createHash } from 'node:crypto';
import { closeSync, mkdtempSync, openSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import Database from 'better-sqlite3';

export const fixtureSchema = `
  CREATE TABLE fixture_export_marker (version INTEGER PRIMARY KEY CHECK(version=1));
  INSERT INTO fixture_export_marker VALUES (1);
  CREATE TABLE fixture_customers(tenant TEXT, id INTEGER CHECK(id>0),
    name TEXT CHECK(length(CAST(name AS BLOB))<=128), private_note TEXT, PRIMARY KEY(tenant,id));
  CREATE TABLE fixture_jobs(tenant TEXT, id INTEGER CHECK(id>0), customer_id INTEGER NOT NULL, amount_cents INTEGER NOT NULL,
    PRIMARY KEY(tenant,id), FOREIGN KEY(tenant,customer_id) REFERENCES fixture_customers(tenant,id));
`;
export const projections = Object.freeze({
  customers: 'SELECT id,name FROM fixture_customers WHERE tenant=? AND id>? ORDER BY id LIMIT ?',
  jobs: 'SELECT id,customer_id,amount_cents FROM fixture_jobs WHERE tenant=? AND id>? ORDER BY id LIMIT ?'
});
const omissions = ['customers.private_note', 'regulated_and_platform_records', 'all_other_record_classes'];

export function exportSynthetic({ source, scratch, tenant, authorize, signal, onPage = () => {},
  pageSize = 256, maxBytes = 24 * 1024 * 1024, maxMs = 5000 }) {
  if (!/^fixture-[a-z0-9-]{1,40}$/.test(tenant) || !Number.isInteger(pageSize) ||
      pageSize < 1 || pageSize > 256 || !Number.isSafeInteger(maxBytes) || maxBytes < 1 ||
      maxBytes > 24 * 1024 * 1024 || !Number.isSafeInteger(maxMs) || maxMs < 1 || maxMs > 5000) {
    throw new Error('Invalid synthetic export bounds');
  }
  const started = performance.now();
  const check = () => {
    if (signal?.aborted) throw new Error('Export cancelled');
    if (performance.now() - started > maxMs) throw new Error('Snapshot deadline exceeded');
    if (authorize(tenant) !== true) throw new Error('Export not authorised');
  };
  check();
  const db = new Database(source, { readonly: true, fileMustExist: true, timeout: 50 });
  let dir, fd;
  try {
    if (db.prepare("SELECT 1 FROM sqlite_schema WHERE name='organisations'").get() ||
        db.prepare('SELECT version FROM fixture_export_marker').pluck().get() !== 1 ||
        db.pragma('journal_mode', { simple: true }) !== 'wal') throw new Error('Expected a synthetic WAL export database');
    dir = mkdtempSync(join(scratch, 'be06-export-'));
    const partial = join(dir, 'export.partial');
    fd = openSync(partial, 'wx', 0o600);
    const hash = createHash('sha256'), counts = {};
    let bytes = 0, recordBytes = 0;
    const write = (line, record) => {
      const text = JSON.stringify(line) + '\n';
      const size = Buffer.byteLength(text);
      if (bytes + size > maxBytes) throw new Error('Export storage limit exceeded');
      writeFileSync(fd, text);
      bytes += size;
      if (record) { hash.update(text); recordBytes += size; }
    };
    db.exec('BEGIN');
    for (const [table, sql] of Object.entries(projections)) {
      const select = db.prepare(sql);
      counts[table] = 0;
      let cursor = 0;
      for (;;) {
        check();
        const rows = select.all(tenant, cursor, pageSize);
        if (!rows.length) break;
        for (const row of rows) {
          write({ table, row }, true);
          counts[table]++;
          cursor = row.id;
        }
        onPage({ table, count: counts[table] });
      }
    }
    check();
    db.exec('COMMIT');
    const manifest = { complete: false, selected_projection_complete: true, tenant, counts, omissions,
      record_bytes: recordBytes, record_sha256: hash.digest('hex') };
    write({ manifest }, false);
    closeSync(fd);
    fd = undefined;
    check();
    const file = join(dir, 'export.ndjson');
    renameSync(partial, file);
    return { file, bytes, manifest, dispose: () => rmSync(dir, { recursive: true, force: true }) };
  } catch (error) {
    if (fd !== undefined) closeSync(fd);
    if (dir) rmSync(dir, { recursive: true, force: true });
    throw error;
  } finally { db.close(); }
}
