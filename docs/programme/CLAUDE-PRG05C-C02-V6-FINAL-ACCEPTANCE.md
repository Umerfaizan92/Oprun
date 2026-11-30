# PRG-05C-C02 version 6 final independent reacceptance (Checkpoint 072) — Claude

Reviewer: Claude (independent; did not write the implementation). Implementer: Codex, which keeps exclusive runtime ownership. This review changes no runtime code. It runs no production migration, activates nothing, deploys nothing, dispatches nothing and performs no payment, deletion or external communication. All data is synthetic and local.

## Disposition

Version 6 corrects almost everything Checkpoint 070 required:

- B3 (key reuse after a refusal) is corrected on the Finance screen.
- C2 (durable commercial correction) is implemented as designed, with the exact DDL.
- C3 (fixed-discount reconciliation) is implemented. Totals equal the existing Finance calculation, caps hold and every write is atomic.
- C5 (abandoning an unapproved consolidated draft) is implemented.
- The version 6 migration preserves a genuine version 5 database.
- E8 to E12 are corrected.
- The previous-billing exclusion is safe and cannot be bypassed through any application route.

**One genuine operational blocker remains: B4 (section F).** An approved but unissued fixed-discount invoice becomes permanently stuck once a correction link advances its order's revision:

- issue is refused;
- abandonment is refused;
- the active link blocks any new draft.

The delivered goods can then never be billed through C02, and the application offers no recovery. More generally, nothing in the application can withdraw an approved but unissued consolidated invoice. That gap is reversible for setting changes (GST registration), but B4 is not. The bounded correction is in section F. It does not need a generic cancellation bypass.

**Recommendation.** C02 engineering closure is **not yet supported**. It becomes supportable once B4 is corrected and its reproduction (in `qa/programme/c02-v6-independent.test.mjs`) is reversed. Every other mandatory bounded requirement passes. This review does not declare closure and does not approve activation. C02 remains open pending central acceptance. The populated-schema startup fence remains active.

### Classification

| Requirement | Classification |
|---|---|
| B3 Finance command keys (cases A–I), no reload | **Accepted** |
| C2 durable commercial correction (exact DDL, authority, bounds, immutability, contention, replay, restore) | **Accepted** |
| C3 fixed-discount reconciliation (explicit minor-unit allocations, caps, totals equal Finance, atomicity, contention, approve and issue rechecks) | **Accepted** |
| Previous-billing allocation without immutable evidence | **Explicitly deferred** (central decision). The refusal is safe, understandable and not bypassable (section E). |
| Deposit allocation, invoice-level payment allocation, customer credit, historical tax adjustment | **Explicitly deferred** (central decision; not grounds for rejection) |
| C5 abandonment of an unapproved, unissued consolidated draft | **Accepted** |
| C5 approved-but-unissued lifecycle | **Rejected: B4** (permanent dead end after a correction link; bounded correction in section F) |
| Version 6 migration from a genuine version 5 database; v3 and v4 upgrade paths; fresh install | **Accepted** |
| Remedy integrity for authorised writers (current-case guards, deferred obligations) | **Accepted** |
| Remedy integrity against an external or coordinated writer | **Release dependency (D1)** |
| E7 decimal stock enrolment | **Accepted** |
| E8 product-order history label without photo controls | **Accepted** |
| E9 expired quotations cannot be issued; legacy approval-only acceptance preserved | **Accepted** |
| E10 booking selector and binding checks | **Accepted** |
| E11 remedy actor names | **Accepted** |
| E12 organisation-local quote dates | **Accepted** for the logic. The input is weak: see E13. |
| E13 every AU registration is `Australia/Perth`, with no setting to change it | **Minor finding** (release follow-up) |
| E14 v6 correction and discount controls are English-only; quantities in atoms and minor units | **Minor finding** |
| E15 Stock dialog keeps a key after a refusal within one open dialog | **Minor observation** (source; not reproduced) |
| E16 booked quotation refused with misleading "accepted before being formally issued" guidance | **Minor finding** |
| Financial and service-path preservation; F1 routes (six) | **Accepted** |
| Test harness (IPC readiness marker) | **Accepted**. A causal link to earlier failures remains unconfirmed. |
| Browser acceptance (en, hi, ur, ar, ja fallback; 1280, 768, 390) | **Accepted**, except B4 and E14 |
| Startup fence | **Accepted** (active) |
| D1, D2, P1, O4, E5 | **Release dependencies** (preserved) |

---

## A. Provenance

| Item | Value |
|---|---|
| Implementation branch | `codex/prg05c-c02-ordinary-business-workflows-20261129` |
| Remote head (verified with `git ls-remote`) | `284802c88f4b299ea725c7042673f551f40cb545` |
| Tested executable | `121979b1c90c277d9572202ae63ae6e2bc406844` |
| Previous v5 executable | `93b52c490c828955c865bf35af024ea31a06a466` |
| Previous independent review | `6de651cdb642c15f373650b8a6dd2d2d194eef95` |
| Accepted C01 | `581198f6641c0c710ee0a3c4cb49afa2825a664b` |
| This review branch | `claude/prg05c-c02-v6-final-acceptance-20261130`, from `284802c` |

Runtime identity: `git diff 121979b 284802c -- src saas scripts` is empty. `284802c` adds only the following:

- the CP071 verification receipt;
- project memory;
- `SHA256SUMS.txt`;
- two supplemental test changes: contention and backup cases in `c02-operational-invoice.test.mjs`, and a customer-history check in `c02-cp068-browser.mjs`.

The counted matrix ran on a clean checkout of `121979b` itself. The supplemental tests and my reviewer files ran in the review tree, whose runtime is byte-identical.

Pinned fixture trees:

| Purpose | Tree |
|---|---|
| Version 3 | `be97ef7` |
| Version 4 | `130e7ec` |
| Version 5 | `93b52c4` |
| Version 5 reviewer baseline | `6de651c` |
| Historical CP067 executable | `e49572a` |
| C01 and earlier fixtures | as listed in section P |

---

## B. B3 decision: Accepted

`saas/workspace-finance-platform.js` keeps one entry `{key, pending}` per request signature:

- Success, or a structured definitive 409 refusal (`ok:false` plus a code), deletes the entry.
- A network failure, a lost response, an ambiguous server error or an unverifiable body keeps the key for a deliberate retry. Such a body is reported as "could not be verified".
- A changed payload is a new signature, so it gets a new key.

The browser check (`c02-v6-browser-independent.mjs`, part 3) drives the real screen with `page.route` interception and counts server-side effects:

| Case | Condition | Result |
|---|---|---|
| A, H | In-flight command plus repeated clicks, including a re-enabled button | One request |
| B | Success | Next command gets a new key |
| C | Definitive refusal ("service not completed"), then the owner completes the job | One request with no automatic retry, then a new key that succeeds without reload |
| D | Network failure before the server | Same key on deliberate retry; delivered once |
| E | Lost response after commit | Same key; replayed, not repeated |
| F | 502 with a text body | Same key; delivered once |
| G | Committed, but answered with HTML | "Could not be verified"; same key; replayed once |
| I | Lost response, then a changed quantity in the stale panel | New key; 409 `C02_ORDER_CHANGED`; no duplicate delivery |

The CP070 reproduction scenarios also pass without reload, in every language and width (part 1):

- reserving again after a recount;
- recording service evidence after completion.

E15 (minor, from source only): the Stock dialog's `commandOptions` (`saas/workspace-stock.js:11`) keys per form element and payload, and never retires the key after a refusal. Within one open dialog, an identical resubmission after the owner fixes the cause would replay the stored refusal. Closing the dialog or changing any value avoids it. I did not reproduce this in a browser. It is outside the B3 Finance scope, and I record it for consistency.

---

## C. C2 decision: Accepted

`linkC02Correction` (`src/c02-commercial.js:180`) and the v6 tables `c02_order_corrections` and `c02_order_correction_lines` match the CP070 corrected design text (`C2_CORRECTED`), verified byte-for-byte by the pinned design test (`c02-c2c3-design-review.test.mjs` on `6de651c`, 2/2).

Verified through authenticated routes:

- **Refused:**
  - stale revision of either order;
  - another customer;
  - a replacement confirmed earlier than the original;
  - an original still open;
  - a kind, unit or item mismatch;
  - more than the cancelled quantity;
  - reuse of a replacement line;
  - lines from a third order;
  - empty mappings or reason (400);
  - a foreign tenant.
- **Rollback:** an injected failure after the order update gives 500 with full rollback.
- **Success:** exact row values, and no stock, fulfilment, invoice, payment, document, entry or dispatch rows. Replay returns the stored receipt. A second replacement, or a different one, is refused.
- **Immutability:** every UPDATE, DELETE and REPLACE on both tables is refused, including with `foreign_keys` and `recursive_triggers` off.
- **Later lifecycle:** the replacement delivers and finishes independently, and the original and the link are unchanged. A chained correction raced by two OS processes gives exactly 201 and 409.
- **Restore and fence:** a Litestream restore preserves everything, and the startup fence refuses the restored database.

---

## D. C3 fixed-discount decision: Accepted

The fixture has three frozen lines:

| Line | Discount | Delivered |
|---|---|---|
| 2 @ $10 | $4 | in full |
| 1.5 @ $2 | $2.50 | 0.3 |
| 1 @ $5 | none | — |

- **Totals equal Finance.** For the same delivered lines and allocation, the C02 invoice's `quantity`, `unit_cents`, `discount_cents`, `ex_cents`, `gst_cents` and `inc_cents` equal those the existing Finance calculation produces for a legacy quote with the same lines. That legacy quote was cancelled through its route afterwards.
- **No implicit discount.** A draft without allocations is refused with `fixed_discount`; there is no automatic proration.
- **Refused allocations (409 `fixed_discount`):**
  - a missing allocation;
  - a fully delivered line below its full discount;
  - an allocation above the frozen discount;
  - an allocation above the eligible delivered amount (61 > 60);
  - an allocation on an undiscounted line;
  - a duplicate;
  - an unknown line.
- **Refused requests (400):** zero, non-integer, or another allocation kind.
- **Other refusals:** an incorrect reviewed total (409) and a non-owner (403).
- **Atomicity:** an injected failure on the second allocation writes nothing, not even the receipt.
- **Contention:** two OS processes drafting concurrently give exactly one draft.
- **Abandonment** releases unissued capacity: a different allocation (50) then drafts at total − 11 cents. Abandoned reconciliations stay as history.
- **Approve and issue** recheck the evidence. A changed GST registration refuses approval; restoring it allows approval and issue. After issue, capacity is never released: abandonment, a further draft and a direct allocation insert are all refused.

Two notes:

- **Documentation correction (not a defect).** CP071 says "current tax settings… must match frozen evidence". In fact `prices_include_gst` follows the quotation's frozen inclusion basis, and only `gst_registered` and currency are compared with current settings. A changed `prices_include_gst` drafts correctly on the frozen basis. I accept this behaviour; the CP071 wording should be read accordingly.
- **Minor.** An incorrect reviewed total returns the same generic `fixed_discount` guidance as allocation errors. A specific "the reviewed total does not match the calculated total" message would help the owner.

---

## E. Previous-billing and payment boundary: explicitly deferred, refusal Accepted

The central decision excludes previous-billing allocation without immutable evidence from the initial scope. I verified that the exclusion is safe, understandable and cannot be bypassed.

**No writer exists:**
- No runtime JavaScript mentions `previous_billing`; the kind exists only in the v6 schema.
- The Finance screen has no previous-billing or prior-invoice control.
- The allocation table has no payment column, and there is no payment identity index.

**Requests cannot name prior billing.** `prior_invoice_id`, `prior_payment_id`, `kind: 'previous_billing'` and `allocated_atoms` are each refused with 400.

**No ordinary route can create billing that a C02 order would have to reconcile** (new supplemental file `qa/programme/c02-v6-previous-billing-refusal.test.mjs`):

| Path | Result |
|---|---|
| Manual invoice on a C02 billing job | 409, "This order requires consolidated billing." |
| Converting an unbooked accepted quotation to an invoice | 409, "Book the job from this quotation first…" |
| Converting a booked quotation (the only path that produces a legacy invoice) | Allowed, but a booked quotation cannot start a C02 order (409 `C02_QUOTE_REVIEW_REQUIRED`; the control booking without an invoice behaves the same) |
| Deposit conversion from an accepted issued quotation | 409 |

Each refusal writes nothing.

**The draft-time refusal** (`existing_deposit` or `prior_invoice`, `src/c02-finance-readiness.js:59`) covers pre-existing data. Its guidance (`src/finance/routes.js:33-34`) tells the owner to review the deposit or invoice with Finance before billing. It applies to the plain and fixed-discount paths alike.

**Correction moves no billed obligations.** The replacement bills only its own deliveries, and an unrelated same-customer invoice on another job neither blocks nor reduces an order.

E16 (minor): a booked quotation is refused with "If it was accepted before being formally issued, create and issue a new quotation…", which does not describe the real cause (it is booked). This is safe, but misleading guidance.

---

## F. C5 and the approved-but-unissued lifecycle

### Unapproved drafts: Accepted

`abandonC02Invoice` (`src/finance/service.js:290`; `POST /finance/documents/:id/cancel` with `action: 'abandon_draft'`) has the following behaviour:

- **Authority:** owner only.
- **Preconditions:** checks both revisions, the reciprocal link, the work order, job payments, `paid_cents` and child documents.
- **Effect:** records the reason, actor and time, and advances the document, link and order revisions. Lines and mappings stay immutable, and the link moves only from linked to cancelled with the correct invoice revision.
- **Afterwards:** a replacement draft is allowed and replay returns the receipt.
- **Contention:** an abandon-versus-approve race between two OS processes commits exactly one compatible outcome. In the counted runs the winner was approval on Node 22.22.0 and abandonment on Node 22.23.5, so both branches were exercised (`evidence/c72/b4-diagnostics.txt`).
- **Restore:** Litestream restore preserves the history and the fence.
- **Legacy cancellation** of a consolidated document stays refused. There is no generic bypass.

### Approved but unissued: B4 — Rejected (genuine operational blocker)

An approved, unissued consolidated invoice has no withdrawal path:

- `abandon_draft` returns 409 `C02_DRAFT_ABANDONMENT_REVIEW`;
- legacy cancel returns 409;
- edit returns 409.

When the cause of an issue refusal is a setting, it is reversible: a GST registration change blocks issue until restored, then issue succeeds (reproduced). A reconciled (fixed-discount) invoice, however, also records the order revision it was drafted against, and `transitionC02Invoice` refuses issue when that differs from the current order revision. `link_correction` advances the original order's revision, and nothing prevents linking while the order has an approved, unissued invoice.

**Reproduction** (authenticated routes; `c02-v6-independent.test.mjs`, C5 test, lines 525–541):
1. Create an order for 2 kg copper fittings @ $10 with a $2 discount. Deliver 1 kg and cancel the remainder.
2. `reconcile_invoice` with allocation 100 and reviewed total 990: 201. Approve: 200.
3. Confirm an independent replacement order for 1 kg. `link_correction` maps 1 kg cancelled to it: **201** (allowed).
4. Issue the approved invoice: **409 `C02_FINANCE_RECONCILIATION_REQUIRED`**.
5. Abandon it: **409 `C02_DRAFT_ABANDONMENT_REVIEW`** (it is approved).
6. Draft again: **409 `existing_consolidated_invoice`** (the stuck link is still active).

**Impact:** the delivered half can never be invoiced through C02. The owner has no in-application recovery, and the only way out would be direct database work. No data is corrupted and nothing is dispatched. It is triggered by an ordinary sequence: approve an invoice, then record that the cancelled remainder is being re-supplied before issuing. **Severity: blocker for engineering closure** (mandatory correction), narrow in trigger.

**Source:**
- `src/finance/service.js:338-342` (`transitionC02Invoice`, `expected_order_revision !== order_revision`);
- `src/finance/service.js:290-305` (`abandonC02Invoice`, approved drafts refused);
- `src/c02-commercial.js:180-207` (`linkC02Correction`, no linked-invoice check; advances both revisions);
- `src/c02-finance-readiness.js:54` (one active link per order).

From source, the same class (an approved, unissued invoice made permanently unissuable) also follows from any other irreversible change to evidence that `transitionC02Invoice` rechecks, such as a changed sales ruleset. I did not reproduce that trigger.

**Bounded correction requirement** (no generic cancellation bypass). Either part closes the reproduced path; both are recommended:
1. **Refuse `link_correction`** while the original order has an active linked invoice that is not issued (draft or approved), with guidance to issue or abandon it first. This mirrors the existing guard on cancelling remainder (`src/c02-stock.js:105`).
2. **Add a bounded, owner-only `withdraw_approval`** for consolidated invoices. It applies only when the invoice is approved, unissued, has no payments and no children, and both revisions match. It returns the invoice to an abandonable state (or abandons it directly), records the reason, actor and time, keeps lines and mappings immutable, and leaves issued documents untouched.

Acceptance:
- the reproduction's step 3 is refused, or steps 4–6 offer a recovery;
- issued invoices stay unwithdrawable;
- replay, contention and restore behave as for `abandon_draft`.

---

## G. Version 6 migration: Accepted

Starting point: a genuine version 5 database built through the pinned CP069 server (`93b52c4`). It contains:

- v4 remedy text authored through the pinned v4 command service;
- the v5 migration snapshot;
- confirmed product and hybrid orders;
- service fulfilment;
- an open reservation;
- an issued consolidated invoice;
- v5 remedy history.

`upgradeVersion5` then:

- preserves every row, the original `installed_at`, all receipt immutability triggers and the deferred fulfilment-to-receipt foreign key;
- seeds text obligations exactly equal to history rows;
- lets old receipts replay through `executeC02Command` without calling `apply`.

Failure handling:
- Failure injection at `v6-rebuild`, `v6-copied` and `v6-verified` rolls back exactly.
- Drift, a dropped receipt trigger and version 7 are refused.

Versions 3, 4 and fresh installs all reach version 6. Codex's `c02-v6-migration.test.mjs` passes in the focused set on both runtimes.

---

## H. Remedy integrity: Accepted for authorised writers; D1 preserved

Version 6 adds current-case guards: no replace, identity fields immutable, revision +1 only. It also adds a deferred obligation that each text-changing revision has its history row by commit.

- **Refused:**
  - a text change without history;
  - history written before the case update;
  - REPLACE;
  - identity edits;
  - revision skips;
  - edits to obligations.
- **Allowed:** legitimate reviews append history, and status-only changes create no obligation.

The writer pragmas are set on every application connection (static check). Two limits remain under D1, as expected for an external writer:

- A coordinated forged transaction (case update plus a matching history row with any actor) passes verification.
- With `foreign_keys` off, the obligation is not enforced. Verification and the startup gate then detect the divergence.

---

## I. E7–E12 (and E13–E16)

- **E7, accepted.** Browser part 4 ran in en, hi, ur and ar:
  - the client refuses `0.1234567`, `1.5` (quantum), `0,25` and `0`;
  - `0.25` stores 250000 atoms;
  - historic residue (5.3) is refused with 409.
- **E8, accepted.** Product history shows "Product order" with no "Open photos" control, and service history keeps it. This was checked in the browser and through the supplemental cp068 browser.
- **E9, accepted.** An expired quotation cannot be issued, with guidance about the validity date. Legacy approval-only acceptance still works.
- **E10, accepted.** The selector lists only this quotation's scheduled, unbound bookings. Bindings to another quotation, another tenant, a product anchor, an unknown ID or a stale revision are refused. Each quotation has one booking.
- **E11, accepted.** An actor name resolves from active same-tenant membership and falls back to the identifier after revocation.
- **E12, accepted (logic).** `quoteLocalDate` uses `organisations.timezone`, including DST, and falls back to UTC only for a missing or invalid zone.
- **E13, minor (new).** Every registration gets `Australia/Perth`: the column default is `db.js:541`, and the AU registration path never sets a timezone. No route lets the owner change it. A NSW business at 01:30 on 1 December is still on 30 November, so a quotation stays valid up to three hours after local expiry (one hour in winter for the eastern states). The documented UTC fallback is effectively unused. This is a release follow-up, not a C02 blocker.
- **E14, minor.** The v6 correction, fixed-discount and abandonment controls and messages are English-only in hi, ur and ar, and quantities and discounts are entered in atoms and minor units. The flows work in every language and width.
- **E16, minor.** See section E.

---

## J. Financial and service-path preservation: Accepted

- **Unchanged groups.** The Finance (PRG-03), foundation (PRG-04), queue and restore groups pass unchanged on the exact executable (section K).
- **No legacy effects.** Legacy Finance documents, conversions, approvals and issue behave as before, and C02 refusals write nothing.
- **Routes.** No route changed between v5 and v6: a static route extraction over `src` shows no difference between `93b52c4` and `121979b`. The v6 commands are actions on the existing six F1 routes. `c02-route-preservation.test.mjs` passes, and the mandatory route successor and pinned v5 successor pass.
- **Service paths.** Booking, completion, service evidence, remainder cancellation and customer history work in the browser in every language. The v5 reviewer browser passes unchanged on its pinned tree.
- **Nothing external.** No dispatch, no tax lodgement, no credit note, refund, payment or physical stock reversal, and no expense or tax entries were written by the C02 paths these tests drove (asserted in the C3 test).

---

## K. Historical exceptions and coverage reconciliation

**Matrix on the exact executable `121979b`** (six groups, TAP identity reconciliation in `evidence/c72/reconcile.json`):

| Group | Node 22.22.0 | Node 22.23.5 |
|---|---|---|
| adaptive (with `c02-v6-migration` first) | 88, 87 pass, 1 fail, exit 1 | same |
| backend | 59/59 | 59/59 |
| finance | 53/53 | 53/53 |
| foundation | 15/15 | 15/15 |
| queue | 22/22 | 22/22 |
| restore | 4/4 | 4/4 |
| **Total** | **241 executions, 240 pass, 1 fail** | **same** |

This reproduces CP071 exactly:
- **235 distinct TAP titles.** The six repeated titles are the onboarding interview and proposal tests, which both the adaptive and backend groups run.
- **The test identity multiset is identical on both runtimes.**
- **The single failure is the historical O1 broad route assertion.** `prg05c-c01-pack-identity-independent.test.mjs:306` expects no route change, and C02 adds the six F1 routes (first difference shown: `get '/api/saas/pipeline/commercial-orders/:id'`). It is the F1 exception, unchanged. The mandatory route successor (`c02-route-preservation.test.mjs`, "adds only the six authorised owner routes") passes. A static route extraction shows no route change from v5 to v6.

**Focused and supplemental sets** (kept separate from the matrix):

| Set | Result | Overlap |
|---|---|---|
| Focused set (customer links plus seven C02 files) | 30/30 on both runtimes | 22 identities are also in the matrix; 8 (`customer-links`) are not |
| Supplemental (`c02-operational-invoice` contention and backup, on `284802c`) | 2/2 on both runtimes | Same titles as two matrix tests, with extended bodies on `284802c` |
| Supplemental customer history (`c02-cp068-browser.mjs`, `284802c`) | 5 PASS lines, exit 0, both runtimes | — |

**Historical exceptions:**
- **F1** remains exactly the six documented routes.
- **F2's** append-only clarification (five executions, four pass, one historical version failure) is recorded in CP071 and unchanged.
- **F3** remains exactly the five version literals of the original CP067 independent file, which still passes 7/7 on its pinned `130e7ec`. F3 does not authorise any version 6 change.

**New version 6 successor exception** (separate from F3, owned by this review). On version 6:
- the unchanged v5 successor passes 4/7, failing only at version literals;
- the unchanged v5 independent file passes 0/6, because its shared setup asserts version 5;
- the design-review test is pinned to v5 by design.

Both historical files stay unchanged and pass on the pinned v5 tree `6de651c`. Their successors:
- `qa/programme/c02-bounded-v6-successor.test.mjs` changes exactly the five version literals from 5 to 6, plus a three-line header. The diff is in `evidence/c72/bounded-v6-successor.diff`. It passes 7/7 on both runtimes.
- `qa/programme/c02-v5-independent-v6-successor.test.mjs` changes eleven version literals from 5 to 6. In test 3 only, it adapts three blocks to intentional version 6 corrections:
  - the marker definition is skipped in the definition comparison;
  - the direct current-case UPDATE and REPLACE, which v5 accepted and only detected, are now expected to be refused;
  - the coordinated forged history is written in one transaction, as the deferred obligation requires, and still passes verification (D1).
  
  The diff is in `evidence/c72/v5ind-successor.diff`. It passes 6/6 on both runtimes. A literal-only probe passed 5/6, failing only in test 3 at these corrections. That confirms the adaptation is necessary and limited.

**Historical CP067 files:**
- The characterisation passes 1/1 on `e49572a`. On `130e7ec` it fails at its first B1 assertion, as in CP070: the defect is corrected.
- The bounded browser passes 7 on `e49572a`.

These files were copied byte-identically into the `e49572a` checkout for the run and removed afterwards.

---

## L. Test-harness integrity: Accepted

`scripts/test-server.mjs` starts each child with a random 64-hex readiness token. `server.js` sends `{type:'oprun-test-listening', readiness, port}` over IPC from its own listen callback, and only when `OPRUN_TEST_READINESS` is set.

- The parent accepts readiness only from its own child, with its token and port.
- A child that exits (for example, on an occupied port) is a failure, never "ready".
- No HTTP readiness endpoint exists.
- Production listen is unchanged apart from the conditional IPC message. Rate limits are unchanged.
- Codex's migration suite includes an occupied-port case.

This removes the demonstrated foreign-server readiness mechanism. **I did not reproduce the port race as the cause of the earlier voice and onboarding failures,** and make no causal claim. In this checkpoint, those suites passed in every counted run (section K).

---

## M. Browser acceptance

| Browser check | Tree | Node 22.22.0 | Node 22.23.5 |
|---|---|---|---|
| Claude v6 independent browser (`c02-v6-browser-independent.mjs`) | review tree | 15 passed | 15 passed |
| Codex v6 corrected browser | `121979b` | 7 passed | 7 passed |
| Codex cp068 browser with supplemental customer history | `284802c` | 5 passed | 5 passed |
| Claude v5 browser (pinned) | `6de651c` | 7 passed | 7 passed |
| CP067 bounded browser (historical) | `e49572a` | 7 passed | 7 passed |
| C01 N5 successor | `121979b` | 6 passed | 6 passed |
| C01 O1 guidance | `121979b` | 6 passed | 6 passed |
| `test:ui`, `test:finance-ui`, `test:onboarding-ui` | `121979b` | 37, 12, 24 | 37, 12, 24 |
| `test:reel-maker-ui` and PRG-05A/B browsers (6, 5, 5, 4) | `121979b` | passed | — |

My 15 browser checks:

| Part | Coverage |
|---|---|
| Part 0 | Translation keys for hi, ur and ar |
| Part 1 | The full owner workflow in en 1280, hi 768, ur 390, ar 390, ar 1280 and ja 1280 (English fallback), covering: issued-quote acceptance, hybrid confirmation, the booking selector, partial delivery, re-reservation after recount and service evidence after completion in the same session, remainder cancellation, draft abandonment with a reason, replacement draft, approval, issue, and remedy history with the actor name. The pages fit, `dir=rtl` holds and the console is clean. |
| Part 2 | en, ar and hi through the UI: correction (replacement order, line, quantity, reason), "Review fixed discounts" with explicit allocations and reason, approval and issue, customer history with "Product order" and no photo control |
| Part 3 | B3 cases A–I (section B) |
| Part 4 | E7 in en, hi, ur and ar |

The v6 controls are usable in every language, but their wording is English (E14). The B4 dead end has no recovery control.

---

## N. Startup readiness: Accepted (fence active)

On a restored version 6 database, `validateC02Startup` refuses with "completed writer cutover…". No production migration, activation or deployment was performed. A future readiness gate must include, besides the CP071 list:

- the B4 invariant: no approved, unissued consolidated invoice whose recorded order revision is stale;
- correction-cycle and ownership checks.

---

## O. Remaining release dependencies

| Dependency | Status |
|---|---|
| D1 | External or coordinated writer authentication (PRG-08) |
| D2 | Preserved |
| P1 | Retention and deletion |
| O4 | Preserved |
| E5 | Deferred |
| Previous-billing allocation, deposit allocation, invoice-level payment allocation, customer credit, historical tax adjustment | Explicitly deferred by central decision |
| E13 | Organisation timezone defaults and setting |
| Production migration, activation and deployment | Not authorised |

---

## P. Changed files, commands and exit codes

**Claude-owned files (this checkpoint):**

| File | Kind |
|---|---|
| `docs/programme/CLAUDE-PRG05C-C02-V6-FINAL-ACCEPTANCE.md` | This report |
| `qa/programme/c02-v6-independent.test.mjs` | 7 tests: C2, C3, previous billing, C5 with the B4 reproduction, v6 migration, D1, E8–E13 |
| `qa/programme/c02-v6-previous-billing-refusal.test.mjs` | 1 supplemental test (section E) |
| `qa/programme/c02-v6-browser-independent.mjs` | 15 browser checks |
| `qa/programme/c02-bounded-v6-successor.test.mjs` | v6 successor (five literals) |
| `qa/programme/c02-v5-independent-v6-successor.test.mjs` | v6 successor (section K) |
| `docs/programme/evidence/c72/*` | Launchers, logs, reconciliation, diffs |
| `.claude/project-memory/*`, `SHA256SUMS.txt` | Through `npm run memory:*` and `manifest:update` |

No runtime file (`src`, `saas`, `scripts`, `server.js`, `render.yaml`) was changed.

**Environment:**
- Node 22.22.0 and 22.23.5, npm 10.9.9, Playwright Chromium, Litestream v0.3.13 (SHA-256 pinned).
- `NODE_ENV` and `OPRUN_TEST_STRIPE_COMPAT` were unset, and `SUPERPRO_SKIP_DOTENV=1`.
- Builds used `env -i` with `HOME=/tmp/oprun-c72-home`.
- The launchers `final.sh` and `pb.sh` are immutable (mode 555) and ran strictly sequentially, with `qa/reports` restored after each step.
- Fixture trees:

| Variable | Commit |
|---|---|
| `OPRUN_C02_V3_TREE` | `be97ef7` |
| `OPRUN_C02_V4_TREE` | `130e7ec` |
| `OPRUN_C02_V5_TREE` | `93b52c4` |
| `OPRUN_C01_DEFECTIVE_TREE` | `0d22405` |
| `OPRUN_C01_ACCEPTED_TREE` | `aed7fcf` |
| `OPRUN_C01_INDEPENDENT_BASELINE_TREE` | `b16ddc3` |
| `OPRUN_C01_BASELINE_TREE` | `177eec4` |
| `OPRUN_NO_RENDERER_TREE` | `e49572a` |
| `OPRUN_PRG05B_FOUNDATION_TREE` | `6e14a53` |
| `OPRUN_PRG05A_ORIGINAL_TREE` | `2c206a3` |
| `OPRUN_MAIN_TREE` | `234f56d` |
| `PRG04_ORIGINAL_TREE` | `e8ee522` |

**Counted results** (`evidence/c72/final-log.txt`):

| Command | Node 22.22.0 | Node 22.23.5 |
|---|---|---|
| Matrix: adaptive, backend, finance, foundation, queue, restore | exit 1, 0, 0, 0, 0, 0 (241/240/1 O1) | same |
| Focused C02 set | exit 0, 30/30 | exit 0, 30/30 |
| Supplemental contention and backup | exit 0, 2/2 | exit 0, 2/2 |
| `c02-v6-independent.test.mjs` | exit 0, 7/7 | exit 0, 7/7 |
| `c02-v6-previous-billing-refusal.test.mjs` | exit 0, 1/1 | exit 0, 1/1 |
| `c02-bounded-v6-successor.test.mjs` | exit 0, 7/7 | exit 0, 7/7 |
| `c02-v5-independent-v6-successor.test.mjs` | exit 0, 6/6 | exit 0, 6/6 |
| Pinned `6de651c`: design 2/2, v5 independent 6/6, v5 successor 7/7, v5 browser 7 | exit 0 each | exit 0 each |
| Historical `130e7ec`: CP067 independent 7/7 | exit 0 | exit 0 |
| Historical `130e7ec`: CP067 characterisation | exit 1 (expected; B1 corrected) | exit 1 (same) |
| Historical `e49572a`: characterisation 1/1, bounded browser 7 | exit 0 | exit 0 |
| Browsers (section M) | exit 0 each | exit 0 each |
| `npm test` (env -i) | exit 0, ALL CHECKS PASSED 73/73 | — |
| `npm test -- --manifest` (env -i) | exit 0, ALL CHECKS PASSED 74/74 | — |
| `verify:modules` | exit 0, 66 modules, 0 problems | — |
| `check:site` | exit 0, 23 pages up to date | — |
| `smoke:test` | exit 0 | — |
| `verify:manifest` | exit 0, 1095 files | — |
| `security:secrets` | exit 0, 1076 files | — |
| `memory:validate` | exit 0 | — |
| `test:ui`, `test:finance-ui`, `test:onboarding-ui` | exit 0 (37, 12, 24) | exit 0 (37, 12, 24) |
| `test:reel-maker-ui` | exit 0 | — |
| Preservation audit `--base 234f56d` | exit 0, no unexpected removals | — |
| Tenant sweep | exit 0, 1/1 | — |
| Design catalogue `--check` | exit 0 | — |
| `npm audit --omit=dev` | exit 0, 0 vulnerabilities | — |
| PRG-05A/B browsers | exit 0 (6, 5, 5, 4) | — |

**Probes** (development; `evidence/c72/probe-log.txt`). On v6:

| File | Result |
|---|---|
| Unchanged v5 independent | 0/6 |
| Unchanged v5 successor | 4/7 |
| Unchanged design review | 0/2 (pinned to v5 by design) |
| Literal-only v5 independent | 5/6 |
| Literal-only v5 successor | 7/7 |

**Development notes:** my own fixture errors were corrected before the counted runs. The details are in the CP072 handover. They were:
- an UPSERT needing `WHERE true`;
- a 0.25 kg delivery below the 0.1 kg quantum;
- the `total_cents` column name;
- the `item_id` profile column;
- two literals reached only after an earlier failure.

No runtime defect was involved, and no counted run was repeated or discarded.

## Next action

Stop for central coordinator review. Codex owns the B4 correction (section F). After it lands, re-run the B4 reproduction, reversed, together with the focused set and the browser checks. This review does not approve activation, production migration or deployment.
