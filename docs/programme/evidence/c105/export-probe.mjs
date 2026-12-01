// CP105 diagnostic (Claude-owned): ordinary tenant data export with no C03 schema, with the empty C03 schema, and with
// populated C03 evidence, on the tree given as argv[2] (candidate or the CP103 baseline). Prints status and error tail.
import { randomUUID } from 'node:crypto';
import Database from 'better-sqlite3';
const root = process.argv[2];
const { startServer } = await import(root + '/scripts/test-server.mjs');
const { seedOwner } = await import(root + '/scripts/visual/session.mjs');
const { installC03Schema } = await import(root + '/src/c03-schema.js');
const server = await startServer({});
const out = { root };
try {
  const owner = await seedOwner(server);
  const exp = async () => { const r = await server.call('GET', '/api/saas/data-export', { cookie: owner.cookie }); return [r.status, r.json?.error ?? null]; };
  out.noC03Schema = await exp();
  const db = new Database(server.dbPath); db.pragma('foreign_keys=ON'); db.pragma('recursive_triggers=ON'); installC03Schema(db);
  out.emptyC03Schema = await exp();
  db.prepare(`INSERT INTO workspace_configuration_revisions (organisation_id,revision,schema_version,configuration_json,metadata_json,context_hash,approved_by,approved_at) VALUES (?,1,1,?,?,'synthetic',?,?)`).run(owner.org, JSON.stringify({ packs: [], activities: [] }), JSON.stringify({ jurisdiction: { country: 'AU', region: 'WA' }, packs: [] }), owner.uid, new Date().toISOString());
  db.close();
  const c = await server.call('POST', '/api/saas/c03/evidence', { cookie: owner.cookie, headers: { 'idempotency-key': randomUUID() }, body: { action: 'create', subject: { kind: 'organisation' }, category: 'licence', configRevision: 1, metadata: { status: 'not_supplied', method: 'none' } } });
  out.created = c.status;
  out.populatedC03 = await exp();
  out.logTail = server.log().split('\n').filter(l => /export|Error|error/i.test(l)).slice(-6);
} finally { await server.stop(); }
console.log(JSON.stringify(out, null, 1));
