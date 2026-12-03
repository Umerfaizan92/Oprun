import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, randomUUID, sign } from 'node:crypto';
import { Worker } from 'node:worker_threads';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { createSyntheticRecovery } from './fixtures/be04-recovery.mjs';

function fixture(t, provider='stripe', {historical=false}={}) {
  const db=new Database(':memory:');
  t.after(()=>db.close());
  const {publicKey,privateKey}=generateKeyPairSync('ed25519');
  let now=1000000, active=true;
  const directory={
    investigator:{id:'fixture-investigator',human:true,roles:['investigate','approve']},
    approver:{id:'fixture-approver',human:true,roles:['approve']},
    robot:{id:'fixture-robot',human:false,roles:['approve']}
  };
  const args={
    authority:session=>directory[session],
    trust:key=>key==='fixture-signing-key' && {publicKey,provider,account:'fixture-account',credential:'fixture-version',active},
    clock:()=>now
  };
  const recovery=createSyntheticRecovery(db,args);
  db.prepare("INSERT INTO fixture_accounts VALUES (?,'fixture-account','fixture-version',1)").run(provider);
  db.exec("INSERT INTO fixture_invoices VALUES ('fixture-invoice','fixture-tenant',2500,'AUD','sent',NULL)");
  db.prepare('INSERT INTO fixture_cases VALUES (?,?,?,?,?,?,?,?,?,?,0,0)')
    .run('fixture-case',provider,historical?null:'fixture-account',historical?null:'fixture-version',
      'fixture-tenant','fixture-invoice','fixture-checkout',now-1,historical?'historical':'hold',historical?'historical':'held');
  const packet=(overrides={})=>JSON.stringify({
    event:'fixture-event',caseId:'fixture-case',provider,account:'fixture-account',credential:'fixture-version',
    tenant:'fixture-tenant',invoice:'fixture-invoice',checkout:'fixture-checkout',payment:null,
    amount:2500,currency:'AUD',outcome:'non_execution',provenance:'fixture-provider-ledger',observedAt:now,...overrides
  });
  const admit=(payload=packet(),signature=sign(null,Buffer.from(payload),privateKey))=>recovery.admit(payload,signature,'fixture-signing-key');
  const command=(action,revision)=>({action,revision,key:randomUUID(),rationale:'Compare signed provider ledger with invoice'});
  const decide=(actor,cmd)=>recovery.decide('fixture-case',actor,cmd);
  return {db,args,admit,packet,command,decide,advance:ms=>{now+=ms;},revoke:()=>{active=false;},
    state:()=>db.prepare('SELECT state,revision,conflict FROM fixture_cases').get(),
    money:()=>db.prepare('SELECT * FROM fixture_invoices').all()};
}

for (const provider of ['stripe','square']) {
  test(`${provider} authenticated non-execution releases only with two distinct authorised humans`, t=>{
    const f=fixture(t,provider), before=f.money();
    assert.equal(f.decide('investigator',f.command('investigate',0)).status,409);
    assert.equal(f.admit(f.packet(),Buffer.alloc(64)),false);
    for (const overrides of [{tenant:'fixture-foreign'},{invoice:'fixture-other'},{account:'fixture-wrong'},
      {credential:'fixture-replaced'},{checkout:'fixture-other'},{amount:2501},{currency:'USD'},{observedAt:0}]) {
      assert.equal(f.admit(f.packet(overrides)),false);
    }
    assert.equal(f.admit(),true);
    assert.equal(f.admit(),true);
    assert.equal(f.decide('investigator',f.command('investigate',0)).status,200);
    assert.equal(f.decide('investigator',f.command('approve',1)).status,409);
    assert.equal(f.decide('robot',f.command('approve',1)).status,403);
    assert.equal(f.decide('foreign',f.command('approve',1)).status,403);
    const approval=f.command('approve',1);
    const accepted=f.decide('approver',approval);
    assert.deepEqual(accepted,{status:200,state:'released',revision:2});
    const reopened=new Database(f.db.serialize());
    try {
      const recovery=createSyntheticRecovery(reopened,f.args);
      assert.deepEqual(recovery.decide('fixture-case','approver',approval),accepted);
    } finally { reopened.close(); }
    assert.equal(f.decide('approver',{...approval,rationale:'Different reason'}).status,409);
    assert.equal(f.decide('approver',f.command('approve',1)).status,409);
    assert.deepEqual(f.money(),before);
    assert.throws(()=>f.db.exec('DELETE FROM fixture_evidence'),/immutable/);
    assert.throws(()=>f.db.exec("UPDATE fixture_decisions SET rationale='altered'"),/immutable/);
    assert.throws(()=>f.db.exec('INSERT OR REPLACE INTO fixture_decisions SELECT * FROM fixture_decisions'),/immutable/);
  });
}

test('execution on a historical checkout goes to reconciliation without changing the invoice', t=>{
  const f=fixture(t,'square',{historical:true}), before=f.money();
  assert.equal(f.decide('investigator',f.command('investigate',0)).status,409);
  assert.equal(f.admit(f.packet({outcome:'execution',payment:'fixture-payment'})),true);
  assert.equal(f.decide('investigator',f.command('investigate',0)).status,200);
  assert.equal(f.decide('approver',f.command('approve',1)).state,'reconciliation');
  assert.deepEqual(f.money(),before);
});

test('unresolved, stale, revoked, rotated, changed invoice and conflicting evidence all stay held', t=>{
  for(const mode of ['unresolved','stale','revoked','rotation','invoice','conflict']){
    const f=fixture(t);
    assert.equal(f.admit(f.packet(mode==='unresolved'?{outcome:'unresolved'}:{})),true);
    assert.equal(f.decide('investigator',f.command('investigate',0)).status,mode==='unresolved'?409:200);
    if(mode==='stale') f.advance(16*60000);
    if(mode==='revoked') f.revoke();
    if(mode==='rotation') f.db.exec("UPDATE fixture_accounts SET credential='fixture-new-version'");
    if(mode==='invoice') f.db.exec("UPDATE fixture_invoices SET status='paid',payment_ref='fixture-existing-payment'");
    if(mode==='conflict') assert.equal(f.admit(f.packet({event:'fixture-second',outcome:'execution',payment:'fixture-payment'})),false);
    assert.equal(f.decide('approver',f.command('approve',1)).status,409,mode);
    assert.equal(f.state().state,'held');
  }
});

test('failed approval persistence rolls back release and preserves a retryable revision', t=>{
  const f=fixture(t);
  f.admit();
  f.decide('investigator',f.command('investigate',0));
  const approve=f.command('approve',1);
  f.db.exec("CREATE TEMP TRIGGER error_fixture BEFORE UPDATE ON fixture_cases BEGIN SELECT RAISE(ABORT,'fixture interruption'); END");
  assert.throws(()=>f.decide('approver',approve),/interruption/);
  assert.equal(f.state().revision,1);
  assert.equal(f.db.prepare('SELECT COUNT(*) n FROM fixture_decisions').get().n,1);
  f.db.exec('DROP TRIGGER error_fixture');
  assert.equal(f.decide('approver',approve).state,'released');
});

test('competing database connections can commit only one approval', async t=>{
  const f=fixture(t);
  assert.equal(f.admit(),true);
  assert.equal(f.decide('investigator',f.command('investigate',0)).status,200);
  const dir=mkdtempSync(join(tmpdir(),'be04-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const file=join(dir,'fixture.sqlite');
  writeFileSync(file,f.db.serialize());
  const module=new URL('./fixtures/be04-recovery.mjs',import.meta.url).href;
  const signer=f.args.trust('fixture-signing-key');
  const publicKey=signer.publicKey.export({type:'spki',format:'pem'});
  const run=()=>new Promise((resolve,reject)=>{
    const worker=new Worker(`
      const { parentPort, workerData:d } = require('node:worker_threads');
      const Database = require('node:module').createRequire(d.module)('better-sqlite3');
      import(d.module).then(({createSyntheticRecovery})=>{
        const db=new Database(d.file);
        try {
          const recovery=createSyntheticRecovery(db,{
            authority:()=>({human:true,id:'fixture-approver',roles:['approve']}),
            trust:()=>d.signer,clock:()=>d.now
          });
          parentPort.postMessage(recovery.decide('fixture-case','approver',d.command));
        } finally { db.close(); }
      }).catch(error=>{throw error;});
    `, {eval:true,workerData:{file,module,signer:{...signer,publicKey},now:f.args.clock(),command:f.command('approve',1)}});
    worker.once('message',resolve);
    worker.once('error',reject);
  });
  const results=await Promise.all([run(),run()]);
  assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
  const db=new Database(file,{readonly:true});
  try {
    assert.equal(db.prepare("SELECT COUNT(*) n FROM fixture_decisions WHERE action='approve'").get().n,1);
    assert.equal(db.prepare('SELECT state FROM fixture_cases').get().state,'released');
    assert.deepEqual(db.prepare('SELECT * FROM fixture_invoices').all(),f.money());
  } finally { db.close(); }
});
