import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, statSync, chmodSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import Database from 'better-sqlite3';
import { createDurableRequirementRegistry } from '../../src/c03-requirement-registry-d2.js';

const id='fixture-stream';
const witness={code:'fixture-attested',conflictDeclaredNone:true};
const author={actor:'fixture-author',capability:'registry_author',sessionEpoch:'fixture-session'};
const reviewer={...author,actor:'fixture-reviewer',capability:'registry_reviewer',
  competence:{reference:'fixture-competence',expiresAt:'2099-01-01T00:00:00.000Z',active:true}};
const withdrawer={...reviewer,actor:'fixture-withdrawer'};
const custodian={...author,capability:'registry_custodian'};
const spec={
  jurisdiction:{country:'AU',subdivision:null,localAuthorityCode:null,regulatorCode:null,
    instrumentScopeCode:null,geographicScope:'national'},
  activity:'fixture_activity',operation:'fixture_operation',businessStructure:null,locationClass:null,workerRole:null,
  subject:'organisation',requirementCategory:'fixture_requirement',evidenceCategory:'licence',
  origin:'platform_policy',applicability:'specified',conditions:[],temporalMode:'calendar_date_range',
  effectiveOn:'2026-01-01',expiresOn:null,transitionalRuleCode:null,verificationMethod:'none',
  authorityLimit:'synthetic_only',retentionPolicy:'p1_pending',privacy:'no_subscriber_data',
  replacesWithdrawnRevision:null,source:{kind:'synthetic',reference:'https://registry.example.test/source',
    provision:'fixture:source',publishedOn:null,retrievedOn:'2026-01-01',snapshot:'Synthetic fixture: original.',
    custodyReceiptId:null},
};
const options={authorize:context=>context,verifyRestoreFloor:()=>true};

function ledger(t,overrides={}) {
  const api=createDurableRequirementRegistry({...options,...overrides});
  t.after(()=>{api.close();rmSync(api.ticket.directory,{recursive:true,force:true});});
  return api;
}
const filename=api=>join(api.ticket.directory,'ledger.sqlite');
function runSql(t,api) {
  const db=new Database(filename(api));
  db.pragma('foreign_keys=ON');
  db.pragma('recursive_triggers=ON');
  // Isolate deterministic SQL lifecycle guards from the service's canonical validator.
  db.function('registry_valid_spec',{varargs:true},()=>1);
  t.after(()=>db.close());
  const values=`(@stream,@revision,@predecessor,@event,@actor,@capability,@session_epoch,@recorded_at,
    @target,@supersedes,@replaces_withdrawn,@paired_withdrawal,@specification,@source_sha,@reason,
    @attestation,@competence,@competence_expires,@conflict_declared_none)`;
  const append=db.prepare('INSERT INTO registry_events VALUES '+values);
  const head=()=>db.prepare('SELECT * FROM registry_events ORDER BY revision DESC LIMIT 1').get();
  return {db,head,values,append:row=>append.run(row)};
}

test('ND2-01/02/03/04/05 exact roles, author lineage and independent competent attestations',t=>{
  const api=ledger(t);
  for (const invalid of [{...author,capability:'owner'},{...author,capability:'admin'},reviewer,custodian]) {
    assert.throws(()=>api.draft(invalid,id,0,spec),/authority/);
  }
  for (const field of ['tenantId','workerId','evidenceId']) {
    assert.throws(()=>api.draft(author,id,0,{...spec,[field]:'fixture-private'}));
  }
  const contributor={...author,actor:'fixture-contributor'};
  api.draft(author,id,0,spec);
  api.draft(contributor,id,1,spec);
  api.draft(author,id,2,spec);
  for (const invalid of [author,custodian]) {
    assert.throws(()=>api.publish(invalid,id,3,witness),/authority/);
    assert.throws(()=>api.withdraw(invalid,id,3,witness),/authority/);
  }
  for (const prior of [author,contributor]) {
    assert.throws(()=>api.publish({...reviewer,actor:prior.actor},id,3,witness),/independent/);
  }
  for (const competence of [undefined,{...reviewer.competence,active:false},
    {...reviewer.competence,expiresAt:'2000-01-01T00:00:00.000Z'}]) {
    assert.throws(()=>api.publish({...reviewer,competence},id,3,witness));
  }
  assert.throws(()=>api.publish(reviewer,id,3,{...witness,conflictDeclaredNone:false}));
  assert.equal(api.history(author,id).length,3);
  const published=api.publish(reviewer,id,3,witness);
  assert.equal(published.competence,reviewer.competence.reference);
  assert.equal(published.conflict_declared_none,1);
  assert.throws(()=>api.withdraw(reviewer,id,4,witness),/independent/);
  assert.throws(()=>api.withdraw(withdrawer,id,4,{}));
  assert.equal(api.history(custodian,id).length,4);
});

test('ND2-06/10 missing temporal and applicability values, unresolved drafts and unconditional official-source refusal',t=>{
  const api=ledger(t);
  for (const changes of [{applicability:null},{applicability:undefined},{temporalMode:null},
    {temporalMode:'unsupported'},{effectiveOn:'2026-02-30'},{effectiveOn:null},
    {source:{...spec.source,kind:'official',custodyReceiptId:'fixture-verified'}},
    {source:{...spec.source,reference:'https://regulator.example.org/rule'}}]) {
    assert.throws(()=>api.draft(author,id,0,{...spec,...changes}));
  }
  api.draft(author,id,0,{...spec,applicability:'unresolved',temporalMode:'unresolved_temporal',effectiveOn:null});
  assert.throws(()=>api.publish(reviewer,id,1,witness),/unresolved/);
  assert.equal(api.history(author,id).length,1);
});

test('ND2-08/09 supersession, queued abandonment, exact withdrawal and explicit independent republication',t=>{
  const api=ledger(t);
  api.draft(author,id,0,spec);
  assert.throws(()=>api.withdraw(withdrawer,id,1,witness),/conflict/);
  assert.equal(api.publish(reviewer,id,1,witness).supersedes,null);
  api.draft(author,id,2,spec);
  assert.equal(api.publish(reviewer,id,3,witness).supersedes,2);
  api.draft(author,id,4,spec);
  assert.throws(()=>api.withdraw(withdrawer,id,2,witness),/conflict/);
  assert.equal(api.currentProjection(author,id).pendingDraftRevision,5);
  assert.equal(api.withdraw(withdrawer,id,4,witness).revision,7);
  const result=api.currentProjection(author,id);
  assert.equal(result.activePublishedRevision,null);
  assert.equal(result.pendingDraftRevision,null);
  assert.equal(result.withdrawnRevision,7);
  assert.equal(api.history(author,id)[5].reason,'abandoned_by_withdrawal');
  assert.throws(()=>api.publish(reviewer,id,7,witness),/draft required/);
  assert.throws(()=>api.withdraw(withdrawer,id,4,witness),/conflict/);
  for (const replacesWithdrawnRevision of [null,2,4,6]) {
    assert.throws(()=>api.draft(author,id,7,{...spec,replacesWithdrawnRevision}),/reference/);
  }
  api.draft(author,id,7,{...spec,replacesWithdrawnRevision:7});
  assert.equal(api.currentProjection(author,id).activePublishedRevision,null);
  assert.equal(api.publish(reviewer,id,8,witness).supersedes,null);
  assert.equal(api.currentProjection(author,id).activePublishedRevision,9);
});

test('author or independent reviewer abandon under separate authority',t=>{
  const api=ledger(t);
  api.draft(author,id,0,spec);
  assert.throws(()=>api.abandonDraft({...author,actor:'fixture-stranger'},id,1,{reason:'author_cancelled'}));
  assert.throws(()=>api.abandonDraft(reviewer,id,1,{reason:'review_declined'}));
  api.abandonDraft(author,id,1,{reason:'author_cancelled'});
  api.draft(author,id,2,spec);
  api.abandonDraft(reviewer,id,3,{reason:'review_declined',attestation:witness});
  assert.deepEqual(api.history(author,id).map(x=>x.event),['draft','abandoned','draft','abandoned']);
});

test('ND2-07 direct SQL history immutability and publication NULL/conflict/target guards',t=>{
  const api=ledger(t);
  api.draft(author,id,0,spec);
  const {db,head,values,append}=runSql(t,api);
  const row=head();
  assert.throws(()=>db.exec("UPDATE registry_events SET event='abandoned'"),/immutable/);
  assert.throws(()=>db.exec('DELETE FROM registry_events'),/immutable/);
  assert.throws(()=>db.prepare('INSERT OR REPLACE INTO registry_events VALUES '+values).run(row));
  assert.throws(()=>db.prepare('INSERT INTO registry_events VALUES '+values+' ON CONFLICT DO UPDATE SET actor=excluded.actor').run(row));
  const publication={...row,revision:2,predecessor:1,target:1,event:'published',actor:reviewer.actor,
    capability:'registry_reviewer',attestation:witness.code,competence:reviewer.competence.reference,
    competence_expires:reviewer.competence.expiresAt,conflict_declared_none:1};
  for (const change of [{actor:author.actor},{target:null},{attestation:null},{source_sha:'a'.repeat(64)},{supersedes:1}]) {
    assert.throws(()=>append({...publication,...change}));
  }
  for (const malformed of [{applicability:null},{applicability:undefined},{temporalMode:null},
    {temporalMode:'unrecognised'},{source:{...spec.source,kind:'official'}}]) {
    assert.throws(()=>append({...row,stream:'fixture-malformed',specification:JSON.stringify({...spec,...malformed})}));
  }
  assert.deepEqual(head(),row);
  append(publication);
  const withdrawal={...publication,revision:3,predecessor:2,target:2,event:'withdrawn'};
  assert.throws(()=>append(withdrawal),/invalid registry/);
  append({...withdrawal,actor:withdrawer.actor});
});

test('GEM-F07/F10 invalid second append rolls back paired abandonment and deferred FK rejects an orphan',t=>{
  const api=ledger(t);
  api.draft(author,id,0,spec);
  api.publish(reviewer,id,1,witness);
  api.draft(author,id,2,spec);
  const {db,head,append}=runSql(t,api);
  const before=head();
  const abandoned={...before,revision:4,predecessor:3,event:'abandoned',target:3,paired_withdrawal:5,
    actor:withdrawer.actor,capability:'registry_reviewer',reason:'abandoned_by_withdrawal',
    attestation:witness.code,competence:reviewer.competence.reference,
    competence_expires:reviewer.competence.expiresAt,conflict_declared_none:1};
  assert.throws(()=>db.transaction(()=>append(abandoned)).immediate(),/FOREIGN KEY/);
  assert.throws(()=>db.transaction(()=>{
    append(abandoned);
    append({...abandoned,revision:5,predecessor:4,event:'withdrawn',target:1,reason:null,paired_withdrawal:null});
  }).immediate(),/invalid registry/);
  assert.deepEqual(head(),before);
  assert.equal(api.currentProjection(author,id).activePublishedRevision,2);
  api.withdraw(withdrawer,id,2,witness);
  assert.equal(api.history(author,id).length,5);
});

test('ND2-11/12 durable reopening, fail-closed recovery and refusal of external databases',t=>{
  const api=ledger(t);
  api.draft(author,id,0,spec);
  api.publish(reviewer,id,1,witness);
  const ticket=api.ticket;
  assert.throws(()=>createDurableRequirementRegistry({authorize:options.authorize,ticket}));
  assert.throws(()=>createDurableRequirementRegistry({...options,path:'/tmp/application.sqlite'}));
  const other=mkdtempSync('/tmp/oprun-registry-d2-');
  t.after(()=>rmSync(other,{recursive:true,force:true}));
  const path=join(other,'ledger.sqlite');
  const foreign=new Database(path);
  foreign.exec('CREATE TABLE application_data(id)');
  assert.throws(()=>createDurableRequirementRegistry({...options,db:foreign}));
  assert.deepEqual(foreign.prepare('SELECT name FROM sqlite_schema').pluck().all(),['application_data']);
  chmodSync(path,0o600);
  const foreignStat=statSync(path);
  foreign.close();
  assert.throws(()=>createDurableRequirementRegistry({...options,ticket:{
    ...ticket,directory:other,device:foreignStat.dev,inode:foreignStat.ino,
  }}),/identity or schema mismatch|ownership mismatch/);
  api.close();
  let current=false;
  const reopened=createDurableRequirementRegistry({...options,ticket,verifyRestoreFloor:floor=>{
    assert.equal(floor.id,ticket.id);
    assert.equal(floor.head,2);
    assert.match(floor.fingerprint,/^[a-f0-9]{64}$/);
    return current;
  }});
  t.after(reopened.close);
  for (const operation of [()=>reopened.currentProjection(author,id),()=>reopened.draft(author,id,2,spec),
    ()=>reopened.publish(reviewer,id,2,witness),()=>reopened.withdraw(withdrawer,id,2,witness)]) {
    assert.throws(operation,/restore fenced/);
  }
  current=true;
  assert.equal(reopened.currentProjection(author,id).activePublishedRevision,2);
  assert.equal(reopened.history(author,id).length,2);
});

test('GEM-F10 independent process writers contend on the same expected revision',async t=>{
  const api=ledger(t);
  api.draft(author,id,0,spec);
  const url=new URL('../../src/c03-requirement-registry-d2.js',import.meta.url).href;
  const worker=`
    import {createDurableRequirementRegistry} from ${JSON.stringify(url)};
    const [ticket, actor, input]=JSON.parse(process.argv[1]);
    const registry=createDurableRequirementRegistry({ticket,authorize:()=>actor,verifyRestoreFloor:()=>true});
    try {registry.draft(null,'fixture-stream',1,input); console.log('committed');}
    catch(error) {if(!/revision conflict/.test(error.message)) throw error; console.log('stale');}
    finally {registry.close();}
  `;
  const run=()=>new Promise((resolve,reject)=>{
    const child=spawn(process.execPath,['--input-type=module','-e',worker,JSON.stringify([api.ticket,author,spec])]);
    let output='',errors='';
    child.stdout.on('data',buf=>output+=buf);
    child.stderr.on('data',buf=>errors+=buf);
    child.on('error',reject);
    child.on('close',code=>code===0?resolve(output.trim()):reject(new Error(errors)));
  });
  assert.deepEqual((await Promise.all([run(),run()])).sort(),['committed','stale']);
  assert.equal(api.history(author,id).length,2);
});

test('interrupted writer cannot leave a paired abandonment without withdrawal',async t=>{
  const api=ledger(t);
  api.draft(author,id,0,spec);
  api.publish(reviewer,id,1,witness);
  api.draft(author,id,2,spec);
  const worker=`
    import Database from 'better-sqlite3';
    const db=new Database(process.argv[1]);
    db.pragma('foreign_keys=ON');
    db.pragma('recursive_triggers=ON');
    db.function('registry_valid_spec',{varargs:true},()=>1);
    db.exec('BEGIN IMMEDIATE');
    db.exec(`+"\`"+`
      INSERT INTO registry_events
      SELECT stream,4,3,'abandoned','fixture-withdrawer','registry_reviewer',session_epoch,recorded_at,
        3,NULL,replaces_withdrawn,5,specification,source_sha,'abandoned_by_withdrawal',
        'fixture-attested','fixture-competence','2099-01-01T00:00:00.000Z',1
      FROM registry_events WHERE revision=3
    `+"\`"+`);
    process.send('staged');
    setInterval(()=>{},1000);
  `;
  const child=spawn(process.execPath,['--input-type=module','-e',worker,filename(api)],
    {stdio:['ignore','ignore','pipe','ipc']});
  t.after(()=>child.kill('SIGKILL'));
  let errors='';
  child.stderr.on('data',buf=>errors+=buf);
  const ended=new Promise(resolve=>child.on('close',resolve));
  try {
    const signal=await Promise.race([
      new Promise((resolve,reject)=>{child.once('message',resolve);child.once('error',reject);}),
      ended.then(code=>{throw new Error(`child exited ${code}: ${errors}`);}),
    ]);
    assert.equal(signal,'staged');
    child.kill('SIGKILL');
    await ended;
    assert.equal(api.history(author,id).length,3);
    assert.equal(api.currentProjection(author,id).pendingDraftRevision,3);
    const reopened=createDurableRequirementRegistry({...options,ticket:api.ticket});
    t.after(reopened.close);
    assert.equal(reopened.currentProjection(author,id).activePublishedRevision,2);
  } finally {child.kill('SIGKILL');}
});
