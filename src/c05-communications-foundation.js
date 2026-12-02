import Database from 'better-sqlite3';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { z } from 'zod';

const ddl=readFileSync(new URL('./c05-communications-foundation.sql',import.meta.url),'utf8');
const fixture=z.string().regex(/^fixture-[a-z0-9][a-z0-9-]{0,62}$/);
const revision=z.number().int().min(0).max(Number.MAX_SAFE_INTEGER-1);
const positive=revision.min(1);
const channel=z.enum(['email','sms','whatsapp','telephone','social']);
const scope=z.object({
  contact:fixture, channel,sender:fixture,purpose:z.enum(['service','marketing']),
  activity:fixture,
}).strict();
const proof=z.object({
  source:z.enum(['explicit_form','explicit_written','inferred','contact_withdrawal','owner_review']),
  reference:fixture,
}).strict();
const time=z.string().refine(value=>{
  const parsed=new Date(value);
  return Number.isFinite(+parsed) && parsed.toISOString()===value && /^\d{4}-/.test(value);
});
const consent=z.object({
  scope,expectedRevision:revision,status:z.enum(['granted','unknown','withdrawn']),
  proof,expiresAt:time.nullable(),
}).strict().refine(({status,proof,expiresAt})=>{
  if(status==='granted')return ['explicit_form','explicit_written'].includes(proof.source);
  if(status==='withdrawn')return expiresAt===null && ['contact_withdrawal','owner_review'].includes(proof.source);
  return expiresAt===null && ['inferred','owner_review'].includes(proof.source);
});
const suppress=z.object({
  contact:fixture,channel:channel.nullable(),expectedRevision:revision,
  reason:z.enum(['unsubscribe','stop_reply','complaint','owner_suppression']),reference:fixture,
}).strict();
const draft=z.object({
  id:fixture,expectedRevision:revision,scope,
  content:z.string().regex(/^Synthetic fixture: [A-Za-z0-9 .,;:!?()-]{1,1000}$/),
  senderIdentityEvidence:fixture,deliveryContext:fixture,
  origin:z.enum(['human','ai']),
}).strict();
const approval=z.object({id:fixture,expectedDraftRevision:positive,expectedConsentRevision:positive}).strict();
const actor=z.object({tenant:fixture,entity:fixture,actor:fixture,
  role:z.enum(['owner','author','approver','observer'])}).strict();
const command=z.discriminatedUnion('action',[
  z.object({action:z.literal('consent'),input:consent}).strict(),
  z.object({action:z.literal('suppression'),input:suppress}).strict(),
  z.object({action:z.literal('draft'),input:draft}).strict(),
  z.object({action:z.literal('approval'),input:approval}).strict(),
]);
const roles={
  consent:['owner'],suppression:['owner'],draft:['author','owner'],approval:['approver','owner'],
  read:['owner','author','approver','observer'],
};
const stream=scope=>JSON.stringify(scope);
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');

function expose(row) {
  return {kind:row.kind,revision:row.revision,actor:row.actor,recordedAt:row.recorded_at,
    evidence:JSON.parse(row.event_json)};
}

// A fresh synthetic ledger owns its connection and never accepts an application DB,
// provider configuration, destinations or a dispatch function.
export function createSyntheticCommunicationsFoundation(authorize) {
  if(typeof authorize!=='function')throw new TypeError('fixture authority required');
  const db=new Database(':memory:');
  db.pragma('recursive_triggers=ON');
  db.exec(ddl);
  const head=db.prepare(`SELECT * FROM c05_fixture_events WHERE tenant=? AND entity=?
    AND kind=? AND stream=? ORDER BY revision DESC LIMIT 1`);
  const history=db.prepare(`SELECT * FROM c05_fixture_events WHERE tenant=? AND entity=?
    AND kind=? AND stream=? ORDER BY revision`);
  const receipt=db.prepare('SELECT * FROM c05_fixture_events WHERE tenant=? AND entity=? AND command_key=?');
  const insert=db.prepare('INSERT INTO c05_fixture_events VALUES (?,?,?,?,?,?,?,?,?,?)');
  let busy=false;

  function guarded(operation) {
    if(busy)throw new Error('communications operation already running');
    busy=true;
    try {return operation();} finally {busy=false;}
  }

  function authority(context,action) {
    const result=actor.safeParse(authorize(context,action));
    if(!result.success || !roles[action].includes(result.data.role))throw new Error('communications authority denied');
    return result.data;
  }

  const get=(who,kind,id)=>head.get(who.tenant,who.entity,kind,id);
  const suppressionKey=(contact,channel)=>stream({contact,channel});

  function checkConsent(who,scope,now) {
    if(get(who,'suppression',suppressionKey(scope.contact,null)) ||
       get(who,'suppression',suppressionKey(scope.contact,scope.channel)))return {reason:'suppressed'};
    const row=get(who,'consent',stream(scope));
    if(!row)return {reason:'consent_unknown'};
    const {status,expiresAt}=JSON.parse(row.event_json);
    if(status==='withdrawn')return {reason:'consent_withdrawn'};
    if(status!=='granted')return {reason:'consent_unknown'};
    if(expiresAt!==null && expiresAt<=now)return {reason:'consent_expired'};
    return {row};
  }

  const execute=db.transaction((context,commandKey,payload)=>{
    const {action,input}=command.parse(payload);
    const who=authority(context,action);
    const key=fixture.parse(commandKey);
    const fingerprint=digest([1,who,action,input]);
    const previous=receipt.get(who.tenant,who.entity,key);
    if(previous){
      if(previous.fingerprint!==fingerprint)throw new Error('communications command conflict');
      return expose(previous);
    }

    const now=new Date().toISOString();
    let id=input.id;
    let expected=input.expectedRevision;
    let evidence=input;
    if(action==='consent')id=stream(input.scope);
    if(action==='suppression')id=suppressionKey(input.contact,input.channel);
    const current=get(who,action,id);

    if(action==='approval'){
      const pending=get(who,'draft',id);
      if(!pending || pending.revision!==input.expectedDraftRevision)throw new Error('stale draft revision');
      if(pending.actor===who.actor)throw new Error('independent approval required');
      const content=JSON.parse(pending.event_json);
      const checked=checkConsent(who,content.scope,now);
      if(checked.reason)throw new Error(checked.reason);
      if(checked.row.revision!==input.expectedConsentRevision)throw new Error('stale consent revision');
      const binding={draftRevision:pending.revision,contentDigest:digest(content),consentRevision:checked.row.revision};
      if(current && JSON.stringify(binding)===current.event_json)throw new Error('draft already approved');
      expected=current?.revision??0;
      evidence=binding;
    }
    if((current?.revision??0)!==expected)throw new Error('stale communications revision');
    if(action==='consent' && input.status==='granted' &&
       (input.expiresAt!==null && input.expiresAt<=now))throw new Error('consent already expired');

    insert.run(who.tenant,who.entity,action,id,expected+1,key,fingerprint,who.actor,now,JSON.stringify(evidence));
    return expose(receipt.get(who.tenant,who.entity,key));
  }).immediate;

  const readiness=db.transaction((context,id)=>{
    const who=authority(context,'read');
    const pending=get(who,'draft',fixture.parse(id));
    if(!pending)return null;
    const content=JSON.parse(pending.event_json);
    const consent=checkConsent(who,content.scope,new Date().toISOString());
    const approved=get(who,'approval',id);
    const decision=approved?JSON.parse(approved.event_json):null;
    let reason=consent.reason;
    if(!reason && (!decision || decision.draftRevision!==pending.revision ||
       decision.contentDigest!==digest(content) || decision.consentRevision!==consent.row.revision)) {
      reason='approval_required';
    }
    return {draftRevision:pending.revision,purpose:content.scope.purpose,origin:content.origin,
      status:reason?'review_required':'fixture_controls_satisfied',reason:reason??null,sendAuthorised:false};
  }).deferred;

  const inspect=db.transaction((context,kind,subject)=>{
    const who=authority(context,'read');
    const type=z.enum(['consent','suppression','draft','approval']).parse(kind);
    const id=type==='consent'?stream(scope.parse(subject)):type==='suppression'?
      suppressionKey(...z.tuple([fixture,channel.nullable()]).parse(subject)):fixture.parse(subject);
    return history.all(who.tenant,who.entity,type,id).map(expose);
  }).deferred;

  return Object.freeze({
    execute:(...args)=>guarded(()=>execute(...args)),
    readiness:(...args)=>guarded(()=>readiness(...args)),
    history:(...args)=>guarded(()=>inspect(...args)),
    close:()=>guarded(()=>{if(db.open)db.close();}),
  });
}
