# Checkpoint 063 — Unscheduled product anchors and C02 transactions

This checkpoint continues published CP062 `57a87593db4c328e48b4342a325dba6871cf949f` and executable `247888bc3142614c2e77f6e65a45575761c41e96` from independent baseline `581198f6641c0c710ee0a3c4cb49afa2825a664b`. [CP062 verification and earlier schema evidence](PRG05C-C02-CHECKPOINT-062-VERIFICATION.md)

## Proposed DDL for central approval

A disposable CP062-shaped database shows that `start_at` is the only existing work-order scheduling column with a mandatory value. The table has foreign keys to organisations (cascade) and bookings (set null). Incoming FKs are from organisation_finance_entries (set null), job_offers, job_photos, job_media_reasons and job_payments (cascade), and the version 2 C02 orders and fulfilments (no action). The existing indexes cover tenant/start/status, tenant/customer, tenant/status, and the C02 unique tenant/job key. The C02 anchor assignment trigger reads the table. Inspection found no other work-order-dependent triggers or views in this fixture. Logical links in tenant documents, stock movements, payment notices and automation payloads also retain their identifiers. The fresh bootstrap and the additive work-order column migrations in src/db.js explain the materialised column list below.

SQLite requires rebuilding the table to change its NOT NULL constraint. The smallest additional column is `product_order_id`. The existing C02 association is authoritative for application guards. The new column and deferred foreign key ensure at commit that the only unscheduled jobs belong to a real reciprocally linked order, with no time window for other connections to observe an unclassified row.

```sql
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
```

Recreate these exact indexes after rename and before reinstating the existing C02 assignment trigger.

```sql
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
```

Retain the existing version 2 rules that reject a preassigned billing job on order INSERT and prohibit later reassignment. Add the new indexes and triggers to exact schema validation under proposed version 3. The exact marker DDL is `CREATE TABLE c02_schema (component TEXT PRIMARY KEY CHECK(component='c02'), version INTEGER NOT NULL CHECK(version=3), installed_at TEXT NOT NULL) STRICT`. Rebuild the marker inside the same transaction and preserve its installation timestamp. Do not accept version 1 or any unrecognised schema. For version 2, refuse existing product classifications or anomalous legacy orders pending an explicit fixture-specific review. Existing service associations must validate unchanged.

### Migration and rollback sequence

1. Fence every writer including workers, server replicas, caches with deferred writes and operating scripts. Take a verified offline backup and test restore in an isolated location before initiating a later authorised migration. No production action is part of this checkpoint.
2. Inspect `sqlite_schema`, `table_xinfo('work_orders')`, `foreign_key_list`, and all manifest-listed dependent objects. Refuse unknown columns, triggers, views, indexes, preexisting failures or version 2 product anchors. Do not silently discard schema variations.
3. With a private connection and no active transaction, turn foreign keys off for the SQLite rebuild and use `BEGIN IMMEDIATE`. Save the exact old rows under a temporary copy and save dependent-object definitions. Drop `c02_anchor_validate_assignment` temporarily so SQLite can reparse the schema during rename. Create the parent unique index and replacement table. Copy all existing columns explicitly, unchanged, with NULL as the new product column. Drop the old table and rename the replacement to `work_orders`. Do not rename the old table first. Restore all saved indexes and the original assignment trigger, then install the two additional triggers and replace the marker under exact version 3 validation.
4. Check old and new row counts, and run bidirectional `EXCEPT` on explicitly selected old columns using the temporary copy. Compare dependent identifiers and counts. Require zero rows from `PRAGMA foreign_key_check` and `ok` from `PRAGMA integrity_check`. Require no scheduled product or unscheduled service rows. Compare every C02-linked job to the expected tenant, customer, product order and classification. Roll back the entire transaction if any check fails. Re-enable foreign keys and recursive triggers, reopening and repeating structural validation before starting an updated binary.
5. Once committed, never start an old writer. Recovery is a controlled, verified pre-cutover restore or a reviewed forward repair. Rolling back the code alone cannot reverse the storage format. Preserve the populated-schema startup fence until writer, authority, Finance and populated restore acceptance are complete.

The future creation transaction first validates a confirmed product-only order with frozen lines, actor, tenant, customer and draft revision. It inserts the unscheduled job with its product order ID and zero workers, updates both immutable C02 association fields, adds audit and receipt, and commits with the reciprocal deferred FK. A failed association or crash rolls back all effects. Existing service import, direct creation and booking routes continue requiring a real start and must reject attempts to provide the discriminator. Internal creation must not emit service events.

## Finance readiness and cost specification

Resolve readiness inside the same immediate transaction as the consolidated draft operation, after active session, membership, entitlement, Finance grants, order visibility and durable receipt checks. Require valid frozen quote snapshots, immutable association, no conflicting invoice links, deposits, progress billing or existing issued quantities. For product orders, each product line must have a tenant- and SKU-matched physical use movement for its durable delivered quantity, or an explicit cancellation for each undelivered atom. For service lines use durable fulfilment from the correctly linked completed service job. Hybrid orders require both, with no implication from product readiness to service completion. A fully cancelled line contributes no amount. Partial delivered-only billing requires zero discount and unchanged tax rules. Preserve the existing explicit Finance reconciliation gates.

Use one receipt per tenant, command kind and key. Before durable success, write the Finance draft, stable operational-line mappings and audit together. Keep the active-link uniqueness index. Reject mismatched fingerprints and report existing conflicting billing for review. CP062's guarded Pipeline and Finance draft-from-job paths are already identified callers. Finance direct create, convert, edit and issue, document egress/linking and automated draft paths also require shared checks. Ordinary service jobs keep the existing completion prerequisite. Payment and refund execution retain their accepted contracts.

Stock reservation and cancellation of an undelivered remainder have zero physical cost. Recognition uses durable fulfilment joined by tenant and movement ID to the unique signed stock decrement with its captured unit cost, checking quantity and SKU. Sum atom-unit-cost products in integer arithmetic and round once to minor units, half up for positive cost, with safe-integer bounds. Use the existing local job-finance expense category and audit, avoiding double-counting movements already recognised via the service job link. Keep issued invoice amounts and actual payment receipts independent. Current `syncJobFinance` rebuilds auto entries and recognises materials only after service completion or payment. Product expense recognition needs the explicit evidence branch above before enabling anchors. This checkpoint changes neither valuation nor Finance recognition.

## Implemented and still open

- Stock movement operations for enrolled items now use the existing receipt and immediate transaction boundary, including exact quantity validation, reservation-aware use/waste, receipt unit costing and owner count detection. Replenishment preserves open discrepancy evidence until recount. The stock list and reorder scan distinguish verified available quantity from unresolved counts. Metadata reads are serialized with mutations, and unit changes and archive are refused while enrolled. Legacy items retain their existing quantity convention.
- The existing stock movement adapter rechecks active membership, a current session, entitlement, current stock grants, tenant ownership and job visibility before replay. Owner recount remains an internal operation. No separate C02 endpoint is exposed.
- Commercial confirmation copies existing issued and accepted Finance quote lines with stable source IDs, resolves current approved attribution, freezes values, and reserves all product lines in one command. Stock insufficiency on any SKU rolls back every prior reservation and snapshot. A companion service-evidence operation records a matching already completed service job without changing that job or product holds. Draft authoring UI, order ingress, and Finance adapters remain open.
- Added worker-response, capacity, queued offer and queued reminder guards. Prior CP062 offer, service completion, reminder, and draft guards remain. Other direct mutations, allocation selectors, workforce and calendar views, productivity and AI reporting, and export distinction still require full audited coverage.
- The candidate retains the existing version 2 schema and historic version 1 fixture. It does not apply the proposed rebuild, create product anchors, expose C02 operational routes, or remove the populated-schema startup fence. Claude's independent end-to-end acceptance remains open.
