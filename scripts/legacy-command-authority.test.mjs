import test from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { randomUUID } from 'node:crypto';
import {
  createLegacyCommandRunner
} from '../src/legacy-command-receipts.js';

test('legacy command checks current authority before execution and replay',()=>{
  const db=new Database(':memory:');

  try {
    db.pragma('foreign_keys = ON');

    db.exec(`
      CREATE TABLE organisations(id TEXT PRIMARY KEY);
      CREATE TABLE effects(id INTEGER PRIMARY KEY);
      CREATE TABLE authority(active INTEGER NOT NULL);
      INSERT INTO organisations VALUES ('tenant-a'),('tenant-b');
      INSERT INTO authority VALUES (1);
    `);

    const run=createLegacyCommandRunner(db);
    const authorize=()=>db.prepare(
      'SELECT active FROM authority'
    ).get().active===1;

    const command={
      org:'tenant-a',
      actor:'actor-a',
      operation:'stock-test',
      key:randomUUID(),
      inputs:{quantity:2},
      authorize
    };

    const apply=()=>{
      db.prepare('INSERT INTO effects DEFAULT VALUES').run();
      return {ok:true,quantity:2};
    };

    const count=()=>db.prepare(
      'SELECT count(*) AS n FROM effects'
    ).get().n;

    assert.equal(run(command,apply).ok,true);
    assert.equal(count(),1);

    assert.equal(run(command,apply).ok,true);
    assert.equal(count(),1);

    db.prepare('UPDATE authority SET active=0').run();

    assert.equal(run(command,apply).status,403);
    assert.equal(count(),1);

    assert.equal(run({
      ...command,key:randomUUID()
    },apply).status,403);

    assert.equal(run({
      ...command,key:undefined
    },apply).status,403);

    assert.equal(count(),1);

    db.prepare('UPDATE authority SET active=1').run();

    assert.equal(run(command,apply).ok,true);
    assert.equal(count(),1);

    assert.equal(run({
      ...command,inputs:{quantity:3}
    },apply).status,409);

    assert.equal(count(),1);

    assert.equal(run({
      ...command,authorize:()=>undefined
    },apply).status,403);

    assert.equal(run({
      ...command,authorize:()=>Promise.resolve(true)
    },apply).status,403);

    assert.equal(count(),1);

    assert.equal(run({
      ...command,org:'tenant-b'
    },apply).ok,true);

    assert.equal(count(),2);

    assert.equal(run({
      ...command,actor:'actor-b'
    },apply).ok,true);

    assert.equal(count(),3);

    const legacy={
      ...command,
      key:randomUUID()
    };

    delete legacy.authorize;

    assert.equal(run(legacy,apply).ok,true);
    assert.equal(run(legacy,apply).ok,true);
    assert.equal(count(),4);

    console.log(
      'PASS: revoked replay refused, new commands refused, unkeyed commands refused, tenant and actor isolation, input conflict, legacy compatibility.'
    );

  } finally {
    db.close();
  }
});
