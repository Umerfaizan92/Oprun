import Database from 'better-sqlite3';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { minorDigits } from '../country-rules.js';

const schema=readFileSync(new URL('./c04-foundation.sql',import.meta.url),'utf8');
const key=z.string().regex(/^fixture-[a-z0-9][a-z0-9-]{0,62}$/);
const amount=z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const revision=amount.max(Number.MAX_SAFE_INTEGER-1);
const currency=z.enum(['AUD','JPY','KWD']);
const date=z.string().regex(/^[1-9]\d{3}-\d{2}-\d{2}$/).refine(value=>{
  const parsed=new Date(value+'T00:00:00Z');
  return Number.isFinite(parsed.valueOf())&&parsed.toISOString().slice(0,10)===value;
});
const classification=z.enum(['taxable','gst_free','input_taxed','outside_scope','unresolved']);
const profile=z.object({
  expectedRevision:revision,effectiveOn:date,jurisdiction:z.string().regex(/^fixture-[a-z0-9-]+$/).max(64),
  registration:z.enum(['registered','unregistered','unresolved']),
  accountingBasis:z.enum(['cash','accrual','unresolved']),
  entityEvidence:key,registrationEvidence:key,reviewEvidence:key,currency,
  rateBps:z.number().int().min(1).max(10000),
}).strict();
const line=z.object({
  id:key,classification,evidence:key.nullable(),amountMinor:amount,priceBasis:z.enum(['inclusive','exclusive']),
}).strict();
const snapshot=z.object({
  document:key,date,currency,profileRevision:revision.min(1),
  supply:z.enum(['single','mixed','composite']),supplyReview:key.nullable(),
  lines:z.array(line).min(1).max(100),
}).strict();
const purchase=z.object({
  movement:key,supplier:key,sourceDocument:key,sourceLine:key,currency,date,recordedCostMinor:amount,
  quantityAtoms:amount.min(1),quantityScale:z.number().int().min(0).max(6),unit:key,
  amountBasis:z.literal('unresolved'),
  taxTreatment:z.literal('unresolved'),valuation:z.literal('unresolved'),
}).strict();
const adjustment=z.object({
  reference:key,originalDocument:key,currency,kind:z.enum(['credit','adjustment']),
  reviewEvidence:key,proposedMinor:amount,
}).strict();
const command=z.discriminatedUnion('kind',[
  z.object({kind:z.literal('profile'),data:profile}).strict(),
  z.object({kind:z.literal('snapshot'),data:snapshot}).strict(),
  z.object({kind:z.literal('purchase'),data:purchase}).strict(),
  z.object({kind:z.literal('adjustment'),data:adjustment}).strict(),
]);
const claim=z.object({tenant:key,entity:key,actor:key,role:z.enum(['owner','accountant'])}).strict();
const safeMinor=value=>{
  if(value>BigInt(Number.MAX_SAFE_INTEGER))throw new RangeError('commerce amount exceeds safe minor units');
  return Number(value);
};

function totals(config,lines) {
  const rate=BigInt(config.rateBps);
  return lines.reduce((out,item)=>{
    const input=BigInt(item.amountMinor);
    const taxable=config.registration==='registered'&&item.classification==='taxable';
    const denominator=item.priceBasis==='inclusive'?10000n+rate:10000n;
    const tax=taxable?(input*rate+denominator/2n)/denominator:0n;
    const gross=item.priceBasis==='inclusive'?input:input+tax;
    return {
      lines:[...out.lines,{...item,taxMinor:safeMinor(tax),grossMinor:safeMinor(gross)}],
      taxMinor:safeMinor(BigInt(out.taxMinor)+tax),
      grossMinor:safeMinor(BigInt(out.grossMinor)+gross),
    };
  },{lines:[],taxMinor:0,grossMinor:0});
}

// Isolated fixture capabilities must derive the tenant, entity and actor from trusted
// context. This service cannot open an existing database or post to Finance.
export function createSyntheticCommerceFoundation(authorize) {
  if(typeof authorize!=='function')throw new TypeError('fixture authority resolver required');
  const db=new Database(':memory:');
  db.pragma('recursive_triggers=ON');
  db.exec(schema);
  const byCommand=db.prepare('SELECT * FROM c04_fixture_records WHERE tenant=? AND command_key=?');
  const byRevision=db.prepare('SELECT * FROM c04_fixture_records WHERE tenant=? AND entity=? AND kind=? AND reference=? AND revision=?');
  const latest=db.prepare('SELECT * FROM c04_fixture_records WHERE tenant=? AND entity=? AND kind=? AND reference=? ORDER BY revision DESC LIMIT 1');
  const profiles=db.prepare("SELECT contents,revision FROM c04_fixture_records WHERE tenant=? AND entity=? AND kind='profile' ORDER BY revision DESC");
  const insert=db.prepare('INSERT INTO c04_fixture_records VALUES (?,?,?,?,?,?,?,?,?,?,?)');
  const identify=(context,action)=>{
    const result=claim.safeParse(authorize(context,action));
    if(!result.success)throw new Error('commerce authority denied');
    return result.data;
  };
  const expose=row=>({kind:row.kind,reference:row.reference,revision:row.revision,
    actor:row.actor,role:row.role,recordedAt:row.recorded_at,contents:JSON.parse(row.contents)});
  const preview=(who,input)=>{
    const revisions=profiles.all(who.tenant,who.entity).map(r=>({...r,contents:JSON.parse(r.contents)}));
    const active=revisions.find(r=>r.contents.effectiveOn<=input.date);
    if(!active||active.revision!==input.profileRevision)throw new Error('effective profile revision conflict');
    if(active.contents.currency!==input.currency)throw new Error('commerce currency conflict');
    if(new Set(input.lines.map(l=>l.id)).size!==input.lines.length)throw new Error('duplicate supply line');
    const reasons=[];
    if(active.contents.registration==='unresolved')reasons.push('registration_unresolved');
    if(input.lines.some(l=>l.classification==='unresolved'||!l.evidence))reasons.push('classification_review_required');
    if(input.supply!=='single'&&!input.supplyReview)reasons.push('supply_review_required');
    if(input.supply==='single'&&new Set(input.lines.map(l=>l.classification)).size>1)reasons.push('supply_review_required');
    if(input.supply==='composite'&&new Set(input.lines.map(l=>l.classification)).size>1)reasons.push('composite_classification_conflict');
    if(reasons.length)return {status:'unresolved',reasons:[...new Set(reasons)]};
    return {status:'reviewed_fixture',...input,profile:{revision:active.revision,...active.contents},
      minorDigits:minorDigits(input.currency),rounding:'fixture_line_half_up',...totals(active.contents,input.lines)};
  };
  const execute=db.transaction((context,commandKey,input)=>{
    const value=command.parse(input);
    const who=identify(context,value.kind);
    const id=key.parse(commandKey);
    const fingerprint=createHash('sha256').update(JSON.stringify([1,who,value])).digest('hex');
    const prior=byCommand.get(who.tenant,id);
    if(prior){
      if(prior.fingerprint!==fingerprint)throw new Error('commerce command conflict');
      return expose(prior);
    }

    const {kind,data}=value;
    const reference={profile:who.entity,snapshot:data.document,purchase:data.movement,adjustment:data.reference}[kind];
    const head=latest.get(who.tenant,who.entity,kind,reference);
    let contents=data;
    if(kind==='profile'){
      if((head?.revision??0)!==data.expectedRevision||
         (head&&JSON.parse(head.contents).effectiveOn>=data.effectiveOn))throw new Error('profile revision or effective date conflict');
    }else{
      if(head)throw new Error('immutable commerce reference already recorded');
      if(kind==='snapshot'){
        contents=preview(who,data);
        if(contents.status==='unresolved')throw new Error('tax review required');
      }
      if(kind==='adjustment'){
        const original=latest.get(who.tenant,who.entity,'snapshot',data.originalDocument);
        if(!original||JSON.parse(original.contents).currency!==data.currency)throw new Error('original snapshot unavailable');
        contents={...data,originalRevision:original.revision,status:'review_only'};
      }
    }
    insert.run(who.tenant,who.entity,id,fingerprint,who.actor,who.role,kind,reference,
      (head?.revision??0)+1,new Date().toISOString(),JSON.stringify(contents));
    return expose(byCommand.get(who.tenant,id));
  }).immediate;
  return Object.freeze({
    execute,
    preview(context,input){return preview(identify(context,'preview'),snapshot.parse(input));},
    read(context,kind,reference,selectedRevision=null){
      const who=identify(context,'read');
      const id=key.parse(reference);
      const row=selectedRevision===null?latest.get(who.tenant,who.entity,kind,id):
        byRevision.get(who.tenant,who.entity,kind,id,revision.min(1).parse(selectedRevision));
      return row?expose(row):null;
    },
    close:()=>db.close(),
  });
}
