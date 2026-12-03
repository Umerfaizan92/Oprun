// Synthetic policy exercise. Kept outside src so no application route can
// activate a regulated operation by importing a runtime eligibility service.
const permittedDecisions = new Set(['verified', 'rejected', 'withdrawn']);
const fixtureId = /^fixture-[a-z0-9][a-z0-9-]{0,62}$/;
const scopeFields = ['tenant', 'subject', 'activity', 'location', 'jurisdiction', 'operation'];
const validId = value => typeof value === 'string' && fixtureId.test(value);
const validRevision = value => Number.isSafeInteger(value) && value > 0;
const sameScope = (left, right) => scopeFields.every(key => left?.[key] === right[key]);

function timestamp(value) {
  const date = new Date(value);
  return typeof value === 'string' && Number.isFinite(+date) && date.toISOString() === value ? +date : NaN;
}

function within(now, from, until) {
  return timestamp(from) <= now && now < timestamp(until);
}

function evidenceState(snapshot, scope, now) {
  const { requirement, evidence, verification, approval } = snapshot;
  if (requirement?.state !== 'published' || !sameScope(requirement, scope) ||
      !validId(requirement.id) || !validRevision(requirement.revision) ||
      !within(now, requirement.effectiveAt, requirement.expiresAt)) return 'requirement_unresolved';
  if (!evidence) return 'evidence_missing';
  if (!sameScope(evidence, scope) || evidence.requirement !== requirement.id ||
      evidence.requirementRevision !== requirement.revision || !validId(evidence.id) ||
      !validRevision(evidence.revision) || !validId(evidence.submittedBy)) return 'evidence_out_of_scope';
  if (evidence.state === 'withdrawn') return 'evidence_withdrawn';
  if (evidence.state !== 'submitted') return 'evidence_pending';
  if (!within(now, evidence.submittedAt, evidence.expiresAt)) return 'evidence_expired';
  if (!verification || !permittedDecisions.has(verification.state)) return 'verification_pending';

  const currentHuman = (record, permission) => {
    const grant = record && snapshot.humans?.find(row => row.id === record.actor && row.tenant === scope.tenant);
    return validId(record?.actor) && grant?.active === true && grant.kind === 'human' &&
      grant.permissions?.includes(permission) && grant.epoch === record.epoch &&
      validRevision(grant.epoch) && sameScope(record, scope) &&
      record.requirementRevision === requirement.revision && record.requirement === requirement.id &&
      record.evidence === evidence.id && record.evidenceRevision === evidence.revision;
  };
  if (!currentHuman(verification, 'verify') || verification.actor === evidence.submittedBy ||
      !validId(verification.provenance) || !(timestamp(evidence.submittedAt) <= timestamp(verification.at)) ||
      !within(now, verification.at, verification.expiresAt)) return 'verification_invalid';
  if (verification.state !== 'verified') return 'verification_' + verification.state;
  if (!approval) return 'approval_pending';
  if (!currentHuman(approval, 'approve') || approval.actor === verification.actor ||
      approval.actor === evidence.submittedBy || !validId(approval.rationale) ||
      !validRevision(verification.revision) || approval.verificationRevision !== verification.revision ||
      !(timestamp(verification.at) <= timestamp(approval.at)) ||
      !within(now, approval.at, approval.expiresAt)) return 'approval_invalid';
  return approval.state === 'approved' ? 'synthetic_review_complete' : 'approval_unresolved';
}

// The current snapshot must come from a trusted, synchronous, tenant-scoped
// reader. The caller supplies only scope and session, never evidence decisions.
export function createSyntheticEligibilityMonitor({ readSnapshot, authorize, clock }) {
  const denied = reason => ({ allowed: false, reason });
  return Object.freeze({
    inspect(session, scope) {
      try {
        if (!scopeFields.every(key => validId(scope?.[key])) ||
            authorize(session, scope) !== true) return denied('unavailable');
        const now = timestamp(clock());
        const snapshot = readSnapshot(scope);
        if (!Number.isFinite(now) || !snapshot || !sameScope(snapshot.scope, scope)) return denied('unavailable');
        const state = evidenceState(snapshot, scope, now);
        return { allowed: false, reason: 'regulated_activation_gated', evidenceState: state };
      } catch {
        return denied('unavailable');
      }
    },
  });
}
