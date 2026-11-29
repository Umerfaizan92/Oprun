# Checkpoint 060 — C02 persistence and transaction proposal

**Decision requested.** Approve or amend the proposed schema, quantity policy, Finance integration and writer cutover before implementation. Checkpoint 060 is a design checkpoint on the existing C02 branch. Its parent is architecture checkpoint `ae9eaf5baadc5305570b8f54a6ed3682e27cf00b`. The independent baseline `581198f6641c0c710ee0a3c4cb49afa2825a664b` and accepted executable `aed7fcf2a2c6d99be1da849e550ec7a18e5af269` remain unchanged. CP046–CP049 exact commits and blobs are recorded in [Checkpoint 059](PRG05C-C02-CHECKPOINT-059.md). Claude retains independent acceptance.

## Authority, order root and scope

`tenant_documents` remains authoritative for customer-facing quotations, bookings, invoices, deposits and notes. Use one C02 operational extension per existing tenant quotation, including product-only quotes. The extension starts in draft against an existing quote and confirms against the accepted, current quote revision. An estimate goes through the existing estimate-to-quote path before it can become a C02 order. The quote remains a quotation. The sidecar supplies order state and references without a new document kind, a new CRM or a second ledger. V1 permits one commercial customer and one billing work order per C02 order. The quote customer, booking customer, billing work order customer and invoice customer must agree. Every optional booking is a tenant booking of this quote and points to the same work order. The rules also apply when the work order already exists.

`stock_moves` remains authoritative for physical quantity; `stock_items` for the SKU, current display unit and cost; `work_orders` and `job_offers` for scheduling, allocation and job completion; `workspace_configuration_revisions` for approved identity lineage; `fin_lines`, `tenant_documents` and the established Finance functions for monetary calculation and issue. Payments and refunds keep their current work-order linkage and existing precision, account binding and reconciliation logic. Owner audit uses the existing chain; operational evidence and replay use their own typed storage. CP046 approved identity and ordinary workflow, CP047 operational and remedy research, CP048 finance and communications boundaries, and CP049 regulated default denial constrain the design.

**Finance conflict requiring a decision:** `src/finance/service.js:create` requires a real work order for invoices and deposits. `convert` requires a quote-linked booking/job. Invoice issue updates the work order and existing payments depend on it. The preferred option is to approve an ordinary product fulfilment work order as a genuine operational record and billing anchor, with an explicit product-only guard on offers, scheduling, automatic notices, AI and external dispatch; the stock fulfilment state stays independent of job completion. This option requires review of every job writer and effect hook. Until approved and guard coverage is demonstrated, product-only invoicing is blocked where no eligible existing billing work order exists. Jobless invoicing would change the Finance contract and is outside C02 approval. A hybrid uses the existing eligible service job as its one billing anchor. Multiple billing jobs, storefront checkout and settlement are outside V1.

## Exact proposed DDL (design only)

SQLite STRICT, schema version 1. Text IDs are existing opaque IDs or application-generated UUIDs. All timestamps are UTC ISO 8601, validated on write. Quantities are integer millionths of the recorded unit. Money retains the accepted Finance ledger-integer representation and validation; column names ending in `_cents` follow that existing convention. All foreign keys below use the default NO ACTION behaviour. No new cascades. State checks in the transaction specification complement the DDL's shape and referential constraints. Existing global IDs are preserved; composite tenant indexes provide unique parent keys for foreign keys. Draft rows can be edited with an expected revision before confirmation. All historical evidence rows are retained.

```sql
CREATE UNIQUE INDEX c02_document_tenant_key ON tenant_documents(organisation_id,id);
CREATE UNIQUE INDEX c02_customer_tenant_key ON tenant_customers(organisation_id,id);
CREATE UNIQUE INDEX c02_job_tenant_key ON work_orders(organisation_id,id);
CREATE UNIQUE INDEX c02_stock_tenant_key ON stock_items(organisation_id,id);
CREATE UNIQUE INDEX c02_movement_tenant_key ON stock_moves(organisation_id,id);
CREATE UNIQUE INDEX c02_fin_line_tenant_document_key ON fin_lines(organisation_id,document_id,id);

CREATE TABLE c02_schema (
  component TEXT PRIMARY KEY CHECK(component='c02'),
  version INTEGER NOT NULL CHECK(version=1),
  installed_at TEXT NOT NULL
) STRICT;

CREATE TABLE c02_orders (
  organisation_id TEXT NOT NULL REFERENCES organisations(id),
  id TEXT NOT NULL,
  quote_id TEXT NOT NULL,
  customer_id TEXT NOT NULL,
  booking_id TEXT,
  billing_job_id TEXT,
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
  (OLD.billing_job_id IS NOT NULL AND NEW.billing_job_id IS NOT OLD.billing_job_id)
)
BEGIN SELECT RAISE(ABORT,'Frozen C02 order'); END;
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
```

Each structure supplies a separate integrity boundary. `c02_schema` records installer completion. `c02_orders` provides the stable commercial workflow root and one billing job. `c02_lines` owns immutable attribution and agreed terms. `c02_stock_profiles` records explicit unit and quantity enrolment. `c02_reservations` owns the outstanding product hold; `c02_fulfilments` is append-only evidence for physical and service completion. `c02_stock_counts` records a genuine observation that cannot yet enter the physical ledger. `c02_commands` is the durable commit receipt. The invoice links constrain one active consolidation and link it to stable operational lines without modifying historical Finance rows. The remedy table separates private case material and escalation from financial actions. Rollout must assert at most 500 lines per order, global quantity bounds and valid reference kinds in the writer; foreign keys alone cannot prove completion, line kind or commercial equivalence.

## Quantity contract and inventory writer inventory

Existing quantities are SQLite `REAL`, accepted via `z.coerce.number()` and limited to 10,000,000 per stock operation in `src/saas-platform.js:555–579`. Stock adjustment computes a signed delta using floating-point on-hand. Existing displays round to three decimals and cost reads round resulting ledger integers. `stock_items.unit` is a free label and does not establish a conversion or whether an item is divisible.

For C02, parse a quantity from a bounded, ungrouped decimal string with one to eight integral digits and optionally one to six fractional digits. Reject exponent, whitespace, signs, grouping, nonfinite values, excess scale including excess trailing digits, zero for holds and fulfilment, and negatives for user-supplied counts. Signed deltas exist only inside the stock writer. Convert digits to a BigInt number of atoms; reject over 10,000,000,000,000 atoms per operation or line and over 9,007,199,254,740,991 atoms for any aggregate or intermediate stored in SQLite or returned as a JavaScript integer. Sum using checked BigInt across signed per-row atoms, never SQLite's floating SUM for admission. Never round user input. The UX may parse the locale decimal separator into a canonical string before submission. Record the smallest increment at enrolment: 1,000,000 atoms for whole pieces; for example, 1,000 for a kilogram SKU measured to the gram or a metre SKU measured to the millimetre; 1 for stock that demonstrably uses six decimal places. Respect the owner's selected increment for any other existing unit, require integer divisibility, and avoid automatic conversions. Reject unit change or archive while the item is enrolled in V1; review any later replacement explicitly.

The physical ledger remains the sum of its signed movements. Before enrolling an item and upon each guarded write, validate each accumulated historical numeric value independently. Derive the nearest atom candidate, serialize the candidate as a canonical six-place-or-shorter decimal, and require that parsing it back yields the identical finite IEEE value read from SQLite (normalize negative zero); also check increment, per-row magnitude and aggregate limits. Reject a row whose nearest candidate cannot round trip exactly. This admits normal binary representations such as 0.1 and conservatively refuses legacy sub-atom arithmetic residue or excess-scale values. Do not silently rewrite old rows, round their sums or store a second physical balance. Report the specific item to the authorised owner for quantity review; unenrolled inventory retains the existing path. On enrolled writes, compute adjustment delta in atoms, write a signed canonical decimal to the existing `REAL` movement column, and verify it round trips within the transaction; costing uses the existing read but no quantity comparisons use its rounded output.

For an enrolled item with no unresolved count, on-hand is the canonical signed sum; available is on-hand minus the total of outstanding holds, with `0 <= held <= on_hand`. For each product line, `fulfilled + cancelled + held <= agreed`; service has no held quantity. With a count open display ledger on-hand, holds, recorded count and a discrepancy indicator. Available for new allocations is zero during review, even if the ledger's arithmetic available figure is positive. Fulfilment consumes its own hold and the equivalent physical movement together. Cancellation affects only the requested line's remaining quantity and never creates a physical movement.

| Existing source at Checkpoint 059 | Current transaction boundary | Required proposed boundary |
|---|---|---|
| `POST /api/saas/stock/items/:id/move`, `src/saas-platform.js:555–579`; UI `saas/workspace-stock.js` | The tenant item/job check, role/assignment checks and on-hand read precede the insert transaction. `in`, `use`, `adjust`, `waste` insert at line 575. Receipt can also update item cost at line 576. A `use` syncs job finance and audits afterward. | Enrolled paths read item, grants, holds and physical movements under the same immediate transaction as the movement, same-item cost update, local-only costing update, audit and receipt. Preserve role/assigned-job checks, quantity semantics and existing currency/cost logic. If costing has an effect hook, use only its approved local bookkeeping portion and fail before writing if unavailable. No external side effects. |
| `POST /api/saas/stock/items`, `PATCH /stock/items/:id`, `DELETE /stock/items/:id` in `src/saas-platform.js:529–552` | Single-row insert, metadata update or soft archive, audited separately. No holding state read. | For enrolled items use an immediate transaction to guard unit, active state and permission changes. Retain cost/name/SKU metadata edits and keep past snapshots. Unenrolled items gain no reservations. |
| `src/saas-platform.js:436–445`, stock cost by job; `src/automation.js:38–43`, low-stock monitor | Read `stock_moves` or physical on-hand; monitor may generate existing effects. Neither mutates stock quantities. | Keep physical reports and existing notices on their current authoritative inputs. C02 writes must not call the monitor, schedule jobs or emit outward events. Label held/available separately. |
| `src/db.js:1737–1748`; account deletion/export, backup/restore and synthetic fixtures | Bootstrap creates stock tables. Search found no production stock import, other direct movement writer, order fulfilment writer, or operator physical override. Backup or restore can replace the DB as a whole. Direct SQLite/operator SQL is outside HTTP guards. | Gate every writer and scheduled writer before enabling holds. Disallow unguarded SQL edits and mixed-version writers. Keep migrations and restores offline under the runbook. Future import, adjustment override and account deletion require separate review under PRG-08 P1. |

A proposed physical adjustment below total held records the observed count, current ledger and holds in one local discrepancy row plus receipt and audit. Return a successful observation receipt, with `reconciliation_required` and **no movement**. Publish which authorised orders/items are affected in the owner UI, with projected shortage and requested human disposition. No new hold, product release to a customer, or ordinary negative stock write while unresolved. Cancellation and hold release may proceed for their own orders. Receipts can replenish. An owner can record a fresh count and resolve in an immediate transaction only after the current count covers surviving holds. Allow the owner to explicitly release or cancel individually selected order quantities with the corresponding permissions/receipts; no automatic priority or cancellation. On resolution, record the final physical adjustment, if still necessary, and close the observation with actor and time. Keep the first observed count and trace subsequent evidence in the audit (numeric facts only). The aggregate discrepancy status is derived from open observations on associated stock, independently of the commercial status.

## State and transaction contract

| Command | Allowed start and preconditions | Committed state and quantity effects |
|---|---|---|
| Confirm | Draft; nonempty valid lines; existing accepted tenant quote and exact revision; eligible attribution, quantities and prices; current grants; no affected stock discrepancy. Lock all requested stock and aggregate requirements by item. | Atomically freeze the quote reference and all lines and hold the full requested product quantities. Insufficient quantity anywhere is 409 and leaves every line in draft, with no successful receipt. Product/hybrid begins reserved, service-only confirmed. |
| Reserve or increase | Confirmed/reserved/partially fulfilled; product only; no open discrepancy; request within unfulfilled, uncancelled amount; sufficient unreserved physical quantity. | Increase only the order's hold, no physical movement. Enrolled stock never participates in a partial-success operation. |
| Reduce hold | Reserved or partially fulfilled; own unfulfilled hold, positive reduction bounded by held. | Release hold only. It can create a gap to be reserved again. Commercial agreement stays unchanged. |
| Product fulfil | Confirmed order, nonterminal product line, no discrepancy; positive quantity within own current hold and physical stock. | Append one `use` movement for the SKU and one product evidence row and lower the corresponding hold. If all agreed lines are delivered, the order is fulfilled; otherwise partial progress is recorded. |
| Service complete | Confirmed order; associated work order belongs to the same tenant, quote/customer and billing anchor; existing job completion guards and actor assignment/operations grant pass; selected service lines active. | Commit existing job and booking completion updates and full outstanding service evidence for the selected service lines. No stock mutations. V1 one completion per service line and one service work order per order. Require selected lines to include all outstanding service lines covered by this job, or explicitly cancel excluded lines before completion. |
| Cancel | Draft cancel permitted. For confirmed orders, owner/authorised operator explicitly selects the outstanding remainder; each requested line must still be nonterminal; settled invoice constraints checked under lock. | Draft cancellation never holds stock. Increase cancelled quantity only for undelivered remainder and release only the corresponding hold. No physical movement or service completion is fabricated. No payment or refund is initiated. Existing job cancellation is separate and must not silently alter shared bookings. |
| Count/reconcile | Enrolled item, active owner for reconciliation, sufficient stock grant; current discrepancy and quantity inputs checked under lock. | See count policy above. Reconciliation is an overlay; progress history and evidence stay intact. |

Status is recomputed and persisted under the same write lock. With all lines terminal, sum fulfilment and cancellation: all delivered is fulfilled, all cancelled is cancelled, mixed terminal delivery and cancellation is `partially_fulfilled_remainder_cancelled`. With open lines and any fulfilment evidence, state is partially fulfilled. With no fulfilment and all active product needs held, state is reserved if at least one hold exists, otherwise confirmed. Release never changes given commercial quantities. No expiry timer, automatic cancellation, oversell, partial auto-reservation or automatic waitlist.

```text
command(auth, kind, key, payload):
  authenticate server session, never read tenant from payload
  parse strict body, canonicalize IDs, decimal atoms and expected revisions
  fingerprint = SHA256(canonical sorted-key versioned request with kind and target IDs)
  BEGIN IMMEDIATE (bounded busy timeout; SQLITE_BUSY -> retryable 503)
    re-read active membership, current role ceiling, ownership/assignment and current grants
    validate tenant joins, object read permission and intended action on target
    previous = receipt[tenant, kind, key]
    if previous:
      if actor differs or fingerprint differs: rollback; 409 COMMAND_KEY_CONFLICT
      return original HTTP status and allowlisted response after read-authority check; no new write
    validate current expected revisions, state, references and quantities
    if a validated command is refused by deterministic state/quantity checks:
      persist a redacted 409 receipt, with no business mutations; COMMIT; return refusal
    perform local mutations for command, recompute affected state/revisions
    appendAuditLog(db, ...) inside this transaction; propagate any audit error
    insert successful receipt with actor, fingerprint, response and status
    assert all invariants; COMMIT; send stored response
  malformed/authentication/authorisation/reference or storage failure -> ROLLBACK; tenant-safe error
```

Canonical request fingerprint includes the semantic operation, targets, exact requested quantity, mutation fields and expected revision. Arrays preserve order when order matters and use sorted unique IDs for sets. Client keys are UUIDs, never recycled within tenant and kind. Malformed body is 400. Once authorised and tenant-bound, deterministic state, quantity and expected-revision refusals bind the key with a 409 receipt and no business writes. Repeating a refused operation after facts change requires a new key. Failures before authority/request validation, busy responses and unexpected storage faults do not bind the key. Replay precedes expected revision comparison after current authority and target validation, so the original request can be retried after its own commit advanced the revision. A changed body with the same key is 409 even if the intended new state looks similar. Revocation or hidden/foreign target takes its normal 403/404 without exposing a stored result. Each response contains IDs, committed counters/status and revision only. No private text, secrets or authority are stored in response JSON. Crash before commit leaves no effects or success receipt; after commit but before acknowledgement, the same key returns the original response, including a committed business refusal. Never run outbound effects inside the transaction, via event callbacks or via deferred outbox/hooks for C02. Use the same SQLite file/lock across server processes and no independent read/check followed by an unlocked write.

```text
confirm: verify exact accepted quote+customer; resolve eligible activity refs; aggregate by SKU;
         verify all availability; freeze lines; establish order revision and reservations
hold:    check unsettled product remainder and availability; add delta to own hold
release: check delta <= own hold; subtract delta; leave agreement and physical stock intact
partial / final product fulfil:
         check delta <= own hold, physical availability and no discrepancy
         append canonical negative stock move; decrement hold; append evidence with movement ID
         final uses the same transaction and derives terminal state from all lines
cancel:  verify remaining quantities and no incompatible active invoice/draft;
         apply explicit cancelled quantity; reduce only hold exceeding new outstanding quantity
stock consumption / waste:
         enrolled item -> same writer and request receipt; protect aggregate holds;
         authorize existing job assignment for consumption; append signed physical movement
physical adjustment:
         lock, read canonical on-hand and held; target >= held -> append target-current
         target < held -> record observation; keep ledger and holds; enter reconciliation overlay
service completion:
         validate existing job and service-only evidence, use conditional completion update;
         apply booking, local finance, evidence and audit atomically, without event dispatch
invoice draft:
         validate Finance authority, all lines resolved, billing job+customer and no conflicting invoice;
         reconcile billable quantities and exact financial snapshots; call shared local Finance writer;
         create one operation link and complete mapping to generated fin_lines; commit receipt
```

Stock adjustment and consumption on enrolled stock require compatible client request keys and membership/entitlement checks before enrolment. Until that writer cutover is complete, the enrolled path must stay disabled. Legacy borrowers of the existing stock endpoint preserve their semantics for unenrolled stock. If the ordinary product work order supplies costing attribution, attach the actual stock movement to that approved existing billing job and keep evidence linkage to the line. Never derive the work order or item via note text.

## Commercial attribution, Finance compatibility and issue boundaries

Stable operational line IDs belong to `c02_lines`. They never derive from `fin_lines.id`, descriptions, positions or activity labels. During quote draft editing the caller must identify existing operational lines explicitly; under an expected quote revision, a Finance draft rewrite maps each validated request row to its supplied operational ID. A removed draft line may be dropped before confirmation; adding one allocates a new ID. The draft association is checked against the current quote with exact ordered per-line values, quantity, tax code and totals before freezing. If the existing quote edit or estimate conversion cannot carry explicit stable mapping, require a fresh owner-confirmed C02 draft mapping and reject confirmation against changed revisions. C02 does not infer a mapping by matching duplicate descriptions. Estimate conversion creates a new quotation identity under its existing accepted flow. After confirmation, quote/line economic edits, kind changes or unrelated conversions against the C02 source are refused by the proposed shared guard. The existing booking transition to booked and other compatible status operations preserve the accepted quote revision and document link.

At confirmation, compare the submitted expected C01 revision with the current approved head, resolve activity/pack membership from authenticated tenant context and apply the existing ambiguity and permanent reservation rules. Reject quarantined, removed, stale, foreign or mismatched references with generic tenant-safe errors. For a chosen location, resolve its ordinal against that revision under the chosen activity and copy only the bounded label and declared country/region/state; apply the incoming label privacy rules and refuse a legacy label that fails them. No inferred jurisdiction. Explicitly unknown/conflicting locations remain marked as such; any regulated or unsupported restriction fails closed before ordinary dispatch or allocation. Activity model comes from the accepted interview composition for an activity, or an explicitly recorded approved operating model if the accepted configuration supplies it. Validate that the selected model permits the line kind (services for service, products for product, hybrid for either). If evidence conflicts or no approved model is available, offer unattributed ordinary work or review, with no inferred classification. C02 grants no regulatory authorisation. Validated activity snapshot, quote amounts, terms, ruleset, pricing basis and seller registration status freeze together in the transaction. Later rename, activity removal, pack removal, rollback, quarantine or a new revision affect **new** selection only. Historical reads resolve by stored snapshot, with no reassignment or repair by display label. Legacy records stay operational with null attribution and no backfill. U1 restructuring and O1-S remain unchanged.

**Single consolidated draft boundary.** Update the applicable call sites to resolve an order using its tenant quote or unique billing job under the same write lock. Listed legacy methods stay untouched for unrelated non-C02 documents; for C02, branch into one common local Finance draft operation only after current money authority:

| Existing entry point | Exact compatibility requirement |
|---|---|
| `src/pipeline.js:250–273`, `createInvoiceFromJob` and `POST /api/saas/pipeline/jobs/:id/invoice` | Use the C02 resolver instead of job totals for a C02 order. Legacy condition `completed_at` is insufficient for hybrid readiness; keep it for legacy jobs. |
| `src/finance/service.js:860–882`, `draftFromJob`; `src/finance/routes.js:66` | Use the same resolver before any AI-labelled draft creation. No AI call or automatically generated explanation required in C02. |
| `src/finance/service.js:289–304` and `src/finance/routes.js:51`, quote `convert` | Resolve C02 invoice conversion by quote; estimate-to-quote remains existing Finance. Deposit/progress requests keep their existing Finance flow and require explicit final-draft reconciliation. They must not switch the order to fulfilled. |
| `src/finance/service.js:203–220,239–253,258–287`; `src/finance/routes.js:45–50`, direct create/update/approve/issue/cancel | A direct invoice request against a C02 billing job must use canonical input, or fail with a link to the C02 draft flow. Existing unrelated manual Finance drafts and deposits remain available. Require authorisation and bound revision everywhere. C02 linked drafts may edit non-economic title or internal text with Finance approval reset and link revision advanced atomically. Direct line rewrites, customer changes or tax basis changes to a linked draft are blocked in V1 and reported for Finance reconciliation. Cancel only an eligible unpaid, unissued draft via the existing Finance cancellation path and mark its link cancelled in the same transaction; retain all old line mappings. An issued record is never edited or detached. |
| `src/automation/catalogue.js:172`, uses pipeline draft helper | For opted-in C02 orders reject automated invocation before creation. Preserve legacy job automation. Never dispatch an outward event, sender, payment link, provider call or schedule from a C02 command. |
| `src/server.js:4968`, separate legacy admin booking/invoice flow | Uses `bookings`, `quotes`, `invoices` and its separate consent path. It does not accept C02 IDs or join the new workflow. |

Calculate billable quantity from immutable fulfilment evidence only. A cancelled remainder bills zero. An order with a live remainder or open discrepancy is not ready. A fully cancelled order creates no invoice. Whole fulfilled lines must match quote monetary snapshots exactly; use the existing Finance line and currency functions and recheck pricing basis/ruleset/seller applicability before writing. For zero-discount partial-and-cancelled lines, the proposed policy is to calculate on delivered quantity using the frozen unit price, currency, tax code, registration/ruleset and inclusion basis. Show the unchanged original agreement alongside the proposed invoice calculation. If accepted Finance calculation cannot reproduce those terms or any fixed line discount/deposit/progress credit requires apportionment, show `finance_reconciliation_required` without creating a draft. An explicit, reviewed Finance policy for mixed fixed discounts and adjustments remains a release dependency. Do not invent refund, discount allocation, VAT/GST treatment or tax rounding logic. Quote cancellation, allocated credits and previously issued amounts are Finance authority. Existing progress invoicing remains available as its existing Finance path; C02 automatic milestone or partial invoice generation and automatic offsets are excluded. With a prior deposit, progress invoice, payment outside the exact eligible contract or unlinked draft against the same job, require Finance review and stop automatic consolidation. V1 never silently adopts a pre-existing unlinked invoice. Explicit legacy reconciliation must either leave the order outside automatic billing or cancel an eligible unrelated draft via Finance, followed by a deliberate new command.

Within the consolidated writer use the existing Finance validations and arithmetic, insert draft plus calculated lines locally, then attach exact `fin_lines` IDs and advance the link/revision and receipt before commit. Recheck all applicable noncancelled invoices by job, including older manual drafts, and use the unique active link as a database backstop. An existing linked draft is returned for equivalent fresh requests while it remains the active result. A registered replay always returns the committed response for that key. Distinct commands with incompatible arguments or legacy conflicting documents receive 409. A cancelled C02 draft may be recreated only with a new key after explicit Finance action. An issued link remains active to block duplicate issuance. Finance-issued documents preserve existing work-order price and payment links; no fake job amount or payment data is written.

The current `syncJobFinance` in `src/saas-platform.js:418–433` is local but rebuilds existing automatic ledger entries from the job inputs. Any future C02 call must use the same local writer in the approved transaction for that affected job. Source costing at `436–445` reads physical use. Product-only billing-anchor eligibility, job report treatment and effect suppression across `job-lifecycle.js`, offer routes and automation are separate approval gates. Legacy Finance and operator behaviour remain available for legacy records.

## Permission and administrative case policy

| Action | Proposed server-side permission boundary |
|---|---|
| Read C02 order, attributed lines and stock availability | Existing customer/pipeline grant plus existing stock read for item detail. Assigned staff can view only the job slices permitted today. No finance values without finance read. |
| Create/confirm ordinary order, reserve, release, cancel | Active owner or designated senior operator with existing customer edit, applicable job create/edit and stock edit for product. Require existing read grants and entitlement. No worker privilege expansion. Active owner required for stock enrolment or discrepancy resolution. |
| Product fulfilment, existing stock consumption and service completion | Product requires stock write and access to the affected order/job. Existing “use on own accepted job” remains for legacy consumption and within enrolled guarded writer when the job relationship and existing permissions pass. Service requires existing job completion authority and assignment checks; no authority derived from C01 readiness. |
| Consolidated invoice draft and reconciliation | Existing Finance write authority plus permission to read the relevant order and Finance details, tenant binding and one eligible billing job. Issue uses existing Finance permission and approval. No C02 provider, payment or refund authority. |
| Remedy | Active owner creates, reads, edits and escalates in V1. Existing customer permission alone does not grant case-note access. An explicit human action records the safety escalation revision immediately, independent of ordinary review, and creates only local audit evidence. |

The case schema supports `open → reviewing → resolved` with owner-controlled escalation from open/reviewing into `escalated`, then human resolution. Reopening is a new review action only if approved later. Exact expected revisions and receipt keys are mandatory. Validate order and optional source line against the same tenant and final customer reference; local evidence and case reason are private. Audit IDs, actor, severity flag and state transitions without notes or contact details. No public support intake, send, AI approval, automatic diagnosis, statutory deadline engine, legal determination, payment, refund or credit note execution.

## Migration, startup and recovery proposal

1. **Preflight offline.** Quiesce writes, stop the web service, workers, jobs, deployment replicas and operator scripts. Confirm SQLite version supports STRICT and JSON validity, enable and verify `PRAGMA foreign_keys=ON` and `PRAGMA recursive_triggers=ON` on each connection. Verify reference tables, column types and parent uniqueness against the accepted schema and test installer ordering after prerequisite bootstrap. Validate C01 schema/history, SQLite integrity, audit chain and production recovery prerequisites under separate approval. Take an approved consistent backup and verify recovery on an isolated copy before any actual rollout. No backup or production operation is part of this checkpoint.
2. **Additive transaction.** If schema marker and C02 objects are all absent, take an immediate migration transaction, create the documented indexes, tables and triggers, compare exact definitions, insert `('c02',1,utc_timestamp)`, run foreign-key checks and commit. No forced backfill, data conversion or deletion. Use the exact tenant-qualified parent indexes. Startup recognises an exact existing version 1 and returns without touching rows; it does not use repeated CREATE statements to mask drift. Partial objects, incompatible versions or a marker without matching definitions cause startup failure with object names only. Prepared migration statements must fail and roll back together.
3. **Check exactness.** Compare each allowlisted object's `sqlite_schema` type and SQL against a reviewed reference manifest generated from the approved DDL using the same SQLite build. Treat altered strings or trigger bodies as drift. Also compare `table_xinfo`, foreign key lists, index definitions, uniqueness/partial predicates and recursive-trigger settings. SQLite `integrity_check`, `foreign_key_check` and app checks cover physical integrity, audit chain, command/fulfilment links and invariant assertions. Reject unexpected conflicting C02 objects and drift in required parent keys. No automatic repair, index replacement or history recreation.
4. **Writer fence.** Old binaries and tools must stop writing before the migration transaction begins and must never write this database after schema v1 commits. They do not know reservation guards or draft links. Their writes could bypass availability, alter linked job / monetary state or fail on new foreign keys. A runtime flag alone does not fence old processes. Use operational exclusivity with a verified process list and start deployment only once all new writers validate schema. Keep reservation enrolment disabled until all inventory and Finance entry points and offline tools are certified. Preserve owner-read compatibility for legacy rows through the new binary. Old binaries may inspect a separate offline copy subject to existing access policies; V1 does not support mixed-version writes.
5. **Recovery.** On pre-commit failure the old schema remains, with startup fail-closed until the cause is understood. After schema commit, prefer a reviewed forward repair on a verified synthetic clone and a later authorised transactional repair on the live DB. Preserve C02 events, issue records and successful receipts. An earlier binary is never a migration reversal. A full DB restore to a verified pre-upgrade backup requires a separate change window, owner approval and accounting for all changes since that snapshot, including financial/provider reconciliation. Synthetic acceptance requires fresh install, upgrade with unchanged legacy rows, drift stop, crash before/after commit, Litestream restore under both runtimes and replay with no duplicate effects. This checkpoint does not authorise live migration, restore or deployment.

## Export, privacy and retention

Extend the existing owner-only business export behind active tenant ownership. Use explicit field lists per record; same-tenant checks apply to filters and references, and unknown/foreign IDs get equivalent errors. Do not export raw draft, support or request bodies. Operational allowance by object:

| Export view | Allowlist |
|---|---|
| Orders | Order ID, existing quote/customer/booking/billing-job references, state, accepted quote revision and lifecycle timestamps. |
| Lines | Order/line IDs, kind, approved revision, activity/pack IDs, model, location state and country/region, quantity/unit, cancelled quantity, currency, approved tax code, amounts and freeze date. Exclude private location labels; description only through existing authorised Finance exports, never copied into this operational view. |
| Stock holds and fulfilment | Item/line/evidence IDs, kind, movement/work-order references, counts and timestamps; no supplier details or internal notes. |
| Discrepancies | Item and observation IDs, numerical evidence, resolution state and dates; no private notes or staff contact. |
| Invoice links | Order, invoice and operational/Finance line IDs, billed quantities, link state and time. Financial output still uses Finance allowlist. |
| Remedy | Omit records entirely from general exports in V1. An owner can review private notes within the tenant case interface. |
| Receipts and enrolment | No fingerprint, opaque replay body or actor credential. Export item unit and quantum only if needed to interpret the exported quantity. |

Roles, masked output and CSV formula-safe handling must follow existing approved export policy. Retain history and committed receipts for the lifetime of associated records under the existing retention review. Do not introduce TTL removal or cascades. PRG-08 P1 owns deletion, legal retention and anonymisation policy. New NO ACTION references and immutable triggers require a dedicated P1 plan and tests before any deletion involving C02 data. Do not expose customer details, addresses, private notes, tokens, credentials or payment identifiers through these new views.

## Acceptance specification

These test identifiers are local to this document and map to the CP047 proposed C02 acceptance cases. CP046 supplies the accepted activity/reference and ordinary-work boundary throughout. CP048 supplies unchanged Finance/C04 and communications/C05 boundaries. CP049 supplies regulated and provider default denial. They do not reserve project-memory task IDs.

| Design case | Synthetic fixture and assertions | Research mapping |
|---|---|---|
| 01 Service-only | Start with existing tenant customer and accepted quote, one approved service line and existing accepted job. Confirm, book/allocate through existing guards, complete once, create one draft. Repeat completion from a second connection. No stock move, extra job, notice or duplicate draft. | CP046 C02; CP047 C02-01, 13, 15 |
| 02 Product-only | Accepted quote for 2 each, open physical stock 2, proposed eligible billing anchor. Confirm holds 2 without changing on-hand. Deliver 2, hold drops to zero and exactly one negative movement exists. Consolidate only with the approved billing anchor. Test missing anchor, inactive SKU and insufficient inventory. | CP046 C02; CP047 C02-02, 04, 15; CP048 C04 |
| 03 Hybrid | Quote includes equipment and installation under one customer/reference. Product first leaves job/service open and blocks invoice. Reset fixture, complete service first and verify product hold remains. After both resolve, draft contains both line IDs and exact Finance calculations. | CP047 C02-03, 11, 15 |
| 04 Fractional stock | Opening movements 0.1, 0.2 and 1.2 kg canonicalise to 1,500,000 atoms. A 0.125 kg hold leaves 1,375,000. Reject 0.0005 for gram quantum, 0.1234567, exponent, negative, zero, NaN, infinity, 10,000,000.000001 and aggregate overflow. Whole item rejects 0.5. Variable unit uses explicit enrolment. Off-grid legacy residue blocks enrolment without rewriting a row. | CP046 C02; CP047 C02-02, 04, 05 |
| 05 Concurrent reservation | Two SQLite processes request 1 kg from 1.5 kg. Exactly one succeeds, one gets a committed 409 and on-hand remains 1.5. Multi-SKU confirmation with one shortage leaves no holds anywhere. | CP047 C02-04, 05 |
| 06 Concurrent delivery | Two processes try to fulfil 0.75 each against own hold 1. One commits; one 409; exactly one physical movement and evidence. Competing existing work-order consumption cannot take already-held stock. | CP047 C02-03–05 |
| 07 Replay and fingerprint | Replay same tenant/kind/key/body with original actor after revision increment returns byte-equivalent stored result, no new audit or effects. Changed target, quantity, revision or actor returns generic 409 while authorised. Other tenant key remains isolated. Previously refused quantity replay stays 409; recovery uses a new key. SQLite busy retries same key. | CP047 C02-04, 12–15 |
| 08 Partial and cancel | Hold 2, deliver 0.75, cancel explicit 1.25 remainder. Ledger changes only by 0.75, no remaining hold, independent order hold untouched. Check terminal mixed state and delivered-only billable quantity. Explicit release alone must not cancel. Test partial hold release followed by reserve. | CP047 C02-03–05 |
| 09 Physical count | On-hand 2, held 1.5, report counted 1.25; audit and discrepancy only, still 2 on ledger and 1.5 held. Block allocations and fulfilment. Report 1.75 after owner-authorised review, post only needed adjustment and close; two competing observers cannot overwrite the open record. | CP047 C02-05, 10, 13 |
| 10 Writer compatibility | Compare pre/post legacy uses, receipts, adjustments, waste, SKU costing, audit and on-hand alert basis. For enrolled items negative writes above available fail with no phantom movement. Verify cost update is atomic on receipt; unit/archival refusal; worker must hold existing accepted job and permission. | CP046 C02; CP047 C02-04, 05, 13, 15 |
| 11 Historical identity | Freeze approved activity/pack/location at revision X, rename, remove, roll back and later quarantine. Read original attribution unchanged and no backfill. New selection must reject stale/foreign/quarantined identity. I9 and U1 remain intact, no reset of anchors. | CP046 C01/C02; CP047 C02-12, 14; CP049 authority |
| 12 Finance draft rewrite | Two lines have same description. Rewrite draft with explicit stable IDs and reorder. Confirm stale quote revision fails and positional/description inference is refused. Confirm freezes at exact accepted revision; direct linked draft monetary edit and attempted issued-record edit fail before writes. Legacy draft edit and conversion still pass. | CP047 C02-01, 03, 11, 14; CP048 C04 |
| 13 Duplicate invoice | Concurrent Finance draft and Pipeline draft requests resolve one existing document/line set. Direct create/convert cannot bypass link. Unlinked existing unpaid draft, issued invoice, progress amount or conflicting deposit use explicit Finance gate. Verified cancelled draft may be regenerated with new key; retain cancelled mapping and issued records. No provider, ledger or payment contract changes. | CP047 C02-01–03, 11, 15; CP048 C04 |
| 14 Precision, default legacy compatibility | Replay accepted PRG-03 precision/lifecycle fixtures, existing manual Finance pro forma, estimates/deposits, refund and credit note guards. C02 full lines preserve frozen current-rule amount, registration and code; changed ruleset or partially delivered discounted line requires Finance review. Unattributed legacy records remain readable and writable through legacy paths. | CP047 C02-11, 14; CP048 C04 |
| 15 Foreign references | Exercise handlers with foreign quote, customer, job, SKU, activity, line, invoice and remedy references. Unknown and foreign IDs return equivalent errors; JSON/CSV, logs and audit contain no foreign/private values. SQLite composite FKs reject mismatched cross-tenant ownership. | CP047 C02-12; CP048 privacy/consent |
| 16 Revoked authority | Revoke stock/jobs/Finance grant or membership between precheck and transaction and before replay; fail closed, including worker skill/assignment boundaries and owner export. ID collisions across tenants and stale sessions cannot recover a receipt. | CP047 C02-12, 13 |
| 17 Restore and replay | Crash after stock movement but before commit and verify no movement, hold delta, audit or receipt. Crash after commit before acknowledgement. Run synthetic Litestream restore, integrity and audit checks, then retry committed reservation, fulfil and draft commands. No effect duplicates and historical C01 activation receipts still replay. | CP047 C02-04, 14, 15; CP046 C01 |
| 18 Startup and cutover | Fresh install, accepted populated upgrade, same-version restart no writes, missing trigger/index, altered definition/version, FK disabled, partial install, rollback injected within transaction and old binary writer isolated. Validate unchanged prior records and fail closed on drift. | CP046 preservation; CP047 C02-14 |
| 19 Local remedy and safety | Owner records defect and requested outcome against a valid line, explicitly escalates even with unfinished workflow, edits private notes under expected revision and resolves. Reject cross-tenant ownership, revoked actors, export of notes and bypass via AI. Verify audit excludes text and no public intake or refund executes. | CP047 C02-06–10, 12–13, 15; CP048 C05 |
| 20 Default denial and no outward effects | Owner-declared readiness, unknown jurisdiction and clinical, Medicare/NDIS, trust, financial or licensed-provider cases must not acquire regulated permissions, schedule dispatch, send, settle, initiate tax/rights decisions or mutate provider bindings. Ordinary unrelated records remain usable. Compare provider, communications, queue, finance and integration records before/after ordinary writes except their specified local effects. | CP046 capability boundary; CP047 C02-10, 15; CP048 regulated matrices; CP049 C09–C11 |

After authorisation and implementation, run the existing 219-execution matrix plus focused C02 acceptance on exact candidate Node 22.22.0 and 22.23.5. Preserve original fixtures and reviewer evidence, permanent N5 successor, O1 suite, Reel Maker selector-race history, and the specified builds, tenant sweep, all 66 module checks and restore. This design checkpoint adds no executable candidate, so the accepted regression evidence remains historical.

## Disposable verification and central decisions

The documented SQL was extracted verbatim from the SQL fence and passed to an immediate transaction in a disposable synthetic database started with accepted application bootstrap. The probe ran as `node /tmp/c60/check.mjs` under Node 22.22.0 and 22.23.5, with a cleared environment, `HOME=/tmp/c60`, `SUPERPRO_SKIP_DOTENV=1`, runtime PATH plus `/usr/local/bin:/usr/bin:/bin`, and parent `NODE_ENV` and `OPRUN_TEST_STRIPE_COMPAT` unset. Both exited 0. The probe verified:

- The 11 proposed tables, exact parent-FK indexes and trigger installation, and injected failure rollback with no residual C02 objects.
- Cross-tenant FK refusal, one order per quote and immutable line updates/deletes.
- Two worker threads using separate SQLite connections and `BEGIN IMMEDIATE` competed for a fixed 1.5 kg fixture, one 201 and one 409. Independent per-movement conversion summed 0.1, 0.2 and 1.2 exactly and refused a binary legacy residue.
- A synthetic transaction committed a 0.25 kg partial fulfilment with a matching movement, hold decrement and receipt. A repeated insert failed uniqueness and rolled back both the hold decrement and stock delta. The receipt table also accepted a durable 409 and refused a conflicting fingerprint under its existing key. Recording a below-hold count left physical inventory unchanged.
- A disposable SQLite backup preserved committed evidence and exact schema and passed SQLite integrity and FK checks. Comparing its schema after dropping a trigger identified drift.

This probe exercises SQLite shape and transaction primitives. It does not implement application commands, verify a migration installer or perform Litestream restore, Finance or provider operations. The accepted C01 matrix and builds were preserved and were not rerun for this design checkpoint. On Node 22.22.0, manifest regeneration, `npm run verify:manifest`, `npm run security:secrets`, `npm run memory:validate`, `node scripts/build-design-catalogue.mjs --check` and `git diff --cached --check` each exited 0.

Before any implementation, central review must decide: the eleven-table DDL and parent indexes; the product-only billing work-order and effect fence or narrower eligible C02 rollout; atom scale, enrolment and treatment of legacy residue; observation-based discrepancy workflow and owner review; exact order/quote and Finance mapping policy; partial-and-cancelled zero-discount billing and fixed-discount/deposit/progress reconciliation; the owner-only local case policy; no mixed-version writers; PRG-08 P1 retention/delete dependency; and exact additive migration and rollout authority. C03–C11 remain separately allocated. No C02 runtime, production migration or release is included.

Changed files: this document, `.claude/project-memory/SESSION_HANDOVER.md` and `SHA256SUMS.txt`. The published commit is the remotely verified C02 branch head; accepted baseline and executable remain the references above.
