// Install after the platform billing schema and before enabling any new writers.
export function installPlatformReceiptSchema(db) {
  if (db.inTransaction || !db.pragma('foreign_keys', { simple: true })) {
    throw new Error('Platform receipt schema requires an idle connection with foreign keys enabled.');
  }
  db.transaction(() => installPlatformReceiptSchemaObjects(db)).immediate();
}

function installPlatformReceiptSchemaObjects(db) {
  db.prepare('SELECT id, organisation_id, number, total_cents, status, paid_at, payment_ref FROM platform_invoices LIMIT 0').all();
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
}

// Activation is durable per database. Older binaries cannot mark an invoice
// paid without the per-settlement writer record. The deferred FK requires
// the matching initial receipt event before the transaction can commit.
export function installPlatformReceiptCaptureSchema(db) {
  if (db.inTransaction || !db.pragma('foreign_keys', { simple: true })) {
    throw new Error('Platform receipt capture requires an idle foreign-key-enabled connection.');
  }
  db.transaction(() => {
    installPlatformReceiptSchemaObjects(db);
    db.exec(`
      CREATE TABLE IF NOT EXISTS platform_receipt_capture_version (
        version INTEGER PRIMARY KEY CHECK (version=1)
      ) STRICT;
      INSERT OR IGNORE INTO platform_receipt_capture_version VALUES (1);
      CREATE TABLE IF NOT EXISTS platform_receipt_settlement_writers (
        organisation_id TEXT NOT NULL,
        invoice_id TEXT NOT NULL UNIQUE REFERENCES platform_invoices(id),
        payment_ref TEXT NOT NULL,
        intent_id TEXT PRIMARY KEY NOT NULL,
        initial_revision INTEGER NOT NULL CHECK(initial_revision=1),
        FOREIGN KEY(intent_id,initial_revision) REFERENCES platform_receipt_events(intent_id,revision)
          DEFERRABLE INITIALLY DEFERRED
      ) STRICT;
      CREATE TABLE IF NOT EXISTS platform_receipt_pending_work (
        id TEXT PRIMARY KEY NOT NULL,
        organisation_id TEXT NOT NULL,
        intent_id TEXT NOT NULL REFERENCES platform_receipt_intents(id) DEFERRABLE INITIALLY DEFERRED,
        generation INTEGER NOT NULL CHECK(generation=1),
        job_type TEXT NOT NULL CHECK(job_type='platform.receipt_deliver'),
        idempotency_key TEXT NOT NULL UNIQUE,
        payload_json TEXT NOT NULL CHECK(payload_json=json_object('intentId',intent_id,'generation',generation)),
        UNIQUE(intent_id,generation)
      ) STRICT;
      CREATE TRIGGER IF NOT EXISTS receipt_capture_guard_paid
      BEFORE UPDATE OF status ON platform_invoices
      WHEN NEW.status='paid' AND OLD.status IS NOT 'paid' AND (
        OLD.status NOT IN ('sent','approved') OR NEW.id IS NOT OLD.id OR NEW.organisation_id IS NOT OLD.organisation_id
        OR NEW.total_cents IS NOT OLD.total_cents OR NEW.number IS NOT OLD.number
        OR NOT EXISTS (SELECT 1 FROM platform_receipt_settlement_writers w WHERE w.invoice_id=OLD.id
          AND w.organisation_id=OLD.organisation_id AND w.payment_ref=NEW.payment_ref)
      )
      BEGIN SELECT RAISE(ABORT,'Platform receipt capture writer required'); END;
      CREATE TRIGGER IF NOT EXISTS receipt_capture_guard_insert_paid
      BEFORE INSERT ON platform_invoices WHEN NEW.status='paid'
      BEGIN SELECT RAISE(ABORT,'Platform receipt capture requires a winning invoice transition'); END;
      CREATE TRIGGER IF NOT EXISTS receipt_capture_guard_reference
      BEFORE UPDATE ON platform_invoices
      WHEN OLD.status='paid' AND EXISTS (SELECT 1 FROM platform_receipt_settlement_writers WHERE invoice_id=OLD.id)
        AND (NEW.status IS NOT OLD.status OR NEW.id IS NOT OLD.id OR NEW.organisation_id IS NOT OLD.organisation_id
          OR NEW.number IS NOT OLD.number OR NEW.total_cents IS NOT OLD.total_cents
          OR NEW.paid_at IS NOT OLD.paid_at OR NEW.payment_ref IS NOT OLD.payment_ref)
      BEGIN SELECT RAISE(ABORT,'Captured platform settlement is immutable'); END;

      CREATE TRIGGER IF NOT EXISTS receipt_capture_writer_validate
      BEFORE INSERT ON platform_receipt_settlement_writers
      WHEN NOT EXISTS (SELECT 1 FROM platform_invoices i WHERE i.id=NEW.invoice_id
        AND i.organisation_id=NEW.organisation_id AND i.status IN ('sent','approved'))
        OR EXISTS (SELECT 1 FROM platform_receipt_settlement_writers w
          WHERE w.intent_id=NEW.intent_id OR w.invoice_id=NEW.invoice_id)
      BEGIN SELECT RAISE(ABORT,'Invalid platform receipt settlement writer'); END;
      CREATE TRIGGER IF NOT EXISTS receipt_capture_pending_validate
      BEFORE INSERT ON platform_receipt_pending_work
      WHEN NEW.idempotency_key != 'platform.receipt_deliver:' || NEW.intent_id || ':' || NEW.generation
        OR NOT EXISTS (SELECT 1 FROM platform_receipt_settlement_writers w WHERE w.intent_id=NEW.intent_id
          AND w.organisation_id=NEW.organisation_id)
      BEGIN SELECT RAISE(ABORT,'Platform pending work does not match its settlement'); END;

      CREATE TRIGGER IF NOT EXISTS receipt_capture_event_validate
      BEFORE INSERT ON platform_receipt_events
      WHEN NOT EXISTS (SELECT 1 FROM platform_receipt_intents r
        JOIN platform_receipt_settlement_writers w ON w.intent_id=r.id AND w.invoice_id=r.invoice_id
        AND w.organisation_id=r.organisation_id AND w.payment_ref=r.payment_ref
        WHERE r.id=NEW.intent_id AND (r.state='blocked' OR EXISTS (
          SELECT 1 FROM platform_receipt_pending_work j WHERE j.id=r.queue_job_id AND j.intent_id=r.id
            AND j.organisation_id=r.organisation_id AND j.generation=r.generation)))
      BEGIN SELECT RAISE(ABORT,'Platform receipt settlement lacks its writer or pending work'); END;
    `);
    for (const operation of ['UPDATE', 'DELETE']) {
      db.exec(`CREATE TRIGGER IF NOT EXISTS receipt_capture_writers_no_${operation.toLowerCase()}
        BEFORE ${operation} ON platform_receipt_settlement_writers
        BEGIN SELECT RAISE(ABORT,'Platform receipt settlement writer is immutable'); END;`);
    }
  }).immediate();
}
