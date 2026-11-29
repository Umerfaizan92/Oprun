# Checkpoint 061 — C02 persistence foundation and billing guard review

## Scope and design mapping

Independent C01 baseline `581198f6641c0c710ee0a3c4cb49afa2825a664b`, accepted executable `aed7fcf2a2c6d99be1da849e550ec7a18e5af269`, and design parent `9cee667e8443675a77046365c5f5bd3c9ea698c5`. The existing branch is `codex/prg05c-c02-ordinary-business-workflows-20261129`. [Detailed design and research provenance](PRG05C-C02-CHECKPOINT-060.md)

| Stage | Implemented here | Gate still open |
|---|---|---|
| A | Explicit transactional installer for synthetic databases, exact version 1 SQLite object checks, foreign-key checks, recursive triggers, idempotent validation, drift/partial-install refusal and fail-closed startup. Canonical atom arithmetic and legacy per-movement conversion. | No production schema execution. Existing legacy boot leaves C02 absent. Startup refuses a populated C02 schema until the writer cutover is complete. |
| B | Internal guarded immediate command boundary, canonical fingerprints, durable success and business-refusal receipts, replay authorization, audit, and rollback on unexpected failures. Local product hold, release, physical fulfilment, cancellation, physical-count observations and owner recount reconciliation in isolated databases. | No enrolled HTTP writer, permission adapter, costing integration, multi-SKU confirmation or complete inventory cutover. Receipts and stock primitives are exercised in synthetic transactions only. |
| C | Read-only attribution resolver uses the same tenant-local history and quarantine algorithm as C01. It rejects stale revisions, mismatched or quarantined identities, incompatible models and unsafe location labels. | No operational order confirmation, frozen-line authoring, service completion integration or hybrid lifecycle. |
| D | Source inventory and proposed durable classification below. | No approved discriminator or proven guard coverage. No product billing anchor, invoice integration, deposit/proration or changed Finance contract. |
| E | Internal owner-only local remedy creation, review, escalation and resolution through the guarded command boundary. Private case fields stay out of audit and stored responses. | No HTTP or workspace integration and no redacted operational export. |

The executable DDL in `src/c02-schema.sql` is the exact eleven-table design fence from CP060, including referential constraints, line freeze, active invoice uniqueness, immutable evidence and NO ACTION policy. The consistency review found no DDL change needed for the bounded foundation. Shape checks and v1 object SQL cannot establish authority, stock conservation, operational line lineage or Finance approval across tables. The synthetic services enforce their scoped cross-row preconditions. Future confirmation must freeze lines atomically before moving the order out of draft; linked Finance drafts cannot rewrite referenced `fin_lines`; cancellation and invoice-link transitions still require the shared Finance guard. Issued records are outside these services.

## Inventory cutover and discrepancy handling

| Source | Current boundary and disposition |
|---|---|
| `src/saas-platform.js` stock item POST/PATCH/DELETE (create, metadata change, soft archive) | These are existing legacy writers. In the cutover, unit/archive changes on enrolled stock must pass the same stock lock and guards. No change in this checkpoint. |
| `src/saas-platform.js` `POST /api/saas/stock/items/:id/move` | The sole direct current application INSERT of `stock_moves`. Handles receipts, use on a job, counts and waste. Reads current on-hand before the existing write transaction and syncs costing/audit afterward. It cannot share a database containing active C02 stock. Do not enable enrolment until all four types are guarded in the same immediate transaction. |
| `stockCostFor` and `syncJobFinance` in `src/saas-platform.js`; low-stock scan in `src/automation.js` | Existing read and local Finance aggregation, with separately governed automation effects. Internal C02 product fulfilment writes physical evidence but refuses a line with a billing job until costing and Finance integration are reviewed. |
| Bootstrap/restore, SQLite administration, import tooling and deletion | Source search found no second production SQL movement writer or stock import. Direct DB writes and restore tools still require an operational fence. Preserve the existing PRG-08 P1 retention/deletion dependency; C02 introduces no delete changes. |

The internal stock commands use BigInt millionths. Holds have no physical movement. Fulfilment writes the exact physical decrement, own hold change, evidence, audit and receipt in one immediate transaction. Cancellation releases at most the affected remainder. A below-hold count preserves ledger and holds, persists the first observation, reports available quantity as null and blocks additional reservation and delivery. Subsequent counts are preserved in separate receipts and audit events linked to that observation. An insufficient recount returns a durable refusal. An adequate owner recount posts the physical adjustment and closes the observation. Live replenishment, item enrolment and explicitly managed commitments via the existing UI depend on the full writer adapter.

Mixed-version writes are prohibited. Quiesce application servers, workers, maintenance and offline writers before installation and verify an independently recoverable backup under separate authorisation. Do not start old writers after migration commits. A new-version startup with C02 objects validates or fails; Stage A accepts an empty verified extension only. Stop and examine named drift before repair. An old binary is not a reversal; the future release requires a deployment/process fence beyond application flags and a verified offline recovery/forward-repair plan.

## Product-only anchor blocker and exact amendment requested

The approved DDL stores an optional tenant-qualified `billing_job_id`, but has no explicit product versus service billing-anchor classification. Classification from job label, missing worker or operational side effects is insufficient. Deriving a class from mutable or incomplete associations before confirmation also leaves an allocation gap. Propose this field and row constraint in the reviewed C02 order schema **before enabling any relevant writer**:

```sql
billing_anchor_kind TEXT CHECK(billing_anchor_kind IN ('service','product_fulfilment')),
CHECK((billing_job_id IS NULL) = (billing_anchor_kind IS NULL))
```

The proposed revised freeze rule makes both fields immutable once assigned and the assignment updates both atomically. A product anchor is allowed only for a confirmed order with frozen product-only lines, tenant-matching customer and one billing job. Service/hybrid uses an eligible genuine service work order. The current unique `(organisation_id,billing_job_id)` relationship gives guards a tenant-qualified lookup. The approval must cover installation/version treatment for the reviewed amended DDL. No source file installs this amendment.

| Work-order surface | Exact source/policy gate required before Stage D |
|---|---|
| Creation and updates | `src/server.js` SaaS work-order create path; `src/pipeline.js:createJobForBooking`; workspace job import and job-customer/Finance editable job routes in `src/saas-platform.js`. Product anchor needs a separate local creation branch and rejection of service updates. |
| Offer and allocation | `src/server.js` work-order offer, eligibility and job-offer acceptance; `src/automation/catalogue.js` offer execution; workforce assignment views. Both direct routes and shared services must refuse product anchors before writes. |
| Scheduling and completion | `src/pipeline.js` quote booking and job completion; `src/server.js` job offerings and work-order views; scheduling and capacity scans in `src/automation/catalogue.js`. Do not schedule a product or simulate service completion. |
| Notice, automation and AI | `src/job-lifecycle.js` work-order reminder scan and job event handlers; `src/automation/catalogue.js` offer, reminder, invoice draft, progress and site-content suggestions. No product anchor should be selected into a service notification or automation path. |
| Cost and reporting | `src/saas-platform.js:syncJobFinance`, `stockCostFor`, CRM job counts and Finance overview; service metrics in `src/automation/catalogue.js` and work-order summaries. Preserve product revenue and physical costing while excluding product anchors from service-only productivity measures. |
| Invoice entry points and issue | `src/pipeline.js:createInvoiceFromJob`, `src/finance/service.js` create, convert, draftFromJob, edit and issue, `src/finance/routes.js` and pipeline automation invocation. Require one shared C02 draft decision and exact revision/link validation, with legacy paths retained. |
| Payments and refunds | `src/payments.js`, `src/finance/service.js` refund/credit-note and `src/finance/stripe-refunds.js`. Existing work-order/account and invoice relationships remain authoritative. No altered PRG-03 contract. |
| Export and retention | `src/saas-platform.js` owner export uses work-order rows; existing account deletion and retention under P1. Require safe explicit C02 allowlists, owner recheck and approved lifecycle for NO ACTION references. |

No billing-anchor guard coverage is claimed. The amendment and guarded rollout design need central approval. No C02 operational route or UI is active and no populated C02 database is accepted by the web process in this checkpoint. C03–C11, C01 limitations and production release gates remain separately allocated. Claude owns independent acceptance.
