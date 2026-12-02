import Database from 'better-sqlite3';
import { createHash, randomUUID } from 'node:crypto';
import { chmodSync, lstatSync, mkdtempSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { isCountryCode } from './country-profile.js';

const ddl = readFileSync(new URL('./c03-requirement-registry-d2.sql', import.meta.url),'utf8');
const prefix = '/tmp/oprun-registry-d2-';
const fixture = z.string().regex(/^fixture-[a-z0-9][a-z0-9-]{0,62}$/);
const code = z.string().regex(/^[a-z][a-z0-9_-]{0,79}$/);
const revision = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const positive = revision.min(1);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(s=>validTime(s+'T00:00:00.000Z'));
const timestamp = z.string().refine(validTime);
const temporalValue = z.union([date,timestamp]).nullable();
const digest = value => createHash('sha256').update(value).digest('hex');

function validTime(s) {
  const value = new Date(s);
  return Number.isFinite(+value) && value.toISOString()===s && /^\d{4}-/.test(s);
}

const source = z.object({
  kind:z.literal('synthetic'),
  reference:z.string().regex(/^https:\/\/registry\.example\.test\/[a-z0-9/-]{1,160}$/),
  provision:z.string().regex(/^fixture:[a-z0-9][a-z0-9./-]{0,159}$/),
  publishedOn:date.nullable(),
  retrievedOn:date,
  snapshot:z.string().regex(/^Synthetic fixture: [A-Za-z0-9 .,:;-]{1,500}$/),
  custodyReceiptId:fixture.nullable(),
}).strict().refine(s=>s.publishedOn===null || s.publishedOn<=s.retrievedOn);

const specification = z.object({
  jurisdiction:z.object({
    country:z.string().refine(isCountryCode),
    subdivision:z.string().regex(/^[A-Z0-9]{1,8}$/).nullable(),
    localAuthorityCode:code.nullable(),
    regulatorCode:code.nullable(),
    instrumentScopeCode:code.nullable(),
    geographicScope:z.enum(['national','subdivision','local_authority','regulator_specific','unresolved']),
  }).strict(),
  activity:code, operation:code, businessStructure:code.nullable(),
  locationClass:code.nullable(), workerRole:code.nullable(),
  subject:z.enum(['organisation','worker']), requirementCategory:code,
  evidenceCategory:z.enum(['business_identity','licence','professional_registration','insurance',
    'training','competency','work_eligibility','operating_condition']),
  origin:z.enum(['legal_obligation','platform_policy','recommended_practice']),
  applicability:z.enum(['specified','unresolved']),
  conditions:z.array(code).max(12).refine(list=>new Set(list).size===list.length),
  temporalMode:z.enum(['calendar_date_range','utc_timestamp_window','instrument_commencement_rule','unresolved_temporal']),
  effectiveOn:temporalValue, expiresOn:temporalValue, transitionalRuleCode:code.nullable(),
  verificationMethod:z.literal('none'), authorityLimit:z.literal('synthetic_only'),
  retentionPolicy:z.literal('p1_pending'), privacy:z.literal('no_subscriber_data'),
  replacesWithdrawnRevision:positive.nullable(), source,
}).strict().refine(s=>{
  const j=s.jurisdiction;
  if (s.subject==='organisation' && s.workerRole!==null) return false;
  if (j.geographicScope==='unresolved' && s.applicability!=='unresolved') return false;
  if (j.geographicScope==='subdivision' && !j.subdivision) return false;
  if (j.geographicScope==='local_authority' && !j.localAuthorityCode) return false;
  if (j.geographicScope==='regulator_specific' && !j.regulatorCode) return false;
  if (['national','unresolved'].includes(j.geographicScope) && (j.subdivision || j.localAuthorityCode)) return false;
  const {temporalMode,effectiveOn,expiresOn}=s;
  if (temporalMode==='unresolved_temporal') return effectiveOn===null && expiresOn===null;
  if (temporalMode==='instrument_commencement_rule') {
    return s.transitionalRuleCode!==null && j.instrumentScopeCode!==null && effectiveOn===null && expiresOn===null;
  }
  const scalar=temporalMode==='calendar_date_range'?date:timestamp;
  return scalar.safeParse(effectiveOn).success &&
    (expiresOn===null || (scalar.safeParse(expiresOn).success && expiresOn>=effectiveOn));
});

const capability=z.enum(['registry_author','registry_reviewer','registry_custodian']);
const grant=z.object({
  actor:fixture, capability, sessionEpoch:fixture,
  competence:z.object({reference:fixture,expiresAt:timestamp,active:z.literal(true)}).strict().optional(),
}).strict();
const attestation=z.object({code:fixture, conflictDeclaredNone:z.literal(true)}).strict();
const reason=z.enum(['author_cancelled','review_declined']);
const ticketSchema=z.object({directory:z.string().regex(/^\/tmp\/oprun-registry-d2-[A-Za-z0-9]{6}$/),
  id:z.string().uuid(),device:z.number(),inode:z.number()}).strict();
const optionsSchema=z.object({
  authorize:z.custom(f=>typeof f==='function'),
  verifyRestoreFloor:z.custom(f=>typeof f==='function'),
  ticket:ticketSchema.optional(),
}).strict();

function schemaOf(db) {
  return JSON.stringify(db.prepare('SELECT type,name,tbl_name,sql FROM sqlite_schema ORDER BY name').all());
}
const template=new Database(':memory:');
template.exec(ddl);
const expectedSchema=schemaOf(template);
const applicationId=template.pragma('application_id',{simple:true});
template.close();

function requireIdentity(db,id) {
  if (db.pragma('application_id',{simple:true})!==applicationId ||
      db.pragma('user_version',{simple:true})!==2 || schemaOf(db)!==expectedSchema ||
      db.prepare('SELECT id FROM registry_identity').pluck().get()!==id) {
    throw new Error('registry identity or schema mismatch');
  }
}

function ownedFile(ticket) {
  const directory=lstatSync(ticket.directory);
  const path=join(ticket.directory,'ledger.sqlite');
  const file=lstatSync(path);
  if (!directory.isDirectory() || directory.uid!==process.getuid() || (directory.mode & 0o077) ||
      !file.isFile() || file.uid!==process.getuid() || (file.mode & 0o077) || file.nlink!==1 ||
      file.dev!==ticket.device || file.ino!==ticket.inode) throw new Error('registry ownership mismatch');
  return path;
}

function validateSpec(text,hash,stream,replacement) {
  try {
    const value=specification.parse(JSON.parse(text));
    return Number(fixture.safeParse(stream).success && JSON.stringify(value)===text &&
      digest(value.source.snapshot)===hash && value.replacesWithdrawnRevision===replacement);
  } catch { return 0; }
}

// Own a fresh scratch file or reopen the exact file represented by a fixture ticket.
// The mandatory recovery witness is synthetic and cannot establish production custody.
export function createDurableRequirementRegistry(options) {
  const {authorize,verifyRestoreFloor,ticket}=optionsSchema.parse(options);
  let owner=ticket;
  let db;
  try {
    if (!owner) {
      const directory=mkdtempSync(prefix);
      const path=join(directory,'ledger.sqlite');
      db=new Database(path);
      chmodSync(path,0o600);
      const file=lstatSync(path);
      owner={directory,id:randomUUID(),device:file.dev,inode:file.ino};
      db.transaction(()=>{
        db.exec(ddl);
        db.prepare('INSERT INTO registry_identity VALUES (?)').run(owner.id);
      }).immediate();
    } else {
      const path=ownedFile(owner);
      const inspect=new Database(path,{readonly:true,fileMustExist:true});
      try { requireIdentity(inspect,owner.id); } finally { inspect.close(); }
      db=new Database(path,{fileMustExist:true});
    }
    requireIdentity(db,owner.id);
    db.pragma('foreign_keys=ON');
    db.pragma('recursive_triggers=ON');
    db.pragma('synchronous=FULL');
    db.function('registry_valid_spec',{deterministic:true},validateSpec);
    if (db.pragma('foreign_key_check').length ||
        db.pragma('quick_check',{simple:true})!=='ok') throw new Error('registry integrity check failed');
  } catch (error) {
    db?.close();
    throw error;
  }

  const state=db.prepare('SELECT * FROM registry_state WHERE stream=?');
  const last=db.prepare('SELECT * FROM registry_events WHERE stream=? AND revision=?');
  const all=db.prepare('SELECT * FROM registry_events WHERE stream=? ORDER BY revision');
  const insert=db.prepare(`INSERT INTO registry_events VALUES (
    @stream,@revision,@predecessor,@event,@actor,@capability,@session_epoch,@recorded_at,
    @target,@supersedes,@replaces_withdrawn,@paired_withdrawal,@specification,@source_sha,
    @reason,@attestation,@competence,@competence_expires,@conflict_declared_none)`);
  let busy=false;

  function contextFor(context,action,stream,allowed) {
    if (db.pragma('foreign_keys',{simple:true})!==1 || db.pragma('recursive_triggers',{simple:true})!==1)
      throw new Error('registry writer pragmas changed');
    requireIdentity(db,owner.id);
    const parsed=grant.safeParse(authorize(context,action));
    if (!parsed.success || !allowed.includes(parsed.data.capability)) throw new Error('registry authority denied');
    const projection=state.get(stream);
    const head=projection?.head ?? 0;
    const fingerprint=head ? digest(JSON.stringify(all.all(stream))) : null;
    if (verifyRestoreFloor(Object.freeze({id:owner.id,stream,head,fingerprint}))!==true)
      throw new Error('registry restore fenced');
    return {actor:parsed.data,projection,head};
  }

  function guarded(operation) {
    if (busy) throw new Error('registry operation already running');
    busy=true;
    try {return operation();} finally {busy=false;}
  }

  function decode(row) {return {...row,specification:JSON.parse(row.specification)};}

  const mutate=db.transaction((context,action,stream,expected,input)=>{
    const allowed=action==='draft'?['registry_author']:action==='abandonDraft'?
      ['registry_author','registry_reviewer']:['registry_reviewer'];
    const {actor,projection,head}=contextFor(context,action,stream,allowed);
    const pending=projection?.draft ?? null;
    const active=projection?.active ?? null;
    const withdrawal=projection?.withdrawal ?? null;
    if (action==='withdraw' ? active===null || expected!==active : expected!==head)
      throw new Error('registry revision conflict');
    const now=new Date().toISOString();
    const details=actor.capability==='registry_reviewer'?attestation.parse(input?.attestation):null;
    if (details && (!actor.competence || actor.competence.expiresAt<=now))
      throw new Error('registry reviewer competence required');

    let next=head;
    function append(event,item,changes={}) {
      const row={
        stream,revision:++next,predecessor:next===1?null:next-1,event,actor:actor.actor,
        capability:actor.capability,session_epoch:actor.sessionEpoch,recorded_at:now,
        target:null,supersedes:null,replaces_withdrawn:item.replaces_withdrawn,paired_withdrawal:null,
        specification:item.specification,source_sha:item.source_sha,reason:null,
        attestation:details?.code??null,competence:details?actor.competence.reference:null,
        competence_expires:details?actor.competence.expiresAt:null,conflict_declared_none:details?1:null,
        ...changes,
      };
      insert.run(row);
      return decode(row);
    }

    if (action==='draft') {
      const spec=specification.parse(input);
      if (spec.replacesWithdrawnRevision!==withdrawal) throw new Error('registry withdrawal reference mismatch');
      return append('draft',{specification:JSON.stringify(spec),source_sha:digest(spec.source.snapshot),
        replaces_withdrawn:withdrawal});
    }
    if (action==='withdraw') {
      const publication=last.get(stream,active);
      if (publication.actor===actor.actor) throw new Error('registry independent withdrawal required');
      if (pending!==null) append('abandoned',last.get(stream,pending),{
        target:pending,reason:'abandoned_by_withdrawal',paired_withdrawal:head+2,
      });
      return append('withdrawn',publication,{target:active});
    }
    if (pending===null) throw new Error('registry draft required');
    const draft=last.get(stream,pending);
    if (action==='abandonDraft') {
      const abandonment=z.object({reason,attestation:attestation.optional()}).strict().parse(input);
      if (actor.capability==='registry_author' &&
          (abandonment.reason!=='author_cancelled' || abandonment.attestation)) throw new Error('invalid author abandonment');
      if (details && abandonment.reason!=='review_declined') throw new Error('invalid reviewer abandonment');
      return append('abandoned',draft,{target:pending,reason:abandonment.reason});
    }
    const spec=JSON.parse(draft.specification);
    if (all.all(stream).some(row=>row.event==='draft' && row.actor===actor.actor))
      throw new Error('registry independent publication required');
    if (spec.applicability!=='specified' || spec.temporalMode==='unresolved_temporal')
      throw new Error('registry unresolved draft');
    return append('published',draft,{target:pending,supersedes:active});
  }).immediate;

  function write(context,action,id,expected,input) {
    return guarded(()=>mutate(context,action,fixture.parse(id),revision.parse(expected),input));
  }

  const inspect=db.transaction((context,action,id)=>{
    const {projection,head}=contextFor(context,action,id,capability.options);
    if (action==='history') return all.all(id).map(decode);
    return {
      latestRevision:head,activePublishedRevision:projection?.active??null,
      pendingDraftRevision:projection?.draft??null,withdrawnRevision:projection?.withdrawal??null,
      lifecycleState:projection?.active!=null?'published':projection?.withdrawal!=null?'withdrawn':
        projection?.draft!=null?'draft':'empty',
    };
  }).deferred;

  return Object.freeze({
    ticket:Object.freeze({...owner}),
    draft:(context,id,expected,input)=>write(context,'draft',id,expected,input),
    abandonDraft:(context,id,expected,input)=>write(context,'abandonDraft',id,expected,input),
    publish:(context,id,expected,input)=>write(context,'publish',id,expected,{attestation:input}),
    withdraw:(context,id,expected,input)=>write(context,'withdraw',id,expected,{attestation:input}),
    history:(context,id)=>guarded(()=>inspect(context,'history',fixture.parse(id))),
    currentProjection:(context,id)=>guarded(()=>inspect(context,'currentProjection',fixture.parse(id))),
    close:()=>guarded(()=>{if(db.open)db.close();}),
  });
}
