import test from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import {startServer} from '../../scripts/test-server.mjs';
import {seedOwner} from '../../scripts/visual/session.mjs';
import {resolveC02Attribution} from '../../src/c02-attribution.js';

const base='/api/saas/workspace-configuration';
const cases=[
  ['mobile-service', [['services','Mobile maintenance','mobile']]],
  ['cleaning-service', [['services','Cleaning and maintenance','premises']]],
  ['appointments', [['services','Appointment services','premises']]],
  ['retail', [['products','Retail goods','premises']]],
  ['distribution', [['products','Wholesale distribution','premises']]],
  ['online-goods', [['products','Online goods','online']]],
  ['installation', [['products','Parts','premises'],['services','Installation','mobile']]],
  ['repair', [['products','Replacement parts','premises'],['services','Repair labour','premises']]],
  ['mixed', [['services','Appointments','premises'],['services','Maintenance','mobile'],['products','Retail goods','online']]]
];

test('IND-01 owner-approved activity/location matrix across nine business profiles',async t=>{
  const server=await startServer();
  t.after(()=>server.stop());
  const db=new Database(server.dbPath);
  t.after(()=>db.close());
  let foreign;
  for (const [label, profiles] of cases) await t.test(label,async ()=>{
    const owner=await seedOwner(server,{email:label+'@ind01.example.test'});
    db.prepare("UPDATE organisations SET country='AU',address_state='WA' WHERE id=?").run(owner.org);
    const request=(method,path,body,headers)=>server.call(method,path,{cookie:owner.cookie,body,headers});
    const check=async (status,...args)=>{
      const result=await request(...args);
      assert.equal(result.status,status,result.text);
      return result.json;
    };
    const interview='/api/saas/onboarding/interview';
    const {session}=await check(200,'GET',interview);
    await check(200,'PUT',interview+'/answers/business_activities',{
      value:profiles.map(([model,name])=>model+': '+name).join('\n'),state:'answered',revision:session.revision
    });
    const {proposal,current}=await check(200,'GET',base+'/adaptive-proposal');
    const initial=await check(201,'POST',base+'/adaptive-proposal/approve',{
      consent:true,proposal_token:proposal.proposal_token,expected_revision:current.revision,expected_context:current.context
    });
    assert.equal(initial.configuration.activities.length,profiles.length);
    const activities=initial.configuration.activities.map(activity=>{
      const profile=profiles.find(([,name])=>name===activity.label);
      assert.ok(profile,activity.label);
      const [model,,mode]=profile;
      return {key:activity.key,declaration:{role:'secondary',model,payer:'customer',scope:'ordinary',
        locations:[{code:label+' main',mode,state:'reported',country:'AU',region:'WA'},
          {code:label+' secondary',mode:'premises',state:'reported',country:'AU',region:'WA'}]}};
    });
    const input={expected_revision:initial.revision,expected_context:initial.context,activities};
    const {operating_token}=await check(200,'POST',base+'/operating-context/preview',input);
    await check(400,'POST',base+'/operating-context/approve',{...input,consent:false,operating_token});
    const approved=await check(201,'POST',base+'/operating-context/approve',{...input,consent:true,operating_token});
    for(const activity of approved.configuration.activities){
      const binding={revision:approved.revision,activityId:activity.key,packId:activity.pack_key,locationOrdinal:1,
        lineKind:activity.operating_context.declaration.model==='products'?'product':'service'};
      const resolveBinding=db.transaction(value=>resolveC02Attribution(db,owner.org,value));
      const resolved=resolveBinding(binding);
      assert.equal(resolved.location_label,label+' secondary');
      assert.throws(()=>resolveBinding({...binding,locationOrdinal:2}));
      if(foreign){
        const collides=approved.configuration.activities.some(a=>a.key===foreign.binding.activityId &&
          a.pack_key===foreign.binding.packId && a.operating_context.declaration.model===(foreign.binding.lineKind==='service'?'services':'products'));
        if(collides) assert.equal(resolveBinding(foreign.binding).location_label,label+' secondary');
        else assert.throws(()=>resolveBinding(foreign.binding));
        await check(403,'GET',base,undefined,{'X-Organisation-Id':foreign.org});
      } else foreign={org:owner.org,binding};
    }
  });
});
