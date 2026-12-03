import test from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { startServer } from './test-server.mjs';
import { seedOwner } from './visual/session.mjs';

test('ordinary exports include tenant customers and disclose coverage limits', async t => {
  const s = await startServer();
  t.after(() => s.stop());
  const owner = await seedOwner(s);
  const other = await seedOwner(s,{email:'be05-other@example.test'});
  const db = new Database(s.dbPath);
  t.after(()=>db.close());
  const now = new Date().toISOString();
  const insert = db.prepare('INSERT INTO tenant_customers (id,organisation_id,name,created_at,updated_at) VALUES (?,?,?,?,?)');
  insert.run('customer-local',owner.org,'Local fixture customer',now,now);
  insert.run('customer-foreign',other.org,'Foreign fixture customer',now,now);
  const revision = db.prepare(`INSERT INTO workspace_configuration_revisions
    (organisation_id,revision,schema_version,configuration_json,metadata_json,context_hash,approved_by,approved_at)
    VALUES (?,?,1,?,?,'fixture',?,?)`);
  revision.run(owner.org,1,JSON.stringify({packs:[],activities:[]}),JSON.stringify({
    jurisdiction:{country:'AU',region:'WA',metadata_status:'fixture',subdivision_status:'fixture',currency:'AUD',country_rules_reviewed_at:null},
    packs:[]
  }),owner.uid,now);
  revision.run(owner.org,2,'{}','{}',owner.uid,now);
  const url='/api/saas/data-export';
  const read = (suffix='',headers={}) => s.call('GET',url+suffix,{cookie:owner.cookie,headers});
  const all=await read();
  assert.equal(all.status,200,all.text);
  assert.deepEqual(all.json.tables.customers.map(row=>row.id),['customer-local']);
  assert.equal(all.json.manifest.complete,false);
  assert.equal(all.json.manifest.unsupported_workspace_revisions,1);
  assert.ok(all.json.manifest.exclusions.includes('private_workforce_evidence'));
  assert.ok(!all.text.includes('Foreign fixture customer'));
  const csv=await read('?format=csv&table=customers');
  assert.equal(csv.status,200,csv.text);
  assert.match(csv.text,/Local fixture customer/);
  assert.doesNotMatch(csv.text,/Foreign fixture customer/);
  const history=await fetch(s.base+url+'?format=csv&table=workspace_configuration_revisions',{headers:{cookie:owner.cookie,origin:s.base}});
  const historyText=await history.text();
  assert.match(historyText,/^.*export_status.*\r?\n/);
  assert.match(historyText,/unsupported_revision_payload/);
  assert.equal(history.headers.get('x-oprun-export-complete'),'false');
  assert.equal((await read('',{'X-Organisation-Id':other.org})).status,403);
  db.prepare("UPDATE user_sessions SET expires_at='2020-01-01' WHERE user_id=?").run(owner.uid);
  assert.equal((await read()).status,401);
  const logout=await s.call('POST','/api/saas/logout',{cookie:other.cookie});
  assert.equal(logout.status,200,logout.text);
  assert.equal((await s.call('GET',url,{cookie:other.cookie})).status,401);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM tenant_customers').get().n,2);
});

test('synthetic retention planner preserves holds, history and authorisation separation', async () => {
  const {reviewSyntheticDisposition} = await import('./fixtures/be05-retention.mjs');
  const tenant='fixture-tenant';
  const record={tenant,id:'fixture-customer',revision:4,category:'customer',retainUntil:100,legalHold:false};
  const policy={category:'customer',approvedBasis:'fixture approved basis',action:'anonymise'};
  const actor=(role)=>({id:'fixture-'+role,human:true,role,tenant});
  const evidence=(role)=>({tenant,recordId:record.id,revision:4,action:'anonymise',reason:'Synthetic request',actor:actor(role)});
  const input={record,policy,now:101,request:evidence('requester'),approval:evidence('approver'),executor:actor('executor')};
  const before=structuredClone(input);
  assert.deepEqual(reviewSyntheticDisposition(input),{eligible:true,action:'anonymise'});
  for(const change of [
    {now:99}, {policy:null}, {record:{...record,category:'financial'}},
    {record:{...record,category:'audit'}}, {record:{...record,category:'backup'}},
    {record:{...record,legalHold:true}}, {record:{...record,legalHold:undefined}},
    {record:{...record,revision:5}}, {approval:{...input.approval,tenant:'fixture-other'}},
    {executor:{...input.executor,human:false}}, {executor:{...input.executor,id:input.approval.actor.id}}
  ]) assert.equal(reviewSyntheticDisposition({...input,...change}).eligible,false);
  assert.deepEqual(input,before);
});
