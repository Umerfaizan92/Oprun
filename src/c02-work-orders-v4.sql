CREATE TABLE c02_schema (component TEXT PRIMARY KEY CHECK(component='c02'), version INTEGER NOT NULL CHECK(version=4), installed_at TEXT NOT NULL) STRICT;
CREATE TRIGGER c02_product_work_order_identity
BEFORE UPDATE ON work_orders
WHEN NEW.product_order_id IS NOT OLD.product_order_id OR ((OLD.product_order_id IS NOT NULL OR EXISTS (SELECT 1 FROM c02_orders o WHERE o.organisation_id=OLD.organisation_id AND o.billing_job_id=OLD.id)) AND
  (NEW.id IS NOT OLD.id OR NEW.organisation_id IS NOT OLD.organisation_id OR NEW.customer_id IS NOT OLD.customer_id))
BEGIN
  SELECT RAISE(ABORT,'Product work-order identity is immutable');
END;
CREATE TRIGGER c02_product_work_order_binding
BEFORE UPDATE OF billing_job_id,billing_anchor_kind ON c02_orders
WHEN OLD.billing_job_id IS NULL AND NEW.billing_job_id IS NOT NULL
AND (OLD.state IN ('draft','cancelled') OR EXISTS (
  SELECT 1 FROM c02_lines l WHERE l.organisation_id=NEW.organisation_id AND l.order_id=NEW.id AND l.frozen_at IS NULL
) OR NOT EXISTS (
  SELECT 1 FROM work_orders j
  WHERE j.organisation_id=NEW.organisation_id AND j.id=NEW.billing_job_id
    AND j.customer_id=NEW.customer_id
    AND ((NEW.billing_anchor_kind='product_fulfilment' AND j.product_order_id=NEW.id)
      OR (NEW.billing_anchor_kind='service' AND j.product_order_id IS NULL
        AND EXISTS (SELECT 1 FROM c02_lines l WHERE l.organisation_id=NEW.organisation_id
          AND l.order_id=NEW.id AND l.kind='service' AND l.frozen_at IS NOT NULL)))
))
BEGIN
  SELECT RAISE(ABORT,'Work order does not match the commercial classification');
END;

CREATE TRIGGER c02_bound_work_order_delete
BEFORE DELETE ON work_orders
WHEN EXISTS (
  SELECT 1 FROM c02_orders o
  WHERE o.organisation_id=OLD.organisation_id AND o.billing_job_id=OLD.id
)
BEGIN
  SELECT RAISE(ABORT,'C02 billing work-order identity is immutable');
END;

CREATE TRIGGER c02_no_late_line_reparent
BEFORE UPDATE OF organisation_id, order_id ON c02_lines
WHEN (NEW.organisation_id IS NOT OLD.organisation_id OR NEW.order_id IS NOT OLD.order_id)
  AND EXISTS (SELECT 1 FROM c02_orders o WHERE o.organisation_id=NEW.organisation_id
    AND o.id=NEW.order_id AND o.state<>'draft')
BEGIN
  SELECT RAISE(ABORT,'C02 order closed to new lines');
END;
