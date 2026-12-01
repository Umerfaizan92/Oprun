import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { appendAuditLog } from './db.js';
import { isCountryCode } from './country-profile.js';
import { hasCredential } from './onboarding-interview.js';
import { requireC03Writer, verifyC03Schema } from './c03-schema.js';
import { activityContext, activityKey } from './workspace-activity-context.js';

const uuid = z.string().uuid().transform(value => value.toLowerCase());
const positiveRevision = z.number().int().min(1).max(Number.MAX_SAFE_INTEGER);
const identifier = z.string().trim().max(48).regex(/^[\p{L}\p{M}\p{N} ._-]+$/u).refine(value => !hasCredential(value));
const date = z.string().regex(/^[1-9]\d{3}-\d{2}-\d{2}$/).refine(value => {
  const parsed = new Date(value+'T00:00:00Z');
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0,10) === value;
});
const categories = ['business_identity','licence','professional_registration','insurance','training','competency','work_eligibility','operating_condition'];
const metadata = z.object({
  status:z.enum(['not_supplied','declared','submitted']),
  method:z.enum(['none','owner_declaration','owner_attestation']),
  issuer:z.string().trim().min(2).max(150).regex(/^[\p{L}\p{M}][\p{L}\p{M} .'-]*$/u).refine(value => !hasCredential(value) && !/\b(?:www\.|[a-z]+\.(?:com|net|org|pdf|txt|png|jpg)\b)/i.test(value)).nullable().default(null),
  maskedReference:z.string().regex(/^\*{4}[A-Z0-9]{2,4}$/).nullable().default(null),
  issuedOn:date.nullable().default(null),
  effectiveOn:date.nullable().default(null),
  expiresOn:date.nullable().default(null),
  conditionCodes:z.array(z.enum(['scope_limited','supervision_reported','hours_limited','location_limited'])).max(4).default([])
    .transform(values => [...new Set(values)].sort()),
  sourceRef:z.enum(['subscriber_statement','worker_statement_reported']).nullable().default(null),
}).strict().refine(value => {
  if (value.status === 'not_supplied') {
    return value.method === 'none' && !value.conditionCodes.length && ![
      value.issuer,value.maskedReference,value.issuedOn,value.effectiveOn,value.expiresOn,value.sourceRef,
    ].some(Boolean);
  }
  if (value.method === 'none' || (value.status === 'submitted' && !value.sourceRef)) return false;
  return !(value.issuedOn && value.effectiveOn && value.issuedOn > value.effectiveOn) &&
    !(value.expiresOn && [value.effectiveOn,value.issuedOn].some(start => start && start > value.expiresOn));
});
const command = z.discriminatedUnion('action',[
  z.object({ action:z.literal('create'), subject:z.discriminatedUnion('kind',[
    z.object({kind:z.literal('organisation')}).strict(),
    z.object({kind:z.literal('worker'),workerId:uuid}).strict(),
  ]), category:z.enum(categories), configRevision:positiveRevision,
    activityKey:activityKey.nullable().default(null), locationCode:identifier.nullable().default(null), metadata }).strict(),
  z.object({ action:z.literal('revise'), evidenceId:uuid, expectedRevision:positiveRevision, metadata }).strict(),
]);
const denied = { status:404, body:{code:'C03_UNAVAILABLE'} };
const invalid = { status:400, body:{code:'C03_INVALID_METADATA'} };
const changed = { status:409, body:{code:'C03_REVISION_CONFLICT'} };
const conflict = { status:409, body:{code:'C03_COMMAND_CONFLICT'} };

function scopeFor(db, org, value) {
  const row = db.prepare(`SELECT revision,configuration_json FROM workspace_configuration_revisions
    WHERE organisation_id=? ORDER BY revision DESC LIMIT 1`).get(org);
  if (row?.revision !== value.configRevision || (value.locationCode && !value.activityKey)) return null;
  const config = JSON.parse(row.configuration_json);
  const activity = value.activityKey && config.activities?.find(item=>item.key===value.activityKey);
  if (value.activityKey && !activity) return null;
  const context = activity?.operating_context;
  if (context && (!activityContext.safeParse(context).success || context.declaration.model==='conflicting')) return null;
  const location = value.locationCode && context?.declaration.locations.find(item=>item.code===value.locationCode);
  if (value.locationCode && (!location || location.state==='conflicting' || (location.state==='reported' && !isCountryCode(location.country)))) return null;
  return location?.state==='reported' && location.mode!=='unknown'
    ? { country:location.country,region:location.region,status:'declared' }
    : { country:null,region:null,status:'unresolved' };
}

export function createC03EvidenceService(db) {
  const ready = () => Boolean(verifyC03Schema(db));
  function owner(identity, authorize) {
    const { organisationId,actorId } = identity;
    const membership = db.prepare("SELECT 1 FROM memberships WHERE organisation_id=? AND user_id=? AND role='owner' AND status='active'").get(organisationId,actorId);
    return Boolean(membership && authorize(identity));
  }

  function evidence(org,id,revision) {
    const row = db.prepare(`SELECT e.evidence_id,e.category,e.config_revision,e.activity_key,e.location_key,e.jurisdiction_status,
      e.country_code,e.subdivision_code,s.kind,s.worker_id,r.revision,r.status,r.method,r.issuer,r.masked_reference,
      r.issued_on,r.effective_on,r.expires_on,r.condition_codes,r.source_ref,r.reason_code,r.recorded_at
      FROM c03_evidence e JOIN c03_subjects s ON s.organisation_id=e.organisation_id AND s.subject_id=e.subject_id
      JOIN c03_evidence_revisions r ON r.organisation_id=e.organisation_id AND r.evidence_id=e.evidence_id
      WHERE e.organisation_id=? AND e.evidence_id=? AND (? IS NULL OR r.revision=?)
      ORDER BY r.revision DESC LIMIT 1`).get(org,id,revision,revision);
    return row ? {...row, condition_codes:JSON.parse(row.condition_codes)} : null;
  }

  function read(identity, id, revision, authorize) {
    const target=uuid.safeParse(id);
    if (!target.success || (revision!==null && !positiveRevision.safeParse(revision).success)) return denied;
    return db.transaction(()=>{
      if (!owner(identity,authorize) || !ready()) return denied;
      const body=evidence(identity.organisationId,target.data,revision);
      return body ? {status:200,body} : denied;
    })();
  }

  const cursorKey=randomBytes(32);
  const signature=(org,id)=>createHmac('sha256',cursorKey).update(JSON.stringify([1,org,id])).digest();
  const invalidPage={status:400,body:{code:'C03_INVALID_PAGE'}};

  function list(identity,query,authorize) {
    return db.transaction(()=>{
      if(!owner(identity,authorize)||!ready())return denied;
      const {organisationId:org}=identity;
      const {limit='20',cursor}=query;
      if(Object.keys(query).some(key=>key!=='limit'&&key!=='cursor')||
        typeof limit!=='string'||!/^(?:[1-9]|[1-4][0-9]|50)$/.test(limit))return invalidPage;
      let after='';
      if(cursor!==undefined){
        if(typeof cursor!=='string'||!/^([a-f0-9-]{36})\.([a-f0-9]{64})$/.test(cursor))return invalidPage;
        const [id,tag]=cursor.split('.');
        if(!uuid.safeParse(id).success||!timingSafeEqual(signature(org,id),Buffer.from(tag,'hex')))return invalidPage;
        after=id;
      }
      const pageSize=Number(limit);
      const rows=db.prepare(`SELECT e.evidence_id,e.category,s.kind,r.status,r.revision
        FROM c03_evidence e JOIN c03_subjects s ON (s.organisation_id,s.subject_id)=(e.organisation_id,e.subject_id)
        JOIN c03_evidence_revisions r ON (r.organisation_id,r.evidence_id)=(e.organisation_id,e.evidence_id)
        WHERE e.organisation_id=? AND e.evidence_id>? AND r.revision=(
          SELECT max(n.revision) FROM c03_evidence_revisions n
          WHERE (n.organisation_id,n.evidence_id)=(e.organisation_id,e.evidence_id))
        ORDER BY e.evidence_id LIMIT ?`).all(org,after,pageSize+1);
      const more=rows.length>pageSize, items=rows.slice(0,pageSize);
      const id=items.at(-1)?.evidence_id;
      return {status:200,body:{items,nextCursor:more?id+'.'+signature(org,id).toString('hex'):null}};
    })();
  }

  function execute(identity, key, payload, authorize) {
    const parsed=command.safeParse(payload), parsedKey=uuid.safeParse(key);
    if (!parsed.success || !parsedKey.success) return invalid;
    const value=parsed.data, commandKey=parsedKey.data;
    const {organisationId:org,actorId}=identity;
    requireC03Writer(db);
    try {
      return db.transaction(()=>{
        if (!owner(identity,authorize) || !ready()) return denied;
        const create=value.action==='create';
        const existing=create ? null : evidence(org,value.evidenceId,null);
        if (!create && !existing) return denied;
        const workerId=create ? (value.subject.workerId ?? null) : existing.worker_id;
        if (workerId && !db.prepare('SELECT 1 FROM workers WHERE organisation_id=? AND id=?').get(org,workerId)) return denied;
        const subjectId=workerId ? 'worker:'+workerId : org;
        const fingerprint=createHash('sha256').update(JSON.stringify([
          1,org,actorId,subjectId,value.action,create ? null : value.evidenceId,create ? 0 : value.expectedRevision,value,
        ])).digest('hex');
        const prior=db.prepare('SELECT * FROM c03_commands WHERE organisation_id=? AND command_key=?').get(org,commandKey);
        if (prior) {
          if (prior.actor_id!==actorId || prior.fingerprint!==fingerprint) return conflict;
          return {status:prior.result_status,body:evidence(org,prior.evidence_id,prior.revision)};
        }
        if (create && workerId && !db.prepare("SELECT 1 FROM workers WHERE organisation_id=? AND id=? AND status NOT IN ('inactive','archived')").get(org,workerId)) return denied;
        const m=value.metadata;
        if (!create && (existing.revision!==value.expectedRevision || !Number.isSafeInteger(existing.revision+1) ||
            m.status==='not_supplied' || (existing.status==='submitted' && m.status!=='submitted'))) return changed;
        if (m.sourceRef==='worker_statement_reported' && !workerId) return invalid;
        const id=create ? randomUUID() : existing.evidence_id;
        const revision=create ? 1 : existing.revision+1;
        if (create) {
          const scope=scopeFor(db,org,value);
          if (!scope) return changed;
          db.prepare(`INSERT INTO c03_subjects VALUES (?,?,?,?) ON CONFLICT(organisation_id,subject_id) DO NOTHING`)
            .run(org,subjectId,value.subject.kind,workerId);
          db.prepare('INSERT INTO c03_evidence VALUES (?,?,?,?,?,?,?,?,?,?)').run(org,id,subjectId,value.category,
            value.configRevision,value.activityKey,value.locationCode,scope.status,scope.country,scope.region);
        }
        const at=new Date().toISOString(), reasonCode=create ? 'initial' :
          (m.status==='submitted' && existing.status!=='submitted' ? 'metadata_submitted' : 'metadata_corrected');
        const audit=appendAuditLog(db,{organisation_id:org,user_id:actorId,user_role:'owner',module:'c03',
          action:'c03.evidence_revised',entity_type:'c03_evidence',entity_id:id,metadata:{revision,status:m.status,reason_code:reasonCode}});
        db.prepare('INSERT INTO c03_evidence_revisions VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(
          org,id,revision,create ? null : existing.revision,m.status,m.issuer,m.maskedReference,
          m.issuedOn,m.effectiveOn,m.expiresOn,JSON.stringify(m.conditionCodes),m.method,m.sourceRef,actorId,at,reasonCode,audit.id);
        const status=create ? 201 : 200;
        db.prepare('INSERT INTO c03_commands VALUES (?,?,?,?,?,?,?,?)').run(org,commandKey,actorId,1,fingerprint,id,revision,status);
        return {status,body:evidence(org,id,revision)};
      }).immediate();
    } catch (error) {
      if (error.code==='SQLITE_BUSY' || error.code?.startsWith('SQLITE_BUSY_')) return {status:503,body:{code:'C03_RETRY'}};
      throw error;
    }
  }

  return {read,execute,list};
}

export function installC03EvidenceRoutes(app,{db,requireSaasUser,requireSaasRole,authorizeC03,enableRegister=false}) {
  const service=createC03EvidenceService(db);
  const scope=req=>({organisationId:req.saas.organisation_id,actorId:req.saas.user_id,role:req.saas.role});
  const owner=[requireSaasUser,requireSaasRole('owner')];
  const send=res=>{
    res.set('Cache-Control','no-store');
    return result=>res.status(result.status).json({ok:result.status<300,...result.body});
  };
  const handle=operation=>(req,res)=>{
    const respond=send(res);
    try {
      respond(operation(req,scope(req),identity=>authorizeC03(req,identity)));
    } catch {
      respond({status:500,body:{code:'C03_RETRY'}});
    }
  };
  if(enableRegister)app.get('/api/saas/c03/evidence',(req,res,next)=>{
    res.set('Cache-Control','no-store');
    next();
  },...owner,handle((req,scope,authorize)=>service.list(scope,req.query,authorize)));
  app.post('/api/saas/c03/evidence',...owner,handle((req,scope,authorize)=>
    service.execute(scope,req.get('Idempotency-Key'),req.body,authorize)));
  app.get('/api/saas/c03/evidence/:id',...owner,handle((req,scope,authorize)=>{
    const revision=req.query.revision;
    if (revision!==undefined && (typeof revision!=='string' || !/^[1-9]\d{0,15}$/.test(revision))) return invalid;
    return service.read(scope,req.params.id,revision===undefined ? null : Number(revision),authorize);
  }));
}
