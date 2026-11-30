CREATE TABLE c02_schema (component TEXT PRIMARY KEY CHECK(component='c02'), version INTEGER NOT NULL CHECK(version=6), installed_at TEXT NOT NULL) STRICT;
CREATE TABLE c02_commands (organisation_id TEXT NOT NULL REFERENCES organisations(id),
  kind TEXT NOT NULL CHECK(kind IN ('confirm','hold','release','fulfil_product','fulfil_service',
    'cancel','stock_move','stock_count','reconcile_stock','draft_invoice','remedy','link_correction','abandon_draft','reconcile_invoice')),
  command_key TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  fingerprint TEXT NOT NULL CHECK(length(fingerprint)=64),
  result_status INTEGER NOT NULL CHECK(result_status BETWEEN 200 AND 299 OR result_status=409),
  result_json TEXT NOT NULL CHECK(json_valid(result_json)),
  committed_at TEXT NOT NULL,
  PRIMARY KEY(organisation_id,kind,command_key)
) STRICT;
CREATE TABLE c02_order_corrections (
  organisation_id TEXT NOT NULL,
  original_order_id TEXT NOT NULL,
  replacement_order_id TEXT NOT NULL,
  customer_id TEXT NOT NULL,
  original_revision INTEGER NOT NULL CHECK(original_revision>0),
  replacement_revision INTEGER NOT NULL CHECK(replacement_revision>0),
  reason TEXT NOT NULL CHECK(length(trim(reason)) BETWEEN 1 AND 500),
  command_key TEXT NOT NULL,
  recorded_by TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  PRIMARY KEY(organisation_id,original_order_id),
  UNIQUE(organisation_id,replacement_order_id),
  UNIQUE(organisation_id,original_order_id,replacement_order_id),
  CHECK(original_order_id<>replacement_order_id),
  FOREIGN KEY(organisation_id,original_order_id) REFERENCES c02_orders(organisation_id,id),
  FOREIGN KEY(organisation_id,replacement_order_id) REFERENCES c02_orders(organisation_id,id),
  FOREIGN KEY(organisation_id,customer_id) REFERENCES tenant_customers(organisation_id,id)
) STRICT;
CREATE TABLE c02_order_correction_lines (
  organisation_id TEXT NOT NULL,
  original_order_id TEXT NOT NULL,
  replacement_order_id TEXT NOT NULL,
  original_line_id TEXT NOT NULL,
  replacement_line_id TEXT NOT NULL,
  corrected_atoms INTEGER NOT NULL CHECK(corrected_atoms BETWEEN 1 AND 10000000000000),
  PRIMARY KEY(organisation_id,original_order_id,original_line_id),
  UNIQUE(organisation_id,replacement_line_id),
  FOREIGN KEY(organisation_id,original_order_id,replacement_order_id)
    REFERENCES c02_order_corrections(organisation_id,original_order_id,replacement_order_id),
  FOREIGN KEY(organisation_id,original_line_id,original_order_id) REFERENCES c02_lines(organisation_id,id,order_id),
  FOREIGN KEY(organisation_id,replacement_line_id,replacement_order_id) REFERENCES c02_lines(organisation_id,id,order_id)
) STRICT;
CREATE TRIGGER c02_order_correction_insert BEFORE INSERT ON c02_order_corrections
WHEN EXISTS (SELECT 1 FROM c02_order_corrections c WHERE c.organisation_id=NEW.organisation_id
    AND (c.original_order_id=NEW.original_order_id OR c.replacement_order_id=NEW.replacement_order_id))
  OR NOT EXISTS (SELECT 1 FROM c02_orders o JOIN c02_orders r ON r.organisation_id=o.organisation_id
    WHERE o.organisation_id=NEW.organisation_id AND o.id=NEW.original_order_id AND r.id=NEW.replacement_order_id
      AND o.customer_id=NEW.customer_id AND r.customer_id=NEW.customer_id AND o.quote_id<>r.quote_id
      AND o.revision=NEW.original_revision AND r.revision=NEW.replacement_revision
      AND o.state IN ('cancelled','partially_fulfilled_remainder_cancelled') AND r.state IN ('confirmed','reserved')
      AND o.confirmed_at IS NOT NULL AND r.confirmed_at>o.confirmed_at)
  OR EXISTS (SELECT 1 FROM c02_reservations h JOIN c02_lines l ON l.organisation_id=h.organisation_id AND l.id=h.line_id
    WHERE h.organisation_id=NEW.organisation_id AND l.order_id=NEW.original_order_id AND h.held_atoms<>0)
  OR EXISTS (SELECT 1 FROM c02_invoice_links i WHERE i.organisation_id=NEW.organisation_id AND i.order_id=NEW.replacement_order_id)
  OR EXISTS (WITH RECURSIVE up(id) AS (SELECT NEW.original_order_id UNION
      SELECT c.original_order_id FROM c02_order_corrections c JOIN up ON c.replacement_order_id=up.id WHERE c.organisation_id=NEW.organisation_id)
    SELECT 1 FROM up WHERE id=NEW.replacement_order_id)
BEGIN SELECT RAISE(ABORT,'C02 order correction requires review'); END;
CREATE TRIGGER c02_order_correction_update BEFORE UPDATE ON c02_order_corrections BEGIN SELECT RAISE(ABORT,'C02 order correction is immutable'); END;
CREATE TRIGGER c02_order_correction_delete BEFORE DELETE ON c02_order_corrections BEGIN SELECT RAISE(ABORT,'C02 order correction is immutable'); END;
CREATE TRIGGER c02_order_correction_line_insert BEFORE INSERT ON c02_order_correction_lines
WHEN EXISTS (SELECT 1 FROM c02_order_correction_lines x WHERE x.organisation_id=NEW.organisation_id
    AND ((x.original_order_id=NEW.original_order_id AND x.original_line_id=NEW.original_line_id) OR x.replacement_line_id=NEW.replacement_line_id))
  OR NOT EXISTS (SELECT 1 FROM c02_lines o JOIN c02_lines r ON r.organisation_id=o.organisation_id
    WHERE o.organisation_id=NEW.organisation_id AND o.id=NEW.original_line_id AND r.id=NEW.replacement_line_id
      AND o.frozen_at IS NOT NULL AND r.frozen_at IS NOT NULL AND o.kind=r.kind AND o.unit=r.unit
      AND o.stock_item_id IS r.stock_item_id AND o.currency=r.currency
      AND NEW.corrected_atoms<=o.cancelled_atoms AND NEW.corrected_atoms<=r.qty_atoms-r.cancelled_atoms)
BEGIN SELECT RAISE(ABORT,'C02 order correction line requires review'); END;
CREATE TRIGGER c02_order_correction_line_update BEFORE UPDATE ON c02_order_correction_lines BEGIN SELECT RAISE(ABORT,'C02 order correction is immutable'); END;
CREATE TRIGGER c02_order_correction_line_delete BEFORE DELETE ON c02_order_correction_lines BEGIN SELECT RAISE(ABORT,'C02 order correction is immutable'); END;
CREATE TABLE c02_reconciliations (
  organisation_id TEXT NOT NULL,
  id TEXT NOT NULL,
  order_id TEXT NOT NULL,
  expected_order_revision INTEGER NOT NULL CHECK(expected_order_revision>0),
  resolved_invoice_id TEXT NOT NULL,
  currency TEXT NOT NULL CHECK(currency GLOB '[A-Z][A-Z][A-Z]'),
  ruleset_id TEXT NOT NULL,
  command_key TEXT NOT NULL,
  recorded_by TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  reason TEXT NOT NULL CHECK(length(trim(reason)) BETWEEN 1 AND 500),
  evidence_hash TEXT NOT NULL CHECK(length(evidence_hash)=64 AND evidence_hash NOT GLOB '*[^0-9a-f]*'),
  PRIMARY KEY(organisation_id,id),
  UNIQUE(organisation_id,resolved_invoice_id),
  UNIQUE(organisation_id,id,order_id),
  FOREIGN KEY(organisation_id,order_id) REFERENCES c02_orders(organisation_id,id),
  FOREIGN KEY(organisation_id,resolved_invoice_id,order_id) REFERENCES c02_invoice_links(organisation_id,invoice_id,order_id)
) STRICT;
CREATE TABLE c02_reconciliation_allocations (
  organisation_id TEXT NOT NULL,
  reconciliation_id TEXT NOT NULL,
  order_id TEXT NOT NULL,
  ordinal INTEGER NOT NULL CHECK(ordinal BETWEEN 1 AND 100),
  source_line_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('previous_billing','fixed_discount')),
  prior_invoice_id TEXT,
  prior_invoice_line_id TEXT,
  allocated_atoms INTEGER,
  discount_minor INTEGER,
  PRIMARY KEY(organisation_id,reconciliation_id,ordinal),
  FOREIGN KEY(organisation_id,reconciliation_id,order_id) REFERENCES c02_reconciliations(organisation_id,id,order_id),
  FOREIGN KEY(organisation_id,source_line_id,order_id) REFERENCES c02_lines(organisation_id,id,order_id),
  FOREIGN KEY(organisation_id,prior_invoice_id,prior_invoice_line_id) REFERENCES fin_lines(organisation_id,document_id,id),
  CHECK((kind='previous_billing' AND prior_invoice_id IS NOT NULL AND prior_invoice_line_id IS NOT NULL
        AND allocated_atoms BETWEEN 1 AND 10000000000000 AND discount_minor IS NULL)
     OR (kind='fixed_discount' AND prior_invoice_id IS NULL AND prior_invoice_line_id IS NULL
        AND allocated_atoms IS NULL AND discount_minor BETWEEN 1 AND 9007199254740991))
) STRICT;
CREATE UNIQUE INDEX c02_reconciliation_billing_identity ON c02_reconciliation_allocations
  (organisation_id,reconciliation_id,source_line_id,prior_invoice_id,prior_invoice_line_id) WHERE kind='previous_billing';
CREATE UNIQUE INDEX c02_reconciliation_discount_identity ON c02_reconciliation_allocations
  (organisation_id,reconciliation_id,source_line_id) WHERE kind='fixed_discount';
CREATE TRIGGER c02_reconciliation_allocation_insert BEFORE INSERT ON c02_reconciliation_allocations
WHEN EXISTS (SELECT 1 FROM c02_reconciliation_allocations x WHERE x.organisation_id=NEW.organisation_id
    AND x.reconciliation_id=NEW.reconciliation_id AND x.ordinal=NEW.ordinal)
  OR (NEW.kind='previous_billing' AND NOT EXISTS (
    SELECT 1 FROM tenant_documents d JOIN c02_orders o ON o.organisation_id=d.organisation_id AND o.id=NEW.order_id
    WHERE d.organisation_id=NEW.organisation_id AND d.id=NEW.prior_invoice_id AND d.kind='invoice'
      AND d.status IN ('issued','part_paid','paid','overdue') AND d.customer_id=o.customer_id))
  OR (NEW.kind='previous_billing' AND (SELECT COALESCE(SUM(a.allocated_atoms),0) FROM c02_reconciliation_allocations a
      JOIN c02_reconciliations r ON r.organisation_id=a.organisation_id AND r.id=a.reconciliation_id
      JOIN c02_invoice_links k ON k.organisation_id=r.organisation_id AND k.invoice_id=r.resolved_invoice_id AND k.state='linked'
      WHERE a.organisation_id=NEW.organisation_id AND a.kind='previous_billing' AND a.prior_invoice_line_id=NEW.prior_invoice_line_id)
    + NEW.allocated_atoms > (SELECT CAST(round(f.quantity*1000000) AS INTEGER) FROM fin_lines f
      WHERE f.organisation_id=NEW.organisation_id AND f.document_id=NEW.prior_invoice_id AND f.id=NEW.prior_invoice_line_id))
  OR (NEW.kind='fixed_discount' AND NEW.discount_minor > (SELECT l.discount_cents FROM c02_lines l
      WHERE l.organisation_id=NEW.organisation_id AND l.id=NEW.source_line_id) - (SELECT COALESCE(SUM(a.discount_minor),0)
      FROM c02_reconciliation_allocations a JOIN c02_reconciliations r ON r.organisation_id=a.organisation_id AND r.id=a.reconciliation_id
      JOIN c02_invoice_links k ON k.organisation_id=r.organisation_id AND k.invoice_id=r.resolved_invoice_id AND k.state='linked'
      WHERE a.organisation_id=NEW.organisation_id AND a.kind='fixed_discount' AND a.source_line_id=NEW.source_line_id))
BEGIN SELECT RAISE(ABORT,'C02 reconciliation allocation requires review'); END;
CREATE TRIGGER c02_reconciliation_insert BEFORE INSERT ON c02_reconciliations
WHEN EXISTS (SELECT 1 FROM c02_reconciliations x WHERE x.organisation_id=NEW.organisation_id AND (x.id=NEW.id OR x.resolved_invoice_id=NEW.resolved_invoice_id))
BEGIN SELECT RAISE(ABORT,'C02 reconciliation requires review'); END;
CREATE TRIGGER c02_reconciliation_update BEFORE UPDATE ON c02_reconciliations BEGIN SELECT RAISE(ABORT,'C02 reconciliation is immutable'); END;
CREATE TRIGGER c02_reconciliation_delete BEFORE DELETE ON c02_reconciliations BEGIN SELECT RAISE(ABORT,'C02 reconciliation is immutable'); END;
CREATE TRIGGER c02_reconciliation_allocation_update BEFORE UPDATE ON c02_reconciliation_allocations BEGIN SELECT RAISE(ABORT,'C02 reconciliation is immutable'); END;
CREATE TRIGGER c02_reconciliation_allocation_delete BEFORE DELETE ON c02_reconciliation_allocations BEGIN SELECT RAISE(ABORT,'C02 reconciliation is immutable'); END;
CREATE TRIGGER c02_invoice_link_update BEFORE UPDATE ON c02_invoice_links
WHEN OLD.state<>'linked' OR NEW.state<>'cancelled'
  OR NEW.organisation_id IS NOT OLD.organisation_id OR NEW.order_id IS NOT OLD.order_id
  OR NEW.invoice_id IS NOT OLD.invoice_id OR NEW.linked_at IS NOT OLD.linked_at
  OR NEW.invoice_revision<>OLD.invoice_revision+1
  OR NOT EXISTS(SELECT 1 FROM tenant_documents d WHERE d.organisation_id=OLD.organisation_id AND d.id=OLD.invoice_id
    AND d.kind='invoice' AND d.status='cancelled' AND d.issued_at IS NULL AND d.revision=NEW.invoice_revision)
BEGIN SELECT RAISE(ABORT,'C02 invoice link cannot be changed'); END;
CREATE TRIGGER c02_invoice_link_delete BEFORE DELETE ON c02_invoice_links
BEGIN SELECT RAISE(ABORT,'C02 invoice link is immutable'); END;
CREATE TRIGGER c02_invoice_link_insert BEFORE INSERT ON c02_invoice_links
WHEN NEW.state<>'linked' OR EXISTS(SELECT 1 FROM c02_invoice_links l WHERE l.organisation_id=NEW.organisation_id
  AND (l.invoice_id=NEW.invoice_id OR (l.order_id=NEW.order_id AND l.state='linked')))
BEGIN SELECT RAISE(ABORT,'C02 invoice link already exists'); END;
CREATE TABLE c02_remedy_text_obligations (
  organisation_id TEXT NOT NULL,
  case_id TEXT NOT NULL,
  revision INTEGER NOT NULL,
  PRIMARY KEY(organisation_id,case_id,revision),
  FOREIGN KEY(organisation_id,case_id,revision) REFERENCES c02_remedy_revisions(organisation_id,case_id,revision) DEFERRABLE INITIALLY DEFERRED
) STRICT;
CREATE TRIGGER c02_remedy_case_insert_guard BEFORE INSERT ON c02_remedy_cases
WHEN EXISTS(SELECT 1 FROM c02_remedy_cases c WHERE c.organisation_id=NEW.organisation_id AND c.id=NEW.id)
  OR NEW.revision<>1
BEGIN SELECT RAISE(ABORT,'C02 remedy case cannot be replaced'); END;
CREATE TRIGGER c02_remedy_case_update_guard BEFORE UPDATE ON c02_remedy_cases
WHEN NEW.organisation_id IS NOT OLD.organisation_id OR NEW.id IS NOT OLD.id OR NEW.order_id IS NOT OLD.order_id
  OR NEW.line_id IS NOT OLD.line_id OR NEW.created_by IS NOT OLD.created_by OR NEW.created_at IS NOT OLD.created_at
  OR NEW.revision<>OLD.revision+1
BEGIN SELECT RAISE(ABORT,'C02 remedy case revision is invalid'); END;
CREATE TRIGGER c02_remedy_case_insert_obligation AFTER INSERT ON c02_remedy_cases
BEGIN INSERT INTO c02_remedy_text_obligations VALUES(NEW.organisation_id,NEW.id,NEW.revision); END;
CREATE TRIGGER c02_remedy_case_update_obligation AFTER UPDATE ON c02_remedy_cases
WHEN NEW.reported_defect IS NOT OLD.reported_defect OR NEW.requested_outcome IS NOT OLD.requested_outcome OR NEW.private_notes IS NOT OLD.private_notes
BEGIN INSERT INTO c02_remedy_text_obligations VALUES(NEW.organisation_id,NEW.id,NEW.revision); END;
CREATE TRIGGER c02_remedy_obligation_update BEFORE UPDATE ON c02_remedy_text_obligations
BEGIN SELECT RAISE(ABORT,'C02 remedy history obligation is immutable'); END;
CREATE TRIGGER c02_remedy_obligation_delete BEFORE DELETE ON c02_remedy_text_obligations
BEGIN SELECT RAISE(ABORT,'C02 remedy history obligation is immutable'); END;
CREATE TRIGGER c02_reconciliation_requires_draft BEFORE INSERT ON c02_reconciliations
WHEN NOT EXISTS(SELECT 1 FROM c02_invoice_links l JOIN tenant_documents d
  ON d.organisation_id=l.organisation_id AND d.id=l.invoice_id
  JOIN c02_orders o ON o.organisation_id=l.organisation_id AND o.id=l.order_id
  WHERE l.organisation_id=NEW.organisation_id AND l.order_id=NEW.order_id AND l.invoice_id=NEW.resolved_invoice_id
    AND l.state='linked' AND d.kind='invoice' AND d.status='draft' AND d.issued_at IS NULL
    AND d.revision=l.invoice_revision AND o.revision=NEW.expected_order_revision)
BEGIN SELECT RAISE(ABORT,'C02 reconciliation requires a current draft'); END;
CREATE TRIGGER c02_reconciliation_allocation_requires_draft BEFORE INSERT ON c02_reconciliation_allocations
WHEN NOT EXISTS(SELECT 1 FROM c02_reconciliations r
  JOIN c02_invoice_links l ON l.organisation_id=r.organisation_id AND l.invoice_id=r.resolved_invoice_id AND l.order_id=r.order_id
  JOIN tenant_documents d ON d.organisation_id=l.organisation_id AND d.id=l.invoice_id
  JOIN c02_orders o ON o.organisation_id=l.organisation_id AND o.id=l.order_id
  WHERE r.organisation_id=NEW.organisation_id AND r.id=NEW.reconciliation_id AND r.order_id=NEW.order_id
    AND l.state='linked' AND d.kind='invoice' AND d.status='draft' AND d.issued_at IS NULL
    AND d.revision=l.invoice_revision AND o.revision=r.expected_order_revision)
BEGIN SELECT RAISE(ABORT,'C02 allocation requires a current draft'); END;
