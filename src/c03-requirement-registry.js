import Database from 'better-sqlite3';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { activityKey } from './workspace-activity-context.js';
import { isCountryCode } from './country-profile.js';

const ddl = readFileSync(new URL('./c03-requirement-registry.sql', import.meta.url), 'utf8');
const category = z.enum(['business_identity','licence','professional_registration','insurance','training',
  'competency','work_eligibility','operating_condition']);
const date = z.string().regex(/^[1-9]\d{3}-\d{2}-\d{2}$/).refine(value => {
  const parsed = new Date(value+'T00:00:00Z');
  return Number.isFinite(parsed.valueOf()) && parsed.toISOString().slice(0,10) === value;
});
const optionalCode = activityKey.nullable().default(null);
const source = z.object({
  kind:z.literal('synthetic'),
  reference:z.string().regex(/^https:\/\/registry\.example\.test\/[a-z0-9/-]{1,160}$/),
  provision:z.string().regex(/^fixture:[a-z0-9][a-z0-9./-]{0,159}$/),
  publishedOn:date.nullable(),
  retrievedOn:date,
  snapshot:z.string().regex(/^Synthetic fixture: [A-Za-z0-9 .,:;-]{1,500}$/),
}).strict();
const specification = z.object({
  jurisdiction:z.object({
    country:z.string().refine(isCountryCode),
    subdivision:z.string().regex(/^[A-Z0-9]{1,8}$/).nullable(),
    geographicScope:z.enum(['national','subdivision','unresolved']),
  }).strict(),
  activity:activityKey,
  operation:activityKey,
  businessStructure:optionalCode,
  locationClass:optionalCode,
  workerRole:optionalCode,
  subject:z.enum(['organisation','worker']),
  requirementCategory:activityKey,
  evidenceCategory:category,
  origin:z.enum(['legal_obligation','platform_policy','recommended_practice']),
  applicability:z.enum(['specified','unresolved']),
  conditions:z.array(activityKey).max(12).default([]),
  effectiveOn:date.nullable(),
  expiresOn:date.nullable().default(null),
  verificationMethod:z.literal('none'),
  authorityLimit:z.literal('synthetic_only'),
  retention:z.literal('p1_pending'),
  privacy:z.literal('no_subscriber_data'),
  source,
}).strict().refine(value=>{
  const {jurisdiction,subject,workerRole,applicability,effectiveOn,expiresOn,source}=value;
  return (jurisdiction.geographicScope==='subdivision')===Boolean(jurisdiction.subdivision) &&
    (jurisdiction.geographicScope!=='unresolved'||applicability==='unresolved') &&
    (subject==='worker'||workerRole===null) &&
    (applicability==='unresolved'||effectiveOn!==null) &&
    (!expiresOn||(effectiveOn&&expiresOn>=effectiveOn)) &&
    (!source.publishedOn||source.publishedOn<=source.retrievedOn);
});
const key = z.string().regex(/^fixture-[a-z0-9][a-z0-9-]{0,62}$/);
const expected = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER-1);
const grant = z.object({
  actor:z.string().regex(/^fixture-[a-z0-9][a-z0-9-]{0,62}$/),
  capability:z.enum(['author','publication_review']),
}).strict();

// The caller describes platform claims only in an isolated fixture. The private connection
// cannot open, import, query or mutate an application or subscriber database.
export function createSyntheticRequirementRegistry(authorize) {
  if(typeof authorize!=='function')throw new TypeError('registry fixture authority required');
  const db = new Database(':memory:');
  db.pragma('foreign_keys=ON');
  db.pragma('recursive_triggers=ON');
  db.transaction(()=>db.exec(ddl))();
  const latest = db.prepare('SELECT * FROM c03_registry_revisions WHERE requirement_id=? ORDER BY revision DESC LIMIT 1');
  const latestPublished = db.prepare("SELECT max(revision) AS revision FROM c03_registry_revisions WHERE requirement_id=? AND event='published'");
  const insert = db.prepare(`INSERT INTO c03_registry_revisions
    (requirement_id,revision,predecessor,event,actor,recorded_at,supersedes,specification)
    VALUES (?,?,?,?,?,?,?,?)`);
  const history = db.prepare('SELECT * FROM c03_registry_revisions WHERE requirement_id=? ORDER BY revision');
  const readRow = row=>({...row,specification:JSON.parse(row.specification)});
  function authority(context,action){
    const parsed=grant.safeParse(authorize(context,action));
    if(!parsed.success)throw new Error('registry authority denied');
    return parsed.data;
  }

  const append = db.transaction((context,event,id,expectedRevision,input)=>{
    const actor=authority(context,event);
    const capability=event==='draft'?'author':'publication_review';
    if(actor.capability!==capability)throw new Error('registry authority denied');
    const prior=latest.get(id);
    if((prior?.revision??0)!==expectedRevision)throw new Error('registry revision conflict');

    let payload;
    if(event==='draft'){
      const parsed=specification.safeParse(input);
      if(!parsed.success)throw new Error('invalid synthetic requirement');
      const value=parsed.data;
      const digest=createHash('sha256').update(value.source.snapshot).digest('hex');
      payload=JSON.stringify({...value,source:{...value.source,digest}});
    }else{
      const previousEvent=event==='published'?'draft':'published';
      if(prior?.event!==previousEvent||prior.actor===actor.actor)throw new Error('registry independent review required');
      if(event==='published'&&!JSON.parse(prior.specification).effectiveOn)throw new Error('registry effective date required');
      payload=prior.specification;
    }
    const supersedes=event==='published'?latestPublished.get(id).revision:null;
    insert.run(id,expectedRevision+1,prior?.revision??null,event,actor.actor,new Date().toISOString(),supersedes,payload);
    return readRow(latest.get(id));
  }).immediate;

  return Object.freeze({
    draft:(context,id,revision,input)=>append(context,'draft',key.parse(id),expected.parse(revision),input),
    publish:(context,id,revision)=>append(context,'published',key.parse(id),expected.parse(revision)),
    withdraw:(context,id,revision)=>append(context,'withdrawn',key.parse(id),expected.parse(revision)),
    history(context,id){
      authority(context,'history');
      return history.all(key.parse(id)).map(readRow);
    },
    close:()=>db.close(),
  });
}
