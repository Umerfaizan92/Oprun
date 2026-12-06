import { createHash, randomUUID } from 'node:crypto';
import { platformResendReceiptEndpoint, receiptLoopbackEndpoint } from './resend-outbound.js';
import { installPlatformReceiptCaptureSchema } from './platform-receipts-schema.js';

const kind = 'subscription_settlement';
const queueType = 'platform.receipt_deliver';

const nonempty = (value, limit = 200) =>
  typeof value === 'string' && value.length > 0 && value.length <= limit &&
  value.trim() === value && !/[\x00-\x1f\x7f]/.test(value);
const address = value => nonempty(value, 254) && /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(value);
const isTimestamp = value => typeof value === 'string' && Number.isFinite(Date.parse(value)) &&
  new Date(value).toISOString() === value;

function synchronous(result) {
  if (typeof result?.then === 'function') {
    throw new TypeError('Platform receipt transaction dependencies must be synchronous.');
  }
  return result;
}

/**
 * Internal boundary for an already admitted platform settlement command.
 * The injected writer, binding resolver, sealer and enqueue adapter must be
 * local, synchronous and use this connection for transactional writes.
 * The resolver is responsible for authoritative billing entitlement and exact
 * address, sender and credential versions. No credential material is accepted
 * into the persisted input envelope. No transport is exposed by this service.
 */
export function createPlatformReceiptIntents({ db, applySettlement, resolveBindings, sealInputs, enqueue }) {
  for (const dependency of [applySettlement, resolveBindings, sealInputs, enqueue]) {
    if (typeof dependency !== 'function') throw new TypeError('Missing platform receipt transaction dependency.');
  }
  const invoiceByScope = db.prepare(`SELECT id, organisation_id, number, total_cents, status, paid_at, payment_ref
    FROM platform_invoices WHERE organisation_id=? AND id=?`);
  const subscription = db.prepare(`SELECT 1 FROM organisation_subscriptions WHERE organisation_id=?
    AND payment_status='paid' AND status='active' AND trial_ends_at IS NULL`);
  const currentRecipient = db.prepare(`SELECT u.email FROM memberships m JOIN users u ON u.id=m.user_id
    WHERE m.organisation_id=? AND m.user_id=? AND m.created_at=? AND m.status='active'
      AND u.status='active' AND u.email_verified=1`);
  const priorIntent = db.prepare(`SELECT id, state, payment_ref
    FROM platform_receipt_intents WHERE organisation_id=? AND invoice_id=? AND kind=?`);
  const insertIntent = db.prepare(`INSERT INTO platform_receipt_intents
    (id, organisation_id, invoice_id, kind, invoice_number, amount_cents, currency, paid_at, payment_ref,
     state, revision, generation, blocked_reason, sealed_inputs, queue_job_id)
    VALUES (@id, @organisation_id, @invoice_id, @kind, @invoice_number, @amount_cents, 'AUD', @paid_at,
      @payment_ref, @state, 1, 1, @blocked_reason, @sealed_inputs, @queue_job_id)`);
  const insertEvent = db.prepare(`INSERT INTO platform_receipt_events
    (intent_id, revision, from_state, to_state, recorded_at) VALUES (?, 1, NULL, ?, ?)`);

  function pin(invoice) {
    const { recipient, sender, render } = synchronous(resolveBindings(Object.freeze({ ...invoice }))) ?? {};
    const org = invoice.organisation_id;
    if (recipient?.billingAuthorized !== true || recipient.organisationId !== org ||
        !nonempty(recipient.userId) || !nonempty(recipient.membershipCreatedAt) ||
        !nonempty(recipient.addressVersion) || !address(recipient.address) ||
        currentRecipient.get(org, recipient.userId, recipient.membershipCreatedAt)?.email !== recipient.address) {
      return { blockedReason: 'recipient_unavailable' };
    }
    if (sender?.scope !== 'platform' || sender.active !== true || sender.provider !== 'resend' ||
        !nonempty(sender.accountId) || !nonempty(sender.credentialVersion) ||
        !address(sender.address) || !nonempty(sender.senderVersion) ||
        (sender.replyTo != null && !address(sender.replyTo))) {
      return { blockedReason: 'sender_unavailable' };
    }
    if (!nonempty(render?.templateVersion) || !nonempty(render.brandVersion) ||
        !nonempty(render.organisationName) || !nonempty(render.planName)) {
      return { blockedReason: 'render_unavailable' };
    }
    return { inputs: {
      channel: 'email',
      recipient: { userId: recipient.userId, membershipCreatedAt: recipient.membershipCreatedAt,
        address: recipient.address, addressVersion: recipient.addressVersion },
      sender: { provider: sender.provider, accountId: sender.accountId, credentialVersion: sender.credentialVersion,
        address: sender.address, senderVersion: sender.senderVersion, replyTo: sender.replyTo ?? null,
        ...(sender.endpoint ? { endpoint: sender.endpoint } : {}) },
      render: { templateVersion: render.templateVersion, brandVersion: render.brandVersion,
        organisationName: render.organisationName, planName: render.planName, ...(render.brand ? { brand: render.brand } : {}) },
    } };
  }

  const settle = db.transaction(({ organisationId, invoiceId, paymentReference }) => {
    const before = invoiceByScope.get(organisationId, invoiceId);
    if (!before || !['sent', 'approved', 'paid'].includes(before.status)) return { outcome: 'refused' };
    if (before.status === 'paid') {
      if (before.payment_ref !== paymentReference) return { outcome: 'refused' };
      const prior = priorIntent.get(organisationId, invoiceId, kind);
      if (!prior) return { outcome: 'historical-paid' };
      return prior.payment_ref === paymentReference
        ? { outcome: 'replay', intentId: prior.id, state: prior.state }
        : { outcome: 'refused' };
    }

    const id = randomUUID();
    synchronous(applySettlement({ organisationId, invoiceId, paymentReference, intentId: id }));
    const paid = invoiceByScope.get(organisationId, invoiceId);
    if (paid?.status !== 'paid' || paid.payment_ref !== paymentReference ||
        paid.number !== before.number || paid.total_cents !== before.total_cents ||
        !isTimestamp(paid.paid_at) || !subscription.get(organisationId)) {
      throw new Error('Platform settlement did not persist the exact financial and subscription state.');
    }

    const { inputs, blockedReason } = pin(paid);
    let sealed = null;
    let jobId = null;
    const state = inputs ? 'queued' : 'blocked';
    if (inputs) {
      // Bind the envelope to the exact immutable financial snapshot and generation.
      const binding = Object.freeze({
        id, organisationId, invoiceId, kind, generation: 1, invoiceNumber: paid.number,
        amountCents: paid.total_cents, currency: 'AUD', paidAt: paid.paid_at, paymentReference,
      });
      sealed = synchronous(sealInputs(JSON.stringify(inputs), JSON.stringify(binding)));
      if (!Buffer.isBuffer(sealed) || !sealed.length) throw new Error('Platform receipt sealing failed.');
      jobId = synchronous(enqueue({
        type: queueType, organisationId, idempotencyKey: `${queueType}:${id}:1`,
        payload: { intentId: id, generation: 1 },
      }));
      if (!nonempty(jobId)) throw new Error('Platform receipt enqueue did not return a durable job identity.');
    }
    insertIntent.run({
      id, organisation_id: organisationId, invoice_id: invoiceId, kind, invoice_number: paid.number,
      amount_cents: paid.total_cents, paid_at: paid.paid_at, payment_ref: paymentReference,
      state, blocked_reason: blockedReason ?? null, sealed_inputs: sealed, queue_job_id: jobId,
    });
    insertEvent.run(id, state, paid.paid_at);
    return { outcome: 'settled', intentId: id, state };
  });

  return {
    settle(input) {
      if (!nonempty(input?.organisationId) || !nonempty(input.invoiceId) || !nonempty(input.paymentReference, 80)) {
        return { outcome: 'refused' };
      }
      if (db.inTransaction || !db.pragma('foreign_keys', { simple: true })) {
        throw new Error('Platform receipt settlement requires its own foreign-key-enabled transaction.');
      }
      return settle.immediate(input);
    },
  };
}


export function createPlatformReceiptRecipient(db) {
  const owners = db.prepare(`SELECT u.id,u.email,u.status AS user_status,u.email_verified,m.created_at
    FROM memberships m JOIN users u ON u.id=m.user_id
    WHERE m.organisation_id=? AND m.role='owner' AND m.status='active' LIMIT 2`);
  return organisationId => {
    const matches = owners.all(organisationId);
    const owner = matches.length === 1 ? matches[0] : null;
    if (owner?.user_status !== 'active' || owner.email_verified !== 1 ||
        !address(owner.email) || !nonempty(owner.created_at)) return null;
    return {
      organisationId, userId: owner.id, membershipCreatedAt: owner.created_at,
      billingAuthorized: true, address: owner.email,
      addressVersion: createHash('sha256').update(JSON.stringify([owner.id, owner.created_at, owner.email])).digest('hex'),
    };
  };
}

// Server composition for RR-INT-01. The existing billing owner is eligible
// only when the tenant has exactly one active owner with a verified address.
// A transport resolver must attest an authorised endpoint and platform
// credential; server.js deliberately supplies neither authority nor sealing.
export function createPlatformReceiptCapture({ db, enabled = false, dispatchEnabled = false,
  applySettlement, resolveTransport, sealInputs }) {
  if (dispatchEnabled) throw new Error('Platform receipt dispatch is not available in this executable.');
  if (db.inTransaction) throw new Error('Platform receipt capture requires an idle connection.');
  const activated = db.prepare(`SELECT 1 FROM sqlite_schema WHERE type='table'
    AND name='platform_receipt_capture_version'`).get();
  if (!enabled) {
    if (activated) throw new Error('Platform receipt capture is required for this database.');
    return null;
  }
  if (typeof applySettlement !== 'function') throw new TypeError('Missing platform settlement writer.');
  installPlatformReceiptCaptureSchema(db);

  const resolveRecipient = createPlatformReceiptRecipient(db);
  const renderInputs = db.prepare(`SELECT COALESCE(o.display_name,o.name) AS organisationName,p.name AS planName
    FROM organisations o JOIN organisation_subscriptions s ON s.organisation_id=o.id
    JOIN subscription_plans p ON p.id=s.plan_id WHERE o.id=?`);
  const protect = db.prepare(`INSERT INTO platform_receipt_settlement_writers
    (organisation_id,invoice_id,payment_ref,intent_id,initial_revision) VALUES (?,?,?,?,1)`);
  const pendingWork = db.prepare(`INSERT INTO platform_receipt_pending_work
    (id,organisation_id,intent_id,generation,job_type,idempotency_key,payload_json)
    VALUES (?,?,?,?,?,?,?)`);

  return createPlatformReceiptIntents({
    db,
    applySettlement({ organisationId, invoiceId, paymentReference, intentId }) {
      protect.run(organisationId, invoiceId, paymentReference, intentId);
      return applySettlement({ organisationId, invoiceId, paymentReference });
    },
    resolveBindings(invoice) {
      const recipient = resolveRecipient(invoice.organisation_id);
      if (!recipient) return {};
      const transport = resolveTransport && sealInputs ? synchronous(resolveTransport(invoice)) : null;
      const managed = transport?.managed === true;
      const exactEndpoint = transport?.endpoint === platformResendReceiptEndpoint ||
        (managed && transport.testEndpoint === true && receiptLoopbackEndpoint(transport.endpoint));
      const sender = transport?.verified === true && exactEndpoint && transport.sender
        ? { ...transport.sender, ...(managed ? { endpoint: transport.endpoint } : {}) } : null;
      const render = renderInputs.get(invoice.organisation_id);
      return { recipient, sender, render: render && { ...render, templateVersion: 'subscription-receipt-v1',
        brandVersion: transport?.brandVersion, ...(managed ? { brand: transport.brand } : {}) } };
    },
    sealInputs: sealInputs ?? (() => { throw new Error('Platform receipt sealing is unavailable.'); }),
    enqueue({ type, organisationId, idempotencyKey, payload }) {
      const jobId = randomUUID();
      pendingWork.run(jobId, organisationId, payload.intentId, payload.generation, type, idempotencyKey,
        JSON.stringify(payload));
      return jobId;
    },
  });
}
