CREATE TABLE c02_schema (component TEXT PRIMARY KEY CHECK(component='c02'), version INTEGER NOT NULL CHECK(version=3), installed_at TEXT NOT NULL) STRICT;
CREATE UNIQUE INDEX c02_order_anchor_reference
  ON c02_orders(organisation_id,id,billing_job_id);
CREATE TABLE work_orders_new (
  id TEXT PRIMARY KEY, organisation_id TEXT NOT NULL, booking_id TEXT, title TEXT NOT NULL, address TEXT, start_at TEXT,
  estimated_hours REAL, required_workers INTEGER NOT NULL DEFAULT 1, required_level INTEGER NOT NULL DEFAULT 1,
  required_skills TEXT NOT NULL DEFAULT '[]', status TEXT NOT NULL DEFAULT 'awaiting_allocation',
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL, customer_id TEXT, invoice_issued_at TEXT, due_at TEXT,
  late_fee_cents INTEGER NOT NULL DEFAULT 0, late_fee_applied_at TEXT, price_cents INTEGER NOT NULL DEFAULT 0,
  paid_cents INTEGER NOT NULL DEFAULT 0, paid_at TEXT, completed_at TEXT, materials_cents INTEGER NOT NULL DEFAULT 0,
  labour_hours REAL NOT NULL DEFAULT 0, labour_rate_cents INTEGER NOT NULL DEFAULT 0, gst_applies INTEGER NOT NULL DEFAULT 1,
  award_reference TEXT, award_classification TEXT, employment_basis TEXT, site_state TEXT, licence_required TEXT,
  whs_induction_required INTEGER NOT NULL DEFAULT 0, min_engagement_hours REAL, created_by_user_id TEXT,
  product_order_id TEXT,
  CHECK ((product_order_id IS NULL AND start_at IS NOT NULL) OR
         (product_order_id IS NOT NULL AND id IS NOT NULL AND customer_id IS NOT NULL AND start_at IS NULL
           AND completed_at IS NULL AND booking_id IS NULL AND required_workers=0)),
  FOREIGN KEY(organisation_id) REFERENCES organisations(id) ON DELETE CASCADE,
  FOREIGN KEY(booking_id) REFERENCES bookings(id) ON DELETE SET NULL,
  FOREIGN KEY(organisation_id,product_order_id,id)
    REFERENCES c02_orders(organisation_id,id,billing_job_id) DEFERRABLE INITIALLY DEFERRED
);
CREATE INDEX idx_work_orders_org ON work_orders(organisation_id,start_at,status);
CREATE INDEX idx_work_orders_organisation_id_customer_id ON work_orders(organisation_id,customer_id);
CREATE INDEX idx_work_orders_organisation_id_status ON work_orders(organisation_id,status);
CREATE UNIQUE INDEX c02_job_tenant_key ON work_orders(organisation_id,id);
CREATE TRIGGER c02_product_work_order_identity
BEFORE UPDATE ON work_orders
WHEN NEW.product_order_id IS NOT OLD.product_order_id OR (OLD.product_order_id IS NOT NULL AND
  (NEW.id IS NOT OLD.id OR NEW.organisation_id IS NOT OLD.organisation_id OR NEW.customer_id IS NOT OLD.customer_id))
BEGIN
  SELECT RAISE(ABORT,'Product work-order identity is immutable');
END;
CREATE TRIGGER c02_product_work_order_binding
BEFORE UPDATE OF billing_job_id,billing_anchor_kind ON c02_orders
WHEN OLD.billing_job_id IS NULL AND NEW.billing_job_id IS NOT NULL
AND NOT EXISTS (
  SELECT 1 FROM work_orders j
  WHERE j.organisation_id=NEW.organisation_id AND j.id=NEW.billing_job_id
    AND j.customer_id=NEW.customer_id
    AND ((NEW.billing_anchor_kind='product_fulfilment' AND j.product_order_id=NEW.id)
      OR (NEW.billing_anchor_kind='service' AND j.product_order_id IS NULL))
)
BEGIN
  SELECT RAISE(ABORT,'Work order does not match the commercial classification');
END;
