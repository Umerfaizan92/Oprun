import { applicationIsolation, isolationBlocked } from './application-isolation.js';
// Receipt-only state and fencing for a transaction-aware queue adapter.
// The accepted intent and initial receipt event remain immutable.
const type = 'platform.receipt_deliver';
const recoveryMs = 24 * 60 * 60 * 1000;
const minimumRetryMs = 30_000;
const maximumRetryMs = 3_600_000;
const maxSubmissions = 5;
const terminal = new Set(['accepted', 'blocked', 'terminal_failed', 'reconciliation_hold']);
const refused = Object.freeze({ outcome: 'refused' });

export function installPlatformReceiptQueueSchema(db) {
  if (db.inTransaction || !db.pragma('foreign_keys', { simple: true })) {
    throw new Error('Receipt queue schema requires an idle foreign-key-enabled connection.');
  }
  db.prepare('SELECT id FROM platform_receipt_intents LIMIT 0').all();
  db.transaction(() => {
    db.exec(`
    CREATE TABLE IF NOT EXISTS platform_receipt_queue_events (
      intent_id TEXT NOT NULL REFERENCES platform_receipt_intents(id),
      revision INTEGER NOT NULL CHECK (revision >= 2),
      from_state TEXT NOT NULL,
      state TEXT NOT NULL CHECK (state IN
        ('claimed','submitting','retry_wait','blocked','accepted','terminal_failed','reconciliation_hold')),
      epoch INTEGER NOT NULL CHECK (epoch >= 0),
      worker_id TEXT,
      lease_until INTEGER,
      due_at INTEGER,
      submissions INTEGER NOT NULL CHECK (submissions BETWEEN 0 AND 5),
      recorded_at INTEGER NOT NULL,
      reason TEXT NOT NULL CHECK (reason IN ('claimed','renewed','submitting','binding_unavailable',
        'pre_submission_failure','definite_non_acceptance','permanent_non_acceptance','uncertain',
        'submission_lease_expired','window_expired','submission_budget_exhausted','accepted')),
      PRIMARY KEY (intent_id, revision),
      CHECK (
        (state IN ('claimed','submitting') AND worker_id IS NOT NULL AND lease_until > recorded_at
          AND lease_until IS NOT NULL AND due_at IS NULL)
        OR
        (state = 'retry_wait' AND worker_id IS NULL AND lease_until IS NULL AND due_at > recorded_at
          AND due_at IS NOT NULL)
        OR
        (state IN ('blocked','accepted','terminal_failed','reconciliation_hold')
          AND worker_id IS NULL AND lease_until IS NULL AND due_at IS NULL)
      )
    ) STRICT;
    DROP TRIGGER IF EXISTS platform_receipt_queue_events_validate;
    CREATE TRIGGER platform_receipt_queue_events_validate
    BEFORE INSERT ON platform_receipt_queue_events
    WHEN EXISTS (SELECT 1 FROM platform_receipt_queue_events WHERE intent_id=NEW.intent_id AND revision=NEW.revision)
      OR NOT EXISTS (SELECT 1 FROM platform_receipt_intents r JOIN platform_receipt_events e
        ON e.intent_id=r.id AND e.revision=r.revision WHERE r.id=NEW.intent_id AND r.state='queued')
      OR NEW.revision != COALESCE((SELECT max(revision) FROM platform_receipt_queue_events WHERE intent_id=NEW.intent_id), 1)+1
      OR NEW.from_state != COALESCE((SELECT state FROM platform_receipt_queue_events
        WHERE intent_id=NEW.intent_id ORDER BY revision DESC LIMIT 1), 'queued')
      OR NOT (
        (NEW.from_state IN ('queued','retry_wait') AND NEW.state IN ('claimed','terminal_failed','reconciliation_hold'))
        OR (NEW.from_state='claimed' AND NEW.state IN ('claimed','submitting','retry_wait','blocked','terminal_failed','reconciliation_hold'))
        OR (NEW.from_state='submitting' AND NEW.state IN
          ('submitting','accepted','retry_wait','terminal_failed','reconciliation_hold'))
        OR (NEW.from_state='terminal_failed' AND NEW.state='retry_wait' AND NEW.reason='definite_non_acceptance')
      )
    BEGIN SELECT RAISE(ABORT, 'Invalid or duplicate receipt queue event'); END;
    CREATE TRIGGER IF NOT EXISTS platform_receipt_queue_events_no_update
    BEFORE UPDATE ON platform_receipt_queue_events
    BEGIN SELECT RAISE(ABORT, 'Receipt queue history is immutable'); END;
    CREATE TRIGGER IF NOT EXISTS platform_receipt_queue_events_no_delete
    BEFORE DELETE ON platform_receipt_queue_events
    BEGIN SELECT RAISE(ABORT, 'Receipt queue history is immutable'); END;
    `);
  }).immediate();
}

function sync(value) {
  if (typeof value?.then === 'function') throw new TypeError('Receipt queue dependencies must be synchronous.');
  return value;
}

const identityOf = ({ intentId, organisationId, jobId, generation }) => ({ intentId, organisationId, jobId, generation });
const identifier = value => typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(value);

/**
 * Internal adapter contract: readJob and persistTransition are local and
 * synchronous. The adapter must use the same SQLite connection and CAS on the
 * previous receipt revision. The worker entitlement is checked on every call.
 * canSubmit revalidates the immutable sealed binding before a marker is written.
 * External I/O may begin only after a successful beginSubmission has returned.
 */
export function createPlatformReceiptQueue({ db, adapter, authorize, canSubmit, clock = Date.now, leaseMs = 60_000 }) {
  if (typeof authorize !== 'function' || typeof canSubmit !== 'function' ||
      typeof adapter?.readJob !== 'function' || typeof adapter?.persistTransition !== 'function' ||
      !Number.isSafeInteger(leaseMs) || leaseMs < 1) {
    throw new TypeError('Invalid platform receipt queue dependencies.');
  }
  const match = db.prepare(`SELECT r.sealed_inputs, r.paid_at, r.invoice_id, r.invoice_number,
    r.amount_cents, r.currency, r.payment_ref FROM platform_receipt_intents r
    JOIN platform_receipt_events e ON e.intent_id=r.id AND e.revision=r.revision AND e.to_state=r.state
    JOIN platform_invoices i ON i.id=r.invoice_id AND i.organisation_id=r.organisation_id
    WHERE r.id=? AND r.organisation_id=? AND r.queue_job_id=? AND r.generation=? AND r.state='queued'
      AND i.status='paid' AND i.payment_ref=r.payment_ref AND i.paid_at=r.paid_at
      AND i.number=r.invoice_number AND i.total_cents=r.amount_cents`);
  const latest = db.prepare(`SELECT revision, state, epoch, worker_id AS workerId, lease_until AS leaseUntil,
    due_at AS dueAt, submissions, recorded_at AS recordedAt,
    EXISTS (SELECT 1 FROM platform_receipt_queue_events h WHERE h.intent_id=e.intent_id
      AND h.reason IN ('uncertain','submission_lease_expired')) AS unresolved
    FROM platform_receipt_queue_events e
    WHERE intent_id=? ORDER BY revision DESC LIMIT 1`);
  const insert = db.prepare(`INSERT INTO platform_receipt_queue_events
    (intent_id, revision, from_state, state, epoch, worker_id, lease_until, due_at, submissions, recorded_at, reason)
    VALUES (@intentId, @revision, @fromState, @state, @epoch, @workerId, @leaseUntil, @dueAt, @submissions, @recordedAt, @reason)`);

  const execute = db.transaction((operation, request, decide) => {
    if (!request || !identifier(request.intentId) || !identifier(request.organisationId) ||
        !identifier(request.jobId) || !identifier(request.workerId) ||
        !Number.isSafeInteger(request.generation) || request.generation < 1 ||
        !Number.isSafeInteger(request.expectedRevision) || request.expectedRevision < 1) return refused;
    const identity = Object.freeze(identityOf(request));
    const intent = match.get(identity.intentId, identity.organisationId, identity.jobId, identity.generation);
    if (!intent) return refused;
    const paidAt = Date.parse(intent.paid_at);
    const now = clock();
    if (!Number.isSafeInteger(now) || !Number.isSafeInteger(now + leaseMs) ||
        !Number.isFinite(paidAt)) throw new Error('Invalid platform receipt clock.');
    const current = latest.get(identity.intentId) ?? {
      revision: 1, state: 'queued', epoch: 0, workerId: null, leaseUntil: null,
      dueAt: null, submissions: 0, recordedAt: paidAt, unresolved: 0,
    };
    if (now < current.recordedAt || current.revision !== request.expectedRevision ||
        sync(authorize({ operation, identity, workerId: request.workerId, state: current.state })) !== true) return refused;
    const job = sync(adapter.readJob(identity));
    if (job?.id !== identity.jobId || job.type !== type || job.organisationId !== identity.organisationId ||
        job.revision !== current.revision || job.payload?.intentId !== identity.intentId ||
        job.payload.generation !== identity.generation || Object.keys(job.payload).length !== 2) return refused;
    const transition = decide({
      current, now, deadline: paidAt + recoveryMs, identity, intent, request,
    });
    if (!transition) return refused;

    const event = {
      intentId: identity.intentId, revision: current.revision + 1, fromState: current.state,
      epoch: current.epoch, submissions: current.submissions, recordedAt: now,
      workerId: null, leaseUntil: null, dueAt: null, ...transition,
    };
    insert.run(event);
    if (sync(adapter.persistTransition(identity, current.revision, Object.freeze({ ...event }))) !== true) {
      throw new Error('Receipt queue revision was not persisted.');
    }
    const result = { outcome: 'transitioned', state: event.state, revision: event.revision,
      reason: event.reason, submissions: event.submissions, dueAt: event.dueAt };
    if (event.workerId) result.claim = {
      ...identity, workerId: event.workerId, epoch: event.epoch, expectedRevision: event.revision, leaseUntil: event.leaseUntil,
    };
    return result;
  });

  function transition(operation, request, decide) {
    if (db.inTransaction || !db.pragma('foreign_keys', { simple: true })) {
      throw new Error('Receipt transitions require their own foreign-key-enabled transaction.');
    }
    return execute.immediate(operation, request, decide);
  }

  function validClaim({ current, request, now }) {
    return ['claimed', 'submitting'].includes(current.state) &&
      current.workerId === request.workerId && current.epoch === request.epoch &&
      current.leaseUntil === request.leaseUntil && now < current.leaseUntil;
  }

  function exhaustedState(current) {
    return current.unresolved ? 'reconciliation_hold' : 'terminal_failed';
  }

  function withinBudget({ current, now, deadline }) {
    if (now >= deadline) return { state: exhaustedState(current), reason: 'window_expired' };
    if (current.submissions >= maxSubmissions) {
      return { state: exhaustedState(current), reason: 'submission_budget_exhausted' };
    }
    return null;
  }

  function retry(context, reason, retryAfterMs) {
    const exhausted = withinBudget(context);
    if (exhausted) return exhausted;
    const { current, now, deadline } = context;
    const backoff = minimumRetryMs * 2 ** Math.min(Math.max(current.epoch - 1, 0), 7);
    const requested = Number.isSafeInteger(retryAfterMs) && retryAfterMs >= 0 ? retryAfterMs : 0;
    const dueAt = now + Math.min(maximumRetryMs, Math.max(backoff, requested));
    return dueAt < deadline
      ? { state: 'retry_wait', reason, dueAt }
      : { state: exhaustedState(current), reason: 'window_expired' };
  }

  return {
    claim(request) {
      return transition('claim', request, context => {
        const { current, now, deadline } = context;
        if (terminal.has(current.state) || current.state === 'submitting' ||
            (current.state === 'claimed' && now < current.leaseUntil)) return null;
        const exhausted = withinBudget(context);
        if (exhausted) return exhausted;
        if (current.state === 'retry_wait' && now < current.dueAt) return null;
        return { state: 'claimed', reason: 'claimed', workerId: request.workerId,
          epoch: current.epoch + 1, leaseUntil: Math.min(now + leaseMs, deadline) };
      });
    },

    renew(request) {
      return transition('renew', request, context => {
        const { current, now, deadline } = context;
        if (!validClaim(context) || now >= deadline) return null;
        return { state: current.state, reason: 'renewed', workerId: current.workerId,
          leaseUntil: Math.min(now + leaseMs, deadline) };
      });
    },

    beginSubmission(request, prepare) {
      return transition('beginSubmission', request, context => {
        const { current, identity, intent } = context;
        if (!validClaim(context) || current.state !== 'claimed') return null;
        const exhausted = withinBudget(context);
        if (exhausted) return exhausted;
        if (sync(canSubmit({ identity, sealedInputs: intent.sealed_inputs, workerId: current.workerId })) !== true) {
          return { state: current.unresolved ? 'reconciliation_hold' : 'blocked', reason: 'binding_unavailable' };
        }
        const prepared = prepare ? sync(prepare(context)) : true;
        if (prepared === 'pre-submission-failure') return retry(context, 'pre_submission_failure');
        if (prepared !== true) {
          return { state: current.unresolved ? 'reconciliation_hold' : 'blocked', reason: 'binding_unavailable' };
        }
        return { state: 'submitting', reason: 'submitting', workerId: current.workerId,
          leaseUntil: current.leaseUntil, submissions: current.submissions + 1 };
      });
    },

    // A pure check immediately before the adapter call, under current authority.
    // The transport must invoke synchronously after this check, before awaiting anything.
    inspectSubmission(request, inspect) {
      let inspected = false;
      transition('inspectSubmission', request, context => {
        if (validClaim(context) && context.current.state === 'submitting' &&
            sync(canSubmit({ identity: context.identity, sealedInputs: context.intent.sealed_inputs,
              workerId: context.current.workerId })) === true) {
          const validUntil = sync(inspect(context));
          const observed = clock();
          inspected = Number.isSafeInteger(observed) && observed >= context.now &&
            observed < context.current.leaseUntil && observed < context.deadline &&
            (validUntil === true || (Number.isSafeInteger(validUntil) && observed < validUntil));
        }
        return null;
      });
      return inspected;
    },

    finish(request, outcome, retryAfterMs, evidence) {
      return transition('finish', request, context => {
        if (!validClaim(context)) return null;
        if (context.current.state === 'claimed') {
          if (outcome !== 'pre-submission-failure') return null;
          sync(evidence?.record?.(context));
          return retry(context, 'pre_submission_failure', retryAfterMs);
        }
        const uncertain = reason => {
          const next = retry(context, reason, retryAfterMs);
          if (next.state === 'retry_wait' && sync(evidence?.canRecover?.(context, next.dueAt)) === true) {
            return next;
          }
          return { state: 'reconciliation_hold', reason };
        };
        let next;
        switch (outcome) {
          case 'accepted': next = { state: 'accepted', reason: 'accepted' }; break;
          case 'uncertain': next = uncertain('uncertain'); break;
          case 'definite-retry': next = context.current.unresolved ? uncertain('uncertain')
            : retry(context, 'definite_non_acceptance', retryAfterMs); break;
          case 'definite-terminal': next = context.current.unresolved
            ? { state: 'reconciliation_hold', reason: 'uncertain' }
            : { state: 'terminal_failed', reason: 'permanent_non_acceptance' }; break;
          default: return null;
        }
        sync(evidence?.record?.(context));
        return next;
      });
    },

    recover(request, evidence) {
      return transition('recover', request, context => {
        const { current, now } = context;
        if (terminal.has(current.state)) return null;
        if (current.state === 'submitting') {
          if (now < current.leaseUntil) return null;
          const next = retry(context, 'submission_lease_expired');
          const safe = next.state === 'retry_wait' && sync(evidence?.canRecover?.(context, next.dueAt)) === true;
          sync(evidence?.record?.(context));
          return safe ? next
            : { state: 'reconciliation_hold', reason: 'submission_lease_expired' };
        }
        if (current.state === 'claimed' && now < current.leaseUntil) return null;
        return withinBudget(context);
      });
    },

    // Called only inside the operator service transaction, after it has
    // revalidated both people and appended the exact execution record.
    retryAdjudicated(request, proposalId) {
      if (!db.inTransaction || !db.pragma('foreign_keys', { simple: true })) {
        throw new Error('Adjudicated retry requires the operator transaction.');
      }
      const approved = db.prepare(`SELECT 1 FROM platform_receipt_operator_executions x
        JOIN platform_receipt_operator_proposals p ON p.id=x.proposal_id
        JOIN platform_receipt_operator_approvals a ON a.proposal_id=p.id
        WHERE p.id=? AND p.intent_id=? AND p.organisation_id=? AND p.receipt_revision=?
          AND p.action='retry_definite' AND p.proposer_id<>a.approver_id
          AND a.approver_id=x.executor_id AND x.executor_id=?`)
        .get(proposalId, request.intentId, request.organisationId, request.expectedRevision, request.workerId);
      if (!approved) return refused;
      return execute.immediate('operatorRetry', request, context => {
        if (context.current.state !== 'terminal_failed' || context.current.unresolved ||
            context.current.submissions >= maxSubmissions ||
            context.now + minimumRetryMs >= context.deadline) return null;
        return { state: 'retry_wait', reason: 'definite_non_acceptance', dueAt: context.now + minimumRetryMs };
      });
    },

    adminRetry() { return refused; },
    adminCancel() { return refused; },
  };
}

// RR-INT-02 uses the existing shared table. Retain the RR-INT-01 pending
// row as stable identity/provenance. Its trigger writes the shared row inside
// the same financial transaction, even for an already open capture writer.
function installSharedReceiptJobs(db) {
  installPlatformReceiptQueueSchema(db);
  db.prepare('SELECT id FROM platform_receipt_pending_work LIMIT 0').all();
  db.transaction(() => {
    if (!db.pragma('table_info(background_jobs)').some(column => column.name === 'receipt_revision')) {
      db.exec('ALTER TABLE background_jobs ADD COLUMN receipt_revision INTEGER');
    }
    db.exec(`
      CREATE TRIGGER IF NOT EXISTS receipt_shared_job_adopt_new
      AFTER INSERT ON platform_receipt_pending_work
      BEGIN
        INSERT INTO background_jobs
          (id,type,organisation_id,payload_json,idempotency_key,max_attempts,run_at,created_at,updated_at,receipt_revision)
        SELECT NEW.id,NEW.job_type,NEW.organisation_id,NEW.payload_json,NEW.idempotency_key,5,
          i.paid_at,i.paid_at,i.paid_at,1
        FROM platform_receipt_settlement_writers w JOIN platform_invoices i ON i.id=w.invoice_id
        WHERE w.intent_id=NEW.intent_id AND w.organisation_id=NEW.organisation_id AND i.status='paid';
        SELECT CASE WHEN changes()!=1 THEN RAISE(ABORT,'Receipt shared job was not written') END;
      END;

      CREATE TRIGGER IF NOT EXISTS receipt_shared_job_insert
      BEFORE INSERT ON background_jobs
      WHEN NEW.type='platform.receipt_deliver' AND (
        NEW.receipt_revision IS NOT 1 OR NEW.status!='queued' OR NEW.attempts!=0 OR NEW.max_attempts!=5
        OR NEW.locked_by IS NOT NULL OR NEW.locked_until IS NOT NULL
        OR EXISTS (SELECT 1 FROM background_jobs b WHERE b.id=NEW.id OR b.idempotency_key=NEW.idempotency_key)
        OR NOT EXISTS (SELECT 1 FROM platform_receipt_pending_work p WHERE p.id=NEW.id
          AND p.job_type=NEW.type AND p.organisation_id=NEW.organisation_id
          AND p.payload_json=NEW.payload_json AND p.idempotency_key=NEW.idempotency_key)
      )
      BEGIN SELECT RAISE(ABORT,'Invalid or duplicate managed receipt job'); END;

      CREATE TRIGGER IF NOT EXISTS receipt_shared_job_update
      BEFORE UPDATE ON background_jobs
      WHEN (OLD.type='platform.receipt_deliver' OR NEW.type='platform.receipt_deliver') AND (
        NEW.id IS NOT OLD.id OR NEW.type IS NOT OLD.type OR NEW.organisation_id IS NOT OLD.organisation_id
        OR NEW.payload_json IS NOT OLD.payload_json OR NEW.idempotency_key IS NOT OLD.idempotency_key
        OR NEW.max_attempts IS NOT OLD.max_attempts OR NEW.created_at IS NOT OLD.created_at
        OR NEW.last_error IS NOT NULL OR NEW.result_json IS NOT NULL
        OR NEW.receipt_revision IS NOT OLD.receipt_revision+1
        OR NOT EXISTS (SELECT 1 FROM platform_receipt_pending_work p
          JOIN platform_receipt_queue_events e ON e.intent_id=p.intent_id
          WHERE p.id=OLD.id AND e.revision=NEW.receipt_revision AND e.submissions=NEW.attempts
            AND NEW.status=CASE e.state WHEN 'claimed' THEN 'running' WHEN 'submitting' THEN 'running'
              WHEN 'retry_wait' THEN 'queued' WHEN 'accepted' THEN 'succeeded' ELSE 'cancelled' END
            AND NEW.locked_by IS e.worker_id
            AND NEW.locked_until IS strftime('%Y-%m-%dT%H:%M:%fZ',e.lease_until/1000.0,'unixepoch')
            AND NEW.run_at IS strftime('%Y-%m-%dT%H:%M:%fZ',COALESCE(e.due_at,e.recorded_at)/1000.0,'unixepoch')
            AND NEW.updated_at IS strftime('%Y-%m-%dT%H:%M:%fZ',e.recorded_at/1000.0,'unixepoch')
            AND NEW.finished_at IS CASE WHEN NEW.status IN ('succeeded','cancelled') THEN NEW.updated_at ELSE NULL END)
      )
      BEGIN SELECT RAISE(ABORT,'Managed receipt transition required'); END;

      CREATE TRIGGER IF NOT EXISTS receipt_shared_job_delete
      BEFORE DELETE ON background_jobs WHEN OLD.type='platform.receipt_deliver'
      BEGIN SELECT RAISE(ABORT,'Managed receipt job is durable'); END;
      CREATE TRIGGER IF NOT EXISTS receipt_shared_pending_no_update
      BEFORE UPDATE ON platform_receipt_pending_work
      BEGIN SELECT RAISE(ABORT,'Managed receipt identity is immutable'); END;
      CREATE TRIGGER IF NOT EXISTS receipt_shared_pending_no_delete
      BEFORE DELETE ON platform_receipt_pending_work
      BEGIN SELECT RAISE(ABORT,'Managed receipt identity is immutable'); END;
    `);
  }).immediate();
}

const sharedStatus = { claimed: 'running', submitting: 'running', retry_wait: 'queued', accepted: 'succeeded' };
const iso = ms => new Date(ms).toISOString();

export function registerPlatformReceiptWorker({ db, jobQueue, clock = Date.now, transportFactory,
  dispatchEnabled = Boolean(transportFactory), processingEnabled = true }) {
  if (applicationIsolation()) throw isolationBlocked();
  installSharedReceiptJobs(db);
  const workerId = jobQueue.stats().worker;
  const pending = db.prepare(`SELECT p.*,r.paid_at,
    EXISTS(SELECT 1 FROM platform_receipt_queue_events e WHERE e.intent_id=p.intent_id) AS has_history,
    (r.organisation_id=p.organisation_id AND r.queue_job_id=p.id AND r.generation=p.generation
      AND r.state='queued') AS exact_intent
    FROM platform_receipt_pending_work p JOIN platform_receipt_intents r ON r.id=p.intent_id
    LEFT JOIN background_jobs b ON b.id=p.id AND b.type=p.job_type AND b.organisation_id=p.organisation_id
      AND b.payload_json=p.payload_json AND b.idempotency_key=p.idempotency_key AND b.receipt_revision IS NOT NULL
    WHERE b.id IS NULL ORDER BY p.rowid LIMIT 25`);
  const exists = db.prepare('SELECT 1 FROM background_jobs WHERE id=? OR idempotency_key=? LIMIT 1');
  const insert = db.prepare(`INSERT INTO background_jobs
    (id,type,organisation_id,payload_json,idempotency_key,max_attempts,run_at,created_at,updated_at,receipt_revision)
    VALUES (@id,@job_type,@organisation_id,@payload_json,@idempotency_key,5,@paid_at,@paid_at,@paid_at,1)`);
  const adopt = db.transaction(() => {
    let count = 0;
    for (const row of pending.all()) {
      if (!row.exact_intent || row.has_history || exists.get(row.id, row.idempotency_key)) {
        throw new Error('Receipt pending work could not be adopted.');
      }
      count += insert.run(row).changes;
    }
    return count;
  });
  const read = db.prepare(`SELECT b.id,b.type,b.organisation_id AS organisationId,b.payload_json,b.receipt_revision AS revision
    FROM background_jobs b JOIN platform_receipt_pending_work p ON p.id=b.id AND p.job_type=b.type
      AND p.organisation_id=b.organisation_id AND p.payload_json=b.payload_json AND p.idempotency_key=b.idempotency_key
    WHERE p.id=? AND p.organisation_id=? AND p.intent_id=? AND p.generation=?`);
  const update = db.prepare(`UPDATE background_jobs
    SET status=@status,attempts=@attempts,receipt_revision=@revision,run_at=@runAt,locked_by=@worker,
      locked_until=@lease,last_error=NULL,result_json=NULL,updated_at=@now,finished_at=@finished
    WHERE id=@id AND type='platform.receipt_deliver' AND organisation_id=@org AND receipt_revision=@previous`);
  const queue = createPlatformReceiptQueue({
    db, clock,
    authorize: ({ workerId: actor, operation }) => actor === workerId || operation === 'operatorRetry',
    canSubmit: () => dispatchEnabled && Boolean(transportFactory),
    adapter: {
      readJob(identity) {
        const row = read.get(identity.jobId, identity.organisationId, identity.intentId, identity.generation);
        return row && { ...row, payload: JSON.parse(row.payload_json) };
      },
      persistTransition(identity, previous, event) {
        // Park managed work out of generic dead-letter triage. The receipt
        // journal retains the exact failure, hold or blocked disposition.
        const status = sharedStatus[event.state] ?? 'cancelled';
        return update.run({
          id: identity.jobId, org: identity.organisationId, previous, status, attempts: event.submissions,
          revision: event.revision, runAt: iso(event.dueAt ?? event.recordedAt), worker: event.workerId,
          lease: event.leaseUntil === null ? null : iso(event.leaseUntil), now: iso(event.recordedAt),
          finished: ['succeeded','cancelled'].includes(status) ? iso(event.recordedAt) : null,
        }).changes === 1;
      },
    },
  });
  // Constructing the transport does not grant dispatch authority.
  const transport = transportFactory ? transportFactory(queue) : null;
  const candidates = db.prepare(`SELECT p.intent_id AS intentId,p.organisation_id AS organisationId,p.id AS jobId,
    p.generation,b.receipt_revision AS expectedRevision,COALESCE(e.state,'queued') AS state,
    r.paid_at AS paidAt
    FROM background_jobs b JOIN platform_receipt_pending_work p ON p.id=b.id AND p.job_type=b.type
      AND p.organisation_id=b.organisation_id AND p.payload_json=b.payload_json AND p.idempotency_key=b.idempotency_key
    JOIN platform_receipt_intents r ON r.id=p.intent_id AND r.organisation_id=p.organisation_id
    LEFT JOIN platform_receipt_queue_events e ON e.intent_id=p.intent_id AND e.revision=b.receipt_revision
    WHERE b.type='platform.receipt_deliver' AND (
      (b.status='running' AND b.locked_until<=? AND e.state='submitting' AND ?='recovery')
      OR (b.status='running' AND b.locked_until<=? AND e.state='claimed' AND ?='dispatch')
      OR (b.status='queued' AND b.run_at<=? AND ?='dispatch')
      OR (b.status IN ('queued','running') AND r.paid_at<=? AND ?='recovery'
        AND (b.status='queued' OR (b.locked_until<=? AND e.state='claimed')))
    )
    ORDER BY b.run_at,b.id LIMIT 25`);
  function select(mode) {
    const now = clock();
    const at = iso(now);
    return candidates.all(at, mode, at, mode, at, mode, iso(now - recoveryMs), mode, at);
  }
  async function poll() {
    if (!processingEnabled) return { adopted: 0, recovered: 0 };
    const adopted = adopt.immediate();
    let recovered = 0;
    for (const candidate of select('recovery')) {
      const request = { ...candidate, workerId };
      const result = dispatchEnabled && transport ? transport.recover(request) : queue.recover(request);
      if (result.outcome === 'transitioned') recovered++;
    }
    return { adopted, recovered };
  }

  async function run() {
    if (!processingEnabled || !dispatchEnabled || !transport) return null;
    for (const candidate of select('dispatch')) {
      const result = queue.claim({ ...candidate, workerId });
      if (result.outcome !== 'transitioned') continue;
      if (result.claim) await transport.submit(result.claim);
      // No raw outcome or provider identity travels through generic workers.
      return { id: candidate.jobId, status: 'managed' };
    }
    return null;
  }
  jobQueue.registerReceiptWorker({ poll, run });
  return { poll, run, retryAdjudicated: queue.retryAdjudicated };
}
