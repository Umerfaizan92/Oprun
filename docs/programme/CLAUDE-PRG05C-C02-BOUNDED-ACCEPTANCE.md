# PRG-05C-C02 bounded operational candidate: independent review (Checkpoint 067) — Claude

Reviewer: Claude (independent; did not write the implementation). Implementer: Codex, which keeps exclusive runtime ownership.

| Item | Value |
|---|---|
| Branch | `codex/prg05c-c02-ordinary-business-workflows-20261129`, remote head `4151755b585c548c6e23c46823f58d05a8085f96` (exact match) |
| Accepted independent baseline | `581198f6641c0c710ee0a3c4cb49afa2825a664b` (C01 final acceptance) |
| Previous tested executable / publication (CP065) | `80cfda284a76e3a9d3a0c81f1313c5115ebb7838` / `acaf6ba43644f0313259d28dc0f646acf65d52ec` |
| Current tested executable / publication (CP066) | `e49572af8d727f6047d148c14209e3a247934bc6` / `4151755b585c548c6e23c46823f58d05a8085f96` |
| Ancestry | `581198f` → … → `80cfda2` → `acaf6ba` → `ecc94dd` → `e49572a` → `4151755` (each step verified) |
| Review branch | `claude/prg05c-c02-bounded-acceptance-20261130`, from `4151755` |

No runtime implementation was changed. The populated-schema startup gate was not activated. No production migration or deployment took place.

## Disposition

**The bounded C02 candidate is NOT ready for further activation review, and full C02 closure is not declared.**

**What holds:**

- **Security and financial integrity:** no category A blocker was found. Tenant derivation, owner and Finance authority, receipt replay, invoice uniqueness, immutable mappings, withheld profit and the startup fence all held under independent tests.
- **Version 4 identity:** accepted as negative protection under the writer pragmas.
- **Stock:** reservation and discrepancy behaviour is accepted.
- **Regression:** the CP066 matrix reproduces exactly.

**What blocks:** two operational-correctness blockers (B1, B2) and four missing-functionality items (C1–C4) mean the operational workflow cannot be completed end to end in the application.

- **B1:** no application path produces a quote that C02 draft ingress accepts.
- **B2:** product fulfilment before a billing anchor leaves the order permanently unbillable.

**The historical route regression exception is justified.** The unchanged C01 O1 assertion:

- passes on the exact CP065 executable;
- fails on the exact CP066 executable **only** because six authorised owner routes were added;
- is not caused by any route removal or change, or by any change to C01 identity or O1 guidance behaviour.

A permanent bounded successor assertion is published (section 2). The original historical file is unchanged and its failure is kept in the regression totals.

### CP060–CP066 acceptance matrix

| Capability | Independent status |
|---|---|
| Version 1–4 schema evidence and preservation | Accepted (section 1) |
| v4 continuous identity (same-ID replacement, linked deletion, anchor immutability, classification, frozen lines, reparenting, reciprocal association, INSERT/UPDATE/DELETE/REPLACE/UPSERT, FK and recursive triggers, v3 anomaly refusal and rollback, valid associations preserved) | **Accepted**, under the writer pragmas. An external writer with both pragmas off bypasses it (D1). |
| Draft ingress from an accepted quote | **Rejected (B1):** unreachable through the application |
| Confirmation, stable line identity, activity attribution | Accepted (seeded B1 quote state) |
| Product anchor creation | Accepted when created before fulfilment. **Rejected after fulfilment (B2).** |
| Existing service-work binding, service fulfilment after real completion | Accepted |
| Multi-SKU reservation, hold, release, partial delivery, product cancellation, replay | Accepted per line and per item. Hold and release are command-level only (C2). |
| Historical exact-grid enrolment, reservation-aware legacy writes, two-process contention, discrepancy, replenishment, recount, affected-order release, unenrolled legacy behaviour | Accepted |
| Consolidated draft, approval, local issuance, uniqueness, replay, immutable mappings, legacy bypass refusal | Accepted |
| Reconciliation for fixed discounts, changed rules, deposits, progress invoices, ambiguous billing | Accepted as a conservative refusal. No supported resolution path (C3). |
| Purchase-tax separation and conservative reporting | Accepted as an **interim policy**, not an accounting-recognition policy. GST report gap (E1). |
| Remedy backend (create, read, review, escalate, resolve) and redacted exports | Accepted as backend |
| Commercial authoring UI, lifecycle cancellation UI, remedy UI | **Incomplete (C1)** |
| Service-path inventory | Partially accepted. Gaps E2 and E5 confirmed (section 8). |
| Populated startup and production activation | **Not approved.** The fence is active and verified (section 12). |

**Approved deferred dependencies:** C04 purchase-tax evidence and valuation (D2), external writer fencing (D1), the PRG-08 P1 deletion and retention design, and the O4 history-scan index (PRG-11/PRG-16).

**Remaining release blockers:** B1, B2, C1–C4, the D dependencies, and the eventual central review of the populated startup gate.

## 1. Provenance and preservation

**Changed files (`581198f..4151755`, 65; publication-only for `e49572a..4151755`):** `.claude/project-memory/SESSION_HANDOVER.md`, `SHA256SUMS.txt` and `docs/programme/PRG05C-C02-CHECKPOINT-066-VERIFICATION.md`.

<details><summary>65 changed files (A added, M modified)</summary>

- `.claude/project-memory/CHECKPOINTS.md` (M)
- `.claude/project-memory/SESSION_HANDOVER.md` (M)
- `SHA256SUMS.txt` (M)
- `docs/programme/PRG05C-C02-CHECKPOINT-059.md` (A)
- `docs/programme/PRG05C-C02-CHECKPOINT-060.md` (A)
- `docs/programme/PRG05C-C02-CHECKPOINT-061-VERIFICATION.md` (A)
- `docs/programme/PRG05C-C02-CHECKPOINT-061.md` (A)
- `docs/programme/PRG05C-C02-CHECKPOINT-062-VERIFICATION.md` (A)
- `docs/programme/PRG05C-C02-CHECKPOINT-062.md` (A)
- `docs/programme/PRG05C-C02-CHECKPOINT-063-VERIFICATION.md` (A)
- `docs/programme/PRG05C-C02-CHECKPOINT-063.md` (A)
- `docs/programme/PRG05C-C02-CHECKPOINT-064-VERIFICATION.md` (A)
- `docs/programme/PRG05C-C02-CHECKPOINT-064.md` (A)
- `docs/programme/PRG05C-C02-CHECKPOINT-065-VERIFICATION.md` (A)
- `docs/programme/PRG05C-C02-CHECKPOINT-065.md` (A)
- `docs/programme/PRG05C-C02-CHECKPOINT-066-VERIFICATION.md` (A)
- `docs/programme/PRG05C-C02-CHECKPOINT-066.md` (A)
- `qa/programme/c02-durability-acceptance.test.mjs` (A)
- `qa/programme/c02-operational-browser.mjs` (A)
- `qa/programme/c02-operational-invoice.test.mjs` (A)
- `qa/programme/c02-route-preservation.test.mjs` (A)
- `qa/programme/c02-v3-acceptance.test.mjs` (A)
- `qa/programme/c02-v4-acceptance.test.mjs` (A)
- `saas/locale-core.js` (M)
- `saas/locale/ar.js` (M)
- `saas/locale/hi.js` (M)
- `saas/locale/ur.js` (M)
- `saas/workspace-exports.js` (M)
- `saas/workspace-finance-platform.js` (M)
- `saas/workspace-finance.js` (M)
- `saas/workspace-gadgets.js` (M)
- `saas/workspace-stock.js` (M)
- `scripts/automation.test.mjs` (M)
- `scripts/c02-foundation.test.mjs` (A)
- `scripts/job-lifecycle.test.mjs` (M)
- `scripts/localization.test.mjs` (M)
- `scripts/receptionist-copy.mjs` (M)
- `scripts/restore-database.mjs` (M)
- `scripts/restore-drill.mjs` (M)
- `src/automation.js` (M)
- `src/automation/catalogue.js` (M)
- `src/automation/engine.js` (M)
- `src/c02-attribution.js` (A)
- `src/c02-billing-anchor.js` (A)
- `src/c02-commands.js` (A)
- `src/c02-commercial.js` (A)
- `src/c02-finance-readiness.js` (A)
- `src/c02-owner-routes.js` (A)
- `src/c02-quantity.js` (A)
- `src/c02-remedy.js` (A)
- `src/c02-schema.js` (A)
- `src/c02-schema.sql` (A)
- `src/c02-stock.js` (A)
- `src/c02-work-orders-v2.sql` (A)
- `src/c02-work-orders-v3.sql` (A)
- `src/c02-work-orders-v4.sql` (A)
- `src/db.js` (M)
- `src/finance/routes.js` (M)
- `src/finance/service.js` (M)
- `src/job-lifecycle.js` (M)
- `src/pipeline.js` (M)
- `src/saas-platform.js` (M)
- `src/server.js` (M)
- `src/workspace-configuration.js` (M)
- `src/workspace-identity-history.js` (A)

</details>

**Preservation:**

- **Historical schema evidence:**

  | Version | Location | SHA-256 prefix |
  |---|---|---|
  | v1 DDL | `d650654:src/c02-schema.sql` | `970c18c5…` |
  | v2 DDL | unchanged since `247888b` | `99fbaf13…` |
  | v3 overlay | unchanged since `be97ef7` | `a1dd6269…` |
  | v4 DDL and installer | unchanged since CP065 | `529853e2…` |

- **Previous reviewer files:** every previous file in `qa/` is byte-identical. The candidate only adds six Codex `qa/programme/c02-*` files.
- **Configuration:** `render.yaml`, `package.json`, `package-lock.json`, `src/payments.js`, `src/finance/stripe-refunds.js` and the integration code are unchanged. There is no provider or production configuration change.
- **C01 identity code:** moved from `src/workspace-configuration.js` into `src/workspace-identity-history.js`. Every C01 independent suite (C01, the N1–N5 corrections, F1 pack identity) passes inside the matrix, and the C01 interface file `saas/workspace-interview.js` is byte-identical to the accepted `aed7fcf`.
- **PRG-03 protections:** the strict finance and closure group (53 tests) passes.

## 2. Historical route assertion

The unchanged assertion is `qa/programme/prg05c-c01-pack-identity-independent.test.mjs`, test "O1: refusals…", `assert.deepEqual(routes(ROOT), routes(defective), 'no route added or removed')`. Its expected inventory comes from `0d22405` (658 literal `app.<method>(path` registrations).

| Executable | Node 22.22.0 | Node 22.23.5 |
|---|---|---|
| CP065 `80cfda2` | pass (1/1) | pass (1/1) |
| CP066 `e49572a` | fail (0/1): actual 664 = expected 658 + 6, nothing removed | fail (0/1) |

The six additions are all defined in `src/c02-owner-routes.js` and installed from `src/server.js:6463`. Every one uses the same middleware chain `requireSaasUser, requireSaasRole('owner')`, then a schema-phase check: the route returns 404 `C02_TARGET_UNAVAILABLE` unless `c02_schema` version 4 exists and the session role is owner. The tenant always comes from `req.saas.organisation_id`, and the actor from `req.saas.user_id`. All mutations run inside `executeC02Command`, with one `IMMEDIATE` transaction that does the following, in order:

1. re-reads the active membership;
2. runs `authorizeC02Owner`, which checks the session row (unexpired, active user, active membership, same role), the absolute session age (`SESSION_MAX_AGE_DAYS`), an unlocked entitlement and `staffAccess` for the feature;
3. looks up the receipt only after that, keyed by (tenant, kind, key) with an actor and fingerprint match;
4. applies a savepoint that rolls back on a business refusal;
5. writes an audit record.

There are no external effects: no dispatch, payment, refund, notification or provider call.

| Method and path | Feature/action checked | Validation | Mutation and replay boundary | Potential external effects |
|---|---|---|---|---|
| `POST /api/saas/stock/items/:id/operations` | stock/edit, plus item active in tenant, plus enrolled (except enrol); release also needs a line of that item | strict union: `enroll{unit,quantumAtoms}`, `observe`/`recount{quantity}`, `release{lineId,expectedRevision,quantity}` | profiles, stock counts, adjust movements, reservations; receipt kinds `stock_move`, `stock_count`, `reconcile_stock`, `release` | none |
| `GET /api/saas/stock/items/:id/operations` | stock/read; enrolled item | — | read in one transaction | none |
| `POST /api/saas/pipeline/commercial-operations` | jobs/edit **and** finance/read; the target quote, order or line exists in the tenant | strict union: `draft`, `confirm{bindings[1..100]}`, `anchor`, `bind_service`, `fulfil_service`, `hold`/`release`/`fulfil_product`/`cancel{quantity}` | orders, lines, reservations, fulfilments, use movements, product anchor `work_orders`; draft, confirm and bind share receipt kind `confirm`; the anchor uses its own `confirm` payload | none |
| `GET /api/saas/pipeline/commercial-orders/:id` | jobs/read | — | read | none |
| `POST /api/saas/stock/remedy-cases` | stock/edit, owner | strict union: `create`, `review`, `escalate`, `resolve` with bounded text | remedy row; receipt holds only the case ID, state and revision | none |
| `GET /api/saas/stock/remedy-cases/:id` | stock/read | — | read; `Cache-Control: no-store` | none |

**Changed existing routes:**

- `POST /api/saas/finance/documents/:id/approve` and `POST /api/saas/finance/documents/:id/issue` now dispatch linked C02 invoices to `transitionC02Invoice`.
- `POST /api/saas/finance/jobs/:id/draft-invoice` dispatches C02 anchors to `draftC02Invoice`.
- On these paths, `authorizeC02Finance` requires the owner, admin or super_admin role plus the finance grant, with the same session and entitlement revalidation.

**Successor assertion.** `qa/programme/c02-bounded-independent.test.mjs`, test 1 (mandatory), checks that:

- every historical route in `0d22405` is preserved, counted as a multiset;
- the only additions are exactly the six routes above;
- each has the owner middleware;
- tenant and actor are taken from the session, and no client-supplied tenant field is read;
- the O1 copy (en, hi, ur, ar) and `saas/workspace-interview.js` are byte-identical to the accepted `aed7fcf`.

The C01 O1 refusal, guidance and no-leak behaviour itself is still exercised by the unchanged historical test on CP065, and by the C01 suites in the matrix.

## 3. Version 4 continuous identity

My test is "Version 4 identity" (both runtimes).

**Historical defects reproduced on the pinned v3 executable `be97ef7`:**

- `INSERT OR REPLACE` turns a product anchor into an ordinary job;
- a product-only order can be bound as a service anchor.

Upgrading that anomalous database refuses, and the schema is unchanged afterwards. A clean v3 database upgrades to v4 with its valid service association preserved.

**Corrected negative acceptance on v4:** each of the following is refused, and no row changes:

- REPLACE of a product anchor or a service anchor;
- UPSERT that changes an anchor's customer;
- DELETE of a product anchor or a service-bound job;
- UPDATE of an anchor's id or tenant, or of a bound job's customer;
- detaching or attaching the product discriminator;
- binding a product-only or draft order as a service anchor;
- reparenting a frozen line, inserting a late line or editing a frozen line;
- deleting a confirmed order;
- a cross-tenant order or anchor reference.

`foreign_key_check` is clean afterwards. Legitimate edits still work: renaming or rescheduling a service-bound job, and deleting an unbound job.

**Limit (D1):** the protection depends on both writer pragmas. A connection with `foreign_keys` and `recursive_triggers` off can REPLACE a product anchor (characterised). This is the external writer-fencing release dependency CP066 names.

## 4. Authenticated commercial operations

My test is "Authenticated owner operations". Everything goes through HTTP routes, with real application authority rather than internal callbacks.

**Setup through existing routes:** Finance settings, an approved two-activity workspace plan, a customer, a stock item with a legacy receipt, a Finance quote that is approved and issued, and a reservation-aware receipt after enrolment. The only seeded state is quote status `sent` → `accepted` (B1).

| Operation | Result |
|---|---|
| Draft ingress | 201 |
| Confirmation | Copies Finance quote lines as frozen lines whose IDs equal the quote line IDs. A service activity cannot attribute a product line (409). The automatic hold reaches state `reserved`, and the reservation is not a physical movement. |
| Product anchor | Created before fulfilment: unscheduled, zero-worker, `product_fulfilment` job, reciprocally linked |
| Partial product fulfilment | Fulfilling 1.5 of 2 kg creates one `use` movement at the captured cost. Replay returns the identical receipt with no second deduction. A different payload under the same key gives `COMMAND_KEY_CONFLICT`. |
| Explicit remainder cancellation | Cancelling 0.5 gives `partially_fulfilled_remainder_cancelled` |
| Legacy bypass | Pipeline complete and invoice, Finance direct create, and quote convert are all refused (4xx) |
| Consolidated draft | Bills the delivered 1.5 only, at current GST. Receipt replay is identical; a second key gives 409. |
| Approval and issue | Need a command key. Issue is local only: `issued`, one invoice, immutable mapping. There is no expense, input credit or dispatch, and legacy edit is refused. |
| Hybrid | Service is bound to a booking created by the existing Pipeline `book` route. Service evidence is refused until the job is really completed, then accepted. Fulfilment of both lines bills both lines. The service job's legacy Materials gets no product cost. |

**Missing or incomplete:**

- B1 and B2.
- **C1:** no commercial authoring, lifecycle cancellation or remedy screen.
- **C2:** hold and release are commands only. There is no owner path to correct a confirmed order's lines, or to cancel a whole order or a service line.
- **E3:** product-line receipts return `revision` as a string, but the route schema requires an integer.

## 5. Inventory and discrepancy

My test is "Inventory" (both runtimes).

- **Enrolment grid:** a grid that cannot represent the legacy 5 kg is refused, and the exact grid is accepted.
- **Contention:** two **independent OS processes** confirm 3 kg orders against 5 kg, giving one 200 and one 409 `C02_STOCK_UNAVAILABLE`.
- **Legacy writes respect reservations:** a waste of 3 kg against 2 kg available is refused. A replayed legacy enrolled move deducts once.
- **Physical count below commitments** opens a discrepancy. Availability is reported as **unknown** (`null`, not zero), and new confirmations are refused (`C02_STOCK_RECONCILIATION_REQUIRED`).
- **Recount:**
  - replenishment keeps the observation open;
  - a recount below commitments is refused;
  - releasing the affected order's hold, then recounting, restores availability;
  - another order's 1 kg hold is preserved throughout.
- **Item protection:** unit change and archive of an enrolled item are refused. An unenrolled item keeps legacy behaviour (no key, no C02 view). The stock list stays tenant-scoped.
- **Gap:** there is no owner workflow to re-reserve or replan affected orders after a discrepancy (part of C2).

## 6. Consolidated Finance

This is covered by tests 2, 3 and 7. Verified:

- full fulfilment or explicit remainder cancellation is required before drafting;
- zero-discount lines only;
- current ruleset sales tax;
- immutable `c02_invoice_lines`;
- finance permission revalidation for draft, approve and issue;
- draft uniqueness;
- approval and issue integrity (exact line, total and mapping recomputation);
- receipt replay, including from a Litestream-restored copy;
- issued-record protection (legacy edit refused);
- the existing document and job payment association (`work_order_id` set to the anchor job).

**Two-process invoice draft contention** is covered by Codex's `c02-operational-invoice` test in the matrix. I did not repeat it.

**Conservative refusals with no resolution path (C3):** fixed discounts, a changed ruleset, prior deposits or progress invoices, and other ambiguous billing all give `C02_FINANCE_RECONCILIATION_REQUIRED`. **E4:** missing Finance compliance details (for example the seller ABN) are reported with the same generic code rather than the actionable Finance message.

No live payment, refund or dispatch was executed.

## 7. Purchase-tax and reporting

**Cost evidence (test 7).** Independently reproduced: 0.4 kg at 101 c/kg plus 0.4 kg at 125 c/kg, with 0.2 kg cancelled, gives `product_cost_cents = 90` (40.4 + 50.0, rounded once). Changing the job's sales GST flag either way leaves it at 90.

**Drafting, approval and issuance** create no expense entry and no input tax, add no product cost to legacy materials, and do not complete the product anchor.

**Reporting surfaces with unresolved product cost:**

| Surface | Observed |
|---|---|
| P&L JSON | `profit_cents: null` with `costing_status: purchase_tax_unresolved`; a period ending before delivery is unaffected |
| P&L CSV | carries a "Purchase-tax treatment unresolved" status row, and no zero profit |
| Finance summary (`/api/saas/finance`) | `net_profit_cents: null` with the status |
| Job profit (`/api/saas/finance/jobs`) | withheld |
| Dashboard summary (`/api/saas/command-centre`) | withheld |
| Finance overview trend | the current month and later months withheld |
| Finance and dashboard interfaces | show the translated unresolved message (section 11) |

Reports stay tenant-scoped; the multi-tenant matrix and sweep cover this.

**E1:** the **GST report** carries no unresolved status, although its purchase side omits all product purchase tax.

**Interim policy.** The conservative withholding marks every period ending on or after the first product delivery as incomplete, indefinitely, until C04 provides evidence. That is an interim reporting policy, not an approved accounting-recognition policy.

**C04 design review (D2).** The CP066 minimum evidence list is substantially complete: supplier and source document line, currency, quantity and unit, gross or net, tax class and amount, recoverable amount or unknown, ruleset, review status, immutable linking, allocation, rounding and reversals. C04 must additionally decide:

- the **valuation basis**: receipts currently overwrite `stock_items.cost_cents`, and consumption captures the latest cost, not FIFO or average, as test 2 shows;
- how the legacy job Materials tax split, which derives from the sales flag, is retired;
- whether the GST report must flag unresolved purchases (E1).

## 8. Service-path audit

Product anchors have `start_at NULL`, `completed_at NULL`, status `product_fulfilment`, zero workers and `product_order_id` set.

| Source | Classification | Finding |
|---|---|---|
| `src/server.js` work-order list, eligibility, offer and response, `jobForUser`, media, dashboard unallocated counts | Service-only, guarded | Excluded |
| `src/pipeline.js` book (product-only refused), complete (anchor refused), invoice (anchor refused) | Service and Finance, guarded | Excluded (tested) |
| `src/job-lifecycle.js`, `src/automation/catalogue.js`, `src/automation/engine.js` (facts refused at proposal and rehydration) | Service and automation, guarded | Covered by the Codex matrix |
| `src/appointments.js:52`, `src/comms/receptionist-booking.js:59`, `src/comms/service.js:220` | Calendar, capacity and reminders | Excluded by the `start_at` filter |
| `src/automation/routes.js:230` (manual latest-job selection) | Mixed purpose, relies on the engine guard | No separate guard |
| `src/business-ops.js:64` (search) | **Unresolved mixed purpose** | **E2:** product anchor listed as a "job" (tested) |
| `src/comms/receptionist-internal.js:126` (AI caller history) | **Unresolved mixed purpose** | **E2:** selected as a recent "job" |
| `src/comms/receptionist-knowledge.js:76` (AI services knowledge draft, titles appearing 3+ times) | **AI service suggestion** | **E2:** no product exclusion; the knowledge needs owner approval |
| `src/seo/service.js:171`, `src/comms/service.js:273-274`, `src/lead-sources.js:65`, `src/customer-links.js:290` | Legitimate commercial history | Acceptable |
| `src/customer-links.js:132` (review request) | Service-only | Refused, because anchors are never completed. **E5:** product sales cannot request reviews. |
| `src/pipeline-notices.js:20` (`job.completed`) | Service-only | Anchors never complete |
| `src/payments.js` (job payments, reminders at :290), `src/finance/stripe-refunds.js:58` | Legitimate Finance | Anchors with an issued invoice correctly enter payment reminders |
| `src/finance/routes.js`, `src/finance/service.js`, `src/saas-platform.js` (job finance, stock, exports) | Finance and commercial, guarded | Accepted |
| `src/operator-console.js:457` | Operator diagnostics | Acceptable |

Queued automation rechecks classification at rehydration (CP066, in the matrix).

**Service productivity reporting:** no dedicated report exists. Anchors are excluded from allocation counts. **Workforce eligibility and worker offers:** refused, per CP066 and the matrix.

## 9. Application security

My test is "Application security" (both runtimes).

- **Before installation:** every new route returns 404.
- **Non-owners:** admin, manager and worker get 403 on all six routes, with no writes.
- **Other tenants:** B's owner gets 403 or 404 on A's order, item, line and quote, with no disclosure of A's organisation, customer or item.
- **Receipt keys:** A's receipt key used by B is evaluated as a new tenant-scoped command (404), not as A's receipt.
- **Revalidation before replay:**
  - an expired entitlement stops replay;
  - an expired session gives 401;
  - after both are restored, replay returns the original receipt.
- **Finance grants:** an admin without the finance grant cannot draft.
- **Validation:** invalid bodies, unknown fields (including a client `organisationId`) and non-UUID keys get 400.
- **Revoked membership:** stops replay.

Refusal bodies contain only codes. Transaction rollback is covered by the Codex foundation tests in the matrix.

## 10. Remedy and exports

My test is "Remedy, export, restore and startup fence".

- **Lifecycle:** owner create, read (`no-store`), escalate, review and resolve.
- **Safety:** the safety flag does not auto-escalate. Escalation is a single owner action with no AI or approval request. Review does not lower an escalated case.
- **Private text:** the private defect (including a formula-like string), the outcome and the notes never appear in `c02_commands` receipts or audit logs.
- **No external effects:** no refund, communication or determination.
- **Exports:** the JSON and CSV exports of `c02_orders`, `c02_lines`, `c02_fulfilments` and `c02_remedy_cases` exclude the private text, fingerprints, `result_json` and receipt keys. An admin gets 403.
- **E6:** a review overwrites the earlier defect and notes text, keeping no text history.
- **C1:** there is no remedy interface.

## 11. Interface and localisation

My browser script is `qa/programme/c02-bounded-browser.mjs` (7 checks, both runtimes).

**Stock and Finance in four languages:** en at 1280, hi at 768, ur at 390 (RTL), ar at 390 (RTL) and ja (English fallback). Each check covers:

- the Stock operations dialog shows verified availability (2), the reservation (2) and the observation;
- a physical count of 1 recorded **through the dialog** produces the translated "reconciliation required" state;
- Finance shows the translated incomplete-cost profit;
- there is no sideways scroll and there are no page errors.

**Finance flow (en at 1280):** the consolidated draft, approval and local issue run through the Finance screens and produce one issued invoice for the delivered quantity, with no expense.

**Static check:** no screen calls `commercial-operations`, `commercial-orders` or `remedy-cases`, so the commercial authoring, lifecycle cancellation and remedy screens are **missing (C1)**.

**E7:**

- The Finance consolidated controls ("Prepare invoice draft", "Approve", "Issue") and the C02 status notes are English-only.
- Enrolment asks for an "Increment in millionths of a unit".

The permanent N5 successor, O1 guidance and Codex stock-dialog browser checks pass.

## 12. Restore and durability

My test is the restore part of "Remedy, export…". A Litestream v0.3.13 restore (SHA-256 `bbd8b9ba…6f957bb`) gives:

- v4 verified, integrity `ok`, a clean foreign-key check;
- reciprocal anchor identity, a single `use` movement and no expense;
- the winning invoice draft receipt replaying on the restored copy (same invoice), with no duplicate invoice.

Reservation and mapping state after restore is also covered by the Codex durability and invoice tests in the matrix.

**The startup fence:** `validateC02Startup` throws `C02 operational data requires completed writer cutover` on the populated restore, and **`startServer` on the restored database fails**, so unauthorised activation is refused.

**Limit:** historical activation-receipt replay can be exercised only on unpopulated v4 databases (the C01 and PRG-05B suites in the matrix), because the fence prevents a server from starting on populated C02 data, by design.

**Proposed future fail-closed conditions (CP066):** these are complete in intent. They should explicitly add:

- B1 and B2 closure;
- an external writer-pragma fence (D1);
- the GST disclosure decision (E1);
- a check that no `c02_*` row exists whose order has fulfilment but no anchor (B2 residue).

## 13. Verification

### Environment

| Item | Version |
|---|---|
| Node | 22.22.0 (Render pin) and 22.23.5 |
| npm | 10.9.9 (Codex 11.19.1) |
| Browser | Playwright 1.62.1 with Chrome for Testing 158.0.8127.36 headless shell (`PLAYWRIGHT_BROWSERS_PATH`) |
| Dependencies | existing lockfile installation shared by `node_modules` link; lockfile identical to `e49572a` |
| Litestream | v0.3.13, SHA-256 above |

**Concurrency:** everything ran strictly sequentially with `--test-concurrency=1`. The exception is development runs of my own tests, which are not counted.

Fixture trees (detached checkouts):

| Variable | Checkout |
|---|---|
| `OPRUN_C02_V3_TREE` | `be97ef7` |
| `OPRUN_C01_DEFECTIVE_TREE` | `0d22405` |
| `OPRUN_C01_ACCEPTED_TREE` | `aed7fcf` |
| `OPRUN_C01_INDEPENDENT_BASELINE_TREE` | `b16ddc3` |
| `OPRUN_C01_BASELINE_TREE` | `177eec4` |
| `OPRUN_NO_RENDERER_TREE` | `e49572a` with a null `ffmpeg-static` stub |
| `OPRUN_PRG05B_FOUNDATION_TREE` | `6e14a53` |
| `OPRUN_MAIN_TREE` | `234f56d` |
| `OPRUN_PRG05A_ORIGINAL_TREE` | `2c206a3` |
| `PRG04_ORIGINAL_TREE` | `e8ee522` |

The matrix, builds and product checks ran on a detached checkout of exactly `e49572a`. My new files ran from the review branch, whose executable code is identical.

### CP066 figures reproduced (Node 22.22.0 and 22.23.5, identical)

| Group | Executions | Pass | Fail | Exit |
|---|---|---|---|---|
| adaptive | 82 | 81 | 1 (the historical O1 assertion) | 1 |
| queue | 22 | 22 | 0 | 0 |
| finance (strict PRG-03) | 53 | 53 | 0 | 0 |
| foundation | 15 | 15 | 0 | 0 |
| backend | 59 | 59 | 0 | 0 |
| restore | 4 | 4 | 0 | 0 |
| **Matrix total** | **235** | **234** | **1 historical** | — |
| Focused (separate run) | 58 | 58 | 0 | 0 |

The matrix contains 229 unique test names, because six names repeat across groups. Of the 43 unique focused top-level names, 26 overlap the matrix. These figures match CP066 (235 / 234 / 1, 58 overlapping focused tests).

### My own results, by category (both runtimes; counted separately from the CP066 figures)

| Category | Item | 22.22.0 | 22.23.5 |
|---|---|---|---|
| Historical regression | unchanged O1 assertion on CP065 `80cfda2` | 1/1, exit 0 | 1/1, exit 0 |
| Historical regression | unchanged O1 assertion on CP066 `e49572a` | 0/1, exit 1 (expected) | 0/1, exit 1 (expected) |
| Unique functional, negative and security | `c02-bounded-independent.test.mjs` (successor route, HTTP end to end, security, inventory, v4 identity, remedy/export/restore/fence, cost evidence) | 7/7, exit 0 | 7/7, exit 0 |
| Characterisation (confirms B1, B2, E1, E2, E3, D1) | `c02-bounded-characterisation.test.mjs` | 1/1, exit 0 | 1/1, exit 0 |
| Browser (unique) | `c02-bounded-browser.mjs` | 7 checks, exit 0 | 7 checks, exit 0 |
| Restore | Litestream restore with the startup fence (inside test 6) | pass | pass |

### Build, product and static checks (exact `e49572a` checkout, clean environment)

| Command | Node | Exit | Result |
|---|---|---|---|
| `npm test` | 22.22.0 | 0 | ALL CHECKS PASSED 73/73 (11m10s) |
| `npm test -- --manifest` | 22.22.0 | 0 | ALL CHECKS PASSED 74/74 (11m01s) |
| `npm run verify:modules` | 22.22.0 | 0 | 66 modules, 0 problems |
| `npm run check:site`, `smoke:test` | 22.22.0 | 0 | passed |
| `scripts/release-audit.mjs --base 234f56d` | 22.22.0 | 0 | PRESERVATION AUDIT PASSED |
| `scripts/tenant-sweep.test.mjs`, `design-catalogue.test.mjs` | 22.22.0 | 0 | passed |
| `test:ui` / `test:finance-ui` / `test:reel-maker-ui` / `test:onboarding-ui` | both | 0 | 37 / 12 / passed / 24 |
| `prg05a-browser-independent`, `prg05b-browser-independent`, `prg05b-broader-browser` | both | 0 | 6 / 5 / 4 |
| `prg05a-reacceptance-browser` | 22.22.0 | **1, then 0 ×3** | **Transient:** the first sequential run failed one check (ar 1280, "translated restored-from label", after three other sizes passed the same flow). Three sequential reruns on the same checkout passed 5/5. 22.23.5 passed 5/5 first time. Recorded as a timing flake, not a defect; no product change was involved. |
| `prg05a-reacceptance-browser` | 22.23.5 | 0 | 5 |
| `c02-operational-browser` (Codex) | both | 0 | passed |
| `prg05c-c01-browser-n5` (N5 successor), `prg05c-c01-pack-identity-browser` (O1 guidance) | both | 0 | 6 / 6 |
| `npm run verify:manifest` | 22.22.0 | 0 | 1063 files |
| `npm run security:secrets` | 22.22.0 | 0 | 1044 files, 13 kinds |
| `npm run memory:validate` | 22.22.0 | 0 | valid |
| `npm audit --omit=dev` | 22.22.0 | 0 | 0 vulnerabilities |
| `scripts/build-design-catalogue.mjs` (regeneration) | 22.22.0 | 0 | no diff |

The development runs of my own tests (one of which overlapped the matrix) are excluded from every count above.

## 14. Findings

| ID | Class | Source | Reproduction | Expected invariant | Observed | Impact | Proposed bounded correction | Closure test | Owner |
|---|---|---|---|---|---|---|---|---|---|
| B1 | B | `src/c02-commercial.js:15-18` (needs `accepted` plus `issued_at` plus `ruleset_id`); `src/business-hub.js:160-172`, `src/customer-links.js:173` (accept needs `approved`); `src/finance/service.js:373` (issue sets `sent`) | characterisation B1: approve → accept gives `accepted` with `issued_at NULL`; approve → issue gives `sent`, which cannot be accepted. Draft gives `C02_QUOTE_REVIEW_REQUIRED` both ways. | An accepted customer quote can enter C02 | Unreachable | No real order can start the C02 workflow | A central decision on the quote snapshot point: freeze ruleset and seller at acceptance, or permit accepting an issued quote. Then adapt draft and confirm. | Draft from a quote accepted through the business-hub **and** the customer link, with no seeded state | Codex (C02) with Finance/Pipeline review |
| B2 | B | `src/c02-billing-anchor.js:24-31` (anchor only in `confirmed`/`reserved`); `src/c02-stock.js:86-96` (fulfilment allowed with no anchor) | characterisation B2 | Every fulfilled product order is billable | Fulfil first, then the anchor gets 409 `C02_BILLING_ANCHOR_INELIGIBLE` and there is no draft path | Stranded revenue | Create the anchor inside confirmation, or refuse product fulfilment until it exists | Fulfil, then bill without seeded state; anchor-after-fulfil either works or is impossible | Codex (C02) |
| C1 | C | `saas/*` (no caller) | browser static check | Owner screens for authoring, lifecycle cancellation and remedy | None | Workflows are API-only | Bounded UI allocation | Browser checks in four languages and three widths | PRG-05C C02 UI |
| C2 | C | `src/c02-owner-routes.js` | — | Correct confirmed lines; cancel a whole order or a service line; re-plan after a discrepancy | Only per-line product commands | Owner cannot recover common situations | Commands with the same receipt boundary | Route tests | Codex (C02) |
| C3 | C | `src/c02-finance-readiness.js:58-67` | test 6 path | A supported path for discounts, ruleset changes, deposits and progress billing | Permanent refusal | Such orders cannot be invoiced | Approved reconciliation policy | Invoice tests per case | Finance/C02 |
| C4 | C | — | — | A populated operational start (activation) | Fenced by design | No production operation | Central review after B and C closure | Startup acceptance | Central |
| D1 | D | `src/c02-work-orders-v4.sql` (depends on pragmas) | characterisation D1 | No identity change from any writer | Bypass with both pragmas off | External or legacy tool risk | External writer fence (CP066 release requirement) | Fence test | Release/PRG-08 |
| D2 | D | `src/saas-platform.js` (cost overwrite, sales-flag tax split) | test 7 | Verified purchase evidence | Deferred | Profit withheld | C04 | C04 acceptance | C04 |
| E1 | E | `src/finance/service.js:922-` | characterisation E1 | The GST report discloses unresolved purchase tax | Not disclosed | A misleadingly complete BAS draft | Add the status, or document the policy | Report test | C04/Finance |
| E2 | E | `src/business-ops.js:64`, `src/comms/receptionist-internal.js:126`, `src/comms/receptionist-knowledge.js:76` | characterisation E2 | Product anchors are not presented as service jobs, or in AI service knowledge | Included | Mislabelled search and AI context | Label or exclude by `product_order_id` | Search and receptionist tests | Codex (C02) |
| E3 | E | `src/c02-stock.js:117` | characterisation E3 | Receipt revisions are usable as `expectedRevision` | String, then 400 | Client chaining fails | Return an integer | Route test | Codex |
| E4 | E | `src/finance/service.js:308-312` | test-harness evidence (missing ABN) | Actionable Finance message | Generic code | Owner cannot tell why issue failed | Pass the compliance issues through | Route test | Codex |
| E5 | E | `src/customer-links.js:132` | source | Product sales may request reviews | Refused | Product feedback is missing | Product-appropriate review path | — | Product decision |
| E6 | E | `src/c02-remedy.js` | source | Remedy text history | Overwritten | Lost case history | Append-only notes | Remedy test | Codex/PRG-08 |
| E7 | E | `saas/workspace-finance-platform.js`, `saas/locale-core.js` | browser | Translated controls and plain enrolment | English-only; millionths | Usability | Copy and an input helper | Browser | UI |
| F1 | F | `qa/programme/prg05c-c01-pack-identity-independent.test.mjs` | section 2 | Route preservation | Obsolete exact equality | Expected matrix failure | Successor published; bounded exception recommended | Successor test 1 | Central (accept exception) |

No finding is classed as a confirmed exploitable vulnerability.

## 15. Next action

The central coordinator reviews this report.

- **Record the bounded F1 regression exception**, which is justified.
- **Codex:** correct B1 and B2, and allocate C1–C3.
- **Production activation is not approved.**

No runtime change, main merge, production migration, deployment, live provider operation, payment, deletion, external communication or expenditure took place.
