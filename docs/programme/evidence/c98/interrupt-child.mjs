// CP098 child for SIGKILL-inside-transaction probes on the ACTUAL service. argv: ROOT MODE (stage|publish).
// It creates its own isolated scratch fixture (the only supported writer path), publishes one seed capture, then
// enters a service transaction and blocks inside it (stage: after 100 of 200 staged inserts via a blocking element
// getter on the member array; publish: inside the authenticated-context callback, i.e. while BEGIN IMMEDIATE holds
// the write lock). The parent SIGKILLs it there.
import { openWorkerIdentityScratch } from '../../../../src/worker-identity-schema.js';
import { createWorkerIdentityService } from '../../../../src/worker-identity.js';
const [root, mode] = process.argv.slice(2);
const scratch = openWorkerIdentityScratch(root, { isolatedTest: true });
const db = scratch.db; db.pragma('synchronous=NORMAL');
db.exec(`INSERT INTO organisations(id,name,slug,created_at,updated_at) VALUES('t','t','t','now','now');
 INSERT INTO users(id,email,full_name,password_hash,password_salt,created_at,updated_at) VALUES('owner','o@e','o','x','x','now','now');
 INSERT INTO memberships(organisation_id,user_id,role,created_at) VALUES('t','owner','owner','now');
 INSERT INTO user_sessions(id,user_id,token_hash,expires_at,created_at,last_seen_at) VALUES('owner','owner','owner','2099-01-01T00:00:00.000Z','now','now');`);
const put = db.prepare("INSERT INTO workers(id,organisation_id,full_name,created_at,updated_at) VALUES(?,'t','s','now','now')");
for (let i = 0; i < 200; i++) put.run('w' + String(i).padStart(3, '0'));
let block = false; const hold = () => { process.send({ path: scratch.path, dir: scratch.path.replace(/\/fixture\.sqlite$/, ''), at: mode }); Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0); };
const service = createWorkerIdentityService(db, { enabled: true, readiness: () => ({ writerCoverage: true, privacy: true, recovery: true }),
  authenticatedContext: () => { if (block && mode === 'publish') hold(); return { session_id: 'owner', user_id: 'owner', organisation_id: 't' }; } });
const ids = db.prepare("SELECT id FROM workers ORDER BY id").pluck().all();
const rev = service.closeRoster();
service.stage({ id: 'seed', revision: rev, workers: ids }); service.publish({ id: 'seed', expectedSequence: 0 });
if (mode === 'stage') {
  const members = new Proxy(ids, { get(t, k) { if (k === '100') hold(); return Reflect.get(t, k); } });
  service.stage({ id: 'victim', revision: rev, workers: members });
} else {
  service.stage({ id: 'victim', revision: rev, workers: ids });
  block = true; service.publish({ id: 'victim', expectedSequence: 1 });
}
