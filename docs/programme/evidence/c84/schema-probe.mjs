// CP084A disposable probe of the CP083A proposed worker identity schema. In-memory SQLite only; minimal parent tables;
// nothing is installed into the application. Run: node docs/programme/evidence/c84/schema-probe.mjs
import Database from 'better-sqlite3';
import { readFileSync } from 'node:fs';
import { randomUUID, createHash } from 'node:crypto';
const sql = readFileSync(new URL('./proposed-schema-extract.sql', import.meta.url), 'utf8');
const db = new Database(':memory:'); db.pragma('foreign_keys=ON'); db.pragma('recursive_triggers=ON');
db.exec(`CREATE TABLE organisations(id TEXT PRIMARY KEY); CREATE TABLE users(id TEXT PRIMARY KEY);
CREATE TABLE workers(id TEXT PRIMARY KEY, organisation_id TEXT NOT NULL REFERENCES organisations(id));
CREATE UNIQUE INDEX c03_worker_tenant ON workers(organisation_id,id);
CREATE TABLE audit_logs(id TEXT PRIMARY KEY, organisation_id TEXT NOT NULL, action TEXT);
CREATE UNIQUE INDEX c03_audit_tenant ON audit_logs(organisation_id,id);`);
db.exec(sql);
const out = {};
const hex = (s) => createHash('sha256').update(String(s)).digest('hex');
const org = (o) => (db.prepare('INSERT INTO organisations VALUES (?)').run(o), o);
const user = () => { const u = randomUUID(); db.prepare('INSERT INTO users VALUES (?)').run(u); return u; };
const worker = (o) => { const w = randomUUID(); db.prepare('INSERT INTO workers VALUES (?,?)').run(w, o); return w; };
const audit = (o, action = 'anything') => { const a = randomUUID(); db.prepare('INSERT INTO audit_logs VALUES (?,?,?)').run(a, o, action); return a; };
const identity = (o) => { const i = randomUUID(); db.prepare('INSERT INTO wi_identities VALUES (?,?,?)').run(o, i, audit(o)); return i; };
const rev = (o, w, r, disp, { id = null, req, adj = null, digest = null, reason } = {}) => db.prepare('INSERT INTO wi_record_reviews VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)')
  .run(o, w, r, r === 1 ? null : r - 1, disp, id, req, adj, reason ?? { unresolved: 'initial_unresolved', confirmed_continuity: 'reviewed_continuity', confirmed_distinct: 'reviewed_distinct', disputed: 'link_disputed', erased: 'erasure_authorised' }[disp], digest, randomUUID(), hex(Math.random()), audit(o));
const tryit = (label, fn) => { try { fn(); out[label] = 'accepted'; } catch (e) { out[label] = 'refused: ' + e.message.slice(0, 60); } };
const A = org('A'), B = org('B'), req = user(), adj = user(), outsider = user();
// Baseline chain: w1 distinct (new identity I1); w2 continuity to I1.
const w1 = worker(A), w2 = worker(A), w3 = worker(A), w4 = worker(A);
rev(A, w1, 1, 'unresolved', { req }); const I1 = identity(A);
tryit('w1 confirmed_distinct with new identity', () => rev(A, w1, 2, 'confirmed_distinct', { id: I1, req, adj, digest: hex(1) }));
rev(A, w2, 1, 'unresolved', { req });
tryit('w2 continuity to I1', () => rev(A, w2, 2, 'confirmed_continuity', { id: I1, req, adj, digest: hex(2) }));
// Finding: anchor is checked against any historical revision, not the current one.
tryit('w1 disputed', () => rev(A, w1, 3, 'disputed', { req }));
tryit('w1 erased after dispute', () => rev(A, w1, 4, 'erased', { req, adj }));
rev(A, w3, 1, 'unresolved', { req });
tryit('w3 continuity to I1 whose anchor w1 is now erased (w2 also linked)', () => rev(A, w3, 2, 'confirmed_continuity', { id: I1, req, adj, digest: hex(3) }));
// Isolated anchor case: identity I2 whose only record is later disputed.
const w5 = worker(A), w6 = worker(A); rev(A, w5, 1, 'unresolved', { req }); const I2 = identity(A);
rev(A, w5, 2, 'confirmed_distinct', { id: I2, req, adj, digest: hex(5) }); rev(A, w5, 3, 'disputed', { req });
rev(A, w6, 1, 'unresolved', { req });
tryit('continuity to an identity whose only anchor is currently disputed', () => rev(A, w6, 2, 'confirmed_continuity', { id: I2, req, adj, digest: hex(6) }));
// Self-anchoring: continuity to an identity anchored only by the same worker's earlier revision.
const w7 = worker(A); rev(A, w7, 1, 'unresolved', { req }); const I3 = identity(A);
rev(A, w7, 2, 'confirmed_distinct', { id: I3, req, adj, digest: hex(7) }); rev(A, w7, 3, 'disputed', { req });
tryit('re-confirm the same worker to its own earlier identity after dispute', () => rev(A, w7, 4, 'confirmed_continuity', { id: I3, req, adj, digest: hex(8) }));
tryit('re-confirm distinct with a fresh identity after dispute', () => rev(A, w7, 4, 'confirmed_distinct', { id: identity(A), req, adj, digest: hex(9) }));
// Other transitions.
rev(A, w4, 1, 'unresolved', { req });
tryit('unresolved -> disputed (nothing to dispute)', () => rev(A, w4, 2, 'disputed', { req }));
tryit('disputed -> disputed', () => rev(A, w4, 3, 'disputed', { req }));
tryit('erased directly from disputed without any reviewed decision', () => rev(A, w4, 4, 'erased', { req, adj }));
const w8 = worker(A); rev(A, w8, 1, 'unresolved', { req }); const I4 = identity(A);
rev(A, w8, 2, 'confirmed_distinct', { id: I4, req, adj, digest: hex(10) });
tryit('confirmed -> confirmed without dispute', () => rev(A, w8, 3, 'confirmed_continuity', { id: I1, req, adj, digest: hex(11) }));
// Tenant isolation and actors.
const wb = worker(B); rev(B, wb, 1, 'unresolved', { req });
tryit('cross-tenant identity reference', () => rev(B, wb, 2, 'confirmed_continuity', { id: I1, req, adj, digest: hex(12) }));
tryit('requester and adjudicator are users of no tenant (no membership check)', () => { const w = worker(B); rev(B, w, 1, 'unresolved', { req: outsider }); });
tryit('audit row with an unrelated action accepted as the decision audit', () => { const w = worker(A); rev(A, w, 1, 'unresolved', { req }); });
tryit('identity created with no record ever bound (orphan identity)', () => identity(A));
tryit('requester equals adjudicator', () => { const w = worker(A); rev(A, w, 1, 'unresolved', { req }); rev(A, w, 2, 'confirmed_distinct', { id: identity(A), req, adj: req, digest: hex(13) }); });
tryit('UPDATE review', () => db.prepare("UPDATE wi_record_reviews SET disposition='disputed'").run());
tryit('DELETE identity', () => db.prepare('DELETE FROM wi_identities').run());
// Restore floor: no column, table or marker exists for a decision generation.
out['schema objects'] = db.prepare("SELECT type||':'||name FROM sqlite_schema WHERE name GLOB 'wi_*' ORDER BY 1").pluck().all();
out['timestamp or generation column present'] = db.prepare("SELECT COUNT(*) FROM pragma_table_info('wi_record_reviews') WHERE name LIKE '%at' OR name LIKE '%generation%'").pluck().get() > 0;
console.log(JSON.stringify(out, null, 1));
