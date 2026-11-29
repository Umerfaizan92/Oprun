# Checkpoint 064 — Version 3 rebuild and operational identity gate

This checkpoint continues CP063 publication `cf2e217289eb7c1b8f66e1eaef367e128371ad07` and tested executable `060573d2fee045273b80bb7b3c5515f792ee5741`. Independent baseline `581198f6641c0c710ee0a3c4cb49afa2825a664b` remains preserved. [Approved schema specification](PRG05C-C02-CHECKPOINT-063.md) · [CP063 verification history](PRG05C-C02-CHECKPOINT-063-VERIFICATION.md)

## Implemented and exercised

- The approved version 3 overlay is in [the rebuild DDL](../../src/c02-work-orders-v3.sql), applied over the preserved [version 2 DDL](../../src/c02-schema.sql). The private installer takes one immediate transaction and checks exact objects, explicit column-copy equality in both directions, old and new row counts, dependent primary keys, reciprocal identity, integrity and foreign keys. It restores connection pragmas. Version 1, unrecognised or drifted version 2, and previous product anchor associations are refused. The permanent tests inject failures after copy, replacement, object creation and final integrity checks, and verify dependent records and marker time after reopening.
- Internal product-anchor creation stores an unscheduled zero-worker job and both immutable association fields under one receipt and audit transaction. It checks active membership, current revision, confirmed product-only lines, and the tenant and customer match. It takes the caller's authority predicate before receipt lookup. There is no production route or completed adapter for it. The internal operation uses the existing confirm receipt kind with a distinct operation tag included in its fingerprint. Independent processes produced one committed anchor and one refusal, and replay returned the committed receipt. An injected assignment failure left no new work order or receipt.
- Internal order ingress creates one operational draft from an exact accepted quote revision. The CP063 confirmation, reservations, and service-evidence boundaries are retained. Product fulfilment in isolated fixtures uses the existing movement and receipt transaction with a reciprocal product anchor check. Existing stock writer, enrolment, count and remedy mechanisms continue from CP061–CP063. Owner-facing discrepancy resolution, complete order and remedy adapters, workflow UI and localisation are pending.
- Internal billing evidence checks the reciprocal anchor, frozen commercial lines, delivered and explicitly cancelled quantities, recognised service completion, prior invoice/deposit associations, fixed discounts and ruleset changes. It verifies tenant, SKU, signed physical movement quantity and captured cost. Mixed fractional deliveries at 101 and 125 cents per unit yield 90 cents of recognised *cost evidence* for 0.8 units, rounded once. Reservations and the cancelled 0.2 units produce no cost evidence. No ledger posting or invoice creation uses this calculation yet.
- Finance create, convert, edit, issue and job-derived draft paths, Pipeline invoice issue, and the manual job Finance and customer mutation endpoints deny C02 records that require consolidated handling. Legacy payment and refund code is unchanged. Direct job creation and workspace imports refuse a supplied product discriminator. The rest of the service mutation, scheduling, capacity, AI and productivity inventory remains a condition of operational activation.
- Existing owner JSON and CSV exports now include explicit C02 allowlists for orders, lines, fulfilment and remedy state. Case text, requested outcomes, private notes, command receipts and fingerprints are excluded. Tests verify foreign-tenant isolation, staff denial and spreadsheet formula protection. The existing general work-order export remains available for legitimate records.

## Material continuous-identity finding

With the exact approved DDL and foreign keys and recursive triggers enabled, SQLite can replace a linked work-order row with a scheduled service row using the same primary key. The product-side foreign key disappears with the replaced row. The C02-side foreign key continues resolving the same tenant and job ID. As a result, the update trigger is bypassed and foreign-key validation alone reports no error. The permanent characterisation verifies this on a disposable transaction and rolls it back. Structural startup validation detects the mismatch, but cannot substitute for a write-time database constraint.

Proposed separate amendment, pending central review. Protect every linked C02 work-order identity, including service anchors, from delete and replacement. Keep recursive triggers required on all writer connections. Also extend the approved identity trigger's protected-row predicate to cover work-order identities referenced from C02 even when product_order_id is NULL. That closes direct service-anchor customer reassignment as well.

```sql
CREATE TRIGGER c02_bound_work_order_delete
BEFORE DELETE ON work_orders
WHEN EXISTS (
  SELECT 1 FROM c02_orders o
  WHERE o.organisation_id=OLD.organisation_id AND o.billing_job_id=OLD.id
)
BEGIN
  SELECT RAISE(ABORT,'C02 billing work-order identity is immutable');
END;
```

The trigger alteration is to replace `OLD.product_order_id IS NOT NULL` in the existing `c02_product_work_order_identity` update condition with `(OLD.product_order_id IS NOT NULL OR EXISTS (SELECT 1 FROM c02_orders o WHERE o.organisation_id=OLD.organisation_id AND o.billing_job_id=OLD.id))`. Preserve the existing ID, tenant and customer comparisons and the separate product-order comparison. Both changes would require exact-object validation and new regression checks. This checkpoint implements neither amendment.

The reciprocal foreign key and a delete fence also affect organisation cascades. C02 history already has non-cascading organisation and work-order references. PRG-08 P1 must explicitly reconcile retention, deletion and lawful access before any release. No account deletion changes are included.

## Release and acceptance boundaries

Product anchor routes and consolidated Finance writing stay disabled pending write-time identity protection, complete service and Finance guard coverage, invoice retry/deduplication verification, valuation integration and application authorisation. The populated-schema startup fence remains active. The historical CP060–CP063 suites continue covering existing workflows, restore and isolation. The C02 checks here extend schema rollback, reciprocal binding, concurrent local creation, product fulfilment evidence, draft ingress and redacted export. They do not establish full CP060–CP064 acceptance, full service/product/hybrid billing, or populated operational startup. Claude retains independent acceptance. No production migration, restore or deployment was performed.
