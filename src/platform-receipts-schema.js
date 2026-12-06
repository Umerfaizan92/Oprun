// Install after the platform billing schema and before enabling any new writers.
export function installPlatformReceiptSchema(db) {
  if (db.inTransaction || !db.pragma('foreign_keys', { simple: true })) {
    throw new Error('Platform receipt schema requires an idle connection with foreign keys enabled.');
  }
  db.prepare('SELECT id, organisation_id, number, total_cents, status, paid_at, payment_ref FROM platform_invoices LIMIT 0').all();
  db.transaction(() => {
    db.exec(`
    CREATE TABLE IF NOT EXISTS platform_receipt_intents (
      id TEXT PRIMARY KEY NOT NULL,
      organisation_id TEXT NOT NULL,
      invoice_id TEXT NOT NULL REFERENCES platform_invoices(id),
      kind TEXT NOT NULL CHECK (kind = 'subscription_settlement'),
      invoice_number TEXT NOT NULL,
      amount_cents INTEGER NOT NULL CHECK (amount_cents >= 0),
      currency TEXT NOT NULL CHECK (currency = 'AUD'),
      paid_at TEXT NOT NULL,
      payment_ref TEXT NOT NULL,
      state TEXT NOT NULL CHECK (state IN ('queued', 'blocked')),
      revision INTEGER NOT NULL CHECK (revision = 1),
      generation INTEGER NOT NULL CHECK (generation = 1),
      blocked_reason TEXT,
      sealed_inputs BLOB,
      queue_job_id TEXT UNIQUE,
      UNIQUE (organisation_id, invoice_id, kind),
      CHECK (
        (state = 'queued' AND blocked_reason IS NULL AND sealed_inputs IS NOT NULL
          AND length(sealed_inputs) > 0 AND queue_job_id IS NOT NULL)
        OR
        (state = 'blocked' AND blocked_reason IS NOT NULL AND blocked_reason IN
          ('recipient_unavailable','sender_unavailable','render_unavailable')
          AND sealed_inputs IS NULL AND queue_job_id IS NULL)
      )
    ) STRICT;
    CREATE INDEX IF NOT EXISTS platform_receipt_attention ON platform_receipt_intents(state, paid_at);

    CREATE TABLE IF NOT EXISTS platform_receipt_events (
      intent_id TEXT NOT NULL REFERENCES platform_receipt_intents(id),
      revision INTEGER NOT NULL CHECK (revision = 1),
      from_state TEXT CHECK (from_state IS NULL),
      to_state TEXT NOT NULL CHECK (to_state IN ('queued','blocked')),
      recorded_at TEXT NOT NULL,
      PRIMARY KEY (intent_id, revision)
    ) STRICT;

    CREATE TRIGGER IF NOT EXISTS platform_receipt_intent_validate
    BEFORE INSERT ON platform_receipt_intents
    WHEN NOT EXISTS (
      SELECT 1 FROM platform_invoices i WHERE i.id=NEW.invoice_id
        AND i.organisation_id=NEW.organisation_id AND i.status='paid'
        AND i.number=NEW.invoice_number AND i.total_cents=NEW.amount_cents
        AND i.paid_at=NEW.paid_at AND i.payment_ref=NEW.payment_ref
    ) OR EXISTS (
      SELECT 1 FROM platform_receipt_intents r WHERE r.id=NEW.id
        OR r.queue_job_id=NEW.queue_job_id
        OR (r.organisation_id=NEW.organisation_id AND r.invoice_id=NEW.invoice_id AND r.kind=NEW.kind)
    )
    BEGIN SELECT RAISE(ABORT, 'Invalid or duplicate platform receipt intent'); END;

    CREATE TRIGGER IF NOT EXISTS platform_receipt_event_validate
    BEFORE INSERT ON platform_receipt_events
    WHEN NOT EXISTS (
      SELECT 1 FROM platform_receipt_intents r WHERE r.id=NEW.intent_id
        AND r.revision=NEW.revision AND r.state=NEW.to_state AND r.paid_at=NEW.recorded_at
    ) OR EXISTS (
      SELECT 1 FROM platform_receipt_events e WHERE e.intent_id=NEW.intent_id AND e.revision=NEW.revision
    )
    BEGIN SELECT RAISE(ABORT, 'Invalid or duplicate platform receipt event'); END;
    `);

    // This slice permits only the initial transition. Worker and operator
    // transitions require their own transaction, fencing and authority rules.
    for (const table of ['platform_receipt_intents', 'platform_receipt_events']) {
      for (const operation of ['UPDATE', 'DELETE']) {
        db.exec(`CREATE TRIGGER IF NOT EXISTS ${table}_no_${operation.toLowerCase()}
          BEFORE ${operation} ON ${table}
          BEGIN SELECT RAISE(ABORT, 'Platform receipt history is immutable'); END;`);
      }
    }
  }).immediate();
}
