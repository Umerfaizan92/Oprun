import { createHash } from 'node:crypto';

const endpoint = 'https://api.resend.com/emails';
const refused = Object.freeze({ outcome: 'refused' });
const referencePattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const idPattern = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const string = (value, max) => typeof value === 'string' && value.length > 0 && value.length <= max;

export function installPlatformReceiptTransportSchema(db) {
  if (db.inTransaction || !db.pragma('foreign_keys', { simple: true })) {
    throw new Error('Receipt transport schema requires an idle foreign-key-enabled connection.');
  }
  db.prepare('SELECT revision FROM platform_receipt_queue_events LIMIT 0').all();
  db.transaction(() => {
    db.exec(`
      CREATE TABLE IF NOT EXISTS platform_receipt_dispatches (
        intent_id TEXT NOT NULL REFERENCES platform_receipt_intents(id),
        generation INTEGER NOT NULL,
        endpoint TEXT NOT NULL,
        idempotency_key TEXT NOT NULL UNIQUE,
        payload_digest TEXT NOT NULL,
        sealed_payload BLOB NOT NULL CHECK(length(sealed_payload) > 0),
        prepared_at INTEGER NOT NULL,
        capability_id TEXT,
        safe_until INTEGER,
        PRIMARY KEY (intent_id,generation),
        CHECK ((capability_id IS NULL AND safe_until IS NULL) OR
          (capability_id IS NOT NULL AND safe_until IS NOT NULL AND safe_until > prepared_at))
      ) STRICT;
      CREATE TABLE IF NOT EXISTS platform_receipt_transport_outcomes (
        intent_id TEXT NOT NULL REFERENCES platform_receipt_intents(id),
        queue_revision INTEGER NOT NULL CHECK (queue_revision >= 2),
        outcome TEXT NOT NULL CHECK (outcome IN ('accepted','pre_submission_failure','retryable_refusal',
          'permanent_rejection','uncertain','conflicting_evidence','interrupted_submission')),
        provider_reference TEXT,
        capability_id TEXT,
        observed_at INTEGER NOT NULL,
        PRIMARY KEY (intent_id,queue_revision)
      ) STRICT;
      CREATE TRIGGER IF NOT EXISTS platform_receipt_dispatch_validate
      BEFORE INSERT ON platform_receipt_dispatches
      WHEN NOT EXISTS (SELECT 1 FROM platform_receipt_intents r
        WHERE r.id=NEW.intent_id AND r.generation=NEW.generation AND r.state='queued')
        OR EXISTS (SELECT 1 FROM platform_receipt_dispatches d WHERE d.idempotency_key=NEW.idempotency_key
          OR (d.intent_id=NEW.intent_id AND d.generation=NEW.generation))
      BEGIN SELECT RAISE(ABORT, 'Invalid or duplicate receipt dispatch'); END;
      CREATE TRIGGER IF NOT EXISTS platform_receipt_transport_outcome_validate
      BEFORE INSERT ON platform_receipt_transport_outcomes
      WHEN EXISTS (SELECT 1 FROM platform_receipt_transport_outcomes
        WHERE intent_id=NEW.intent_id AND queue_revision=NEW.queue_revision)
      OR NEW.queue_revision != COALESCE((SELECT max(revision) FROM platform_receipt_queue_events
        WHERE intent_id=NEW.intent_id),1)+1
      BEGIN SELECT RAISE(ABORT, 'Invalid or duplicate receipt transport outcome'); END;
    `);
    for (const table of ['platform_receipt_dispatches', 'platform_receipt_transport_outcomes']) {
      for (const operation of ['UPDATE', 'DELETE']) {
        db.exec(`CREATE TRIGGER IF NOT EXISTS ${table}_no_${operation.toLowerCase()}
          BEFORE ${operation} ON ${table}
          BEGIN SELECT RAISE(ABORT, 'Receipt transport evidence is immutable'); END;`);
      }
    }
  }).immediate();
}

const recipientKeys = ['userId', 'membershipCreatedAt', 'address', 'addressVersion'];
const senderKeys = ['provider', 'accountId', 'credentialVersion', 'address', 'senderVersion', 'replyTo'];
const same = (actual, pinned, keys) => keys.every(key => actual?.[key] === pinned[key]);

function envelopeAad({ identity, intent }) {
  return JSON.stringify({
    id: identity.intentId, organisationId: identity.organisationId, invoiceId: intent.invoice_id,
    kind: 'subscription_settlement', generation: identity.generation, invoiceNumber: intent.invoice_number,
    amountCents: intent.amount_cents, currency: intent.currency, paidAt: intent.paid_at, paymentReference: intent.payment_ref,
  });
}

function synchronous(value) {
  if (typeof value?.then === 'function') throw new TypeError('Receipt transport preparation must be synchronous.');
  return value;
}

/**
 * Standalone test boundary. There is deliberately no built-in network adapter.
 * The local binding resolver must attest the current identities and versions.
 * A capability attests the exact request, including the credential version;
 * it must exist before any keyed dispatch and be verified again on recovery.
 */
export function createPlatformReceiptTransport({ db, queue, adapter, resolveBindings, unseal, seal, render }) {
  if (adapter?.mode !== 'synthetic' || typeof adapter.submit !== 'function' ||
      [resolveBindings, unseal, seal, render, queue?.inspectSubmission].some(fn => typeof fn !== 'function')) {
    throw new TypeError('Receipt transport requires a synthetic adapter and local binding dependencies.');
  }
  const readFreeze = db.prepare('SELECT * FROM platform_receipt_dispatches WHERE intent_id=? AND generation=?');
  const freeze = db.prepare(`INSERT INTO platform_receipt_dispatches
    (intent_id,generation,endpoint,idempotency_key,payload_digest,sealed_payload,prepared_at,capability_id,safe_until)
    VALUES (@intent,@generation,@endpoint,@key,@digest,@blob,@preparedAt,@capabilityId,@safeUntil)`);
  const appendOutcome = db.prepare(`INSERT INTO platform_receipt_transport_outcomes
    (intent_id,queue_revision,outcome,provider_reference,capability_id,observed_at) VALUES (?,?,?,?,?,?)`);
  const previousReferences = db.prepare(`SELECT DISTINCT provider_reference FROM platform_receipt_transport_outcomes
    WHERE intent_id=? AND provider_reference IS NOT NULL`).pluck();

  function binding(context) {
    // Authentication failure is a binding refusal. Never log the original error or plaintext.
    let pinned;
    try { pinned = JSON.parse(synchronous(unseal(context.intent.sealed_inputs, envelopeAad(context)))); }
    catch { return null; }
    let current;
    try { current = synchronous(resolveBindings(context.identity)); }
    catch { return null; }
    const recipient = pinned?.recipient;
    const sender = pinned?.sender;
    if (pinned?.channel !== 'email' || !recipient || !sender || sender.provider !== 'resend' ||
        current?.ambiguous !== false || current?.recipient?.billingAuthorized !== true ||
        current.recipient.organisationId !== context.identity.organisationId ||
        current?.sender?.scope !== 'platform' || current.sender.active !== true ||
        current.endpoint !== endpoint || !same(current.recipient, recipient, recipientKeys) ||
        !same(current.sender, sender, senderKeys)) return null;
    return pinned;
  }

  function descriptor(context, pinned, row) {
    return Object.freeze({
      provider: pinned.sender.provider, accountId: pinned.sender.accountId,
      credentialVersion: pinned.sender.credentialVersion, endpoint: row.endpoint,
      idempotencyKey: row.idempotency_key, payloadDigest: row.payload_digest,
      preparedAt: row.prepared_at,
    });
  }

  function capability(request, at, deadline) {
    let evidence;
    try { evidence = synchronous(adapter.capability?.(request)); }
    catch { return null; }
    if (evidence?.verified !== true || !idPattern.test(evidence.id ?? '') ||
        !same(evidence, request, Object.keys(request)) || !Number.isSafeInteger(evidence.safeUntil) ||
        evidence.safeUntil <= at || deadline <= at) return null;
    return { id: evidence.id, safeUntil: Math.min(evidence.safeUntil, deadline) };
  }

  function frozenProof(context, request, row, at) {
    if (!row.capability_id || at >= row.safe_until) return null;
    const evidence = capability(request, at, Math.min(row.safe_until, context.deadline));
    return evidence?.id === row.capability_id ? evidence : null;
  }

  function aad(context, request) {
    return JSON.stringify({ identity: context.identity, request });
  }

  function prepare(context, decide) {
    const pinned = binding(context);
    if (!pinned) return false;
    const { identity, now } = context;
    let row = readFreeze.get(identity.intentId, identity.generation);
    if (!row) {
      // The renderer provides only text/HTML content. Address selection is pinned.
      let body;
      try { body = synchronous(render(pinned.render, {
        invoiceNumber: context.intent.invoice_number, paidAt: context.intent.paid_at,
        amountCents: context.intent.amount_cents, currency: context.intent.currency,
        paymentReference: context.intent.payment_ref,
      })); } catch { return false; }
      if (!string(body?.subject, 200) || !string(body.text, 100_000) || !string(body.html, 200_000)) return false;
      const payload = JSON.stringify({ to: pinned.recipient.address, from: pinned.sender.address,
        replyTo: pinned.sender.replyTo, subject: body.subject, text: body.text, html: body.html });
      row = {
        endpoint, idempotency_key: `oprun-receipt:${identity.intentId}:${identity.generation}`,
        payload_digest: digest(payload), prepared_at: now,
      };
      const request = descriptor(context, pinned, row);
      const proof = capability(request, now, context.deadline);
      const blob = synchronous(seal(payload, aad(context, request)));
      if (!Buffer.isBuffer(blob) || !blob.length) throw new Error('Receipt payload sealing failed.');
      freeze.run({ intent: identity.intentId, generation: identity.generation, endpoint,
        key: row.idempotency_key, digest: row.payload_digest, blob, preparedAt: now,
        capabilityId: proof?.id ?? null, safeUntil: proof?.safeUntil ?? null });
      row = readFreeze.get(identity.intentId, identity.generation);
    }
    const request = descriptor(context, pinned, row);
    const proof = frozenProof(context, request, row, now);
    if ((row.capability_id || context.current.unresolved) && !proof) return false;
    let ready;
    try { ready = synchronous(adapter.preflight?.(request)) ?? true; }
    catch { ready = false; }
    if (ready !== true) {
      record(context, 'pre_submission_failure', null, proof?.id);
      return 'pre-submission-failure';
    }
    decide(request);
    return true;
  }

  function record(context, outcome, reference, proofId) {
    appendOutcome.run(context.identity.intentId, context.current.revision + 1, outcome,
      reference ?? null, proofId ?? null, context.now);
  }

  function verifiedRecovery(context, at) {
    const pinned = binding(context);
    const row = readFreeze.get(context.identity.intentId, context.identity.generation);
    if (!pinned || !row) return null;
    return frozenProof(context, descriptor(context, pinned, row), row, at);
  }

  function beforeInvocation(context, expected, ready) {
    const pinned = binding(context);
    const row = readFreeze.get(context.identity.intentId, context.identity.generation);
    if (!pinned || !row) return false;
    const request = descriptor(context, pinned, row);
    if (!same(request, expected, Object.keys(expected))) return false;
    const proof = frozenProof(context, request, row, context.now);
    if ((row.capability_id || context.current.unresolved) && !proof) return false;
    let payload;
    try { payload = synchronous(unseal(row.sealed_payload, aad(context, request))); }
    catch { return false; }
    if (!string(payload, 400_000) || digest(payload) !== request.payloadDigest) return false;
    // No provider key is passed when no verified capability was present before dispatch.
    const { idempotencyKey, preparedAt, ...scope } = request;
    ready(Object.freeze({ ...scope, ...(proof ? { idempotencyKey } : {}), payload }), proof?.id);
    return proof?.safeUntil ?? true;
  }

  function classify(response, request, references) {
    if (!response || response.verified !== true) return { outcome: 'uncertain', queueOutcome: 'uncertain' };
    const keys = ['provider', 'accountId', 'credentialVersion', 'endpoint', 'payloadDigest', 'idempotencyKey'];
    if (!same(response, request, keys) ||
        (response.reference != null && (typeof response.reference !== 'string' || !referencePattern.test(response.reference))) ||
        (response.reference && references.some(reference => reference !== response.reference))) {
      return { outcome: 'conflicting_evidence', queueOutcome: 'uncertain' };
    }
    const { status, type, reference } = response;
    if (type === 'accepted' && Number.isInteger(status) && status >= 200 && status < 300 && reference) {
      return { outcome: 'accepted', queueOutcome: 'accepted', reference };
    }
    if (response.nonAcceptance === true && Number.isInteger(status) && status >= 400 && status < 500) {
      if (type === 'retryable-refusal' && status === 429) return { outcome: 'retryable_refusal', queueOutcome: 'definite-retry' };
      if (type === 'permanent-rejection' && [400, 401, 403, 404, 422].includes(status)) return { outcome: 'permanent_rejection', queueOutcome: 'definite-terminal' };
    }
    return { outcome: 'uncertain', queueOutcome: 'uncertain', reference };
  }

  return {
    async submit(claim) {
      let expected;
      const prepared = queue.beginSubmission(claim, context => prepare(context, request => { expected = request; }));
      if (prepared.state !== 'submitting') return prepared;
      let request, proofId;
      const valid = queue.inspectSubmission(prepared.claim, context =>
        beforeInvocation(context, expected, (candidate, id) => { request = candidate; proofId = id; }));
      if (!valid) {
        // No call took place. A stale worker must still leave the marker for the current recovery authority.
        return queue.finish(prepared.claim, 'uncertain', undefined, {
          record: context => record(context, 'pre_submission_failure'),
        });
      }
      let response;
      // No await, provider lookup or other work occurs between the fence and entering the adapter.
      try { response = await adapter.submit(request); }
      catch { /* A thrown or timed-out call cannot prove non-acceptance. */ }
      const observed = classify(response, request, previousReferences.all(claim.intentId));
      let recoveryProof;
      const retryAfterMs = observed.outcome === 'retryable_refusal' ? response.retryAfterMs : undefined;
      // A provider cooldown beyond policy cannot be shortened to schedule another send.
      const outcome = Number.isSafeInteger(retryAfterMs) && retryAfterMs > 3_600_000
        ? 'definite-terminal' : observed.queueOutcome;
      return queue.finish(prepared.claim, outcome, retryAfterMs, {
        canRecover(context, at) {
          if (observed.outcome === 'conflicting_evidence') return false;
          recoveryProof = verifiedRecovery(context, at);
          return Boolean(recoveryProof);
        },
        record: context => record(context, observed.outcome, observed.reference, recoveryProof?.id ?? proofId),
      });
    },

    recover(request) {
      let recoveryProof;
      return queue.recover(request, {
        canRecover(context, at) {
          recoveryProof = verifiedRecovery(context, at);
          return Boolean(recoveryProof);
        },
        record: context => record(context, 'interrupted_submission', null, recoveryProof?.id),
      });
    },

    adminRetry() { return refused; },
  };
}
