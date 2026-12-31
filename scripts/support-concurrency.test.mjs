import { Worker, isMainThread, workerData, parentPort } from 'node:worker_threads';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { installOperatorConsole } from '../src/operator-console.js';

// Execute the real final route handlers in separate isolates, each with its own connection.
function routes(db) {
  const handlers = {};
  const register = (path, ...chain) => { handlers[path] = chain.at(-1); };
  const app = {get:register, put:register, patch:register, post:register, delete:register};
  const audit = (actor, action) => db.prepare('INSERT INTO events VALUES (?,?)').run(actor,action);
  installOperatorConsole(app, {db, platform:{permit:()=>{}, log:audit}, requireSaasRole:()=>{},
    saasAudit:(req,action)=>audit(req.saas.user_id,action)});
  return (id, decision, actor) => {
    const response = {code:200, set(){}, status(code){this.code=code;return this;}, json(){}};
    const path = decision ? '/api/saas/support-access/:id/decision' : '/api/operator/support-access/:id/records/:area';
    handlers[path]({saas:{user_id:actor,organisation_id:'org'},platform:{id:actor},params:{id,area:'customers'},body:{decision}},response);
    return response.code;
  };
}
if (!isMainThread) {
  const db = new Database(workerData.file);
  const run = routes(db);
  parentPort.postMessage('ready');
  parentPort.once('message', () => {
    parentPort.postMessage(run(...workerData.args));
    db.close();
  });
} else test('independent subscriber decisions serialize and only committed transitions are audited', async t => {
  const dir = mkdtempSync(join(tmpdir(),'support-race-')), file = join(dir,'cases.db');
  const db = new Database(file);
  t.after(()=>{db.close();rmSync(dir,{recursive:true,force:true});});
  db.pragma('journal_mode=WAL');
  db.exec("CREATE TABLE organisations(id TEXT PRIMARY KEY); INSERT INTO organisations VALUES ('org'); CREATE TABLE events(actor,action); CREATE TABLE tenant_customers(id,name,organisation_id);");
  const run = routes(db);
  const seed = db.prepare(`INSERT INTO support_access_requests(id,organisation_id,requested_by,purpose,scope_json,hours,created_at)
    VALUES (?,'org','operator','support','["customers"]',1,datetime('now'))`);
  async function race(id, choices) {
    const workers = choices.map((decision,i)=>new Worker(new URL(import.meta.url),{workerData:{file,args:[id,decision,'owner'+i]}}));
    await Promise.all(workers.map(w=>once(w,'message')));
    return Promise.all(workers.map(async w=>{
      const reply=once(w,'message');
      w.postMessage('go');
      return (await reply)[0];
    }));
  }
  seed.run('one');
  assert.deepEqual((await race('one',['approved','refused'])).sort(),[200,409]);
  assert.equal(db.prepare('SELECT count(*) n FROM events').get().n,1);
  seed.run('two');
  assert.deepEqual((await race('two',['approved','approved'])).sort(),[200,409]);
  assert.equal(run('two',null,'operator'),200);
  assert.equal(run('two',null,'other'),403);
  assert.deepEqual((await race('two',['revoked','revoked'])).sort(),[200,409]);
  assert.equal(run('two',null,'operator'),403);
  assert.equal(run('two','approved','owner'),409);
  assert.equal(db.prepare("SELECT count(*) n FROM events WHERE action='support_access.revoked' AND actor LIKE 'owner%'").get().n,1);
  seed.run('expired');
  assert.equal(run('expired','approved','owner'),200);
  db.prepare("UPDATE support_access_requests SET expires_at='2000' WHERE id='expired'").run();
  assert.equal(run('expired',null,'operator'),403);
});
