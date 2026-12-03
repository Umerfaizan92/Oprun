import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { startServer } from './test-server.mjs';
import { seedOwner } from './visual/session.mjs';
import { installObservabilityRoutes } from '../src/observability.js';

test('unavailable probes are contained and do not report success', () => {
  const routes = new Map();
  const unavailable = () => { throw new Error('private details'); };
  installObservabilityRoutes({ get: (url, ...handlers) => routes.set(url, handlers.at(-1)) }, {
    db: { prepare: unavailable }, queue: { stats: unavailable }, storage: { config: {} },
    platform: { identity() {}, permit() {} }, databasePath: null, env: {}
  });
  let status, body;
  const res = { set: () => res, status: (value) => { status = value; return res; }, json: (value) => { body = value; } };
  routes.get('/api/operator/system')({}, res);
  const system = body;
  assert.equal(system.database.state, 'unavailable');
  assert.equal(system.database.integrity, 'unknown');
  assert.equal(system.database_volume, null);
  assert.equal(system.jobs, null);
  assert.doesNotMatch(JSON.stringify(system), /private details/);
  routes.get('/readyz')({}, res);
  assert.deepEqual(body, { ok: false, database: false, jobs: false });
  assert.equal(status, 503);
});

test('scoped monitoring and recovery reject missing or incomplete evidence', async (t) => {
  const scratch = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'inf02-snapshots-'));
  t.after(() => fs.rmSync(scratch, {recursive: true, force: true}));
  const s = await startServer({ BACKUP_SNAPSHOT_DIR: scratch });
  t.after(() => s.stop());
  const owner = await seedOwner(s);
  const ops = (method, url, body) => s.call(method, url, { body, headers: { 'x-admin-key': s.adminKey } });
  for (const url of ['/api/operator/system', '/api/operator/platform/backups']) {
    for (const headers of [{}, {cookie: owner.cookie}]) {
      assert.ok([401, 403].includes((await s.call('GET', url, {headers})).status));
    }
  }
  const db = new Database(s.dbPath);
  t.after(() => db.close());
  const now = new Date().toISOString();
  const token = 'restricted-operator-fixture';
  db.prepare("INSERT INTO platform_users(id,email,name,password_hash,salt,totp_secret,role,grants_json,status,created_at) VALUES ('restricted','restricted@example.test','Restricted','x','x','x','billing',?,'active',?)").run(JSON.stringify(['billing.read']), now);
  db.prepare('INSERT INTO platform_sessions VALUES (?,?,?,?)').run(createHash('sha256').update(token).digest('hex'), 'restricted', new Date(Date.now() + 60000).toISOString(), now);
  for (const url of ['/api/operator/system', '/api/operator/platform/backups']) {
    assert.equal((await s.call('GET', url, { headers: { 'x-platform-session': token } })).status, 403);
  }
  db.prepare("INSERT INTO background_jobs (id,type,payload_json,status,run_at,locked_until,created_at,updated_at) VALUES ('lease','fixture','{}','running',?,?,?,?)").run(...Array(4).fill('2025-01-01T00:00:00Z'));
  const system = (await ops('GET', '/api/operator/system')).json;
  assert.equal(system.database.state, 'operational');
  assert.equal(system.database.integrity, 'unknown');
  assert.ok(system.database_volume.total_bytes > 0);
  assert.equal(system.jobs.expired_or_missing_lease, true);
  assert.equal((await ops('GET', '/api/operator/platform/backups')).json.snapshot.state, 'unknown');
  db.prepare("INSERT INTO reliability_backups (id,kind,started_at,finished_at,status) VALUES ('stale','snapshot',?,?,'ok')").run(...Array(2).fill('2025-01-01T00:00:00Z'));
  assert.equal((await ops('GET', '/api/operator/platform/backups')).json.snapshot.state, 'stale');
  const snapshot = await ops('POST', '/api/operator/reliability/backups/snapshot');
  assert.equal(snapshot.status, 201, snapshot.text);
  const {key} = snapshot.json;
  const file = path.join(scratch, key.replace('.sqlite.gz', '.manifest.json'));
  const original = JSON.parse(fs.readFileSync(file, 'utf8'));
  for (const manifest of [{...original, key: 'wrong'}, {...original, tables: {missing_table: 0}}, {...original, tables: {}}]) {
    fs.writeFileSync(file, JSON.stringify(manifest));
    const result = await ops('POST', '/api/operator/reliability/backups/verify', { key });
    assert.equal(result.status, 409, result.text);
  }
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM reliability_restore_tests WHERE status='passed'").get().count, 0);
  fs.writeFileSync(file, JSON.stringify(original));
  assert.equal((await ops('POST', '/api/operator/reliability/backups/verify', {key})).status, 200);
});
