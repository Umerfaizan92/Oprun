CREATE TABLE c02_schema (component TEXT PRIMARY KEY CHECK(component='c02'), version INTEGER NOT NULL CHECK(version=7), installed_at TEXT NOT NULL) STRICT;
CREATE TRIGGER c02_invoice_link_update BEFORE UPDATE ON c02_invoice_links
WHEN OLD.state<>'linked'
  OR NEW.organisation_id IS NOT OLD.organisation_id
  OR NEW.order_id IS NOT OLD.order_id
  OR NEW.invoice_id IS NOT OLD.invoice_id
  OR NEW.linked_at IS NOT OLD.linked_at
  OR NEW.invoice_revision<>OLD.invoice_revision+1
  OR NOT EXISTS(
    SELECT 1 FROM tenant_documents d
    WHERE d.organisation_id=OLD.organisation_id AND d.id=OLD.invoice_id
      AND d.kind='invoice' AND d.issued_at IS NULL AND d.revision=NEW.invoice_revision
      AND ((NEW.state='cancelled' AND d.status='cancelled')
        OR (NEW.state='linked' AND d.status='draft'
          AND d.approved_revision IS NULL AND d.approved_by IS NULL
          AND d.number IS NULL AND d.due_at IS NULL AND d.compliance_json IS NULL
          AND d.seller_json IS NULL AND d.buyer_json IS NULL AND d.ruleset_id IS NULL
          AND EXISTS(
            SELECT 1 FROM audit_logs a JOIN audit_logs p
              ON p.id=json_extract(a.metadata_json,'$.approval_event_id')
              AND p.organisation_id=a.organisation_id AND p.entity_id=a.entity_id
              AND p.action='finance.invoice_approved' AND p.module='finance' AND p.entity_type='invoice'
              AND p.user_id=json_extract(a.metadata_json,'$.approval_actor')
              AND p.created_at=json_extract(a.metadata_json,'$.approval_timestamp')
              AND json_extract(p.metadata_json,'$.revision')=OLD.invoice_revision
              AND p.event_hash=json_extract(a.metadata_json,'$.approval_event_hash')
            WHERE a.organisation_id=OLD.organisation_id AND a.entity_type='invoice'
              AND a.entity_id=OLD.invoice_id AND a.action='finance.c02_approval_withdrawn'
              AND length(a.event_hash)=64 AND length(p.event_hash)=64
              AND a.module='finance' AND a.user_role='owner' AND a.user_id IS NOT NULL
              AND length(json_extract(a.metadata_json,'$.command_key'))=36
              AND length(json_extract(a.metadata_json,'$.reason')) BETWEEN 3 AND 300
              AND json_extract(a.metadata_json,'$.withdrawal_actor')=a.user_id
              AND json_extract(a.metadata_json,'$.withdrawal_timestamp')=d.updated_at
              AND json_extract(a.metadata_json,'$.approval_revision')=OLD.invoice_revision
              AND json_extract(a.metadata_json,'$.invoice_id')=OLD.invoice_id
              AND json_extract(a.metadata_json,'$.order_id')=OLD.order_id
              AND EXISTS(SELECT 1 FROM c02_orders o WHERE o.organisation_id=OLD.organisation_id
                AND o.id=OLD.order_id AND o.revision=json_extract(a.metadata_json,'$.order_revision')
                AND o.billing_job_id=d.work_order_id AND o.customer_id=d.customer_id)
              AND json_extract(a.metadata_json,'$.previous_document_revision')=OLD.invoice_revision
              AND json_extract(a.metadata_json,'$.document_revision')=NEW.invoice_revision
          )))
  )
BEGIN SELECT RAISE(ABORT,'C02 invoice link cannot be changed'); END;
