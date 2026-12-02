import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import Database from 'better-sqlite3';
import { createSyntheticCommunicationsFoundation } from '../../src/c05-communications-foundation.js';

const owner={tenant:'fixture-tenant',entity:'fixture-business',actor:'fixture-owner',role:'owner'};
const writer={...owner,actor:'fixture-writer',role:'author'};
const reviewer={...owner,actor:'fixture-reviewer',role:'approver'};
const scope={contact:'fixture-contact',channel:'email',sender:'fixture-sender',purpose:'marketing',activity:'fixture-activity'};
const draft={id:'fixture-draft',expectedRevision:0,scope,content:'Synthetic fixture: approved body.',
  senderIdentityEvidence:'fixture-sender-evidence',deliveryContext:'fixture-delivery',origin:'ai'};
const explicit={source:'explicit_form',reference:'fixture-consent-proof'};

function setup(t,authorize=x=>x){
  const ledger=createSyntheticCommunicationsFoundation(authorize);
  t.after(ledger.close);
  const send=(who,key,action,input)=>ledger.execute(who,'fixture-'+key,{action,input});
  const grant=(who=owner,target=scope,expectedRevision=0,key='grant')=>send(who,key,'consent',{
    scope:target,expectedRevision,status:'granted',proof:explicit,expiresAt:null,
  });
  const start=()=>send(writer,'draft','draft',draft);
  const approve=(changes={},key='approve')=>send(reviewer,key,'approval',{
    id:draft.id,expectedDraftRevision:1,expectedConsentRevision:1,...changes,
  });
  return {ledger,send,grant,start,approve};
}

test('C05-01/02 explicit source required and inferred or missing consent is unresolved',t=>{
  const {ledger,send,start,approve}=setup(t);
  start();
  assert.equal(ledger.readiness(owner,draft.id).reason,'consent_unknown');
  const input={scope,expectedRevision:0,status:'granted',proof:{source:'inferred',reference:'fixture-inferred'},expiresAt:null};
  assert.throws(()=>send(owner,'inferred-grant','consent',input));
  send(owner,'inferred','consent',{...input,status:'unknown'});
  assert.throws(approve,/consent_unknown/);
  assert.throws(()=>send(owner,'expired','consent',{...input,expectedRevision:1,proof:explicit,
    expiresAt:'2000-01-01T00:00:00.000Z'}),/expired/);
  assert.equal(ledger.history(owner,'consent',scope).length,1);
});

test('C05-03/04/05/09 consent does not cross channel, purpose, sender, recipient or activity',t=>{
  const {ledger,grant,send}=setup(t);
  grant();
  for(const [n,change] of [
    {channel:'sms'},{purpose:'service'},{sender:'fixture-other-sender'},
    {contact:'fixture-other-contact'},{activity:'fixture-other-activity'},
  ].entries()){
    const id='fixture-draft-'+n;
    send(writer,'draft-'+n,'draft',{...draft,id,scope:{...scope,...change}});
    assert.equal(ledger.readiness(owner,id).reason,'consent_unknown');
  }
  assert.throws(()=>send(writer,'identity-missing','draft',{...draft,senderIdentityEvidence:null}));
  assert.throws(()=>send(writer,'mixed','draft',{...draft,scope:{...scope,purpose:'mixed'}}));
  const serviceScope={...scope,purpose:'service'};
  assert.throws(()=>send(reviewer,'service-before-consent','approval',{
    id:'fixture-draft-1',expectedDraftRevision:1,expectedConsentRevision:1,
  }),/consent_unknown/);
  grant(owner,serviceScope,0,'service-grant');
  send(reviewer,'service-approval','approval',{id:'fixture-draft-1',expectedDraftRevision:1,expectedConsentRevision:1});
  assert.equal(ledger.readiness(owner,'fixture-draft-1').status,'fixture_controls_satisfied');
  assert.equal(ledger.readiness(owner,'fixture-draft-1').sendAuthorised,false);
});

test('C05-06/19 withdrawal after approval blocks readiness and callback cannot restore it',t=>{
  const {ledger,send,grant,start,approve}=setup(t);
  grant();start();approve();
  assert.equal(ledger.readiness(owner,draft.id).status,'fixture_controls_satisfied');
  send(owner,'withdraw','consent',{scope,expectedRevision:1,status:'withdrawn',
    proof:{source:'contact_withdrawal',reference:'fixture-withdrawal'},expiresAt:null});
  assert.equal(ledger.readiness(owner,draft.id).reason,'consent_withdrawn');
  assert.throws(()=>grant({...owner,role:'provider_callback'},scope,2,'callback'),/authority/);
  assert.throws(()=>send(owner,'signed-callback','consent',{scope,expectedRevision:2,status:'granted',
    proof:{source:'provider_callback',reference:'fixture-callback'},expiresAt:null}));
  const revisions=ledger.history(owner,'consent',scope);
  assert.deepEqual(revisions.map(x=>x.evidence.status),['granted','withdrawn']);
});

test('C05-07 suppression wins against overlapping consent commands and cannot be implicitly cleared',async t=>{
  for(const suppressionFirst of [false,true]){
    const {ledger,send,grant,start,approve}=setup(t);
    grant();start();approve();
    const commands=[
      ()=>grant(owner,scope,1,'renew'),
      ()=>send(owner,'suppress','suppression',{contact:scope.contact,channel:scope.channel,expectedRevision:0,
        reason:'unsubscribe',reference:'fixture-opt-out'}),
    ];
    if(suppressionFirst)commands.reverse();
    const outcomes=await Promise.all(commands.map(run=>Promise.resolve().then(run)));
    assert.equal(outcomes.length,2);
    assert.equal(ledger.readiness(owner,draft.id).reason,'suppressed');
    assert.throws(()=>grant(owner,scope,1,'stale-consent'),/stale/);
    const contender=key=>Promise.resolve().then(()=>send(owner,key,'suppression',{
      contact:scope.contact,channel:null,expectedRevision:0,reason:'stop_reply',reference:'fixture-stop',
    }));
    const competing=await Promise.allSettled([contender('broad'),contender('broad-conflict')]);
    assert.equal(competing.filter(x=>x.status==='fulfilled').length,1);
    assert.match(competing.find(x=>x.status==='rejected').reason.message,/stale/);
    assert.equal(ledger.history(owner,'suppression',[scope.contact,null]).length,1);
    const textScope={...scope,channel:'sms'};
    grant(owner,textScope,0,'grant-sms');
    send(writer,'sms-draft','draft',{...draft,id:'fixture-sms-draft',scope:textScope});
    assert.equal(ledger.readiness(owner,'fixture-sms-draft').reason,'suppressed');
  }
});

test('C05-15/16 exact-content approval binds context and renewal does not resurrect approval',t=>{
  const {ledger,send,grant,start,approve}=setup(t);
  grant();start();
  assert.equal(ledger.readiness(owner,draft.id).reason,'approval_required');
  approve();
  assert.equal(ledger.readiness(owner,draft.id).sendAuthorised,false);
  assert.deepEqual(Object.keys(ledger).sort(),['close','execute','history','readiness']);
  let edited=draft;
  for(const [index,change] of [{content:'Synthetic fixture: changed body.'},{deliveryContext:'fixture-later'},
    {senderIdentityEvidence:'fixture-renewed-sender-proof'},{scope:{...scope,contact:'fixture-other-contact'}}].entries()){
    edited={...edited,...change,expectedRevision:index+1};
    if(change.scope)grant(owner,change.scope,0,'grant-other');
    send(writer,'edit-'+index,'draft',edited);
    assert.equal(ledger.readiness(owner,draft.id).reason,'approval_required');
    assert.throws(()=>approve({},'stale-'+index),/stale draft/);
    approve({expectedDraftRevision:index+2},'new-approval-'+index);
  }
  grant(owner,edited.scope,1,'renew-other');
  assert.equal(ledger.readiness(owner,draft.id).reason,'approval_required');
  assert.throws(()=>approve({expectedDraftRevision:5},'stale-consent'),/stale consent/);
  assert.equal(ledger.history(owner,'approval',draft.id).length,5);
});

test('C05-17/18 stale authority, tenant and legal-entity boundaries apply before reads and replay',t=>{
  let current=true;
  const {ledger,grant,start,send}=setup(t,x=>current?x:null);
  const first=grant();
  assert.deepEqual(grant(),first);
  assert.throws(()=>grant({...owner,actor:'fixture-other'}),/conflict/);
  assert.throws(()=>grant(owner,{...scope,purpose:'service'}),/conflict/);
  start();
  for(const other of [{...owner,tenant:'fixture-other-tenant'},{...owner,entity:'fixture-other-entity'}]){
    assert.equal(ledger.readiness(other,draft.id),null);
    assert.deepEqual(ledger.history(other,'consent',scope),[]);
    assert.throws(()=>send({...other,role:'approver'},'approve','approval',{
      id:draft.id,expectedDraftRevision:1,expectedConsentRevision:1,
    }),/stale draft/);
  }
  const otherEntity={...owner,entity:'fixture-other-entity'};
  send(otherEntity,'suppress','suppression',{contact:scope.contact,channel:null,expectedRevision:0,
    reason:'owner_suppression',reference:'fixture-other-record'});
  assert.equal(ledger.readiness(owner,draft.id).reason,'approval_required');
  assert.deepEqual(ledger.history(owner,'suppression',[scope.contact,null]),[]);
  assert.throws(()=>grant(writer,scope,0,'unauthorised'),/authority/);
  current=false;
  assert.throws(grant,/authority/);
  assert.throws(()=>ledger.readiness(owner,draft.id),/authority/);
});

test('SQL rejects revision gaps and UPDATE, DELETE, REPLACE and UPSERT of audit evidence',t=>{
  const db=new Database(':memory:');
  t.after(()=>db.close());
  db.pragma('recursive_triggers=ON');
  db.exec(readFileSync(new URL('../../src/c05-communications-foundation.sql',import.meta.url),'utf8'));
  const row=['tenant','entity','consent','scope',1,'key','a'.repeat(64),'actor','now','{}'];
  const statement='INTO c05_fixture_events VALUES (?,?,?,?,?,?,?,?,?,?)';
  db.prepare('INSERT '+statement).run(...row);
  const unchanged=db.prepare('SELECT * FROM c05_fixture_events').all();
  const revisionGap=[...row]; revisionGap[4]=3;
  assert.throws(()=>db.prepare('INSERT '+statement).run(...revisionGap),/invalid communications revision/);
  assert.throws(()=>db.exec("UPDATE c05_fixture_events SET event_json='{}'"),/immutable/);
  assert.throws(()=>db.exec('DELETE FROM c05_fixture_events'),/immutable/);
  const replacing=[...row]; replacing[4]=2;
  assert.throws(()=>db.prepare('INSERT OR REPLACE '+statement).run(...replacing),/immutable/);
  assert.throws(()=>db.prepare('INSERT '+statement+' ON CONFLICT DO UPDATE SET actor=excluded.actor').run(...replacing),/immutable/);
  assert.deepEqual(db.prepare('SELECT * FROM c05_fixture_events').all(),unchanged);
});

test('C05-20 tracked production paths have no reference to the fixture or its schema',()=>{
  const root=new URL('../../',import.meta.url);
  const tracked=execFileSync('git',['ls-files','-z'],{cwd:fileURLToPath(root),encoding:'utf8'}).split('\0');
  const deployed=/^(?:src\/|saas\/|scripts\/|\.github\/|render(?:\.staging)?\.ya?ml$|Dockerfile[^/]*$|docker-compose[^/]*$|Procfile$|package\.json$)/;
  for(const path of tracked){
    if(!deployed.test(path)||!(/\.(?:m?[jt]s|cjs|html|ya?ml|sql|json|sh)$|(?:Dockerfile[^/]*|Procfile)$/.test(path))||
       /^src\/c05-communications-foundation\.(?:js|sql)$/.test(path))continue;
    assert.doesNotMatch(readFileSync(new URL(path,root),'utf8'),
      /c05-communications-foundation|createSyntheticCommunicationsFoundation|c05_fixture_events/,path);
  }
});
