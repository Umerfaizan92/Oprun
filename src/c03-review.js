import { createHash, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { appendAuditLog } from './db.js';
import { isCountryCode } from './country-profile.js';
import { activityContext } from './workspace-activity-context.js';
import { createWorkspaceRevisionHistory } from './workspace-identity-history.js';
import { requireC03Writer, verifyC03Schema } from './c03-schema.js';

const id = z.string().uuid().transform(value => value.toLowerCase());
const revision = z.number().int().min(1).max(Number.MAX_SAFE_INTEGER);
const utc = z.string().regex(/^[2-9]\d{3}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/).refine(value => {
  const time = new Date(value);
  return Number.isFinite(time.getTime()) && time.toISOString() === value;
});
const reviewTarget = {
  grantId:id, grantRevision:revision, evidenceId:id, evidenceRevision:revision,
};
const grantCommand = z.discriminatedUnion('action', [
  z.object({ action:z.literal('grant'), reviewerId:id, workerId:id,
    category:z.enum(['business_identity','licence','professional_registration']),
    country:z.string().refine(isCountryCode),
    subdivision:z.string().regex(/^[A-Z0-9]{1,3}$/).nullable().default(null),
    effectiveAt:utc, expiresAt:utc }).strict(),
  z.object({ action:z.literal('shorten'), grantId:id, expectedRevision:revision, expiresAt:utc }).strict(),
  z.object({ action:z.literal('revoke'), grantId:id, expectedRevision:revision,
    reason:z.enum(['revoked_by_owner','revoked_membership_change','revoked_conflict']) }).strict(),
]);
const denied = {status:404,body:{code:'C03_UNAVAILABLE'}};
const invalid = {status:400,body:{code:'C03_INVALID_REVIEW_COMMAND'}};
const conflict = {status:409,body:{code:'C03_REVIEW_CONFLICT'}};

// Private Slice B foundation. The caller must provide the existing live session
// authorizer. No HTTP route or automated authority consumer is installed.
export function createC03ReviewService(db, authorize) {
  const member = (org, actor) => db.prepare(`SELECT m.role FROM memberships m JOIN users u ON u.id=m.user_id
    WHERE m.organisation_id=? AND m.user_id=? AND m.status='active' AND u.status='active'`).pluck().get(org,actor);
  const grant = (org, grantId, version = null) => db.prepare(`SELECT g.*,r.revision,r.effective_at,r.expires_at,
    r.disposition,r.reason_code FROM c03_review_grants g JOIN c03_review_grant_revisions r
    USING (organisation_id,grant_id) WHERE g.organisation_id=? AND g.grant_id=?
    AND (? IS NULL OR r.revision=?) ORDER BY r.revision DESC LIMIT 1`).get(org,grantId,version,version);
  const bodyFor = row => ({
    grantId:row.grant_id, revision:row.revision, disposition:row.disposition,
    effectiveAt:row.effective_at, expiresAt:row.expires_at, reason:row.reason_code,
  });
  const session = (identity, allowed) => {
    const role = member(identity.organisationId,identity.actorId);
    return allowed.includes(role) && authorize({...identity,role}) && verifyC03Schema(db) === 3;
  };

  const hasAuthority = (org, grantId) => Boolean(db.prepare(`SELECT 1 FROM c03_current_grant_authority
    WHERE organisation_id=? AND grant_id=?`).get(org,grantId));
  const hasConflict = (org, actor, subject) => Boolean(db.prepare(`SELECT 1 FROM c03_review_conflicts
    WHERE organisation_id=? AND reviewer_user_id=? AND subject_id=?`).get(org,actor,subject));

  function scopeStatus(org, evidence) {
    try {
      const revisions = createWorkspaceRevisionHistory(db);
      const head = revisions.latest.get(org);
      if (!head || !evidence.activity_key || !evidence.location_key) return 'unresolved_applicability';
      const snapshots = Array.from(revisions.lineage.iterate(org,head.revision))
        .filter(row => row.revision >= evidence.config_revision);
      if (snapshots[0]?.revision !== evidence.config_revision) return 'unresolved_applicability';
      const scopes = snapshots.map(row => {
        const config = JSON.parse(row.configuration_json);
        const item = config.activities.find(entry => entry.key === evidence.activity_key);
        if (!item) return {removed:true};
        const context = activityContext.safeParse(item.operating_context);
        if (!context.success) return {};
        const {role,model,payer,scope,locations} = context.data.declaration;
        const site = locations.find(entry => entry.code === evidence.location_key);
        if (!site) return {removed:true};
        if (site.state !== 'reported' || site.mode === 'unknown' || !isCountryCode(site.country) ||
            ['unknown','conflicting'].includes(model) || payer === 'conflicting' ||
            !config.packs.some(pack => pack.key === item.pack_key)) return {};
        return {pack:item.pack_key,country:site.country,region:site.region,
          fingerprint:JSON.stringify([item.pack_key,role,model,payer,scope,site.mode,site.country,site.region])};
      });
      const pinned = scopes[0], latest = scopes.at(-1);
      if (latest.removed) return 'removed_scope';
      const history = revisions.activityHistory(org,head);
      if (!pinned.fingerprint || !latest.fingerprint ||
          pinned.country !== evidence.country_code || pinned.region !== evidence.subdivision_code ||
          history.ambiguous.has(evidence.activity_key) || history.ambiguousPacks.has(pinned.pack) ||
          history.ambiguousPacks.has(latest.pack)) return 'unresolved_applicability';
      return scopes.some(scope => scope.fingerprint !== pinned.fingerprint) ? 'historical_or_changed' : 'current_scope';
    } catch (error) {
      if (!(error instanceof SyntaxError || error instanceof TypeError)) throw error;
      return 'unresolved_applicability';
    }
  }

  function execute(identity, rawKey, input) {
    const parsed = grantCommand.safeParse(input), key = id.safeParse(rawKey);
    if (!parsed.success || !key.success) return invalid;
    const value = parsed.data, {organisationId:org,actorId:actor} = identity;
    requireC03Writer(db);
    return db.transaction(() => {
      if (!session(identity,['owner'])) return denied;
      const creating = value.action === 'grant';
      const previous = creating ? null : grant(org,value.grantId);
      if (!creating && !previous) return denied;
      const fingerprint = createHash('sha256').update(JSON.stringify([1,org,actor,value])).digest('hex');
      const prior = db.prepare('SELECT * FROM c03_review_commands WHERE organisation_id=? AND command_key=?').get(org,key.data);
      if (prior) {
        if (prior.actor_id !== actor || prior.fingerprint !== fingerprint) return conflict;
        return {status:prior.revision === 1 ? 201 : 200,body:bodyFor(grant(org,prior.grant_id,prior.revision))};
      }
      const now = new Date().toISOString();
      const expires = value.expiresAt ?? previous?.expires_at;
      const effective = value.effectiveAt ?? previous?.effective_at;
      if (expires <= effective || Date.parse(expires)-Date.parse(effective) > 366*86400000) return invalid;
      const grantId = creating ? randomUUID() : previous.grant_id;
      const version = creating ? 1 : previous.revision+1;
      const disposition = value.action === 'revoke' ? 'revoked' : 'active';
      const reason = creating ? 'granted' : value.reason ?? 'shortened';
      const audit = (action, metadata) => appendAuditLog(db,{
        organisation_id:org,user_id:actor,user_role:'owner',module:'c03',
        action,entity_type:'c03_review_grant',entity_id:grantId,metadata,
      }).id;
      if (creating) {
        const subject = db.prepare(`SELECT s.subject_id,w.user_id FROM c03_subjects s JOIN workers w
          ON w.organisation_id=s.organisation_id AND w.id=s.worker_id
          WHERE s.organisation_id=? AND s.worker_id=? AND w.status NOT IN ('inactive','archived')`).get(org,value.workerId);
        if (!subject || subject.user_id === value.reviewerId || actor === value.reviewerId ||
            !['admin','manager'].includes(member(org,value.reviewerId))) return denied;
        if (expires <= now) return invalid;
        if (hasConflict(org,value.reviewerId,subject.subject_id)) return conflict;
        if (db.prepare(`SELECT 1 FROM c03_review_grants g JOIN c03_review_grant_revisions r
          USING(organisation_id,grant_id)
          WHERE g.organisation_id=? AND g.reviewer_user_id=? AND g.subject_id=? AND g.category=?
          AND g.country_code=? AND g.subdivision_code IS ? AND g.method='manual_official'
          AND r.revision=(SELECT max(x.revision) FROM c03_review_grant_revisions x
            WHERE x.organisation_id=g.organisation_id AND x.grant_id=g.grant_id)
          AND EXISTS(SELECT 1 FROM c03_current_grant_authority a WHERE a.organisation_id=g.organisation_id AND a.grant_id=g.grant_id)
          AND r.disposition='active' AND r.effective_at<? AND ?<r.expires_at`)
          .get(org,value.reviewerId,subject.subject_id,value.category,value.country,value.subdivision,expires,effective)) return conflict;
        db.prepare('INSERT INTO c03_review_grants VALUES (?,?,?,?,?,?,?,?,?,?)').run(
          org,grantId,value.reviewerId,actor,subject.subject_id,value.category,value.country,
          value.subdivision,'manual_official',audit('c03.review_grant_created',{}));
      } else if (previous.disposition !== 'active' || previous.revision !== value.expectedRevision ||
          !Number.isSafeInteger(version) || actor === previous.reviewer_user_id ||
          (value.action === 'shorten' && (!hasAuthority(org,grantId) || expires >= previous.expires_at))) return conflict;
      db.prepare('INSERT INTO c03_review_grant_revisions VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(
        org,grantId,version,previous?.revision ?? null,disposition,effective,expires,reason,actor,now,
        audit('c03.review_grant_revised',{revision:version}));
      db.prepare('INSERT INTO c03_review_commands VALUES (?,?,?,?,?,?,?)').run(org,key.data,actor,1,fingerprint,grantId,version);
      return {status:creating ? 201 : 200,body:bodyFor(grant(org,grantId,version))};
    }).immediate();
  }

  function inspect(identity, input) {
    const parsed = z.object({...reviewTarget,conflict:z.literal('none_declared')}).strict().safeParse(input);
    if (!parsed.success) return denied;
    return db.transaction(() => {
      const evidence = scopedEvidence(identity,parsed.data);
      if (!evidence) return denied;
      const {subject_id:subject,...scope} = evidence;
      if (hasConflict(identity.organisationId,identity.actorId,subject)) return denied;
      return {status:200,body:{...scope,scopeStatus:scopeStatus(identity.organisationId,evidence),
        reviewAvailability:'source_applicability_required'}};
    }).immediate();
  }

  function scopedEvidence(identity,value) {
    const {organisationId:org,actorId:actor} = identity;
    if (!session(identity,['admin','manager'])) return null;
    const current = grant(org,value.grantId), now = new Date().toISOString();
    if (!current || current.reviewer_user_id !== actor || current.granted_by === actor ||
        current.revision !== value.grantRevision || current.disposition !== 'active' ||
        now < current.effective_at || now >= current.expires_at || !hasAuthority(org,value.grantId)) return null;
    return db.prepare(`SELECT e.evidence_id,e.subject_id,e.category,e.country_code,e.subdivision_code,
      e.config_revision,e.activity_key,e.location_key,r.revision FROM c03_evidence e
      JOIN c03_subjects s USING(organisation_id,subject_id)
      JOIN workers w ON w.organisation_id=s.organisation_id AND w.id=s.worker_id
      JOIN c03_evidence_revisions r USING(organisation_id,evidence_id)
      WHERE e.organisation_id=? AND e.evidence_id=? AND e.subject_id=? AND e.category=?
      AND e.jurisdiction_status='declared' AND e.country_code=? AND e.subdivision_code IS ?
      AND s.kind='worker' AND w.user_id IS NOT ? AND w.status NOT IN ('inactive','archived')
      AND r.revision=(SELECT max(x.revision) FROM c03_evidence_revisions x
        WHERE x.organisation_id=e.organisation_id AND x.evidence_id=e.evidence_id)
      AND r.revision=? AND r.status='submitted'
      AND NOT EXISTS(SELECT 1 FROM c03_evidence_revisions x WHERE x.organisation_id=e.organisation_id
        AND x.evidence_id=e.evidence_id AND x.actor_id=?)`)
      .get(org,value.evidenceId,current.subject_id,current.category,current.country_code,current.subdivision_code,
        actor,value.evidenceRevision,actor) ?? null;
  }

  function recuse(identity, rawKey, input) {
    const parsed = z.object({...reviewTarget,reason:z.enum(['representative_interest','other_conflict'])})
      .strict().safeParse(input);
    const key = id.safeParse(rawKey);
    if (!parsed.success || !key.success) return invalid;
    const {organisationId:org,actorId:actor} = identity;
    const value = parsed.data;
    requireC03Writer(db);
    return db.transaction(() => {
      const evidence = scopedEvidence(identity,value);
      if (!evidence) return denied;
      const fingerprint = createHash('sha256').update(JSON.stringify([1,'recuse',org,actor,value])).digest('hex');
      const receipt = {status:201,body:{recused:true}};
      const prior = db.prepare('SELECT actor_id,fingerprint FROM c03_review_recusals WHERE organisation_id=? AND command_key=?')
        .get(org,key.data);
      if (prior) return prior.actor_id === actor && prior.fingerprint === fingerprint ? receipt : conflict;
      if (hasConflict(org,actor,evidence.subject_id)) return conflict;
      const audit = appendAuditLog(db,{
        organisation_id:org,user_id:actor,user_role:member(org,actor),module:'c03',
        action:'c03.review_recused',entity_type:'c03_evidence',entity_id:value.evidenceId,
        metadata:{grant_revision:value.grantRevision,evidence_revision:value.evidenceRevision},
      });
      db.prepare('INSERT INTO c03_review_recusals VALUES (?,?,?,?,?,?,?,?,?,?)').run(
        org,value.grantId,value.evidenceId,value.grantRevision,value.evidenceRevision,
        actor,key.data,fingerprint,value.reason,audit.id);
      return receipt;
    }).immediate();
  }

  return {execute,inspect,recuse};
}
