import { createHash } from 'node:crypto';

const digest = value => createHash('sha256').update(value).digest('hex');
const opaque = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value) ? value : null;
const at = () => new Date().toISOString();

export function createPlatformPaymentIntake(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS platform_payment_intake (
    id TEXT PRIMARY KEY, provider TEXT NOT NULL,
    credential_scope TEXT NOT NULL, signed_body_digest TEXT NOT NULL,
    provider_event_id TEXT, checkout_id TEXT, payment_id TEXT,
    amount_cents INTEGER, currency TEXT, reason TEXT NOT NULL,
    organisation_id TEXT, invoice_id TEXT, observed_at TEXT NOT NULL,
    CHECK ((organisation_id IS NULL) = (invoice_id IS NULL))
  ) STRICT;
  CREATE INDEX IF NOT EXISTS platform_payment_intake_recent ON platform_payment_intake(reason,observed_at);
  CREATE TRIGGER IF NOT EXISTS platform_payment_intake_no_update BEFORE UPDATE ON platform_payment_intake
    BEGIN SELECT RAISE(ABORT,'Payment intake evidence is immutable'); END;
  CREATE TRIGGER IF NOT EXISTS platform_payment_intake_no_delete BEFORE DELETE ON platform_payment_intake
    BEGIN SELECT RAISE(ABORT,'Payment intake evidence is immutable'); END;
  CREATE TRIGGER IF NOT EXISTS platform_payment_intake_no_replace BEFORE INSERT ON platform_payment_intake
    WHEN EXISTS(SELECT 1 FROM platform_payment_intake WHERE id=NEW.id)
    BEGIN SELECT RAISE(ABORT,'Payment intake evidence is immutable'); END;`);
  db.exec(`CREATE TABLE IF NOT EXISTS platform_payment_refund_reviews (
    intake_id TEXT PRIMARY KEY REFERENCES platform_payment_intake(id),
    original_payment_ref TEXT NOT NULL,
    attempt_id TEXT,
    created_at TEXT NOT NULL
  ) STRICT;
  CREATE TRIGGER IF NOT EXISTS platform_payment_refund_review_no_update BEFORE UPDATE ON platform_payment_refund_reviews
    BEGIN SELECT RAISE(ABORT,'Refund review evidence is immutable'); END;
  CREATE TRIGGER IF NOT EXISTS platform_payment_refund_review_no_delete BEFORE DELETE ON platform_payment_refund_reviews
    BEGIN SELECT RAISE(ABORT,'Refund review evidence is immutable'); END;
  CREATE TRIGGER IF NOT EXISTS platform_payment_refund_review_no_replace BEFORE INSERT ON platform_payment_refund_reviews
    WHEN EXISTS(SELECT 1 FROM platform_payment_refund_reviews WHERE intake_id=NEW.intake_id)
    BEGIN SELECT RAISE(ABORT,'Refund review evidence is immutable'); END;`);
  const refundReviewExists = db.prepare('SELECT 1 FROM platform_payment_refund_reviews WHERE intake_id=?');
  const openRefundReview = db.prepare(`INSERT INTO platform_payment_refund_reviews
    SELECT id,?,?,? FROM platform_payment_intake WHERE id=? AND reason='additional_payment'`);
  const refundReviews = db.prepare(`SELECT i.id,i.organisation_id,i.invoice_id,i.provider,i.payment_id,i.amount_cents,
    r.original_payment_ref,r.attempt_id,r.created_at FROM platform_payment_refund_reviews r
    JOIN platform_payment_intake i ON i.id=r.intake_id ORDER BY r.created_at DESC,i.id`);
  const insert = db.prepare(`INSERT INTO platform_payment_intake VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  const existing = db.prepare('SELECT 1 FROM platform_payment_intake WHERE id=?');
  const record = db.transaction(({ provider, scope, raw, eventId, checkoutId, paymentId, received, currency, reason, invoice }) => {
    const body = digest(raw);
    const payment = opaque(paymentId);
    const id = digest(JSON.stringify(reason === 'additional_payment'
      ? [provider,scope,reason,invoice.id,payment] : [provider,scope,reason,body]));
    if (existing.get(id)) return id;
    insert.run(id,provider,scope,body,opaque(eventId),opaque(checkoutId),payment,
      Number.isSafeInteger(received) && received > 0 ? received : null,
      typeof currency === 'string' && /^[A-Za-z]{3}$/.test(currency) ? currency.toUpperCase() : null,
      reason,invoice?.organisation_id ?? null,invoice?.id ?? null,at());
    return id;
  });
  const review = db.prepare(`SELECT id,provider,provider_event_id,checkout_id,payment_id,amount_cents,currency,
    reason,organisation_id,invoice_id,observed_at FROM platform_payment_intake WHERE reason<>'admitted'
    ORDER BY observed_at DESC,id LIMIT 50`);
  return {
    record: evidence => record.immediate(evidence),
    review: () => review.all(),
    openRefundReview(id, reference, attemptId = null) {
      if (!refundReviewExists.get(id)) openRefundReview.run(reference, attemptId, at(), id);
    },
    refundReviews: () => refundReviews.all(),
  };
}
