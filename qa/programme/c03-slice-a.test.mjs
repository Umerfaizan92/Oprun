import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { execFile, execFileSync } from 'node:child_process';
import { promisify } from 'node:util';
import { join } from 'node:path';
import { readdirSync,readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import { startServer } from '../../scripts/test-server.mjs';
import { seedOwner } from '../../scripts/visual/session.mjs';
import { ACTIONS } from '../../src/automation/catalogue.js';
import { verifyAuditChain } from '../../src/db.js';
import { installC03Schema, validateC03Startup, verifyC03Schema } from '../../src/c03-schema.js';
import { createC03EvidenceService } from '../../src/c03-evidence.js';

const route='/api/saas/c03/evidence';
const none={status:'not_supplied',method:'none'};
const declared={status:'declared',method:'owner_attestation',issuer:'Synthetic Licensing Board',maskedReference:'****A2',
  issuedOn:'2024-02-29',effectiveOn:'2024-03-01',expiresOn:'2028-02-29',conditionCodes:['scope_limited']};
const submitted={...declared,status:'submitted',sourceRef:'subscriber_statement'};
const site=(country='AU',region='WA')=>({code:'Main depot',mode:'premises',state:'reported',country,region});
const activity=(locations=[site()])=>({key:'repairs',label:'Repairs',pack_key:'repair-pack',operating_context:{version:1,declaration:{
  role:'primary',model:'services',payer:'customer',scope:'evidence',locations,
},readiness:'evidence_required',review:'owner_reviewed',authorisation:'unverified'}});
const pragmas=db=>{
  db.pragma('foreign_keys=ON');
  db.pragma('recursive_triggers=ON');
  return db;
};

async function fixture(t) {
  const server=await startServer();
  t.after(()=>server.stop());
  const owner=await seedOwner(server,{email:'owner@cp077.example.test'});
  const outsider=await seedOwner(server,{email:'other@cp077.example.test'});
  const db=pragmas(new Database(server.dbPath));
  t.after(()=>db.close());
  const snapshot=(revision,activities,org=owner.org,actor=owner.uid,restoredFrom=null)=>{
    db.prepare(`INSERT INTO workspace_configuration_revisions
      (organisation_id,revision,schema_version,configuration_json,metadata_json,context_hash,approved_by,approved_at,restored_from)
      VALUES (?,?,1,?,?,'synthetic',?,?,?)`).run(org,revision,JSON.stringify({
      packs:[{key:'repair-pack',label:'Repairs',industry:'custom'}],activities,
    }),JSON.stringify({jurisdiction:{country:'AU',region:'WA',metadata_status:'reference_available',
      subdivision_status:'reference_available',currency:'AUD',country_rules_reviewed_at:null},packs:[]}),
    actor,new Date().toISOString(),restoredFrom);
  };
  snapshot(1,[activity()]);
  snapshot(1,[activity()],outsider.org,outsider.uid);
  const worker=(org,name)=>{
    const id=randomUUID(),at=new Date().toISOString();
    db.prepare("INSERT INTO workers (id,organisation_id,full_name,employment_type,status,created_at,updated_at) VALUES (?,?,?,'contractor','active',?,?)")
      .run(id,org,name,at,at);
    return id;
  };
  const localWorker=worker(owner.org,'Local synthetic worker'), foreignWorker=worker(outsider.org,'Foreign synthetic worker');
  const call=(method,path,body,key=randomUUID(),actor=owner)=>server.call(method,path,{cookie:actor.cookie,body,headers:{'Idempotency-Key':key}});
  const post=(body,key,actor)=>call('POST',route,body,key,actor);
  const create={action:'create',subject:{kind:'worker',workerId:localWorker},category:'licence',configRevision:1,
    activityKey:'repairs',locationCode:'Main depot',metadata:none};
  return {server,owner,outsider,db,snapshot,localWorker,foreignWorker,call,post,create};
}

test('CP077-A11/A13/A14/A16 initial lifecycle, strict privacy, historical C01 scope and owner-only replay on real routes',async t=>{
  const {server,owner,outsider,db,snapshot,foreignWorker,call,post,create}=await fixture(t);
  assert.equal((await post(create)).status,404);
  assert.equal(installC03Schema(db),1);
  assert.equal((await post({...create,subject:{kind:'worker',workerId:foreignWorker}})).status,404);
  const key=randomUUID();
  const first=await post(create,key);
  assert.equal(first.status,201,first.text);
  assert.equal(first.json.jurisdiction_status,'declared');
  assert.equal(first.json.subdivision_code,'WA');
  const id=first.json.evidence_id;
  const revise=(revision,metadata)=>({action:'revise',evidenceId:id,expectedRevision:revision,metadata});
  const second=await post(revise(1,declared));
  assert.equal(second.status,200,second.text);
  const raw=await fetch(server.base+route+'/'+id,{headers:{cookie:owner.cookie}});
  assert.equal(raw.status,200);
  assert.equal(raw.headers.get('cache-control'),'no-store');
  await raw.arrayBuffer();
  assert.equal(second.json.revision,2);
  assert.equal((await post(revise(1,submitted))).status,409);
  for (const invalid of [
    {...declared,status:'verified'}, {...declared,method:'manual_official'}, {...declared,method:'manual_insurer'},
    {...declared,method:'provider'}, {...declared,sourceRef:'https://example.test/signature'},
    {...declared,maskedReference:'123456789'}, {...declared,issuer:'C:/private/path'}, {...declared,issuer:'ID 123456789'},
    {...declared,notes:'private'}, {...declared,conditionCodes:['permit:123456']}, {...declared,issuedOn:'2025-02-29'},
    {...declared,expiresOn:'2023-12-31'}, {...declared,effectiveOn:'2023-12-31'},
  ]) {
    const result=await post(revise(2,invalid));
    assert.equal(result.status,400,result.text);
    assert.equal(result.json.code,'C03_INVALID_METADATA');
    assert.ok(!result.text.includes('123456'));
  }
  assert.equal((await post({...create,organisationId:outsider.org})).status,400);
  assert.equal((await post(revise(2,submitted))).status,200);
  assert.equal((await post(revise(3,declared))).status,409);
  assert.equal((await call('GET',route+'/'+id+'?revision=1')).json.status,'not_supplied');
  assert.equal((await call('GET',route+'/'+id,undefined,undefined,outsider)).status,404);
  assert.equal((await post(revise(3,submitted),undefined,outsider)).status,404);
  assert.equal((await post({...create,category:'insurance'},key)).json.code,'C03_COMMAND_CONFLICT');
  snapshot(2,[]);
  assert.equal((await post({...create,configRevision:2})).status,409);
  snapshot(3,[activity([])]);
  assert.equal((await post({...create,configRevision:3})).status,409);
  snapshot(4,[activity([site('NZ',null)])]);
  const changed=await post({...create,configRevision:4});
  assert.equal(changed.status,201,changed.text);
  assert.notEqual(changed.json.evidence_id,id);
  assert.equal(changed.json.country_code,'NZ');
  snapshot(5,[activity()],owner.org,owner.uid,1);
  const history=await call('GET',route+'/'+id);
  assert.equal(history.json.config_revision,1);
  assert.equal(history.json.subdivision_code,'WA');
  assert.equal((await post(create)).status,409);
  const replay=await post(create,key);
  assert.equal(replay.status,201);
  assert.deepEqual(replay.json,first.json);
  assert.equal((await post(revise(3,{...submitted,maskedReference:'****B7'}))).status,200);
  const unresolved=await post({...create,configRevision:5,subject:{kind:'organisation'},locationCode:null});
  assert.equal(unresolved.status,201,unresolved.text);
  assert.equal(unresolved.json.jurisdiction_status,'unresolved');
  assert.equal(unresolved.json.country_code,null);
  snapshot(6,[activity([{...site(),state:'unknown',country:null,region:null}])]);
  const unknown=await post({...create,configRevision:6});
  assert.equal(unknown.status,201,unknown.text);
  assert.equal(unknown.json.jurisdiction_status,'unresolved');
  snapshot(7,[activity([{...site(),state:'conflicting',country:null,region:null}])]);
  assert.equal((await post({...create,configRevision:7})).status,409);
  db.prepare("UPDATE memberships SET role='admin' WHERE organisation_id=? AND user_id=?").run(owner.org,owner.uid);
  assert.equal((await post(create,key)).status,403);
  db.prepare("UPDATE memberships SET role='owner',status='suspended' WHERE organisation_id=? AND user_id=?").run(owner.org,owner.uid);
  assert.notEqual((await post(create,key)).status,201);
  db.prepare("UPDATE memberships SET status='active' WHERE organisation_id=? AND user_id=?").run(owner.org,owner.uid);
  assert.equal(verifyAuditChain(db,owner.org).ok,true);
  const privacy=await call('POST','/api/saas/privacy/requests',{request_type:'deletion',worker_id:create.subject.workerId,subject_name:'Synthetic worker'});
  assert.equal(privacy.status,201,privacy.text);
  const erasure=await call('POST','/api/saas/privacy/requests/'+privacy.json.id+'/erase',{});
  assert.equal(erasure.status,409,erasure.text);
  assert.match(erasure.text,/retention review/);
  const account=await call('POST','/api/saas/account/deletion/start',{});
  assert.equal(account.status,409,account.text);
  assert.match(account.text,/retention review/);
  const output=await call('GET','/api/saas/data-export');
  assert.equal(output.status,200,output.text);
  for (const text of [id,'Synthetic Licensing Board','c03.evidence_revised']) assert.ok(!output.text.includes(text));
  const csv=await call('GET','/api/saas/data-export?format=csv&table=audit_logs');
  assert.equal(csv.status,200,csv.text);
  assert.ok(!csv.text.includes(id) && !csv.text.includes('c03.evidence_revised'));
  const search=await call('GET','/api/saas/search?q=Synthetic%20Licensing%20Board');
  assert.ok(!search.text.includes(id));
  const live=await call('GET','/api/saas/live-activity');
  assert.ok(!live.text.includes('c03.evidence_revised'));
  const summary=ACTIONS.summarise_events.analyse({db,org:owner.org});
  assert.ok(summary.lines.every(line=>!line.includes('c03')));
});

test('CP077-A15/A16 exact schema, atomic rollback, immutable history and isolated backup replay',async t=>{
  const {db,server,owner,post,create}=await fixture(t);
  for (const stage of ['before-create','created','before-verify']) {
    assert.throws(()=>installC03Schema(db,name=>{if(name===stage) throw Error(stage);}),new RegExp(stage));
    assert.equal(verifyC03Schema(db),undefined);
  }
  assert.equal(installC03Schema(db),1);
  assert.equal(installC03Schema(db),1);
  assert.doesNotThrow(()=>validateC03Startup(db));
  const identity={organisationId:owner.org,actorId:owner.uid,role:'owner'};
  const service=createC03EvidenceService(db);
  const key=randomUUID();
  db.exec("CREATE TEMP TRIGGER failed_receipt BEFORE INSERT ON c03_commands BEGIN SELECT RAISE(ABORT,'synthetic rollback'); END");
  assert.throws(()=>service.execute(identity,key,create,()=>true),/synthetic rollback/);
  db.exec('DROP TRIGGER failed_receipt');
  assert.equal(db.prepare("SELECT count(*) FROM audit_logs WHERE module='c03'").pluck().get(),0);
  assert.equal(db.prepare('SELECT count(*) FROM c03_subjects').pluck().get(),0);
  const made=await post(create,key);
  assert.equal(made.status,201,made.text);
  assert.throws(()=>validateC03Startup(db),/populated data/);
  assert.throws(()=>db.exec('UPDATE c03_evidence SET config_revision=2'),/immutable/);
  assert.throws(()=>db.exec('INSERT OR REPLACE INTO c03_evidence SELECT * FROM c03_evidence'),/immutable/);
  assert.throws(()=>db.exec(`INSERT INTO c03_evidence SELECT * FROM c03_evidence WHERE 1
    ON CONFLICT(organisation_id,evidence_id) DO UPDATE SET category='insurance'`),/immutable/);
  assert.throws(()=>db.exec('DELETE FROM c03_evidence_revisions'),/immutable/);
  assert.throws(()=>db.exec(`INSERT INTO c03_evidence_revisions SELECT organisation_id,evidence_id,2,1,'declared',
    NULL,NULL,NULL,NULL,NULL,'[]','owner_attestation',NULL,actor_id,recorded_at,'metadata_corrected','wrong-audit'
    FROM c03_evidence_revisions WHERE revision=1`),/missing evidence audit association/);
  assert.throws(()=>db.exec('DELETE FROM audit_logs WHERE module=\'c03\''),/retained|FOREIGN KEY/);
  assert.equal(db.pragma('foreign_key_check').length,0);
  const target=join(server.temp,'c03-restore.sqlite');
  await db.backup(target);
  const restored=pragmas(new Database(target));
  try {
    assert.equal(verifyC03Schema(restored),1);
    const replay=createC03EvidenceService(restored).execute(identity,key,create,()=>true);
    assert.equal(replay.status,201);
    assert.equal(replay.body.evidence_id,made.json.evidence_id);
    assert.equal(verifyAuditChain(restored,owner.org).ok,true);
    assert.throws(()=>validateC03Startup(restored),/populated data/);
    restored.exec('DROP TRIGGER c03_commands_no_update');
    assert.throws(()=>installC03Schema(restored),/schema drift/);
  } finally { restored.close(); }
  const startupFile=join(server.temp,'c03-fenced.sqlite');
  await db.backup(startupFile);
  await assert.rejects(()=>startServer({DATABASE_PATH:startupFile}),/C03 populated data requires approved writer cutover/);
});

test('CP077-A16 independent SQLite processes serialize competing adjacent revisions',async t=>{
  const {db,owner,server,post,create}=await fixture(t);
  installC03Schema(db);
  const created=await post(create);
  assert.equal(created.status,201,created.text);
  const run=promisify(execFile);
  const code=`
    import Database from 'better-sqlite3';
    import { createC03EvidenceService } from './src/c03-evidence.js';
    const [file,org,actor,key,payload,at]=process.argv.slice(1);
    const db=new Database(file,{timeout:5000});
    db.pragma('foreign_keys=ON');
    db.pragma('recursive_triggers=ON');
    await new Promise(resolve=>setTimeout(resolve,Math.max(0,Number(at)-Date.now())));
    const result=createC03EvidenceService(db).execute({organisationId:org,actorId:actor,role:'owner'},key,JSON.parse(payload),()=>true);
    console.log(JSON.stringify(result));
    db.close();
  `;
  const at=String(Date.now()+500);
  const launch=async(metadata)=>{
    const key=randomUUID();
    const body={action:'revise',evidenceId:created.json.evidence_id,expectedRevision:1,metadata};
    const {stdout}=await run(process.execPath,['--input-type=module','-e',code,server.dbPath,owner.org,owner.uid,key,JSON.stringify(body),at]);
    return {key,request:body,...JSON.parse(stdout)};
  };
  const results=await Promise.all([launch(declared),launch(submitted)]);
  assert.deepEqual(results.map(item=>item.status).sort(),[200,409]);
  const winner=results.find(item=>item.status===200);
  assert.equal((await post(winner.request,winner.key)).json.revision,2);
  assert.equal(db.prepare("SELECT count(*) FROM audit_logs WHERE module='c03'").pluck().get(),2);
});

test('CP077 adds exactly two named owner routes relative to CP076 and preserves C01/C02 route sources',()=>{
  const root=fileURLToPath(new URL('../../',import.meta.url));
  const baseline='5e991a92ed9e8af582b7d84df8c1f3968489c8ba';
  const git=args=>execFileSync('git',args,{cwd:root,encoding:'utf8'});
  const keys=source=>[...source.matchAll(/app\.(get|post|put|patch|delete)\(\s*([^,]+),/g)]
    .map(match=>match[1]+' '+match[2].trim());
  const before=git(['ls-tree','--name-only',baseline+':src']).trim().split('\n').filter(file=>file.endsWith('.js'))
    .flatMap(file=>keys(git(['show',baseline+':src/'+file])));
  const after=readdirSync(join(root,'src')).filter(file=>file.endsWith('.js'))
    .flatMap(file=>keys(readFileSync(join(root,'src',file),'utf8')));
  assert.deepEqual(after.sort(),[...before,"get '/api/saas/c03/evidence/:id'","post '/api/saas/c03/evidence'"].sort());
  assert.equal(git(['diff',baseline,'--','src/c02-owner-routes.js','src/finance/routes.js','src/workspace-configuration.js',
    'saas/workspace-interview.js','saas/workspace-interview-copy.js']), '');
});
