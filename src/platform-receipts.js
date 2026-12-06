import { randomUUID } from 'node:crypto';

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
        address: sender.address, senderVersion: sender.senderVersion, replyTo: sender.replyTo ?? null },
      render: { templateVersion: render.templateVersion, brandVersion: render.brandVersion,
        organisationName: render.organisationName, planName: render.planName },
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

    synchronous(applySettlement({ organisationId, invoiceId, paymentReference }));
    const paid = invoiceByScope.get(organisationId, invoiceId);
    if (paid?.status !== 'paid' || paid.payment_ref !== paymentReference ||
        paid.number !== before.number || paid.total_cents !== before.total_cents ||
        !isTimestamp(paid.paid_at) || !subscription.get(organisationId)) {
      throw new Error('Platform settlement did not persist the exact financial and subscription state.');
    }

    const id = randomUUID();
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
