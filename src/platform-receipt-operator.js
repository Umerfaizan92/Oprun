// Standalone operator adjudication. No HTTP routes, credentials or dispatch.
import { createHash, randomUUID } from 'node:crypto';

const refused = Object.freeze({ outcome: 'refused' });
const actions = new Set(['retry_definite', 'reconcile_accepted', 'close_without_send']);
const parked = new Set(['blocked', 'terminal_failed', 'reconciliation_hold']);
const recoveryMs = 86_400_000;
const retryDelayMs = 30_000;
const submissionLimit = 5;
const responseTarget = 'one-business-day';
const id = value => typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(value);
const opaqueReference = value => typeof value === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const exactFields = (value, fields) => Object.keys(value).length === fields.length &&
  fields.every(field => Object.hasOwn(value, field));

function requiredTransaction(db) {
  if (db.inTransaction || !db.pragma('foreign_keys', { simple: true })) {
    throw new Error('Receipt operator operations require an idle foreign-key-enabled connection.');
  }
}

export function installPlatformReceiptOperatorSchema(db) {
  requiredTransaction(db);
  db.prepare('SELECT queue_revision FROM platform_receipt_transport_outcomes LIMIT 0').all();
  db.transaction(() => {
    db.exec(`
      CREATE TABLE IF NOT EXISTS platform_receipt_operator_proposals (
        id TEXT PRIMARY KEY NOT NULL,
        intent_id TEXT NOT NULL REFERENCES platform_receipt_intents(id),
        organisation_id TEXT NOT NULL,
        receipt_revision INTEGER NOT NULL,
        financial_reference TEXT NOT NULL,
        case_digest TEXT NOT NULL,
        binding_version TEXT,
        evidence_id TEXT NOT NULL,
        evidence_digest TEXT NOT NULL,
        action TEXT NOT NULL CHECK (action IN ('retry_definite','reconcile_accepted','close_without_send')),
        proposer_id TEXT NOT NULL,
        authority_version TEXT NOT NULL,
        command_key TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        UNIQUE(proposer_id, command_key)
      ) STRICT;
      CREATE TABLE IF NOT EXISTS platform_receipt_operator_approvals (
        proposal_id TEXT PRIMARY KEY NOT NULL REFERENCES platform_receipt_operator_proposals(id),
        approver_id TEXT NOT NULL,
        authority_version TEXT NOT NULL,
        command_key TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        UNIQUE(approver_id, command_key)
      ) STRICT;
      CREATE TABLE IF NOT EXISTS platform_receipt_operator_executions (
        proposal_id TEXT PRIMARY KEY NOT NULL REFERENCES platform_receipt_operator_approvals(proposal_id),
        intent_id TEXT NOT NULL REFERENCES platform_receipt_intents(id),
        receipt_revision INTEGER NOT NULL,
        executor_id TEXT NOT NULL,
        command_key TEXT NOT NULL,
        disposition TEXT NOT NULL CHECK (disposition IN ('retry_scheduled','provider_accepted','closed_without_send')),
        provider_reference TEXT,
        executed_at INTEGER NOT NULL,
        UNIQUE(intent_id, receipt_revision),
        UNIQUE(executor_id, command_key)
      ) STRICT;
      CREATE TABLE IF NOT EXISTS platform_receipt_operator_responses (
        intent_id TEXT NOT NULL REFERENCES platform_receipt_intents(id),
        receipt_revision INTEGER NOT NULL,
        actor_id TEXT NOT NULL,
        command_key TEXT NOT NULL,
        responded_at INTEGER NOT NULL,
        response_target TEXT NOT NULL CHECK (response_target='one-business-day'),
        PRIMARY KEY(intent_id, receipt_revision),
        UNIQUE(actor_id, command_key)
      ) STRICT;

      CREATE TRIGGER IF NOT EXISTS receipt_operator_proposal_validate
      BEFORE INSERT ON platform_receipt_operator_proposals
      WHEN NOT EXISTS (SELECT 1 FROM platform_receipt_intents r WHERE r.id=NEW.intent_id
        AND r.organisation_id=NEW.organisation_id AND r.payment_ref=NEW.financial_reference)
        OR EXISTS (SELECT 1 FROM platform_receipt_operator_proposals p WHERE p.id=NEW.id
          OR (p.proposer_id=NEW.proposer_id AND p.command_key=NEW.command_key))
      BEGIN SELECT RAISE(ABORT, 'Invalid or duplicate receipt recovery proposal'); END;

      CREATE TRIGGER IF NOT EXISTS receipt_operator_approval_validate
      BEFORE INSERT ON platform_receipt_operator_approvals
      WHEN NOT EXISTS (SELECT 1 FROM platform_receipt_operator_proposals p
        WHERE p.id=NEW.proposal_id AND p.proposer_id<>NEW.approver_id)
        OR EXISTS (SELECT 1 FROM platform_receipt_operator_approvals a WHERE a.proposal_id=NEW.proposal_id
          OR (a.approver_id=NEW.approver_id AND a.command_key=NEW.command_key))
      BEGIN SELECT RAISE(ABORT, 'Invalid or duplicate receipt approval'); END;

      CREATE TRIGGER IF NOT EXISTS receipt_operator_execution_validate
      BEFORE INSERT ON platform_receipt_operator_executions
      WHEN NOT EXISTS (SELECT 1 FROM platform_receipt_operator_proposals p
        JOIN platform_receipt_operator_approvals a ON a.proposal_id=p.id WHERE p.id=NEW.proposal_id
          AND p.intent_id=NEW.intent_id AND p.receipt_revision=NEW.receipt_revision
          AND a.approver_id=NEW.executor_id
          AND ((p.action='retry_definite' AND NEW.disposition='retry_scheduled' AND NEW.provider_reference IS NULL)
            OR (p.action='close_without_send' AND NEW.disposition='closed_without_send' AND NEW.provider_reference IS NULL)
            OR (p.action='reconcile_accepted' AND NEW.disposition='provider_accepted' AND NEW.provider_reference IS NOT NULL)))
        OR EXISTS (SELECT 1 FROM platform_receipt_operator_executions x WHERE x.proposal_id=NEW.proposal_id
          OR (x.intent_id=NEW.intent_id AND x.receipt_revision=NEW.receipt_revision)
          OR (x.executor_id=NEW.executor_id AND x.command_key=NEW.command_key))
      BEGIN SELECT RAISE(ABORT, 'Invalid or duplicate receipt adjudication'); END;

      CREATE TRIGGER IF NOT EXISTS receipt_operator_response_validate
      BEFORE INSERT ON platform_receipt_operator_responses
      WHEN EXISTS (SELECT 1 FROM platform_receipt_operator_responses r
        WHERE (r.intent_id=NEW.intent_id AND r.receipt_revision=NEW.receipt_revision)
          OR (r.actor_id=NEW.actor_id AND r.command_key=NEW.command_key))
      BEGIN SELECT RAISE(ABORT, 'Duplicate receipt escalation response'); END;
    `);
    for (const table of ['proposals', 'approvals', 'executions', 'responses']) {
      for (const op of ['UPDATE', 'DELETE']) {
        db.exec(`CREATE TRIGGER IF NOT EXISTS receipt_operator_${table}_no_${op.toLowerCase()}
          BEFORE ${op} ON platform_receipt_operator_${table}
          BEGIN SELECT RAISE(ABORT, 'Receipt adjudication evidence is immutable'); END;`);
      }
    }
  }).immediate();
}

function sync(value) {
  if (typeof value?.then === 'function') throw new TypeError('Receipt operator dependencies must be synchronous.');
  return value;
}

function attestation(callback, input) {
  try { return sync(callback(input)); }
  catch { return null; }
}

/**
 * The trusted adapter authenticates a session to an individual actor ID and
 * resolves current, versioned authority. inspectBinding verifies the original
 * sealed binding; verifyEvidence attests the exact receipt/evidence snapshot.
 * Neither callback may perform external I/O or write during adjudication.
 */
export function createPlatformReceiptOperator({ db, queue, authenticate, resolveAuthority,
  inspectBinding, verifyEvidence, clock = Date.now, executionPermission = 'approve' }) {
  if ([authenticate, resolveAuthority, inspectBinding, verifyEvidence, queue?.retryAdjudicated]
      .some(fn => typeof fn !== 'function')) {
    throw new TypeError('Missing receipt operator dependency.');
  }

  const getIntent = db.prepare(`SELECT r.*, EXISTS(SELECT 1 FROM platform_invoices i WHERE i.id=r.invoice_id
    AND i.organisation_id=r.organisation_id AND i.status='paid' AND i.payment_ref=r.payment_ref
    AND i.paid_at=r.paid_at AND i.total_cents=r.amount_cents AND i.number=r.invoice_number) AS exact_finance
    FROM platform_receipt_intents r WHERE r.organisation_id=? AND r.id=?`);
  const listIntents = db.prepare(`SELECT r.id FROM platform_receipt_intents r
    WHERE r.organisation_id=? AND (? IS NULL OR (r.paid_at,r.id) > (?,?))
      AND (r.state='blocked' OR EXISTS (
      SELECT 1 FROM platform_receipt_queue_events e WHERE e.intent_id=r.id
        AND e.revision=(SELECT max(revision) FROM platform_receipt_queue_events WHERE intent_id=r.id)
        AND (e.state IN ('blocked','terminal_failed','reconciliation_hold') OR
          (e.state IN ('claimed','submitting','retry_wait') AND EXISTS (
            SELECT 1 FROM platform_receipt_queue_events h WHERE h.intent_id=r.id
              AND h.reason IN ('uncertain','submission_lease_expired'))))))
    ORDER BY r.paid_at,r.id LIMIT 101`);
  const latest = db.prepare(`SELECT revision,state,reason,submissions,recorded_at FROM platform_receipt_queue_events
    WHERE intent_id=? ORDER BY revision DESC LIMIT 1`);
  const unresolved = db.prepare(`SELECT 1 FROM platform_receipt_queue_events WHERE intent_id=?
    AND reason IN ('uncertain','submission_lease_expired') LIMIT 1`);
  const dispatch = db.prepare(`SELECT endpoint,idempotency_key,payload_digest,prepared_at,capability_id,safe_until
    FROM platform_receipt_dispatches WHERE intent_id=? AND generation=?`);
  const transportEvidence = db.prepare(`SELECT queue_revision,outcome,provider_reference,capability_id,observed_at
    FROM platform_receipt_transport_outcomes WHERE intent_id=? ORDER BY queue_revision`);
  const escalationStart = db.prepare(`SELECT revision,recorded_at FROM platform_receipt_queue_events e
    WHERE intent_id=? AND (state IN ('blocked','terminal_failed','reconciliation_hold')
      OR reason IN ('uncertain','submission_lease_expired'))
      AND revision > COALESCE((SELECT max(receipt_revision) FROM platform_receipt_operator_executions
        WHERE intent_id=e.intent_id AND disposition='retry_scheduled'),1)
    ORDER BY revision LIMIT 1`);
  const proposal = db.prepare('SELECT * FROM platform_receipt_operator_proposals WHERE id=?');
  const caseProposals = db.prepare(`SELECT p.id,p.action,p.proposer_id,a.approver_id
    FROM platform_receipt_operator_proposals p LEFT JOIN platform_receipt_operator_approvals a ON a.proposal_id=p.id
    WHERE p.organisation_id=? AND p.intent_id=? AND p.receipt_revision=?
    ORDER BY p.created_at,p.id LIMIT 100`);
  const proposalByKey = db.prepare('SELECT * FROM platform_receipt_operator_proposals WHERE proposer_id=? AND command_key=?');
  const approval = db.prepare('SELECT * FROM platform_receipt_operator_approvals WHERE proposal_id=?');
  const approvalByKey = db.prepare('SELECT proposal_id FROM platform_receipt_operator_approvals WHERE approver_id=? AND command_key=?');
  const execution = db.prepare('SELECT * FROM platform_receipt_operator_executions WHERE intent_id=? AND receipt_revision=?');
  const executionByKey = db.prepare('SELECT proposal_id FROM platform_receipt_operator_executions WHERE executor_id=? AND command_key=?');
  const response = db.prepare('SELECT * FROM platform_receipt_operator_responses WHERE intent_id=? AND receipt_revision=?');
  const responseByKey = db.prepare('SELECT intent_id,receipt_revision FROM platform_receipt_operator_responses WHERE actor_id=? AND command_key=?');
  const addProposal = db.prepare(`INSERT INTO platform_receipt_operator_proposals VALUES
    (@id,@intent_id,@organisation_id,@receipt_revision,@financial_reference,@case_digest,@binding_version,
     @evidence_id,@evidence_digest,@action,@proposer_id,@authority_version,@command_key,@created_at)`);
  const addApproval = db.prepare('INSERT INTO platform_receipt_operator_approvals VALUES (?,?,?,?,?)');
  const addExecution = db.prepare('INSERT INTO platform_receipt_operator_executions VALUES (?,?,?,?,?,?,?,?)');
  const addResponse = db.prepare('INSERT INTO platform_receipt_operator_responses VALUES (?,?,?,?,?,?)');

  function authority(actorId, org, permission, now) {
    if (!id(actorId) || !id(org)) return null;
    const a = attestation(id => resolveAuthority(id, org), actorId);
    if (a?.id !== actorId || a.kind !== 'platform-individual' || a.shared !== false || a.active !== true ||
        !Number.isSafeInteger(a.expiresAt) || now >= a.expiresAt || !id(a.version) ||
        a.billingRead !== true || (permission !== 'investigate' && a.billingEdit !== true) ||
        !Array.isArray(a.receiptPermissions) || !a.receiptPermissions.includes(permission) ||
        (a.platformWide !== true && (!Array.isArray(a.organisations) || !a.organisations.includes(org)))) return null;
    return a;
  }

  function sessionActor(session, now) {
    const actor = attestation(authenticate, session);
    return actor?.kind === 'platform-individual' && actor.shared === false && id(actor.id) &&
      Number.isSafeInteger(actor.expiresAt) && now < actor.expiresAt ? actor.id : null;
  }

  function getCase(org, intentId) {
    const intent = getIntent.get(org, intentId);
    if (!intent?.exact_finance) return null;
    const initial = { revision: 1, state: intent.state, reason: intent.blocked_reason,
      submissions: 0, recorded_at: Date.parse(intent.paid_at) };
    const current = latest.get(intent.id) ?? initial;
    const uncertain = Boolean(unresolved.get(intent.id));
    if (!parked.has(current.state) &&
        !(uncertain && ['claimed','submitting','retry_wait'].includes(current.state))) return null;
    const escalation = escalationStart.get(intent.id) ?? { revision: initial.revision, recorded_at: initial.recorded_at };
    return { intent, current, uncertain, escalation, adjudicated: execution.get(intent.id, current.revision) };
  }

  function eligibility(item, action, evidenceId, now) {
    if (!item || item.adjudicated || !parked.has(item.current.state)) return null;
    const { intent, current, uncertain } = item;
    const frozen = dispatch.get(intent.id, intent.generation) ?? null;
    const observed = transportEvidence.all(intent.id);
    const scope = Object.freeze({
      intentId: intent.id, organisationId: intent.organisation_id, invoiceId: intent.invoice_id,
      generation: intent.generation, receiptRevision: current.revision, paymentReference: intent.payment_ref,
      endpoint: frozen?.endpoint ?? null, idempotencyKey: frozen?.idempotency_key ?? null,
      payloadDigest: frozen?.payload_digest ?? null,
    });
    const binding = attestation(inspectBinding, { scope, sealedInputs: intent.sealed_inputs });
    const bound = binding?.matchesPinned === true && binding.verified === true && id(binding.version);
    const bindingVersion = binding?.verified === true && id(binding.version) ? binding.version : null;
    if (intent.sealed_inputs && !bindingVersion) return null;
    if (action !== 'close_without_send' && (!bound || !frozen)) return null;
    const caseDigest = hash([scope, current, uncertain, observed, frozen, hash(intent.sealed_inputs), bindingVersion]);
    const evidence = attestation(verifyEvidence, { evidenceId, action, scope, caseDigest });
    if (evidence?.id !== evidenceId || evidence.verified !== true || evidence.caseDigest !== caseDigest ||
        evidence.conflicting !== false || !id(evidence.version)) return null;
    const references = observed.map(entry => entry.provider_reference).filter(Boolean);
    let providerReference = null;
    let disposition;
    if (action === 'retry_definite') {
      if (current.state !== 'terminal_failed' || current.reason !== 'permanent_non_acceptance' || uncertain ||
          evidence.kind !== 'definite_non_acceptance' || current.submissions >= submissionLimit ||
          now + retryDelayMs >= Date.parse(intent.paid_at) + recoveryMs || references.length) return null;
      disposition = 'retry_scheduled';
    } else if (action === 'reconcile_accepted') {
      if (current.state !== 'reconciliation_hold' || evidence.kind !== 'confirmed_provider_acceptance' ||
          observed.some(entry => entry.outcome === 'conflicting_evidence') ||
          !opaqueReference(evidence.providerReference) ||
          references.some(reference => reference !== evidence.providerReference)) return null;
      providerReference = evidence.providerReference;
      disposition = 'provider_accepted';
    } else {
      if (evidence.kind !== 'close_without_send') return null;
      disposition = 'closed_without_send';
    }
    return { caseDigest, bindingVersion, providerReference, disposition,
      evidenceDigest: hash([evidence.id, evidence.version, evidence.kind, providerReference]) };
  }

  function sameProposal(p, eligibility) {
    return eligibility && p.case_digest === eligibility.caseDigest &&
      p.binding_version === eligibility.bindingVersion && p.evidence_digest === eligibility.evidenceDigest;
  }

  function show(item) {
    const { intent, current, uncertain, adjudicated, escalation } = item;
    const responded = response.get(intent.id, escalation.revision);
    return {
      intentId: intent.id, invoiceNumber: intent.invoice_number, revision: current.revision,
      state: adjudicated?.disposition ?? current.state, reason: current.reason, recipient: '[redacted]',
      submissions: current.submissions, uncertain,
      escalation: { responseTarget, openedAt: escalation.recorded_at,
        respondedAt: responded?.responded_at ?? null, adjudicatedAt: adjudicated?.executed_at ?? null },
    };
  }

  function run(action, session, input, operation) {
    requiredTransaction(db);
    const transact = db.transaction(() => {
      const now = clock();
      if (!Number.isSafeInteger(now) || !input || !id(input.organisationId)) return refused;
      const actorId = sessionActor(session, now);
      const actor = authority(actorId, input.organisationId, action, now);
      return actor ? operation(actor, now, input.organisationId) : refused;
    });
    return action === 'investigate' ? transact() : transact.immediate();
  }

  function loadProposal(input, org) {
    const receiptScoped = Object.hasOwn(input, 'intentId');
    if (!exactFields(input, receiptScoped ? ['organisationId','intentId','proposalId','commandKey']
      : ['organisationId','proposalId','commandKey']) || !id(input.proposalId) || !id(input.commandKey) ||
      (receiptScoped && !id(input.intentId))) return null;
    const p = proposal.get(input.proposalId);
    return p?.organisation_id === org && (!receiptScoped || p.intent_id === input.intentId) ? p : null;
  }

  function revalidate(p, org, now, expectedAction) {
    const proposer = authority(p.proposer_id, org, 'propose', now);
    const item = getCase(org, p.intent_id);
    if (proposer?.version !== p.authority_version || item?.current.revision !== p.receipt_revision ||
        item.intent.payment_ref !== p.financial_reference || p.action !== expectedAction) return null;
    return eligibility(item, p.action, p.evidence_id, now);
  }

  return {
    list(session, input) {
      return run('investigate', session, input, (_actor, _now, org) => {
        const paged = Object.hasOwn(input, 'cursor');
        if (!exactFields(input, paged ? ['organisationId','cursor'] : ['organisationId']) ||
            (paged && !id(input.cursor))) return refused;
        const cursor = paged ? getIntent.get(org, input.cursor) : null;
        if (paged && !cursor?.exact_finance) return refused;
        const page = listIntents.all(org, cursor?.paid_at ?? null, cursor?.paid_at ?? null, cursor?.id ?? null);
        const cases = page.slice(0, 100).map(row => getCase(org, row.id)).filter(Boolean).map(show);
        return { cases, ...(page.length > 100 ? { nextCursor: page[99].id } : {}) };
      });
    },

    detail(session, input) {
      return run('investigate', session, input, (actor, now, org) => {
        if (!exactFields(input, ['organisationId','intentId']) || !id(input.intentId)) return refused;
        const item = getCase(org, input.intentId);
        if (!item) return refused;
        const { revision } = item.current;
        const approve = authority(actor.id, org, 'approve', now);
        const execute = authority(actor.id, org, executionPermission, now);
        const available = [
          ['close_without_send', `receipt:${revision}`],
          ['retry_definite', `provider:${revision}`],
          ['reconcile_accepted', `provider:${revision}`],
        ];
        const options = authority(actor.id, org, 'propose', now) ? available
          .filter(([action, evidence]) => eligibility(item, action, evidence, now))
          .map(([action,evidenceId]) => ({ action, evidenceId })) : [];
        const proposals = item.adjudicated ? [] : caseProposals.all(org, input.intentId, revision).map(p => ({
          id: p.id, action: p.action, approved: Boolean(p.approver_id),
          canApprove: Boolean(approve && p.proposer_id !== actor.id && !p.approver_id),
          canExecute: Boolean(approve && execute && p.approver_id === actor.id),
        }));
        const record = show(item);
        return { case: record, options, proposals, canAcknowledge: Boolean(approve && record.escalation.respondedAt === null) };
      });
    },

    propose(session, input) {
      return run('propose', session, input, (actor, now, org) => {
        if (!exactFields(input, ['organisationId','intentId','commandKey','evidenceId','action','expectedRevision']) ||
            !id(input.intentId) || !id(input.commandKey) || !id(input.evidenceId) ||
            !actions.has(input.action) || !Number.isSafeInteger(input.expectedRevision)) return refused;
        const item = getCase(org, input.intentId);
        if (item?.current.revision !== input.expectedRevision) return refused;
        const eligible = eligibility(item, input.action, input.evidenceId, now);
        if (!eligible) return refused;
        const prior = proposalByKey.get(actor.id, input.commandKey);
        if (prior) return prior.organisation_id === org && prior.intent_id === input.intentId &&
          prior.action === input.action && prior.evidence_id === input.evidenceId &&
          prior.authority_version === actor.version && sameProposal(prior, eligible)
          ? { outcome: 'replay', proposalId: prior.id } : refused;
        const proposalId = randomUUID();
        addProposal.run({ id: proposalId, intent_id: item.intent.id, organisation_id: org,
          receipt_revision: item.current.revision, financial_reference: item.intent.payment_ref,
          case_digest: eligible.caseDigest, binding_version: eligible.bindingVersion,
          evidence_id: input.evidenceId, evidence_digest: eligible.evidenceDigest, action: input.action,
          proposer_id: actor.id, authority_version: actor.version, command_key: input.commandKey, created_at: now });
        return { outcome: 'proposed', proposalId };
      });
    },

    approve(session, input) {
      return run('approve', session, input, (actor, now, org) => {
        const p = loadProposal(input, org);
        if (!p || p.proposer_id === actor.id || !sameProposal(p, revalidate(p, org, now, p.action))) return refused;
        const prior = approval.get(p.id);
        if (prior) return prior.approver_id === actor.id && prior.command_key === input.commandKey &&
          prior.authority_version === actor.version ? { outcome: 'replay', proposalId: p.id } : refused;
        if (approvalByKey.get(actor.id, input.commandKey)) return refused;
        addApproval.run(p.id, actor.id, actor.version, input.commandKey, now);
        return { outcome: 'approved', proposalId: p.id };
      });
    },

    execute(session, input) {
      return run(executionPermission, session, input, (actor, now, org) => {
        const p = loadProposal(input, org);
        if (!p || p.proposer_id === actor.id) return refused;
        const accepted = approval.get(p.id);
        const proposer = authority(p.proposer_id, org, 'propose', now);
        const approver = authority(actor.id, org, 'approve', now);
        if (accepted?.approver_id !== actor.id || accepted.authority_version !== approver?.version ||
            approver.version !== actor.version ||
            proposer?.version !== p.authority_version) return refused;
        const prior = execution.get(p.intent_id, p.receipt_revision);
        if (prior) return prior.proposal_id === p.id && prior.executor_id === actor.id && prior.command_key === input.commandKey
          ? { outcome: 'replay', proposalId: p.id, disposition: prior.disposition } : refused;
        if (executionByKey.get(actor.id, input.commandKey)) return refused;
        const eligible = revalidate(p, org, now, p.action);
        if (!sameProposal(p, eligible)) return refused;
        addExecution.run(p.id, p.intent_id, p.receipt_revision, actor.id, input.commandKey,
          eligible.disposition, eligible.providerReference, now);
        if (p.action === 'retry_definite') {
          const intent = getIntent.get(org, p.intent_id);
          const result = queue.retryAdjudicated({ intentId: p.intent_id, organisationId: org,
            jobId: intent.queue_job_id, generation: intent.generation,
            expectedRevision: p.receipt_revision, workerId: actor.id }, p.id);
          if (result.state !== 'retry_wait') throw new Error('Receipt adjudication did not schedule an eligible retry.');
        }
        return { outcome: 'executed', proposalId: p.id, disposition: eligible.disposition };
      });
    },

    acknowledge(session, input) {
      return run('approve', session, input, (actor, now, org) => {
        if (!exactFields(input, ['organisationId','intentId','commandKey','expectedRevision']) ||
            !id(input.intentId) || !id(input.commandKey) || !Number.isSafeInteger(input.expectedRevision)) return refused;
        const item = getCase(org, input.intentId);
        if (item?.current.revision !== input.expectedRevision) return refused;
        const prior = response.get(item.intent.id, item.escalation.revision);
        if (prior) return prior.actor_id === actor.id && prior.command_key === input.commandKey
          ? { outcome: 'replay', respondedAt: prior.responded_at } : refused;
        if (responseByKey.get(actor.id, input.commandKey)) return refused;
        addResponse.run(item.intent.id, item.escalation.revision, actor.id, input.commandKey, now, responseTarget);
        return { outcome: 'acknowledged', respondedAt: now };
      });
    },
  };
}

// This receipt-specific grant store does not alter Founder or general
// billing permissions. Provisioning individual grants remains out of band.
export function installPlatformReceiptOperatorRoutes(app, { db, platform, queue, inspectBinding }) {
  installPlatformReceiptOperatorSchema(db);
  db.exec(`CREATE TABLE IF NOT EXISTS platform_receipt_operator_entitlements (
    actor_id TEXT NOT NULL REFERENCES platform_users(id),
    organisation_id TEXT NOT NULL REFERENCES organisations(id),
    individual INTEGER NOT NULL CHECK(individual IN (0,1)),
    status TEXT NOT NULL CHECK(status IN ('active','revoked')),
    revision INTEGER NOT NULL CHECK(revision >= 1),
    expires_at INTEGER NOT NULL,
    permissions_json TEXT NOT NULL CHECK(json_valid(permissions_json)),
    PRIMARY KEY(actor_id,organisation_id)
  ) STRICT;`);
  const grant = db.prepare(`SELECT u.id,u.role,u.status AS user_status,u.revision AS user_revision,u.grants_json,
    e.individual,e.status,e.revision,e.expires_at,e.permissions_json
    FROM platform_users u JOIN platform_receipt_operator_entitlements e ON e.actor_id=u.id
    WHERE u.id=? AND e.organisation_id=?`);
  const outcome = db.prepare(`SELECT outcome,provider_reference FROM platform_receipt_transport_outcomes
    WHERE intent_id=? AND queue_revision=?`);
  const permissions = new Set(['investigate','propose','approve','execute']);
  function resolveAuthority(actorId, organisationId) {
    const row = grant.get(actorId, organisationId);
    if (!row || !['billing','admin','custom'].includes(row.role) || row.individual !== 1) return null;
    const billing = JSON.parse(row.grants_json);
    const receiptPermissions = JSON.parse(row.permissions_json);
    if (!Array.isArray(billing) || !Array.isArray(receiptPermissions) ||
        !receiptPermissions.every(permission => permissions.has(permission))) return null;
    return {
      id: row.id, kind: 'platform-individual', shared: false,
      active: row.user_status === 'active' && row.status === 'active', expiresAt: row.expires_at,
      version: hash(row), billingRead: billing.includes('billing.read'), billingEdit: billing.includes('billing.edit'),
      receiptPermissions, organisations: [organisationId],
    };
  }

  function verifyEvidence({ evidenceId, action, scope, caseDigest }) {
    const base = { id: evidenceId, caseDigest, verified: true, conflicting: false, version: 'receipt-ledger-v1' };
    if (action === 'close_without_send' && evidenceId === `receipt:${scope.receiptRevision}`) {
      return { ...base, kind: 'close_without_send' };
    }
    // HTTP callers can reference only existing append-only, exact-revision
    // evidence. There is no route to assert arbitrary provider evidence.
    if (evidenceId !== `provider:${scope.receiptRevision}`) return null;
    const observed = outcome.get(scope.intentId, scope.receiptRevision);
    if (action === 'retry_definite' && observed?.outcome === 'permanent_rejection') {
      return { ...base, kind: 'definite_non_acceptance' };
    }
    if (action === 'reconcile_accepted' && observed?.outcome === 'accepted') {
      return { ...base, kind: 'confirmed_provider_acceptance', providerReference: observed.provider_reference };
    }
    return null;
  }

  const operator = createPlatformReceiptOperator({
    db, queue, authenticate: platform.receiptPrincipal, resolveAuthority, inspectBinding, verifyEvidence,
    executionPermission: 'execute',
  });
  const billing = '/api/operator/billing';
  const base = billing + '/receipts/:organisationId';
  const scoped = req => ({ organisationId: req.params.organisationId });
  const handle = (method, shape) => (req, res) => {
    try {
      const result = operator[method](req, shape(req));
      if (result.outcome === 'refused') return res.status(403).json({ ok: false, error: 'Receipt action unavailable.' });
      return res.status(result.outcome === 'proposed' ? 201 : 200).json({ ok: true, ...result });
    } catch {
      return res.status(503).json({ ok: false, error: 'Receipt processing unavailable.' });
    }
  };
  function listing(req) {
    const query = req.query;
    if (!Object.keys(query).length) return scoped(req);
    return { ...scoped(req), cursor: exactFields(query, ['cursor']) ? query.cursor : null };
  }
  const bodyKeys = (body, fields) => body && typeof body === 'object' && !Array.isArray(body) && exactFields(body, fields)
    ? Object.fromEntries(fields.map(key => [key, body[key]])) : { invalid: true };
  const caseInput = (req, fields) => ({ ...scoped(req), intentId: req.params.intentId, ...bodyKeys(req.body, fields) });
  const decision = req => ({ ...caseInput(req, ['commandKey']), proposalId: req.params.proposalId });
  const scopes = db.prepare(`SELECT e.organisation_id AS id,COALESCE(o.display_name,o.name) AS label
    FROM platform_receipt_operator_entitlements e JOIN organisations o ON o.id=e.organisation_id
    WHERE e.actor_id=? ORDER BY label,e.organisation_id`);
  const readScopes = db.transaction(req => {
    const now = Date.now();
    const actor = platform.receiptPrincipal(req);
    if (!actor || !Number.isSafeInteger(actor.expiresAt) || actor.expiresAt <= now) return [];
    return scopes.all(actor.id).filter(({ id }) => {
      const grant = attestation(() => resolveAuthority(actor.id, id));
      return grant?.active && grant.expiresAt > now && grant.billingRead && grant.receiptPermissions.includes('investigate');
    });
  });
  app.get(billing + '/receipt-scopes', platform.identity, (req,res) => {
    const organisations = readScopes(req);
    if (!organisations.length) return res.status(403).json({ ok: false, error: 'Receipt action unavailable.' });
    return res.json({ ok: true, organisations });
  });
  app.get(base + '/:intentId', platform.identity,
    handle('detail', req => ({ ...scoped(req), intentId: req.params.intentId })));
  app.get(base, platform.identity, handle('list', listing));
  app.get(billing + '/receipt-attention/:organisationId', platform.identity, handle('list', listing));
  app.post(base + '/:intentId/acknowledge', platform.identity,
    handle('acknowledge', req => caseInput(req, ['expectedRevision','commandKey'])));
  app.post(base + '/:intentId/proposals', platform.identity,
    handle('propose', req => caseInput(req, ['action','evidenceId','expectedRevision','commandKey'])));
  app.post(base + '/:intentId/proposals/:proposalId/approve', platform.identity, handle('approve', decision));
  app.post(base + '/:intentId/proposals/:proposalId/execute', platform.identity, handle('execute', decision));
}
