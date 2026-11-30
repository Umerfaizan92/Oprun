# PRG-05C-C02 version 5 reacceptance and C2/C3 design review (Checkpoint 070) — Claude

Reviewer: Claude (independent; did not write the implementation). Implementer: Codex, which keeps exclusive runtime ownership. This review changes no runtime code, activates nothing, runs no production migration and deploys nothing.

## Disposition

- **B1 and B2 are closed.** Both acceptance paths reach C02 through real routes, without seeded state. Product-only confirmation is atomic. Hybrid delivery needs a real service anchor and no fabricated completion. Stranded historical deliveries stay blocked for review.
- **E6 (version 5 remedy history) is accepted** as implemented and as protection for authorised writers. One limit: the current-case row itself has no guard. SQLite accepts a direct `UPDATE` or same-key `REPLACE` of the case text, and only schema verification and the startup gate detect it (an external-writer matter, D1).
- **The commercial and remedy screens are accepted with one required correction, B3.** In the same page session, the Finance screen reuses the idempotency key of a refused identical request. After the owner resolves the condition (a stock discrepancy, or service completion), the server replays the stored refusal. Reloading the page works around it. Nothing is corrupted, but an owner is told an operation still fails when it would now succeed. I reproduced this in two workflows.
- **Finance and reporting are accepted.** Profit and GST net tax are withheld for incomplete costs, the 90-cent cost evidence stays unposted, conservative refusals remain, and seller-compliance guidance is safe.
- **Service paths are accepted for the inventory reviewed,** with two usability findings (E8, E10).
- **The schema-version exception is justified and bounded** (section H). It is separate from F1. The permanent successor `qa/programme/c02-bounded-v5-successor.test.mjs` passes 7/7 on both runtimes.
- **C2 and C3 remain design-only.** The proposals need the corrections in sections I and J before implementation can be authorised.

**Mandatory operational blockers remaining:**

| Blocker | Kind |
|---|---|
| **B3** | Correction required before further activation review |
| **C2** | Durable commercial correction is not implemented (design-only) |
| **C3** | Reconciliation for prior billing and discounts is not implemented (design-only) |
| **C5** | A consolidated invoice draft cannot be abandoned |
| **D1, D2, P1, O4** | Release dependencies |

**The bounded candidate is not yet eligible for further central activation review.** It becomes eligible once B3 is corrected and the C2, C3 and C5 scope is centrally decided: implemented, or explicitly excluded from the first activation. This review does not declare full C02 closure and does not approve activation.

### Capability classification

| Capability | Status |
|---|---|
| B1 issued-quote acceptance (hub and customer link), C02 order creation and confirmation | **Accepted** |
| B1 refusals: stale, superseded, expired, withdrawn, foreign, reused link; legacy approved-quote acceptance unchanged; no fabricated issue date; no booking, dispatch or automation | **Accepted** |
| B2 atomic product-only confirmation, failure injection, two-process contention, replay, restore | **Accepted** |
| B2 delivery requires a valid billing association; hybrid needs a service anchor; stranded historical delivery blocked | **Accepted** |
| E6 v5 schema, migration (genuine v4 database), rollback, drift and invalid-data refusal, v3 → v5, immutable history | **Accepted** (authorised writers) |
| E6 direct current-case mutation | **Deferred to D1** (detected, not prevented) |
| Remedy authority, privacy, concurrency, replay, restore | **Accepted** |
| Commercial and remedy screens in en, hi, ur, ar and ja fallback at 1280, 768 and 390 | **Accepted with B3** (required correction) |
| Booking selection on the order screen | **Incomplete (E10)**, usable only by typing a raw ID |
| Durable commercial correction (C2) | **Design-only.** Corrected DDL in section I. |
| Financial reconciliation (C3) | **Design-only.** Corrected DDL in section J. |
| Abandoning a consolidated draft | **Incomplete (C5)** |
| Finance, GST and P&L reporting, 90-cent evidence, refusals, seller guidance | **Accepted** |
| Service-path exclusion of product anchors | **Accepted** for the routes exercised. Customer-history presentation is incomplete (E8). |
| Populated startup and activation | **Not approved.** The fence is active (section K). |
| D1, D2, P1, O4, E5, F1 | **Deferred**, preserved (section M) |

## A. Provenance

| Item | Value |
|---|---|
| Implementation branch | `codex/prg05c-c02-ordinary-business-workflows-20261129`. Remote head is `be17a3d714665580b630a98d3e5ea456a77df1f7`, exactly the stated publication. |
| Accepted C01 baseline | `581198f6641c0c710ee0a3c4cb49afa2825a664b` (ancestor verified) |
| Previous independent review | `9439df7b1e92f06e25235b3df2b6efe1c1d34726` (ancestor of `130e7ec`) |
| CP068 executable | `130e7ecdbdb755cbfc4c4e82f7f8c0470587b1da` (ancestor of `93b52c4`) |
| Tested executable | `93b52c490c828955c865bf35af024ea31a06a466` |
| Publication | `be17a3d`. Differs from `93b52c4` only in `.claude/project-memory/{CHECKPOINTS,PROGRESS}.md`, `SHA256SUMS.txt` and three CP069 documents. |
| Review branch | `claude/prg05c-c02-v5-reacceptance-20261130`, from `be17a3d`. Its executable is byte-identical to `93b52c4`. |

- **Reviewer files:** every previous reviewer file is byte-identical, including `docs/programme/CLAUDE-PRG05C-C02-BOUNDED-ACCEPTANCE.md` and the three `qa/programme/c02-bounded-*` files. Codex changed only its own test files (`c02-v4-acceptance`, `c02-durability-acceptance`, `c02-operational-invoice`), where it updated its version literals from 4 to 5 and one fixture.
- **Configuration:** `render.yaml`, `package.json`, `package-lock.json`, `src/payments.js` and `src/finance/stripe-refunds.js` are unchanged since `9439df7`.
- **Historical schema evidence is preserved:**

  | Version | Location | SHA-256 prefix |
  |---|---|---|
  | v1 | `d650654:src/c02-schema.sql` | — |
  | v2 DDL | unchanged since `247888b` | `99fbaf13` |
  | v3 overlay | unchanged since `be97ef7` | `a1dd6269` |
  | v4 DDL | unchanged since `80cfda2` | `529853e2` |
  | v5 DDL (`src/c02-remedy-v5.sql`, new) | added in `9adc4a0` | `7ecddfca` |

- **C01, PRG-03, PRG-04 and PRG-05 protections:** all suites in the matrix pass, apart from the approved historical O1 assertion.

<details><summary>Changed files, 9439df7..be17a3d (41)</summary>

- `.claude/project-memory/CHECKPOINTS.md` (M)
- `.claude/project-memory/PROGRESS.md` (M)
- `SHA256SUMS.txt` (M)
- `docs/programme/PRG05C-C02-CHECKPOINT-068-VERIFICATION.md` (A)
- `docs/programme/PRG05C-C02-CHECKPOINT-068.md` (A)
- `docs/programme/PRG05C-C02-CHECKPOINT-069-SERVICE-INVENTORY.md` (A)
- `docs/programme/PRG05C-C02-CHECKPOINT-069-VERIFICATION.md` (A)
- `docs/programme/PRG05C-C02-CHECKPOINT-069.md` (A)
- `qa/programme/c02-cp068-browser.mjs` (A)
- `qa/programme/c02-cp068-operational.test.mjs` (A)
- `qa/programme/c02-durability-acceptance.test.mjs` (M)
- `qa/programme/c02-operational-invoice.test.mjs` (M)
- `qa/programme/c02-v4-acceptance.test.mjs` (M)
- `qa/programme/c02-v5-migration.test.mjs` (A)
- `saas/locale-core.js` (M)
- `saas/locale/ar.js` (M)
- `saas/locale/hi.js` (M)
- `saas/locale/ur.js` (M)
- `saas/workspace-finance-platform.js` (M)
- `saas/workspace-stock.js` (M)
- `scripts/c02-foundation.test.mjs` (M)
- `src/automation/catalogue.js` (M)
- `src/automation/routes.js` (M)
- `src/business-hub.js` (M)
- `src/business-ops.js` (M)
- `src/c02-billing-anchor.js` (M)
- `src/c02-commands.js` (M)
- `src/c02-commercial.js` (M)
- `src/c02-finance-readiness.js` (M)
- `src/c02-owner-routes.js` (M)
- `src/c02-remedy-v5.sql` (A)
- `src/c02-remedy.js` (M)
- `src/c02-schema.js` (M)
- `src/c02-stock.js` (M)
- `src/comms/receptionist-internal.js` (M)
- `src/comms/receptionist-knowledge.js` (M)
- `src/comms/service.js` (M)
- `src/customer-links.js` (M)
- `src/finance/routes.js` (M)
- `src/finance/service.js` (M)
- `src/quote-acceptance.js` (A)

</details>

## B. B1 and B2 closure

**B1: closed.** My test is "B1 reacceptance", run on both runtimes with no seeded acceptance.

**What each formally issued quote carries, and acceptance leaves unchanged:**

- the approved revision, issue time, validity date, number and amounts;
- the seller JSON (ABN) and buyer JSON;
- the ruleset and compliance record;
- every `fin_lines` value.

**Acceptance through both routes:**

- **Business hub:** stale revision gives 409, a foreign tenant gives 404, and a second acceptance gives 409.
- **Customer link** (`local_only`): created only for an issued quote, never with delivery channels, and refused for a foreign tenant or a stale revision. Acceptance requires the agreement box, and a used link cannot accept again.

**Draft and confirmation:**

- C02 draft is refused before acceptance and succeeds after it.
- Confirmation copies the issued ruleset, currency, prices and tax, and records `accepted_quote_revision`.
- A second draft gives `C02_QUOTE_ORDER_EXISTS`.
- An accepted quote cannot be edited or cancelled in Finance.

**Refusals:**

- A quote withdrawn (cancelled) after its link was created is refused on both paths.
- A quote that expires after its link was created is refused on both paths (passage of time simulated on a disposable fixture). The link page shows 410.
- A superseded approved revision is refused.
- An unknown token gives a non-200 response.

**Side effects:** I compared row counts across **every table** before and after acceptance. Only the audit log, governance ledger and (for the link) `customer_links` change. There is no booking, work order, delivery, approval or automation run, and no `quote.accepted` run.

**Legacy behaviour:** acceptance of an approved but never-issued quote still works and gets **no fabricated issue date**. C02 refuses it with the reissue guidance. Codex's legacy customer-link suite (8 tests, in the focused set) still passes.

**Historical characterisation:** my CP067 characterisation still passes 1/1 on the pinned `e49572a` (both runtimes, section N). On CP068 and CP069 it fails at its first B1 assertion, which is expected: the defect no longer exists.

**B2: closed.** My test is "B2 reacceptance".

- **Atomic confirmation.** Product-only confirmation commits the following together:
  - frozen lines, with reservations held in full on both lines;
  - one unscheduled, zero-worker `product_fulfilment` work order with a reciprocal `product_order_id`, no booking and no completion;
  - the receipt, whose stored body names the anchor;
  - the audit record.
- **Replay:** returns the same body; a second key gives 409; the explicit `anchor` operation returns the already-bound anchor, and only one work order exists.
- **Failure injection:**
  - a stock refusal on the second line rolls back the first hold, the lines and the anchor (only the draft and the refusal receipt remain);
  - an injected `RAISE` at anchor insertion returns 500, leaves the draft untouched and stores no receipt, and the same key then succeeds.
- **Concurrency:** two **separate OS processes** confirming one draft give exactly 200 and 409, and one anchor.
- **Hybrid:** product delivery is refused with `C02_BILLING_ANCHOR_REVIEW` until a real pipeline booking is bound. Delivery then succeeds while the service job stays **uncompleted**, and service evidence is refused until real completion.
- **Stranded historical delivery** (database fixture of a pre-CP068 delivery without an anchor): the order shows `billing_anchor_review`, a late anchor is refused, and no invoice exists.
- **Restore:** a Litestream restore keeps v5, integrity, a clean foreign-key check, the reciprocal anchor and an identical receipt, and the startup fence refuses.

## C. E6 version 5 remedy history

My test is "E6 version 5 schema". It upgrades a **genuine** version 4 database created by the pinned CP068 installer, with cases authored and reviewed through the pinned v4 command service.

**Schema:**

- Exact definitions equal `src/c02-remedy-v5.sql`.
- `STRICT`, primary key `(organisation_id,case_id,revision)`, and a tenant-qualified foreign key to `c02_remedy_cases(organisation_id,id)`.
- Bounded text: a defect of 1001 characters is refused.

**Migration:**

- One snapshot per case, at the case's **actual** revision (3 for a case reviewed twice).
- Actor `system:c02-v5-migration`, with a recording time between the start and end of the upgrade.
- Earlier text (`First…`, `Second…`) is **not** invented.
- The original `installed_at` is preserved, both pragmas are re-enabled, and reinstalling is a verified no-op.

**Rollback and refusal:**

- Injected failures at `v5-created`, `v5-snapshots` and `v5-verified` each leave the exact v4 objects and rows.
- A drifted v4 object, or an unsafe revision (2^53), refuses without change.
- A version 3 database upgrades to 5, and a new database installs at 5.

**Direct writes to history**, with or without `foreign_keys` and `recursive_triggers`. Each of the following is refused:

- `UPDATE`, `DELETE`, `INSERT OR REPLACE`, `UPSERT`;
- an insert at the next revision that does not match the case;
- an insert at revision 0;
- an insert for another tenant;
- deleting a case that has history.

The insert trigger alone stops REPLACE without recursive triggers.

**Through the route:** a migrated case shows `earlier_history_unavailable: true` with source `migration`, and a case from another database is 404.

**Limit (not a defect of authorised writers):** `c02_remedy_cases` itself has no guard.

- A direct `UPDATE` of the text, or a same-key `INSERT OR REPLACE`, is **accepted** by SQLite. Afterwards `verifyC02Schema` throws `remedy history requires explicit review`, so the startup gate also refuses.
- A writer that changes the case **and** appends a consistent history row with an arbitrary actor passes verification.

Authorised application writers cannot do this. Every writable connection in the repository sets both pragmas (`src/db.js:22-23`, `scripts/restore-database.mjs`, `scripts/restore-drill.mjs`, `scripts/receptionist-copy.mjs`), and `executeC02Command` refuses to run without them (`src/c02-commands.js:37`). Unrestricted external access remains a D1 matter.

**Recommendation for v6, or the activation gate:** have a case `BEFORE UPDATE` / `REPLACE` guard require a matching history row at `NEW.revision`. That means inserting the history row first, so the insert trigger would compare against the pending text, or appending through a trigger.

## D. Commercial and remedy interfaces

My script is `qa/programme/c02-v5-browser.mjs`. Every owner step uses the Finance quotation screen; API calls are used only for quote issue, pipeline booking and completion, and the physical stock count.

The same flow runs in six combinations: en 1280, hi 768, ur 390 (RTL), ar 390 (RTL), ar 1280 (RTL) and ja 1280 (English fallback):

1. Record acceptance with evidence.
2. Create the order draft.
3. Attribute a product line (activity and enrolled stock) and a service line.
4. Confirm.
5. Link the service booking.
6. Record partial delivery (1 of 3).
7. Release, then a physical count below commitments: Reserve is refused.
8. Recount: re-reserve.
9. Service evidence: refused before completion, accepted after.
10. Cancel the remainder (confirmation dialog).
11. Prepare the consolidated invoice: delivered 1 product plus 1 service.
12. Approve and issue locally.
13. Remedy: create, review with changed private notes, escalate, resolve.
14. Private history shows two authored revisions, and a resolved case has no review control.

Each run checks: no sideways scroll, the correct `dir`, and no page errors. A static check confirms every `c02.operations.*` control key used by the screen has hi, ur and ar text that differs from English.

**Remaining operational gaps on these screens:**

- **B3:** the stale refusal replay described in the disposition.
- **E10:** service binding asks for a raw "Existing booking ID". There is no picker, and the booking is created elsewhere.
- **E11:** authored history shows the actor's user ID, not a name.
- **C2:** there is no durable replacement relationship. Owners can cancel remainders and create a new quoted order, but the link between them is not recorded.
- **C5:** a consolidated draft cannot be abandoned.

No full commercial-correction functionality is claimed.

## E. Finance and reporting

My test is "Finance and reporting", across three tenants.

**Consolidated invoice:**

- Partial delivery then remainder cancellation bills **0.8 of 1** (800 + 80).
- A second draft gives 409. A foreign owner gets 404.
- Approve and local issue succeed.
- No `organisation_finance_entries` row, `job_payments` row or `communication_deliveries` row is created.
- The anchor keeps `materials_cents` 0 and no completion.

**Cost evidence:** 0.4 kg at 101 plus 0.4 kg at 125 is **90 cents**. Toggling the job's sales GST flag creates no purchase entry.

**Reports:**

- GST JSON shows `costing_status: purchase_tax_unresolved`, `purchase_tax_complete: false` and `net_gst_cents: null`, while recorded sales tax (80) is still shown.
- GST CSV carries the status and no numeric net tax.
- P&L `profit_cents` is null with the status.
- A period ending before delivery, and another tenant, are unaffected (that tenant's net tax is numeric).

**Refusals and guidance:**

- A fixed-discount line is still refused with `fixed_discount` and its guidance, with no proration and no invoice.
- A missing seller ABN is refused at issue with `C02_SELLER_ABN_REQUIRED` and safe guidance (no other tenant's names, ABNs or emails). After the ABN is corrected, issue succeeds.

**C5:** Finance cancellation of the consolidated draft is refused, and C02 has no abandon path. The `c02_invoice_links.state` value `cancelled` exists, but nothing sets it.

No live dispatch, payment, refund or tax lodgement took place.

## F. Service paths

I reviewed the published CP069 inventory against the source and exercised it by route. My test is "Service-path acceptance", with three product anchors sharing one title.

**Excluded, as required:**

- the work-order list;
- worker eligibility (409) and offers (409, no `job_offers`);
- media (404) and media reasons;
- customer relinking (409);
- pipeline completion and legacy invoicing;
- review requests;
- the calendar;
- dashboard allocation counts;
- `job` search results;
- AI receptionist service knowledge: the anchor title, appearing 3 times, is excluded.

**Kept, as required:** `product_order` search results (3), the Finance hub relationship, and customer history.

Also confirmed:

- Remedy text never reaches search, exports, receipts, audit, the ledger, logs or receptionist knowledge (section G of the remedy test).
- Queued automation, receptionist caller context and campaign segmentation have execution-time or SQL guards in the source: `serviceWorkOrderPredicate` in `src/comms/receptionist-internal.js:127`, `src/comms/receptionist-knowledge.js:77` and `src/comms/service.js:274-275`, plus classification guards in `src/automation/catalogue.js`. Codex's queued-price test covers this in the focused set.

**Findings and limits:**

- **E8:** customer history (`src/saas-platform.js:384-387`, `saas/workspace-customers.js`) lists product anchors as jobs, with Before/After evidence and an "Open photos" button whose media route returns 404. This is legitimate commercial history presented as service evidence.
- **E5:** product review requests remain deferred.
- Static search found no other direct consumer outside the CP069 inventory. I did not certify out-of-process writers or third-party integrations (D1).

## G. Regression coverage reconciliation

I reconciled by exact test identity (parent > name), from TAP output of the exact CP068 and CP069 executables, both runtimes for CP069. Full data is in `docs/programme/evidence/c70/reconcile.json` and `overlap.json`.

| Set | Executions | Unique | Pass | Fail |
|---|---|---|---|---|
| CP068 matrix (`130e7ec`) | 243 | 237 | 242 | 1 (O1) |
| CP069 matrix (`93b52c4`), 22.22.0 and 22.23.5 (identical) | 237 | 231 | 236 | 1 (O1) |

The 6 duplicated executions are the six onboarding tests run in both `adaptive` and `backend`, in both matrices.

| Category | Tests |
|---|---|
| Retained in the active matrix | 236 identities, every CP068 identity apart from the 7 below |
| Moved out of the active matrix | The 7 tests of the unchanged `qa/programme/c02-bounded-independent.test.mjs`, now run on pinned CP068 (7/7, both runtimes) |
| Replaced by version-neutral successors | Those 7, through Claude's permanent `c02-bounded-v5-successor.test.mjs` (7/7, both runtimes). Codex's own v4/durability/invoice literals were updated in place, in its own files. |
| Omitted | None, apart from the 7 moved |
| Added for version 5 | 1: `v5 snapshots the current v4 revision and rolls back an interrupted upgrade` (`c02-v5-migration.test.mjs`) |

**Overlapping focused sets:**

| Focused set | Executions | Overlapping the matrix | Unique |
|---|---|---|---|
| CP069 `c02-active` | 26 | 18 | 8: the legacy `customer-links` quote and review tests |
| CP068 focused | 8 | 8 | 0 |
| Claude successor, v5 independent, C2/C3 design | 7, 6, 2 | 0 | all |

**Discrepancy (F2):** the CP069 receipt records "reviewer-applicable: 4 tests, 4 pass". The stated name selection on the exact candidate yields **5 tests, 4 pass, 1 fail** on both runtimes. `Authenticated owner operations` fails at the version literal. The four passing selections hold, but the receipt's count is not reproducible.

## H. Schema-version exception

The unchanged reviewer file `qa/programme/c02-bounded-independent.test.mjs` passes **7/7 on CP068 `130e7ec`** on both runtimes. On **CP069 `93b52c4`** it passes **4/7** on both runtimes. Tests 2, 5 and 6 fail with `5 !== 4`.

To prove the cause, I ran a temporary copy that differs **only** in the five literal version assertions (lines 116, 428, 435, 470 and 535; 4 → 5). It passes **7/7 on both runtimes**. The incompatibility is therefore exclusively the schema-version expectation.

The permanent successor `qa/programme/c02-bounded-v5-successor.test.mjs` is the historical file byte for byte apart from its header comment and those five literals (`docs/programme/evidence/c70/successor.diff`; the temporary probe diff is `probe-v5.diff`). It re-verifies the complete original invariant under v5:

- routes;
- owner operations;
- security;
- inventory;
- v4 identity triggers, which are retained in v5;
- remedy, export, restore and fence;
- cost evidence.

The historical file is unchanged and its failure is reported, not suppressed.

**I recommend a separately bounded schema-version exception** limited to those five assertions in that one file, distinct from the F1 six-route exception.

## I. C2 durable correction: final design recommendation

The disposable experiments are `qa/programme/c02-c2c3-design-review.test.mjs`, test 1, which applies both DDLs to a copy of the real v5 schema.

**On the CP069 proposal, the DDL alone accepted:**

- a cycle (A → B and B → A);
- a replacement for **another customer**;
- a correction line pointing at a third order's line, with 9 units against 2 cancelled;
- `UPDATE` and `DELETE` of links.

The proposal describes triggers in prose, but its parent key cannot express line-to-replacement-order ownership.

**Recommended DDL** (exact text exported as `C2_CORRECTED` in that file):

- **`c02_order_corrections`** adds `customer_id`, `original_revision`, `replacement_revision` and `command_key`, plus `UNIQUE(organisation_id,original_order_id,replacement_order_id)`. The insert trigger requires:
  - the same customer on both orders, and distinct quotes;
  - expected revisions;
  - an original in `cancelled` or `partially_fulfilled_remainder_cancelled`, with **no remaining holds**;
  - a replacement in `confirmed` or `reserved`, confirmed after the original, with **no consolidated invoice link**;
  - no ancestor cycle (recursive check);
  - no prior link.
- **`c02_order_correction_lines`** carries `replacement_order_id`, with composite foreign keys to the parent link and to `c02_lines(organisation_id,id,order_id)` for both lines, so ownership is relational. The insert trigger requires:
  - both lines frozen;
  - the same kind, unit, stock item and currency;
  - `corrected_atoms ≤ original.cancelled_atoms`;
  - `corrected_atoms ≤ replacement remaining`.
- **Immutability:** update, delete and insert-conflict guards on both tables, effective with or without the pragmas.

**Verified on the corrected DDL:**

- each refusal above;
- a chain (A → B → C) is allowed;
- **linking writes no reservation, stock movement, fulfilment, invoice link, payment or document**.

**Transaction contract.**

- Replacement confirmation and link creation **need not share a transaction**. The original is already finished and unreserved before linking, and the replacement is an independently quoted, accepted order, so neither ordering can duplicate a hold, delivery or invoice.
- The link itself must be one immediate command that:
  - revalidates the owner, tenant and both expected revisions;
  - writes the parent, every line mapping and the receipt;
  - bumps both orders' revisions, so concurrent changes conflict;
  - checks at the end that the parent has at least one line.
- Receipts need a command kind. `c02_commands.kind` is a fixed `CHECK` list, so either rebuild that table in the version migration or reuse `cancel`/`confirm` with a distinct payload operation, as the anchor does with `confirm`. A rebuild must preserve the deferred foreign key from `c02_fulfilments`.
- After restore, revalidate both references and every line cap. Replay through the receipt.

**Legitimate unsupported cases created by the restrictions:**

- splitting one original line into several replacement lines;
- merging several originals into one replacement line;
- correcting before the original remainder is cancelled;
- correcting a replacement already consolidated-invoiced;
- a second direct replacement.

Each must stay refused and needs its own allocation design.

**Acceptance tests for implementation:**

- each refusal above, through the route;
- two-process contention on one original;
- replay and restore;
- no side-effect rows;
- browser checks in four languages and three widths.

## J. C3 financial reconciliation: design recommendation

Test 2 of `qa/programme/c02-c2c3-design-review.test.mjs` runs on the actual Finance schema.

**Facts found in the schema:**

- `job_payments` references a **work order only**: there is no invoice or document column (`src/db.js:1776-1782`). Deposit and invoice paid status derives from job-level `paid_cents` (`src/finance/service.js:165-180`).
- Payment currency defaults to lower-case `'aud'`.
- `fin_lines.quantity` is `REAL`, not atoms.
- C02-linked drafts cannot be cancelled (C5).

**On the proposal, the DDL accepted:**

- the **same economic evidence twice** under different `evidence_key` values;
- over-allocation (5 units against a 1-unit line);
- a `previous_billing` row carrying a payment and a discount;
- a **quote** as a prior invoice;
- a **draft** deposit with **another job's** payment;
- a fixed discount larger than the line discount, also carrying quantity;
- `UPDATE` and `DELETE`.

It also **rejects** Finance's own lower-case currency. A free-text `evidence_key` does not prevent duplicate economic allocation.

**Canonical identity and caps:**

- **Previous billing:** identity is `(source_line, prior_invoice, prior_invoice_line)`. Cap: Σ `allocated_atoms` over *linked, non-cancelled* reconciliations ≤ prior line quantity × 10^6.
- **Discount:** identity is the source line. Cap: Σ `discount_minor` ≤ frozen `discount_cents`.

Both caps are enforced by the insert trigger, so a different ordinal or key cannot evade them.

**Classification:**

| Operation | Class |
|---|---|
| Stale draft, seller settings, existing consolidated invoice | **A** (existing mechanisms) |
| Previous billing of exact quantities from **issued** invoices for the same customer | **B** (bounded allocation contract) |
| Explicit, approved fixed-discount allocation, with ruleset unchanged | **B** |
| Invoiced deposit deduction, changed ruleset or tax point, any tax adjustment | **C** (C04) |
| Allocating a **payment** to a document, applying customer credit (credit notes), deposit receipt as allocation | **D** (refused). Finance has no document-level payment allocation. |
| Missing, foreign or contradictory evidence | **D** |

**Recommended DDL** (exported as `C3_CORRECTED`):

- **No `prior_payment_id`, no deposit kind and no `c02_fin_payment_tenant_key`.** These belong to C and D.
- The header binds `resolved_invoice_id` to `c02_invoice_links(organisation_id,invoice_id,order_id)`, so it must be this order's C02 draft.
- The header holds the currency (upper-case, converted from Finance once in the command), the ruleset and `command_key`.
- Allocations are kind-specific: every irrelevant field must be NULL, enforced by `CHECK`.
- Partial unique identity indexes enforce the canonical identities above.
- The insert trigger requires the prior document to be an **issued invoice** for the same customer, and enforces both cumulative caps.
- Immutability guards with and without the pragmas.

**Verified on the corrected DDL:** each refusal; the cross-reconciliation cap (0.6 + 0.5 > 1 refused, 0.4 accepted); and that marking a draft's link `cancelled` returns its allocation to availability.

**Abandoned or incorrect reconciliations:**

- An **abandoned draft** needs a C02 `abandon_draft` command. It sets `c02_invoice_links.state='cancelled'` and the Finance document to `cancelled` in one transaction. Caps already ignore cancelled links, so allocations become available again without rewriting rows.
- An **incorrect issued reconciliation** is never edited. It is corrected through the existing credit-note workflow plus a new, separately approved reconciliation. That interaction with tax is class **C**.

**Transaction contract:** one immediate command that:

1. checks owner and Finance authority, the expected order revision and the draft link;
2. re-derives delivered, billed and remaining quantities from fulfilments and issued lines;
3. writes the header, allocations, immutable invoice-line mappings and receipt together;
4. leaves the existing approve and issue checks to recompute totals.

Replay is verified on a restored copy. No proration, deposit deduction, historic tax recalculation, credit, refund or payment.

**Lifecycle support today:** Finance supports A only. B needs the new contract and `abandon_draft`. C waits for C04. D stays refused.

## K. Startup readiness

**The fence is active.** `validateC02Startup` throws `C02 operational data requires completed writer cutover` on every populated restore in my tests (B2, remedy, CP067 successor, test 6).

The CP069 v5 readiness list is sound. **It should add:**

1. Writer-pragma enforcement for every process that can write. The current code relies on each opener (D1).
2. A remedy case guard, or a full per-case history comparison, beyond the latest-row check (section C).
3. Every order with product fulfilment has a valid anchor, or an explicit review record (the B2 residue).
4. Every order's quote has `issued_at`, the seller and buyer snapshots, a ruleset and an `accepted` status at `accepted_quote_revision`.
5. No `c02_invoice_links` draft is orphaned or abandoned once C5 exists.
6. Reservation parity: holds ≤ remainder per line, and holds ≤ on-hand per item with no open count.
7. Receipts replay on a synthetic restore.
8. The GST and P&L incomplete-cost status is present whenever unresolved cost exists.
9. The `c02_commands` kind list is aligned with any C2 or C3 command kinds.

Synthetic restore and replay are verified (sections B and G of the tests).

**Recommendation:** not yet eligible for central activation review (see Disposition). I do not approve activation.

## L. Verification reliability

**CP069 failures preserved:**

- the plain build at 72/73, where the voice mock assertion failed;
- the manifest build at 73/74, where an onboarding test opened a database without its schema;
- passing isolated reruns, and successful retries.

My own isolated repeats of `scripts/comms.test.mjs` and the three onboarding suites (3 each, sequential) are in section N.

**Investigation: plausible, not confirmed.** `scripts/test-server.mjs:11-31` picks a port by binding port 0, **releasing it**, then starting the child. If another process's test server takes that port in the gap:

- the health loop succeeds against the **other** server;
- the child exits `EADDRINUSE`;
- the test then talks to a different server, and may open its own database before the child created the schema.

`docs/programme/evidence/c70/port-collision.mjs.txt` demonstrates the consequence deterministically: health passes, the child exit code is 1, and `EADDRINUSE` appears. It does not demonstrate the frequency. The mechanism only applies when test processes run concurrently on one host, as with parallel worktrees. I could not reproduce the original failures, so the cause stays **unconfirmed**.

**Suggested hardening (test harness only):** have the child bind port 0 itself and report its port, or verify a per-server nonce in `/healthz`.

**Other reliability notes:**

- The CP067 Arabic desktop timing flake remains recorded.
- In development, my browser run's last case (ja) timed out once while matrices ran concurrently, then passed alone. In the first counted run it received HTTP 429 from the broad per-address API limiter, because all flows shared one server. The script now uses a fresh server per flow (section N).
- My launchers are immutable (`chmod 555`), with separate log directories, and fixture `env.sh` is read-only.
- No runtime code was changed to obtain a pass.

**Limitations recorded under PRG-08:** no long soak, no multi-host contention, no production-sized data (O4).

## M. Release dependencies (preserved)

| Dependency | What it covers |
|---|---|
| **D1** | External writer fencing, including the remedy-case guard gap |
| **D2** | C04 purchase-tax evidence and valuation |
| **P1** | Deletion, retention and legal hold. Remedy history is NO ACTION-referenced and private, and restores contain it. No retention period is invented. |
| **O4** | History scan and scalability (PRG-11/PRG-16) |
| **E5** | Product review communications |
| **F1** | Exact six-route exception, unchanged |
| **New** | The bounded schema-version exception (section H) is separate from F1 |

No legal or accounting conclusion is drawn.

### Findings

| ID | Class | Source | Reproduction | Expected invariant | Observed | Impact | Proposed bounded correction | Closure test | Owner |
|---|---|---|---|---|---|---|---|---|---|
| B3 | B | `saas/workspace-finance-platform.js:75-86`; server stores 409 business-refusal receipts (`src/c02-commands.js`) | `c02-v5-browser.mjs`, reserve after recount, and service evidence after completion | After the condition is resolved, a retry acts on current state | The same-session retry replays the stored 409 until the page is reloaded | The owner is told an operation fails that would succeed | Keep the key only for network failures or no response. Drop it on any definitive HTTP response. | Browser: same-session retry succeeds | Codex (UI) |
| C2 | C | — | design test 1 | Durable original → replacement relationship | Not implemented; the proposal has DDL gaps | Corrections are unrecorded | Section I DDL and contract | Section I acceptance list | Codex after authorisation |
| C3 | C | `src/c02-finance-readiness.js:55-67` | design test 2 | Reconciled billing for prior invoices and discounts | Refused; the proposal has DDL gaps | Such orders cannot be invoiced | Section J (B items only) | Section J | Finance/C02 after authorisation |
| C5 | C | `src/finance/service.js:398-400`; unused `c02_invoice_links.state='cancelled'` | Finance test, C tenant | A consolidated draft can be abandoned | Cancel refused, no C02 path | Stuck drafts block re-billing and C3 | C02 `abandon_draft` command | Route plus restore test | Codex |
| D1 | D | `c02_remedy_cases` (no guard) | E6 test (bypass and forged fixtures) | No silent history divergence | Detected by verification, not prevented; forged consistent history passes | External writer risk | Case guard or appended history (section C); external fence | Fence test | Release/PRG-08 |
| E8 | E | `src/saas-platform.js:384-387`, `saas/workspace-customers.js` | Service-path test | Product sales shown as sales | Listed as jobs with photo evidence; media 404 | Misleading history | Label by `product_order_id` and hide photo controls | Route and browser | Codex |
| E9 | E | `src/finance/service.js` issue (no validity check) | B1 test diagnostic | An issued quote is acceptable when issued | A quote with past validity can be issued, then is refused | Wasted issue | Refuse issue past `valid_until`, or warn | Route test | Finance |
| E10 | E | `saas/workspace-finance-platform.js:317-320` | Browser | Pick an existing booking | Raw ID text field | Usability | Booking picker scoped to the quote | Browser | UI |
| E11 | E | `saas/workspace-finance-platform.js:376` | Browser | A readable actor | User UUID | Usability | Show the member name | Browser | UI |
| E12 | E | `src/business-hub.js:162`, `src/customer-links.js` (UTC `slice(0,10)`) | Source | Validity in the business's local date | UTC date | Up to ±1 day at the edges | Use the organisation timezone | Unit test | Codex |
| F2 | F | CP069 receipt "reviewer-applicable 4/4" | Section G | Reproducible counts | 5 tests, 4 pass, 1 fail | Record accuracy | Correct the receipt | — | Codex |
| F3 | F | `qa/programme/c02-bounded-independent.test.mjs` (version literals) | Section H | Historical file kept | Fails only on version 5 literals | Expected | Bounded exception plus successor (published) | Successor 7/7 | Central |

Earlier findings:

| Finding | Status |
|---|---|
| E1 (GST disclosure) | Closed |
| E2 (search, receptionist, knowledge) | Closed for the paths exercised |
| E3 (integer revisions) | Closed |
| E4 (actionable ABN guidance) | Closed |
| E6 | Closed (v5) |
| E7 (translations) | Verified for operations and remedy controls. The decimal enrolment input was not independently exercised in the browser. |
| E5 | Deferred |

No finding is classed as a confirmed exploitable vulnerability.

## N. Verification

### Environment

| Item | Version |
|---|---|
| Node | 22.22.0 (Render pin) and 22.23.5 |
| npm | 10.9.9 |
| Browser | Playwright 1.62.1 with Chrome for Testing headless shell (`PLAYWRIGHT_BROWSERS_PATH=/tmp/c37-pw`) |
| Litestream | v0.3.13, SHA-256 `bbd8b9ba…6f957bb` |
| Environment variables | `NODE_ENV` and `OPRUN_TEST_STRIPE_COMPAT` unset; `SUPERPRO_SKIP_DOTENV=1` |

Fixture trees (detached, clean):

| Variable | Checkout |
|---|---|
| `OPRUN_C02_V4_TREE` | `130e7ec` |
| `OPRUN_C02_V3_TREE` | `be97ef7` |
| `OPRUN_C01_DEFECTIVE_TREE` | `0d22405` |
| `OPRUN_C01_ACCEPTED_TREE` | `aed7fcf` |
| `OPRUN_C01_INDEPENDENT_BASELINE_TREE` | `b16ddc3` |
| `OPRUN_C01_BASELINE_TREE` | `177eec4` |
| `OPRUN_NO_RENDERER_TREE` | `e49572a`, with a null `ffmpeg-static` stub |
| `OPRUN_PRG05B_FOUNDATION_TREE` | `6e14a53` |
| `OPRUN_MAIN_TREE` | `234f56d` |
| `OPRUN_PRG05A_ORIGINAL_TREE` | `2c206a3` |
| `PRG04_ORIGINAL_TREE` | `e8ee522` |

Where they ran:

- The matrix, builds and product checks ran on a detached checkout of exactly `93b52c4`.
- My new files ran from the review branch, whose executable is byte-identical.
- The historical CP067 characterisation and browser ran on `e49572a`, with byte-identical copies from `9439df7`.

All counted runs were strictly sequential with `--test-concurrency=1`. Development runs, some concurrent with the matrix, are excluded.

### Regression matrix (exact candidate)

| Group | 22.22.0 | 22.23.5 | CP068 `130e7ec` (22.22.0) |
|---|---|---|---|
| adaptive | 84 / 83 / 1 (O1), exit 1 | 84 / 83 / 1, exit 1 | 90 / 89 / 1, exit 1 |
| backend | 59 / 59, exit 0 | 59 / 59, exit 0 | 59 / 59 |
| finance | 53 / 53, exit 0 | 53 / 53, exit 0 | 53 / 53 |
| foundation | 15 / 15, exit 0 | 15 / 15, exit 0 | 15 / 15 |
| queue | 22 / 22, exit 0 | 22 / 22, exit 0 | 22 / 22 |
| restore | 4 / 4, exit 0 | 4 / 4, exit 0 | 4 / 4 |
| **Total** | **237 / 236 / 1 historical** | **237 / 236 / 1** | **243 / 242 / 1** |
| Codex `c02-active` (focused, overlapping) | 26 / 26, exit 0 | 26 / 26, exit 0 | — |
| Reviewer-applicable selection | 5 / 4 / 1, exit 1 | 5 / 4 / 1, exit 1 | — |
| Unchanged reviewer file | 7 / 4 / 3, exit 1 | 7 / 4 / 3, exit 1 | 7 / 7, exit 0 (both runtimes) |
| CP068 focused | — | — | 8 / 8, exit 0 |

All CP068 and CP069 figures reproduce exactly.

### Independent, historical, browser, restore and build results (counted runs)

| Category | Item | 22.22.0 | 22.23.5 |
|---|---|---|---|
| Active independent acceptance (unique) | `c02-v5-independent.test.mjs`: B1, B2, E6, remedy, Finance, service paths. Includes Litestream restores in B2 and remedy. | 6/6, exit 0 | 6/6, exit 0 |
| Active successor (unique) | `c02-bounded-v5-successor.test.mjs` | 7/7, exit 0 | 7/7, exit 0 |
| Design experiments (unique) | `c02-c2c3-design-review.test.mjs` | 2/2, exit 0 | 2/2, exit 0 |
| Browser (unique) | `c02-v5-browser.mjs` (translation check plus six language/width flows) | **exit 1, then 7, exit 0** (see note) | 7, exit 0 |
| Historical exception | Unchanged reviewer file on CP069 | 4/7, exit 1 (expected) | 4/7, exit 1 |
| Historical evidence | Unchanged reviewer file on CP068 | 7/7, exit 0 | 7/7, exit 0 |
| Historical characterisation | CP067 file on `e49572a` | 1/1, exit 0 | 1/1, exit 0 |
| Historical characterisation | Same file on CP068 and CP069 | fails at B1, which is corrected (expected) | same |
| Historical browser | CP067 `c02-bounded-browser.mjs` on `e49572a` | 7, exit 0 | 7, exit 0 |
| Codex browser (overlapping) | `c02-cp068-browser.mjs` | 5, exit 0 | 5, exit 0 |
| C01 browsers | N5 successor / O1 guidance | 6 / 6, exit 0 | 6 / 6, exit 0 |

**Browser note:** the first counted 22.22.0 run passed the translation check and five flows. The sixth flow (ja) received **HTTP 429** from the existing broad `/api/` limiter (`src/server.js:1088-1100`, 1200 requests per 15 minutes per address): all six flows shared one server and address. The script now starts a fresh server per flow, with no assertion changed. The rerun passed 7/7, exit 0. The 22.23.5 run used the corrected script and passed first time. This is a test-harness limit, not a C02 defect.

| Command (exact `93b52c4` checkout, `env -i`) | Node | Exit | Result |
|---|---|---|---|
| `npm test` | 22.22.0 | 0 | ALL CHECKS PASSED 73/73 |
| `npm test -- --manifest` | 22.22.0 | 0 | ALL CHECKS PASSED 74/74 |
| `npm run verify:modules` | 22.22.0 | 0 | 66 modules, 0 problems |
| `npm run check:site`, `smoke:test` | 22.22.0 | 0 | 23 pages up to date; smoke passed |
| `npm run verify:manifest` | 22.22.0 | 0 | 1077 files |
| `npm run security:secrets` | 22.22.0 | 0 | 1058 files, 13 kinds |
| `npm run memory:validate` | 22.22.0 | 0 | valid |
| `npm audit --omit=dev` | 22.22.0 | 0 | 0 vulnerabilities |
| `scripts/build-design-catalogue.mjs --check` | 22.22.0 | 0 | up to date |
| `scripts/release-audit.mjs --base 234f56d` | 22.22.0 | 0 | PRESERVATION AUDIT PASSED |
| `scripts/tenant-sweep.test.mjs` | 22.22.0 | 0 | 1/1 |
| `test:ui` / `test:finance-ui` / `test:onboarding-ui` | both | 0 | 37 / 12 / 24 |
| `test:reel-maker-ui` | 22.22.0 | 0 | passed |
| `prg05a-browser-independent`, `prg05a-reacceptance-browser`, `prg05b-browser-independent`, `prg05b-broader-browser` | 22.22.0 | 0 | 6 / 5 / 5 / 4 |
| Reliability repeats: `scripts/comms.test.mjs` ×3; the three onboarding suites ×3 | 22.22.0 | 0 each | 13/13 and 10/10 each |
| Port-collision probe (`docs/programme/evidence/c70/port-collision.mjs.txt`) | 22.22.0 | 0 | Health passed against another server; child exit 1, `EADDRINUSE` |


Run logs: `docs/programme/evidence/c70/{matrix,final,hist}-log.txt`.

### Claude-owned files (this checkpoint)

| File | Purpose |
|---|---|
| `qa/programme/c02-v5-independent.test.mjs` (6 tests) | B1, B2, E6, remedy authority and privacy, Finance and reporting, service paths |
| `qa/programme/c02-bounded-v5-successor.test.mjs` (7 tests) | Schema-version successor |
| `qa/programme/c02-c2c3-design-review.test.mjs` (2 tests) | C2 and C3 disposable DDL experiments |
| `qa/programme/c02-v5-browser.mjs` (7 checks) | Owner screens |
| This report | — |

## Next action

The central coordinator reviews this report. In particular:

- record the bounded schema-version exception;
- Codex corrects B3;
- the coordinator decides the C2, C3 and C5 scope, and authorises implementation against sections I and J if approved.

Production activation is not approved. No runtime change, main merge, production migration, deployment, live provider operation, payment, deletion, external communication or expenditure took place.
