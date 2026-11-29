CREATE UNIQUE INDEX c02_document_tenant_key ON tenant_documents(organisation_id,id);
CREATE UNIQUE INDEX c02_customer_tenant_key ON tenant_customers(organisation_id,id);
CREATE UNIQUE INDEX c02_job_tenant_key ON work_orders(organisation_id,id);
CREATE UNIQUE INDEX c02_stock_tenant_key ON stock_items(organisation_id,id);
CREATE UNIQUE INDEX c02_movement_tenant_key ON stock_moves(organisation_id,id);
CREATE UNIQUE INDEX c02_fin_line_tenant_document_key ON fin_lines(organisation_id,document_id,id);

CREATE TABLE c02_schema (
  component TEXT PRIMARY KEY CHECK(component='c02'),
  version INTEGER NOT NULL CHECK(version=2),
  installed_at TEXT NOT NULL
) STRICT;

CREATE TABLE c02_orders (
  organisation_id TEXT NOT NULL REFERENCES organisations(id),
  id TEXT NOT NULL,
  quote_id TEXT NOT NULL,
  customer_id TEXT NOT NULL,
  booking_id TEXT,
  billing_job_id TEXT,
  billing_anchor_kind TEXT CHECK(billing_anchor_kind IN ('service','product_fulfilment')),
  revision INTEGER NOT NULL DEFAULT 1 CHECK(revision>0),
  accepted_quote_revision INTEGER CHECK(accepted_quote_revision>0),
  state TEXT NOT NULL CHECK(state IN ('draft','confirmed','reserved','partially_fulfilled',
    'fulfilled','cancelled','partially_fulfilled_remainder_cancelled')),
  created_at TEXT NOT NULL,
  confirmed_at TEXT,
  updated_at TEXT NOT NULL,
  PRIMARY KEY(organisation_id,id),
  UNIQUE(organisation_id,quote_id),
  UNIQUE(organisation_id,billing_job_id),
  FOREIGN KEY(organisation_id,quote_id) REFERENCES tenant_documents(organisation_id,id),
  FOREIGN KEY(organisation_id,customer_id) REFERENCES tenant_customers(organisation_id,id),
  FOREIGN KEY(organisation_id,booking_id) REFERENCES tenant_documents(organisation_id,id),
  FOREIGN KEY(organisation_id,billing_job_id) REFERENCES work_orders(organisation_id,id),
  CHECK((billing_job_id IS NULL) = (billing_anchor_kind IS NULL)),
  CHECK(billing_job_id IS NULL OR confirmed_at IS NOT NULL),
  CHECK((state='draft' AND confirmed_at IS NULL AND accepted_quote_revision IS NULL)
     OR (state='cancelled' AND confirmed_at IS NULL AND accepted_quote_revision IS NULL)
     OR (state<>'draft' AND confirmed_at IS NOT NULL AND accepted_quote_revision IS NOT NULL))
) STRICT;

CREATE TABLE c02_stock_profiles (
  organisation_id TEXT NOT NULL,
  item_id TEXT NOT NULL,
  unit TEXT NOT NULL CHECK(length(unit) BETWEEN 1 AND 80),
  quantum_atoms INTEGER NOT NULL CHECK(quantum_atoms BETWEEN 1 AND 1000000
    AND 1000000 % quantum_atoms=0),
  enrolled_by TEXT NOT NULL,
  enrolled_at TEXT NOT NULL,
  PRIMARY KEY(organisation_id,item_id),
  FOREIGN KEY(organisation_id,item_id) REFERENCES stock_items(organisation_id,id)
) STRICT;

CREATE TABLE c02_lines (
  organisation_id TEXT NOT NULL,
  id TEXT NOT NULL,
  order_id TEXT NOT NULL,
  position INTEGER NOT NULL CHECK(position>=0),
  kind TEXT NOT NULL CHECK(kind IN ('product','service')),
  stock_item_id TEXT,
  description TEXT NOT NULL CHECK(length(description) BETWEEN 1 AND 300),
  qty_atoms INTEGER NOT NULL CHECK(qty_atoms BETWEEN 1 AND 10000000000000),
  unit TEXT NOT NULL CHECK(length(unit) BETWEEN 1 AND 80),
  unit_cents INTEGER NOT NULL CHECK(unit_cents BETWEEN 0 AND 9007199254740991),
  discount_cents INTEGER NOT NULL CHECK(discount_cents BETWEEN 0 AND 9007199254740991),
  ex_cents INTEGER NOT NULL CHECK(ex_cents BETWEEN 0 AND 9007199254740991),
  gst_cents INTEGER NOT NULL CHECK(gst_cents BETWEEN 0 AND 9007199254740991),
  inc_cents INTEGER NOT NULL CHECK(inc_cents BETWEEN 0 AND 9007199254740991 AND inc_cents=ex_cents+gst_cents),
  currency TEXT NOT NULL CHECK(currency GLOB '[A-Z][A-Z][A-Z]'),
  tax_code TEXT NOT NULL,
  ruleset_id TEXT NOT NULL,
  prices_include_gst INTEGER NOT NULL CHECK(prices_include_gst IN (0,1)),
  seller_gst_registered INTEGER NOT NULL CHECK(seller_gst_registered IN (0,1)),
  approved_revision INTEGER,
  activity_id TEXT,
  pack_id TEXT,
  activity_model TEXT CHECK(activity_model IN ('services','products','hybrid')),
  location_ordinal INTEGER CHECK(location_ordinal>=0),
  location_label TEXT CHECK(length(location_label) BETWEEN 1 AND 48),
  operating_country TEXT CHECK(operating_country GLOB '[A-Z][A-Z]'),
  operating_region TEXT,
  location_state TEXT CHECK(location_state IN ('reported','unknown','conflicting')),
  frozen_at TEXT,
  cancelled_atoms INTEGER NOT NULL DEFAULT 0 CHECK(cancelled_atoms BETWEEN 0 AND qty_atoms),
  PRIMARY KEY(organisation_id,id),
  UNIQUE(organisation_id,order_id,position),
  UNIQUE(organisation_id,id,order_id),
  UNIQUE(organisation_id,id,stock_item_id),
  FOREIGN KEY(organisation_id,order_id) REFERENCES c02_orders(organisation_id,id),
  FOREIGN KEY(organisation_id,stock_item_id) REFERENCES c02_stock_profiles(organisation_id,item_id),
  FOREIGN KEY(organisation_id,approved_revision) REFERENCES workspace_configuration_revisions(organisation_id,revision),
  CHECK((kind='product' AND stock_item_id IS NOT NULL) OR (kind='service' AND stock_item_id IS NULL)),
  CHECK((approved_revision IS NULL AND activity_id IS NULL AND pack_id IS NULL AND activity_model IS NULL)
    OR (approved_revision IS NOT NULL AND activity_id IS NOT NULL AND pack_id IS NOT NULL AND activity_model IS NOT NULL)),
  CHECK((location_ordinal IS NULL AND location_label IS NULL AND location_state IS NULL AND operating_country IS NULL AND operating_region IS NULL)
    OR (activity_id IS NOT NULL AND location_ordinal IS NOT NULL AND location_label IS NOT NULL AND location_state IS NOT NULL)),
  CHECK(location_state IS NULL OR
    (location_state='reported' AND operating_country IS NOT NULL) OR
    (location_state IN ('unknown','conflicting') AND operating_country IS NULL AND operating_region IS NULL))
) STRICT;

CREATE TABLE c02_reservations (
  organisation_id TEXT NOT NULL,
  line_id TEXT NOT NULL,
  item_id TEXT NOT NULL,
  held_atoms INTEGER NOT NULL CHECK(held_atoms BETWEEN 0 AND 10000000000000),
  updated_at TEXT NOT NULL,
  PRIMARY KEY(organisation_id,line_id),
  FOREIGN KEY(organisation_id,line_id,item_id) REFERENCES c02_lines(organisation_id,id,stock_item_id)
) STRICT;
CREATE INDEX c02_held_stock ON c02_reservations(organisation_id,item_id,line_id) WHERE held_atoms>0;

CREATE TABLE c02_commands (
  organisation_id TEXT NOT NULL REFERENCES organisations(id),
  kind TEXT NOT NULL CHECK(kind IN ('confirm','hold','release','fulfil_product','fulfil_service',
    'cancel','stock_move','stock_count','reconcile_stock','draft_invoice','remedy')),
  command_key TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  fingerprint TEXT NOT NULL CHECK(length(fingerprint)=64),
  result_status INTEGER NOT NULL CHECK(result_status BETWEEN 200 AND 299 OR result_status=409),
  result_json TEXT NOT NULL CHECK(json_valid(result_json)),
  committed_at TEXT NOT NULL,
  PRIMARY KEY(organisation_id,kind,command_key)
) STRICT;

CREATE TABLE c02_fulfilments (
  organisation_id TEXT NOT NULL,
  id TEXT NOT NULL,
  line_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('fulfil_product','fulfil_service')),
  command_key TEXT NOT NULL,
  qty_atoms INTEGER NOT NULL CHECK(qty_atoms BETWEEN 1 AND 10000000000000),
  movement_id TEXT,
  work_order_id TEXT,
  recorded_by TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  PRIMARY KEY(organisation_id,id),
  UNIQUE(organisation_id,kind,command_key,line_id),
  UNIQUE(organisation_id,movement_id),
  FOREIGN KEY(organisation_id,line_id) REFERENCES c02_lines(organisation_id,id),
  FOREIGN KEY(organisation_id,kind,command_key) REFERENCES c02_commands(organisation_id,kind,command_key) DEFERRABLE INITIALLY DEFERRED,
  FOREIGN KEY(organisation_id,movement_id) REFERENCES stock_moves(organisation_id,id),
  FOREIGN KEY(organisation_id,work_order_id) REFERENCES work_orders(organisation_id,id),
  CHECK((kind='fulfil_product' AND movement_id IS NOT NULL AND work_order_id IS NULL)
     OR (kind='fulfil_service' AND movement_id IS NULL AND work_order_id IS NOT NULL))
) STRICT;
CREATE INDEX c02_fulfilment_line ON c02_fulfilments(organisation_id,line_id);
CREATE UNIQUE INDEX c02_service_complete_once ON c02_fulfilments(organisation_id,line_id) WHERE kind='fulfil_service';

CREATE TABLE c02_stock_counts (
  organisation_id TEXT NOT NULL,
  id TEXT NOT NULL,
  item_id TEXT NOT NULL,
  counted_atoms INTEGER NOT NULL CHECK(counted_atoms BETWEEN 0 AND 9007199254740991),
  ledger_atoms INTEGER NOT NULL CHECK(ledger_atoms BETWEEN 0 AND 9007199254740991),
  held_atoms INTEGER NOT NULL CHECK(held_atoms>counted_atoms AND held_atoms<=ledger_atoms),
  reported_by TEXT NOT NULL,
  reported_at TEXT NOT NULL,
  resolved_by TEXT,
  resolved_at TEXT,
  resolution TEXT CHECK(resolution IN ('recount','replenished','owner_reconciled')),
  PRIMARY KEY(organisation_id,id),
  FOREIGN KEY(organisation_id,item_id) REFERENCES c02_stock_profiles(organisation_id,item_id),
  CHECK((resolved_by IS NULL AND resolved_at IS NULL AND resolution IS NULL) OR
    (resolved_by IS NOT NULL AND resolved_at IS NOT NULL AND resolution IS NOT NULL))
) STRICT;
CREATE UNIQUE INDEX c02_open_count ON c02_stock_counts(organisation_id,item_id) WHERE resolved_at IS NULL;

CREATE TABLE c02_invoice_links (
  organisation_id TEXT NOT NULL,
  order_id TEXT NOT NULL,
  invoice_id TEXT NOT NULL,
  state TEXT NOT NULL CHECK(state IN ('linked','cancelled')),
  invoice_revision INTEGER NOT NULL CHECK(invoice_revision>0),
  linked_at TEXT NOT NULL,
  PRIMARY KEY(organisation_id,invoice_id),
  UNIQUE(organisation_id,invoice_id,order_id),
  FOREIGN KEY(organisation_id,order_id) REFERENCES c02_orders(organisation_id,id),
  FOREIGN KEY(organisation_id,invoice_id) REFERENCES tenant_documents(organisation_id,id)
) STRICT;
CREATE UNIQUE INDEX c02_one_consolidated_invoice ON c02_invoice_links(organisation_id,order_id) WHERE state='linked';

CREATE TABLE c02_invoice_lines (
  organisation_id TEXT NOT NULL,
  order_id TEXT NOT NULL,
  invoice_id TEXT NOT NULL,
  line_id TEXT NOT NULL,
  finance_line_id TEXT NOT NULL,
  billed_atoms INTEGER NOT NULL CHECK(billed_atoms BETWEEN 1 AND 10000000000000),
  PRIMARY KEY(organisation_id,invoice_id,line_id),
  UNIQUE(organisation_id,invoice_id,finance_line_id),
  FOREIGN KEY(organisation_id,invoice_id,order_id) REFERENCES c02_invoice_links(organisation_id,invoice_id,order_id),
  FOREIGN KEY(organisation_id,line_id,order_id) REFERENCES c02_lines(organisation_id,id,order_id),
  FOREIGN KEY(organisation_id,invoice_id,finance_line_id) REFERENCES fin_lines(organisation_id,document_id,id)
) STRICT;

CREATE TABLE c02_remedy_cases (
  organisation_id TEXT NOT NULL,
  id TEXT NOT NULL,
  order_id TEXT NOT NULL,
  line_id TEXT,
  reported_defect TEXT NOT NULL CHECK(length(reported_defect) BETWEEN 1 AND 1000),
  requested_outcome TEXT NOT NULL CHECK(length(requested_outcome) BETWEEN 1 AND 500),
  private_notes TEXT NOT NULL DEFAULT '' CHECK(length(private_notes)<=4000),
  state TEXT NOT NULL CHECK(state IN ('open','reviewing','escalated','resolved')),
  safety_concern INTEGER NOT NULL CHECK(safety_concern IN (0,1)),
  escalated_at TEXT,
  escalated_by TEXT,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  revision INTEGER NOT NULL CHECK(revision>0),
  PRIMARY KEY(organisation_id,id),
  FOREIGN KEY(organisation_id,order_id) REFERENCES c02_orders(organisation_id,id),
  FOREIGN KEY(organisation_id,line_id,order_id) REFERENCES c02_lines(organisation_id,id,order_id),
  CHECK((escalated_at IS NULL)=(escalated_by IS NULL)),
  CHECK(state<>'escalated' OR escalated_at IS NOT NULL)
) STRICT;
CREATE INDEX c02_remedy_order ON c02_remedy_cases(organisation_id,order_id,created_at);

CREATE TRIGGER c02_line_frozen_update BEFORE UPDATE ON c02_lines
WHEN OLD.frozen_at IS NOT NULL AND (
  NEW.organisation_id IS NOT OLD.organisation_id OR NEW.id IS NOT OLD.id OR
  NEW.order_id IS NOT OLD.order_id OR NEW.position IS NOT OLD.position OR NEW.kind IS NOT OLD.kind OR
  NEW.stock_item_id IS NOT OLD.stock_item_id OR NEW.description IS NOT OLD.description OR
  NEW.qty_atoms IS NOT OLD.qty_atoms OR NEW.unit IS NOT OLD.unit OR
  NEW.unit_cents IS NOT OLD.unit_cents OR NEW.discount_cents IS NOT OLD.discount_cents OR
  NEW.ex_cents IS NOT OLD.ex_cents OR NEW.gst_cents IS NOT OLD.gst_cents OR NEW.inc_cents IS NOT OLD.inc_cents OR
  NEW.currency IS NOT OLD.currency OR NEW.tax_code IS NOT OLD.tax_code OR NEW.ruleset_id IS NOT OLD.ruleset_id OR
  NEW.prices_include_gst IS NOT OLD.prices_include_gst OR NEW.seller_gst_registered IS NOT OLD.seller_gst_registered OR
  NEW.approved_revision IS NOT OLD.approved_revision OR NEW.activity_id IS NOT OLD.activity_id OR NEW.pack_id IS NOT OLD.pack_id OR
  NEW.activity_model IS NOT OLD.activity_model OR NEW.location_ordinal IS NOT OLD.location_ordinal OR
  NEW.location_label IS NOT OLD.location_label OR NEW.operating_country IS NOT OLD.operating_country OR
  NEW.operating_region IS NOT OLD.operating_region OR NEW.location_state IS NOT OLD.location_state OR
  NEW.frozen_at IS NOT OLD.frozen_at OR NEW.cancelled_atoms < OLD.cancelled_atoms
)
BEGIN SELECT RAISE(ABORT,'Frozen C02 line'); END;
CREATE TRIGGER c02_line_frozen_delete BEFORE DELETE ON c02_lines WHEN OLD.frozen_at IS NOT NULL
BEGIN SELECT RAISE(ABORT,'Frozen C02 line'); END;
CREATE TRIGGER c02_order_frozen_update BEFORE UPDATE ON c02_orders
WHEN OLD.confirmed_at IS NOT NULL AND (
  NEW.organisation_id IS NOT OLD.organisation_id OR NEW.id IS NOT OLD.id OR
  NEW.quote_id IS NOT OLD.quote_id OR NEW.customer_id IS NOT OLD.customer_id OR
  NEW.accepted_quote_revision IS NOT OLD.accepted_quote_revision OR
  NEW.confirmed_at IS NOT OLD.confirmed_at OR NEW.created_at IS NOT OLD.created_at OR
  (OLD.booking_id IS NOT NULL AND NEW.booking_id IS NOT OLD.booking_id) OR
  (OLD.billing_job_id IS NOT NULL AND (NEW.billing_job_id IS NOT OLD.billing_job_id
    OR NEW.billing_anchor_kind IS NOT OLD.billing_anchor_kind))
)
BEGIN SELECT RAISE(ABORT,'Frozen C02 order'); END;
CREATE TRIGGER c02_anchor_requires_existing_order BEFORE INSERT ON c02_orders
WHEN NEW.billing_job_id IS NOT NULL
BEGIN SELECT RAISE(ABORT,'C02 billing anchor requires an existing order'); END;

CREATE TRIGGER c02_anchor_validate_assignment BEFORE UPDATE ON c02_orders
WHEN OLD.billing_job_id IS NULL AND NEW.billing_job_id IS NOT NULL AND (
  OLD.confirmed_at IS NULL OR NOT EXISTS (
    SELECT 1 FROM work_orders j WHERE j.organisation_id=NEW.organisation_id
      AND j.id=NEW.billing_job_id AND j.customer_id=NEW.customer_id
  ) OR (NEW.billing_anchor_kind='product_fulfilment' AND (
    OLD.state NOT IN ('confirmed','reserved') OR NOT EXISTS (
      SELECT 1 FROM c02_lines l WHERE l.organisation_id=NEW.organisation_id AND l.order_id=NEW.id
    ) OR EXISTS (
      SELECT 1 FROM c02_lines l WHERE l.organisation_id=NEW.organisation_id AND l.order_id=NEW.id
        AND (l.kind<>'product' OR l.frozen_at IS NULL)
    )
  ))
)
BEGIN SELECT RAISE(ABORT,'Ineligible C02 billing anchor'); END;

CREATE TRIGGER c02_order_frozen_delete BEFORE DELETE ON c02_orders WHEN OLD.confirmed_at IS NOT NULL
BEGIN SELECT RAISE(ABORT,'Frozen C02 order'); END;
CREATE TRIGGER c02_no_late_line_insert BEFORE INSERT ON c02_lines
WHEN EXISTS(SELECT 1 FROM c02_orders o WHERE o.organisation_id=NEW.organisation_id AND o.id=NEW.order_id AND o.state<>'draft')
BEGIN SELECT RAISE(ABORT,'C02 order closed to new lines'); END;
CREATE TRIGGER c02_fulfilment_immutable_update BEFORE UPDATE ON c02_fulfilments
BEGIN SELECT RAISE(ABORT,'Immutable C02 fulfilment'); END;
CREATE TRIGGER c02_fulfilment_immutable_delete BEFORE DELETE ON c02_fulfilments
BEGIN SELECT RAISE(ABORT,'Immutable C02 fulfilment'); END;
CREATE TRIGGER c02_command_immutable_update BEFORE UPDATE ON c02_commands
BEGIN SELECT RAISE(ABORT,'Immutable C02 command'); END;
CREATE TRIGGER c02_command_immutable_delete BEFORE DELETE ON c02_commands
BEGIN SELECT RAISE(ABORT,'Immutable C02 command'); END;
CREATE TRIGGER c02_invoice_line_immutable_update BEFORE UPDATE ON c02_invoice_lines
BEGIN SELECT RAISE(ABORT,'Immutable C02 finance line link'); END;
CREATE TRIGGER c02_invoice_line_immutable_delete BEFORE DELETE ON c02_invoice_lines
BEGIN SELECT RAISE(ABORT,'Immutable C02 finance line link'); END;
