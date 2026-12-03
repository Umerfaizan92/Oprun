// Planning only. No application storage, deletion, credentials or provider access.
const actions = new Set(['delete', 'anonymise']);
const protectedClasses = new Set(['financial', 'audit', 'backup']);

export function planSyntheticDisposition(record, policy, now) {
  if (!record?.tenant?.startsWith('fixture-') || !record.id?.startsWith('fixture-')) return 'hold';
  if (record.legalHold !== false || protectedClasses.has(record.category)) return 'preserve';
  if (!policy || policy.category !== record.category || !policy.approvedBasis ||
      !Number.isSafeInteger(now) || !Number.isSafeInteger(record.retainUntil) ||
      now < record.retainUntil || !actions.has(policy.action)) return 'hold';
  return policy.action;
}

export function reviewSyntheticDisposition({ record, policy, now, request, approval, executor }) {
  const action = planSyntheticDisposition(record, policy, now);
  const sameRecord = (entry) => entry?.tenant === record.tenant &&
    entry?.recordId === record.id && entry?.revision === record.revision;
  const human = (actor, role) => actor?.id?.startsWith('fixture-') &&
    actor.human === true && actor.role === role && actor.tenant === record.tenant;
  if (!actions.has(action)) return { eligible: false, action };
  if (!sameRecord(request) || !sameRecord(approval) ||
      request.action !== action || approval.action !== action || !request.reason?.trim() || !approval.reason?.trim() ||
      !human(request.actor, 'requester') || !human(approval.actor, 'approver') ||
      !human(executor, 'executor') || new Set([request.actor.id, approval.actor.id, executor.id]).size !== 3) {
    return { eligible: false, action: 'hold' };
  }
  return { eligible: true, action };
}
