import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as sleep } from 'node:timers/promises';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { createHash, randomUUID } from 'node:crypto';
import { startServer } from '../../scripts/test-server.mjs';
import { seedOwner } from '../../scripts/visual/session.mjs';
import { installC02Schema, validateC02Startup, verifyC02Schema } from '../../src/c02-schema.js';

import { executeC02Command } from '../../src/c02-commands.js';
import { mutateC02ProductLine } from '../../src/c02-stock.js';

const configure = db => {
  db.pragma('foreign_keys = ON');
  db.pragma('recursive_triggers = ON');
};
test('C02 independent processes, crash recovery and populated Litestream replay', async t => {
  const folder = mkdtempSync(join(tmpdir(), 'c02-stock-command-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const file = join(folder, 'original.sqlite');
  const server = await startServer({ DATABASE_PATH: file });
  let owner;
  try { owner = await seedOwner({ ...server, dbPath: file }); }
  finally { await server.stop(); }
  const db = new Database(file);
  t.after(() => db.close());
  configure(db);
  const previous = join(folder, 'version-1.sqlite');
  await db.backup(previous);
  const versionOne = new Database(previous);
  try {
    configure(versionOne);
    const ddl = execFileSync('git', ['show', 'd650654f1c74fcbd909a8d3ec072784009c52845:src/c02-schema.sql'], { encoding: 'utf8' });
    versionOne.exec(ddl);
    versionOne.exec("INSERT INTO c02_schema VALUES ('c02',1,'synthetic')");
    const before = versionOne.prepare("SELECT sql FROM sqlite_schema WHERE name GLOB 'c02_*' ORDER BY name").all();
    assert.throws(() => installC02Schema(versionOne), /C02 schema drift/);
    assert.throws(() => validateC02Startup(versionOne), /C02 schema drift/);
    assert.deepEqual(versionOne.prepare("SELECT sql FROM sqlite_schema WHERE name GLOB 'c02_*' ORDER BY name").all(), before);
    assert.equal(versionOne.prepare('SELECT version FROM c02_schema').pluck().get(), 1);
  } finally { versionOne.close(); }
  installC02Schema(db);
  const org = owner.org, actor = owner.uid;
  db.prepare("INSERT INTO tenant_customers(id,organisation_id,name,created_at,updated_at) VALUES ('customer',?,'Buyer','now','now')").run(org);
  db.prepare("INSERT INTO stock_items (id,organisation_id,name,unit,cost_cents,created_at,updated_at) VALUES ('sku',?,'Equipment','kg',100,'now','now')").run(org);
  db.prepare("INSERT INTO stock_moves (id,organisation_id,item_id,kind,qty,created_at) VALUES ('opening',?,'sku','in',2,'now')").run(org);
  db.prepare("INSERT INTO c02_stock_profiles VALUES (?,'sku','kg',1000,?,'now')").run(org, actor);

  for (const id of ['a', 'b']) {
    const quote = 'quote-' + id;
    db.prepare(`INSERT INTO tenant_documents(id,organisation_id,kind,customer_id,title,status,created_by,created_at,updated_at)
      VALUES (?,?,'quote','customer','Quote','accepted',?,'now','now')`).run(quote, org, actor);
    db.prepare(`INSERT INTO c02_orders(organisation_id,id,quote_id,customer_id,state,created_at,updated_at)
      VALUES (?,?,?,'customer','draft','now','now')`).run(org, id, quote);
    db.prepare(`INSERT INTO c02_lines (organisation_id,id,order_id,position,kind,stock_item_id,description,qty_atoms,unit,
      unit_cents,discount_cents,ex_cents,gst_cents,inc_cents,currency,tax_code,ruleset_id,prices_include_gst,seller_gst_registered,frozen_at)
      VALUES (?,?,?,0,'product','sku','Equipment',2000000,'kg',100,0,200,0,200,'AUD','FRE','fixture',0,0,'now')`).run(org,id,id);
    db.prepare("UPDATE c02_orders SET state='confirmed',accepted_quote_revision=1,confirmed_at='now' WHERE organisation_id=? AND id=?").run(org,id);
    // Fixture setup keeps the starting revision used by the contention tests.
    db.transaction(() => {
      const jobId = 'product-job-' + id;
      db.prepare(`INSERT INTO work_orders (id,organisation_id,title,customer_id,required_workers,status,created_at,updated_at,product_order_id)
        VALUES (?,?,'Product','customer',0,'product_fulfilment','now','now',?)`).run(jobId, org, id);
      db.prepare("UPDATE c02_orders SET billing_job_id=?,billing_anchor_kind='product_fulfilment' WHERE organisation_id=? AND id=?")
        .run(jobId, org, id);
    })();
  }

  const raceFile = join(folder, 'race.sqlite');
  await db.backup(raceFile);
  const childCode = `
import Database from 'better-sqlite3';
import { executeC02Command } from './src/c02-commands.js';
import { moveC02Stock, mutateC02ProductLine } from './src/c02-stock.js';
const [file, organisationId, actorId, kind, key, lineId, expected, quantity, scheduled] = process.argv.slice(1);
const db = new Database(file, { timeout: 5000 });
db.pragma('foreign_keys = ON');
db.pragma('recursive_triggers = ON');
await new Promise(resolve => setTimeout(resolve, Math.max(0, Number(scheduled) - Date.now())));
const payload = kind === 'stock_move'
  ? {itemId:lineId,kind:'waste',quantity,unitCost:null,jobId:null,note:null}
  : {lineId, expectedRevision: Number(expected), quantity};
const answer = executeC02Command(db, {organisationId, actorId, kind, key, payload}, {
  authorize: context => context.role === 'owner',
  apply: context => kind === 'stock_move' ? moveC02Stock(db, context, payload) : mutateC02ProductLine(db, context, kind, payload),
});
console.log(JSON.stringify(answer));
db.close();
`;
  async function compete(kind, ids, revision, quantity, target = raceFile) {
    const scheduled = String(Date.now() + 400);
    return Promise.all(ids.map(async id => {
      const child = spawn(process.execPath, ['--input-type=module','-e',childCode,target,org,actor,Array.isArray(kind) ? kind[ids.indexOf(id)] : kind,randomUUID(),id,String(revision),quantity,scheduled]);
      let output = '', errors = '';
      child.stdout.on('data', chunk => output += chunk);
      child.stderr.on('data', chunk => errors += chunk);
      const [code] = await once(child, 'close');
      assert.equal(code, 0, errors);
      return { id, ...JSON.parse(output) };
    }));
  }
  const heldRace = await compete('hold', ['a','b'], 1, '1.5');
  assert.deepEqual(heldRace.map(item => item.status).sort(), [200,409]);
  const winning = heldRace.find(item => item.status === 200).id;
  const deliveredRace = await compete('fulfil_product', [winning,winning], 2, '1');
  assert.deepEqual(deliveredRace.map(item => item.status).sort(), [200,409]);
  const checkedRace = new Database(raceFile);
  try {
    assert.equal(checkedRace.prepare('SELECT SUM(qty) FROM stock_moves').pluck().get(), 1);
    assert.equal(checkedRace.prepare('SELECT COUNT(*) FROM c02_fulfilments').pluck().get(), 1);
    assert.equal(checkedRace.prepare('SELECT SUM(held_atoms) FROM c02_reservations').pluck().get(), 500000);
    assert.deepEqual(checkedRace.prepare('SELECT result_status, COUNT(*) AS n FROM c02_commands GROUP BY result_status ORDER BY result_status').all(), [{result_status:200,n:2},{result_status:409,n:2}]);
  } finally { checkedRace.close(); }


  const mixedFile = join(folder, 'mixed-writers.sqlite');
  await db.backup(mixedFile);
  const mixed = await compete(['hold','stock_move'], ['a','sku'], 1, '1.5', mixedFile);
  assert.equal(mixed.filter(result => result.status < 300).length, 1);
  assert.equal(mixed.filter(result => result.status === 409).length, 1);
  const mixedDb = new Database(mixedFile);
  try {
    const remaining = mixedDb.prepare('SELECT SUM(qty) FROM stock_moves').pluck().get();
    const held = mixedDb.prepare('SELECT COALESCE(SUM(held_atoms),0) FROM c02_reservations').pluck().get();
    assert.equal(remaining * 1000000 - held, 500000);
  } finally { mixedDb.close(); }
  const crashFile = join(folder, 'crash.sqlite');
  await db.backup(crashFile);
  const key = randomUUID();
  const crashPayload = {lineId:'a',expectedRevision:1,quantity:'1.5'};
  const code = `
import Database from 'better-sqlite3';
import { executeC02Command } from './src/c02-commands.js';
import { mutateC02ProductLine } from './src/c02-stock.js';
const [file, organisationId, actorId, key, mode] = process.argv.slice(1);
const db = new Database(file);
db.pragma('foreign_keys = ON');
db.pragma('recursive_triggers = ON');
const payload = {lineId:'a',expectedRevision:1,quantity:'1.5'};
const result = executeC02Command(db, {organisationId, actorId, key, kind:'hold', payload}, {
  authorize: context => context.role === 'owner',
  apply: context => {
    const effect = mutateC02ProductLine(db, context, 'hold', payload);
    if (mode === 'before') process.kill(process.pid, 'SIGKILL');
    return effect;
  },
});
if (result.status !== 200) process.exit(11);
process.kill(process.pid, 'SIGKILL');
`;
  const checkpoint = mode => spawnSync(process.execPath, ['--input-type=module','-e',code,crashFile,org,actor,key,mode], {encoding:'utf8'});
  let crashed=checkpoint('before');
  assert.equal(crashed.signal, 'SIGKILL', crashed.stderr);
  let copy = new Database(crashFile);
  assert.equal(copy.prepare('SELECT COUNT(*) FROM c02_reservations').pluck().get(),0);
  assert.equal(copy.prepare('SELECT COUNT(*) FROM c02_commands').pluck().get(),0);
  assert.equal(copy.prepare("SELECT COUNT(*) FROM audit_logs WHERE action='c02.hold'").pluck().get(),0);
  copy.close();
  crashed=checkpoint('after');
  assert.equal(crashed.signal, 'SIGKILL', crashed.stderr);
  copy = new Database(crashFile);
  try {
    configure(copy);
    assert.equal(copy.prepare('SELECT SUM(held_atoms) FROM c02_reservations').pluck().get(),1500000);
    assert.equal(copy.prepare('SELECT COUNT(*) FROM c02_commands').pluck().get(),1);
    assert.equal(copy.prepare("SELECT COUNT(*) FROM audit_logs WHERE action='c02.hold'").pluck().get(),1);
    const result = executeC02Command(copy, {organisationId:org,actorId:actor,key,kind:'hold',payload:crashPayload}, {
      authorize: context => context.role === 'owner',
      apply: () => {throw new Error('replay would reserve twice');},
    });
    assert.equal(result.status,200);
  } finally {copy.close();}

  const deliveryKey = randomUUID();
  const delivery = {lineId:'a',expectedRevision:2,quantity:'0.75'};
  const run = (kind,key,payload) => executeC02Command(db, {organisationId:org,actorId:actor,kind,key,payload}, {
    authorize: context => context.role === 'owner',
    apply: context => mutateC02ProductLine(db, context, kind, payload),
  });
  assert.equal(run('hold', randomUUID(), {lineId:'a',expectedRevision:1,quantity:'1.5'}).status, 200);
  const fulfilled = run('fulfil_product', deliveryKey, delivery);
  assert.equal(fulfilled.status, 200);
  const bin = process.env.LITESTREAM_BIN;
  assert.ok(bin, 'LITESTREAM_BIN is required for this acceptance suite');
  assert.equal(createHash('sha256').update(readFileSync(bin)).digest('hex'),
    'bbd8b9baa5bd9ae35318bececace384247b71fed4269a3e3cb8a8ac3f6c957bb');
  const config = join(folder, 'litestream.yml');
  const output = join(folder, 'restored.sqlite');
  const replica = join(folder, 'replica');
  writeFileSync(config, `dbs:
  - path: ${file}
    replicas:
      - type: file
        path: ${replica}
`);
  const replication = spawn(bin, ['replicate', '-config', config], { stdio: 'ignore' });
  const exit = once(replication, 'exit');
  try {
    for (let i = 0; i < 60 && !existsSync(output); i++) {
      await sleep(250);
      spawnSync(bin, ['restore', '-if-replica-exists', '-o', output, 'file://' + replica]);
    }
    assert.ok(existsSync(output), 'local Litestream replica restores to disposable path');
  } finally {
    replication.kill('SIGTERM');
    await exit;
  }
  const restored = new Database(output);
  try {
    configure(restored);
    verifyC02Schema(restored);
    assert.equal(restored.pragma('integrity_check', { simple: true }), 'ok');
    for (const table of ['c02_orders','c02_lines','c02_reservations','c02_commands','c02_stock_counts','c02_fulfilments','c02_remedy_cases','stock_moves','audit_logs']) {
      const sql = 'SELECT * FROM ' + table + ' ORDER BY rowid';
      assert.deepEqual(restored.prepare(sql).all(), db.prepare(sql).all(), table);
    }
    const replay = executeC02Command(restored, { organisationId: org, actorId: actor, kind: 'fulfil_product', key: deliveryKey, payload: delivery }, {
      authorize: ({role}) => role === 'owner',
      apply: () => { throw new Error('restore must replay instead of fulfilling again'); },
    });
    assert.deepEqual(replay, fulfilled);
    assert.throws(() => validateC02Startup(restored), /C02/);
  } finally { restored.close(); }
});
