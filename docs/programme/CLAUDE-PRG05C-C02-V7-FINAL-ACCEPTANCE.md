# PRG-05C-C02 version 7 final bounded independent acceptance (Checkpoint 075) — Claude

**Reviewer:** Claude (independent; did not write the implementation).
**Implementer:** Codex, which keeps exclusive runtime ownership.

This review changes no application code. It performed:
- no production migration, activation or deployment;
- no live provider operation;
- no payment, deletion or external communication.

All data is synthetic and local.

## Disposition

**B4 is resolved.** Two independent changes now close it.

- **Prevention.** Correction linking is refused while either affected order has an unissued consolidated invoice, whether unapproved or approved. The check runs inside the command's immediate transaction, before any insert or revision change.
- **Recovery.** Stranded data is recovered through an audited, owner-only approval withdrawal under schema version 7. Withdrawal does not make stale evidence valid.

I rebuilt the historical dead end through the pinned defective version 6 server (`121979b`). I then migrated a quiesced copy to version 7 and recovered it through version 7 routes:

1. identify the stranded invoice;
2. withdraw approval;
3. abandon the draft;
4. redraft;
5. approve and issue locally.

Stale reapproval stays refused. Changed GST registration and changed rules did not have to be restored. A Litestream restore preserved every association and audit event, and replaying the restored withdrawal receipt had no effect.

**No regression** of previously accepted C02 behaviour was found. Every remaining mandatory bounded requirement passes. The new findings are minor or pre-existing.

**Recommendation.** C02 engineering closure is supported, subject to central acceptance and central approval of the proposed F5 successor exception (section K). This does not authorise production activation. The populated-schema startup fence remains active.

### Classification

| Requirement | Classification |
|---|---|
| 1. Provenance and preservation (head, ancestry, inventory, byte-identical reviewer files and v6 DDL, CP072 evidence unchanged) | **Accepted** |
| 2. B4 preventive guard (unapproved and approved, in-transaction, no effects, legitimate link after issue, OS-process contention with draft, approval and issue) | **Accepted** |
| 3. Version 7 schema and trigger contract | **Accepted** for authorised writers; external writers remain **Release dependency (D1)** |
| 4. Version 7 migration (genuine populated v6, exact schema only, staged rollback, preservation, v3–v6 and fresh paths, v6 refuses v7, fence) | **Accepted** |
| 5. Withdrawal authority and canonical fingerprint | **Accepted** |
| 6. Approval evidence integrity | **Accepted** (verified event integrity; not full-chain authenticity or writer authority, which is D1) |
| 7. Historical B4 recovery | **Accepted** |
| 8. Financial and revision invariants | **Accepted** |
| 9. ABA, replay and concurrency | **Accepted** |
| 10. Restore acceptance | **Accepted** |
| 11. Owner interface (en, hi, ur, ar, ja fallback; 1280, 768 and 390 px) | **Accepted** |
| 12. E13 owner-confirmed time zone | **Accepted**, with minor E17 and E18 |
| 12. E13 initial-registration Perth default | **Explicitly deferred** (onboarding follow-up; not a C02 blocker) |
| 12. E14 localised controls and exact conversion | **Accepted** |
| 12. E15 Stock dialog retry | **Accepted** for enrolled C02 stock; legacy unenrolled stock is a **pre-existing limitation** (E19) |
| 12. E16 quotation and reviewed-total guidance | **Accepted** |
| 13. F1, F2, F3 and F4 | **Accepted** (preserved exactly; F4 not extended) |
| 13. v7 successors of the three removed v6 files | **Created; central approval requested (proposed F5)** |
| 14. Verification reliability | **Accepted**: CP074's results are preserved and my counted runs are below |
| 15. Final bounded regression | **Accepted** (section L) |
| D1, D2, P1, O4 | **Release dependencies** |
| E5 deferral | **Explicitly deferred** |
| Previous billing, deposit allocation, invoice-level payment allocation, customer credit, historical tax adjustment | **Explicitly deferred** |

---

## A. Exact provenance

| Item | Value |
|---|---|
| Implementation branch | `codex/prg05c-c02-ordinary-business-workflows-20261129` |
| Remote head (`git ls-remote`) | `177243c776d65a29cb77297c1ff59f2f8784d03e` |
| Version 7 tested executable | `e525cb8e4f9f59994247ba6eaf5220aae179f274` |
| CP073 executable | `cba81a022c0696e6ba8689db7cf53ff57885a921` |
| CP073 publication | `04ea003c97011a44a8168cdf0bf9e9c6bdc5aaf2` |
| Historical defective v6 | `121979b1c90c277d9572202ae63ae6e2bc406844` |
| Previous review (CP072) | `e749efb9e99ca9b710fa3b901bea17971080578f` |
| Accepted C01 | `581198f6641c0c710ee0a3c4cb49afa2825a664b` |
| This review branch | `claude/prg05c-c02-v7-final-acceptance-20261130`, from `177243c` |

**Ancestry.** `e749efb`, `121979b`, `284802c`, `cba81a0`, `04ea003` and `e525cb8` are all ancestors of `177243c`. The branch fast-forwarded from my CP072 review commit.

| Commit | Change |
|---|---|
| `ac689bd` | prevention |
| `cba81a0` | legacy reissue guidance |
| `04ea003` | CP073 publication |
| `3da5619` | v7 withdrawal |
| `415e705` | revoked-access and concurrent-draft tests |
| `e525cb8` | contradictory billing evidence |
| `177243c` | CP074 receipt |

**Executable versus publication.** `git diff e525cb8 177243c` changes only the following:
- `.claude/project-memory/CHECKPOINTS.md`
- `.claude/project-memory/PROGRESS.md`
- `SHA256SUMS.txt`
- `docs/programme/PRG05C-C02-CHECKPOINT-074-VERIFICATION.md`

`src`, `saas`, `scripts` and `server.js` are identical. The same holds for `cba81a0` versus `04ea003`, whose difference is memory, manifest and the CP073 receipt.

**Changed files from CP072 (`e749efb`) to `e525cb8`**, by kind:

| Kind | Files |
|---|---|
| Application (CP073) | `src/c02-commercial.js` (correction guard; quotation guidance reasons); `src/c02-owner-routes.js` (guidance text; schema version constant); `src/finance/routes.js` (timezone confirmation, `reviewed_total_mismatch` guidance, `withdraw_approval` action); `src/finance/service.js` (reason code; `withdrawC02InvoiceApproval`); `src/quote-acceptance.js` (`organisationTimezone`); `saas/workspace-finance-platform.js`; `saas/workspace-stock.js`; `saas/locale-core.js`; `saas/locale/{ar,hi,ur}.js` |
| Application (CP074) | `src/c02-invoice-withdrawal-v7.sql` (new); `src/c02-schema.js` (`upgradeVersion6`, `C02_SCHEMA_VERSION = 7`); further edits to the CP073 files above |
| Tests | `qa/programme/c02-cp073.test.mjs`, `c02-cp073-localisation-browser.mjs`, `c02-cp073-stock-browser.mjs`, `c02-cp074.test.mjs` (new); `scripts/c02-foundation.test.mjs` (expects marker 7) |
| Documentation | `PRG05C-C02-CHECKPOINT-073.md`, `-073-VERIFICATION.md`, `-074.md`, `-074-VERIFICATION.md` (new); `PRG05C-C02-CHECKPOINT-071.md` (append-only CP073 clarification) |
| Generated or memory | `SHA256SUMS.txt`; `.claude/project-memory/*` |

**Preservation.** All 97 programme reviewer and evidence files present at `e749efb` are byte-identical at `177243c`. This covers `qa/programme/{c02,prg,combined,queue}*`, `docs/programme/CLAUDE-*` and `docs/programme/evidence/*`, including all CP072 evidence. The only new `src/*.sql` file is the v7 amendment. `src/c02-commercial-v6.sql` and `src/c02-remedy-v5.sql` match `e749efb` byte-for-byte (asserted in the schema test).

---

## B. B4 prevention acceptance — Accepted

**Implementation.** `linkC02Correction` (`src/c02-commercial.js:204-210`) refuses with `C02_CORRECTION_UNISSUED_INVOICE` in one case: a tenant-qualified linked invoice on either order (`l.order_id IN (?,?)`) is missing, unissued, or in `draft` or `approved`. The check comes before any insert or revision change, inside `executeC02Command`'s `execute.immediate()`. Both conditions are asserted from source in the test.

**Results** (`c02-v7-independent.test.mjs`, test 1, authenticated routes):

- **Refusals.** With an unapproved draft and with an approved, unissued invoice, the correction returns 409 with actionable guidance. Snapshots of the following are byte-identical before and after:
  - orders, lines, reservations and fulfilments;
  - corrections, invoice links, invoice lines, reconciliations and allocations;
  - stock moves, documents, Finance lines, payments, work orders and Finance entries.

  No audit event is written. A deterministic 409 receipt is stored, and replay returns it. Another reason or key is refused the same way.
- **After issue.** The same correction links (201). The issued invoice, its link, invoice lines, Finance lines, reconciliation and allocations are unchanged.
- **Independent OS processes.** Separate SQLite writers start together, four rounds each, with alternating head starts:

  | Race | Outcome |
  |---|---|
  | Correction vs draft | Exactly one commits. Both orders were observed (draft, correction, draft, correction). A committed correction leaves no linked invoice; a committed draft leaves no correction. |
  | Correction vs approval | The correction is always refused. |
  | Correction vs issue | Issue always succeeds. Both orders were observed: issued-then-linked, and link-refused-then-issued. |

  No approved, unissued invoice with a stale reconciliation revision exists afterwards.

The guard's check on the replacement order cannot be reached through routes. A replacement must have no fulfilments, so it cannot carry an invoice. It is defensive.

---

## C. Version 7 schema and migration acceptance — Accepted

### DDL

`src/c02-invoice-withdrawal-v7.sql` defines exactly two objects: the marker (`CHECK(version=7)`) and `c02_invoice_link_update`. I installed the pinned v6 installer and the v7 installer on the same application database and compared every C02 object. The two schemas have the same object names, and only those two definitions differ. The installed trigger SQL equals the file.

The historical v6 validator refuses v7 as drift.

### Comparison with the CP073 proposal

The CP073 document proposed this amendment. CP074 records its approval; I have no separate central text to compare against.

The implementation keeps the proposed structure: identities, linked time, adjacent `+1` revision, actual document revision, the cancelled branch, and a linked-to-linked branch tied to withdrawal evidence. It is **stricter** than the proposal:

- **Issuance evidence:** `number`, `due_at`, `compliance_json`, `seller_json`, `buyer_json` and `ruleset_id` must all be null.
- **Approval event:** the withdrawal must reference the genuine `finance.invoice_approved` event (`p`) by identifier. That event must match:
  - the actor, timestamp and hash;
  - `revision = OLD.invoice_revision`;
  - module `finance`, entity type `invoice` and the same tenant and entity.
- **Withdrawal event:** it must be a `finance` / owner event with a 36-character command key and a reason of 3–300 characters. Its withdrawal actor must equal its writer, and its withdrawal time must equal the document's `updated_at`. Its approval revision, invoice, order, current order revision and billing job and customer association must match.

The proposal's "`event_hash IS NOT NULL`" became `length(...)=64` on both events.

On the marker: CP073 offered to keep `6`. The implementation uses a distinct marker `7`, which matches the "version 7" in the central instructions.

### Trigger behaviour (disposable copy of a real approved invoice; synthetic external writer)

All of the following are refused with `C02 invoice link cannot be changed`, both with writer pragmas on and with `foreign_keys` and `recursive_triggers` off:

- **Unauthorised changes:** a linked-to-linked update with no evidence.
- **Document state:** document still approved; approval pointer left set; issuance number, compliance snapshot or ruleset present; issued time set; document revision not matching the link.
- **Revisions:** a gap; a rollback.
- **Identity substitution:** order, invoice, tenant or linked time changed.
- **Approval evidence:** an arbitrary 64-character approval hash; another invoice's genuine approval event; a contradictory approval actor, timestamp or revision.
- **Withdrawal evidence:**
  - for another order or another invoice;
  - a stale order revision;
  - a contradictory previous or new revision;
  - a withdrawal time not matching the document update;
  - a writer different from the withdrawal actor;
  - a non-owner role;
  - a malformed command key;
  - a two-character reason;
  - a three-character withdrawal hash.
- **Cancelled links:** resurrection to `linked`, a rewrite and a delete are refused.

**Arbitrary non-null hashes do not satisfy the contract.** The approval hash must equal the genuine event's hash.

**D1 remains.** An unrestricted writer that copies the exact contract is accepted (positive control). The withdrawal event's own `event_hash` is checked only for length; a forged `aaaa…` value was accepted. `verifyAuditChain` then reports that row as `row content does not match its hash`. SQL constraints therefore do not authenticate external writers.

### Migration

**Source data.** I built the database through the **pinned v6 server `121979b`**, not by seeding:

- **Orders and stock:** an issued plain invoice; an open reservation.
- **Two historical dead ends**, each built as follows:
  1. reconciled draft;
  2. abandonment (a cancelled link plus its allocation history);
  3. redraft;
  4. approval;
  5. a correction that v6 allows.

  Issue, abandonment and redraft then return 409 with the historical codes.
- **Other history:** a remedy case with review history and receipts.

This gives 6 orders, 3 or more fulfilments, 2 corrections, 5 invoice links, 4 or more allocations, 20 or more receipts and 2 or more remedy revisions. I copied the database with the SQLite backup API while it was quiesced.

| Check | Result |
|---|---|
| Injected failure at `v7-before-replacement`, `v7-replaced` and `v7-before-verification` | Every object and every row of every table is identical afterwards. |
| Extra index; drifted v6 link trigger; missing receipt trigger; future marker 8; a foreign-key violation | Each refused without change. |
| Successful migration | Returns 7, and 7 again after reopening. `installed_at` preserved. **Every row of every table** identical (except the marker). `foreign_key_check` empty. `integrity_check` `ok`. Idempotent. |
| Pinned v6 validator on the result | Refuses v7. |
| Populated startup | `validateC02Startup` refuses it, and a real server process on the file exits with `completed writer cutover`. |
| Earlier and fresh installs | v3 (`be97ef7`), v4 (`130e7ec`), v5 (`93b52c4`) and v6 (`121979b`) installers all reach 7, as does a fresh install. |

---

## D. Withdrawal authority and evidence integrity — Accepted

### Endpoint

The tagged `withdraw_approval` action uses the existing `POST /finance/documents/:id/cancel` endpoint (`src/finance/routes.js:138-148`). The request is checked in this order:

1. Owner role, or 403.
2. Strict schema.
3. Schema marker 7, or 404.
4. `withdrawC02InvoiceApproval` (`src/finance/service.js:320`) inside `executeC02Command`. That command checks the active membership, and then the route authority, before looking up any prior receipt. Route authority covers session, user, membership role, session age, plan lock and Finance read and edit.

### Authority (authenticated routes; each case asserts no change and no withdrawal evidence)

| Case | Result |
|---|---|
| Admin | 403 |
| Foreign tenant owner | 404 |
| Unknown invoice; ordinary Finance invoice; quotation | 404 |
| Stale document revision; stale or future order revision | 409 `C02_APPROVAL_WITHDRAWAL_REVIEW` |
| Blank, short or long reason; extra field; zero revision; missing key | 400 |
| Suspended membership; expired session; revoked entitlement | Refused (4xx) |
| Contradictory document customer or billing job (fixtures, restored afterwards) | 409 |

### Replay

Replay revalidates authority:
- suspension, an expired session or a revoked entitlement blocks replay of a committed withdrawal key;
- another member and a foreign tenant cannot replay;
- after restoration, replay returns the stored body with no second event.

### Fingerprint

The payload `{phase:'withdraw_approval', invoiceId, expectedRevision, expectedOrderRevision, reason}` is canonicalised (sorted keys). It cannot collide with draft (`{orderId, expectedRevision}`) or with approve and issue (`{invoiceId, expectedRevision, phase}`).

| Key reuse | Result |
|---|---|
| Approval key or plain-draft key used for withdrawal | `COMMAND_KEY_CONFLICT` |
| Withdrawal key used for another reason, approval or issue | `COMMAND_KEY_CONFLICT` |
| Draft key used for `reconcile_invoice` and `abandon_draft` | Separate command kinds with their own receipt namespaces (the existing per-kind contract). Reusing that key starts a new command rather than replaying another kind's receipt. This was observed and is not a defect. |

### Evidence integrity (each case on its own approved invoice; 409 `C02_APPROVAL_EVIDENCE_REVIEW`, no effect, no fabricated evidence, invoice left approved for review)

Refused cases:
- missing approval event;
- duplicated event;
- event re-pointed to another invoice;
- modified metadata;
- contradictory approver;
- predecessor hash absent;
- legacy-formula hash;
- a duplicate with invalid JSON metadata.

**Cases that pass:**
- An approval event for the same identifier in a foreign tenant does not interfere.
- The application's own approval events recompute with the current formula.
- The predecessor check follows the existing `verifyAuditChain` contract: the predecessor must exist by content in the same tenant.

**Withdrawal record.** The metadata equals exactly:

```
invoice_id, order_id, order_revision, command_key, reason,
approval_actor, approval_revision, approval_event_id, approval_event_hash, approval_timestamp,
previous_document_revision, document_revision, withdrawal_actor, withdrawal_timestamp
```

- `withdrawal_timestamp` equals the document's `updated_at`, which falls within the request window.
- The event row carries tenant, owner role, module and entity.
- Its hash verifies.
- The `c02.draft_invoice` command audit references it.

**Two full cycles** (approve 1 → withdraw → approve 2 → withdraw):
- they keep two distinct approval events and two withdrawal events;
- the withdrawal events carry different `approval_event_id` values and revisions 1→2 and 2→3;
- the document and link finish at revision 3 with live pointers cleared;
- both withdrawal events verify in the chain.

**Scope of this check:** this verifies the integrity of one event and the existence of its predecessor. It is not full audit-chain authenticity and not writer authority (D1).

---

## E. Historical B4 recovery — Accepted

After migration, a version 7 server process started on an empty database, which is the only state the fence admits. The migrated, quiesced copy was then written into it with the SQLite backup API while the server was idle. The owner session came from the historical server.

| Step | Result |
|---|---|
| A. Identify | The document shows `stored_status: approved` and `withdraw_order_revision` equal to the current order revision. The reconciliation records the older revision. Issue is still refused, and withdrawal with the stale historical order revision is refused. |
| B. Withdraw | Current revisions return 200 with `{status:'draft', revision:2}`. The order revision, Finance lines, invoice lines, allocations, fulfilment, stock and the historical approval event are unchanged. |
| Stale reapproval | Refused: `C02_FINANCE_RECONCILIATION_REQUIRED`. |
| Capacity | Withdrawal alone releases none: a new draft returns `existing_consolidated_invoice`. |
| C. Abandon | 200. |
| D. Redraft | At the current order revision: 201. |
| E. Approve and issue | 200 and 200. |

The historical reconciliation row is unchanged throughout.

**Second dead end:** after changing GST registration to unregistered, and changing the applicable ruleset (country `NZ`, fixture), withdrawal and abandonment succeed. Neither setting was restored.

---

## F. Financial and revision invariants — Accepted

**Withdrawal changes only the document lifecycle:**

- The document becomes `draft` at revision +1, with `approved_revision`, `approved_by`, `issued_at` and `number` null.
- Only the link's `invoice_revision` changes (+1).
- Unchanged:
  - the order revision;
  - Finance lines and invoice mappings;
  - all allocations and reconciliations;
  - fulfilments, reservations and stock moves;
  - the approval event.

**Capacity:**
- withdrawal releases none;
- abandonment then releases exactly that invoice's capacity, and the full allocation drafts again;
- another order's issued allocations are byte-identical throughout.

**Refused documents** (409): issued (withdrawal and abandonment), cancelled, and draft.

**Contradictory evidence** (each a fixture, then undone; 409 `C02_APPROVAL_WITHDRAWAL_REVIEW`, no change). The issue-audit row is last because the audit log is append-only.
- issuance number, compliance snapshot, seller snapshot or ruleset present;
- issued time set;
- work-order issued time set;
- part-paid or fully paid balance;
- late fee;
- a pending payment row;
- a child document;
- another invoice on the billing job;
- an `finance.invoice_issued` audit row.

No refund, payment, Finance entry, bank line, credit note or deposit was written. Stock is checked around each withdrawal. The previous-billing and payment exclusions are unchanged.

---

## G. ABA, concurrency and replay — Accepted

**ABA:**
1. Approve, and capture an issue request at revision 1.
2. Withdraw, then reapprove at revision 2. The captured request returns 409.
3. Run a second cycle to revision 3. The captured revision 1 and revision 2 requests both stay stale.
4. Replaying the captured key returns the stored refusal.

Only the current approval issues.

**Lost response.** A committed withdrawal whose client process discarded the response replays with 200. There is no second event, revision or audit row.

**Injected failures.** A separate connection runs the same service with connection-local triggers that raise:
- after the withdrawal audit insert;
- after the document update;
- after the link update;
- at the command receipt.

Each failure rolls back the documents, links, audit rows and receipt completely. The same key then succeeds once.

**Independent OS processes** (two rounds each, alternating head starts; both orderings were observed for every pair):

| Race | Outcome |
|---|---|
| Withdraw vs issue | Exactly one commits (withdrawn / issued). |
| Withdraw vs duplicate withdraw | 200 and 409; one event; revision 2. |
| Withdraw vs abandon (abandon at revision 2) | Withdraw always commits; abandon either follows it (cancelled at revision 3) or is refused first. |
| Withdraw vs reapprove (approve at revision 2) | Withdraw always commits; approval either follows it or is refused first. |
| Abandonment vs replacement draft | Abandonment always commits; the draft commits only after it. At most one linked invoice. |
| Correction vs draft | Section B. |

---

## H. Restore acceptance — Accepted

I used the pinned Litestream v0.3.13 (SHA-256 verified) with an isolated synthetic file replica, on the recovered database.

**Byte-identical to the source:**
- `c02_invoice_links`, `c02_reconciliations`, `c02_reconciliation_allocations` and `c02_invoice_lines`;
- `c02_commands` receipts and `c02_order_corrections`.

**Audit evidence in order:**
1. the original approval;
2. the withdrawal;
3. the replacement approval;
4. the replacement issue.

The restored withdrawn invoice's link is `cancelled`, the replacement is `issued`, and `verifyAuditChain` is ok.

Replaying the restored withdrawal receipt through the service returns the identical body. It adds no audit row and leaves every frozen table unchanged.

The restored database fails `validateC02Startup`, and a real server process refuses to start on it. No production backup or storage was accessed.

---

## I. Owner interface acceptance — Accepted

My browser checks are in `c02-v7-browser-independent.mjs`; section L gives the counts.

**Part 0.** All 37 `c02.operations` keys used by the Finance screen have distinct text in hi, ur and ar.

**Part 1** ran in en 1280, hi 768, ur 390, ar 390, ar 1280 and ja 1280 (English fallback). It covers:

- **Fixed-discount draft:** entered in local digits (Arabic-Indic, Persian, Devanagari). A comma decimal and grouping (`1,039.60`) are refused in the browser with localised guidance and no request. Amounts show as `20.00 AUD`, and no "atoms", "minor units" or "millionths" text appears.
- **Approval.**
- **Correction refused while unissued,** with the localised B4 guidance.
- **Issue blocked** after a reversible GST change.
- **Withdrawal:**
  - the localised "Withdraw approval" control and description;
  - a required textarea reason (a blank reason sends no request);
  - confirmation with the localised success message;
  - the same-session return to draft, with abandonment immediately available.
- **Evidence:** the approval and withdrawal events are kept in the database.
- **Correction:** grouping (`1,000`) refused, and a local-digit `2` stored as 2 000 000 atoms.
- **Redraft, approval and local issue.**
- **Layout:** no reload (no document `load` event after the first), no sideways scroll, correct `dir` (RTL for ur and ar), and no page errors.

**Part 2** (B3 key behaviour for withdrawal, en):

| Case | Result |
|---|---|
| Network failure before the server | Same key on retry; one withdrawal. |
| Lost response after commit | Same key; replayed; one withdrawal. |
| Committed but answered with HTML | Same key; one withdrawal. |
| Definitive refusal (contradictory evidence), then the owner's fix | New key; succeeds. |

The CP072 browser reviewer's version-independent parts ran unchanged on the v7 tree: translations, B3 cases A–I and E7 decimal enrolment (section L).

---

## J. E13–E16 disposition

**E13 — Accepted.** An active owner confirms an IANA zone through the existing settings route.

- **Recording and state:**
  - the confirmation is audited and idempotent (re-confirming writes nothing);
  - aliases resolve (`Australia/NSW` becomes `Australia/Sydney`);
  - the admin role is refused (403) and the settings show `can_confirm_timezone:false` for admins.
- **Refused input:** `Mars/Phobos`, `UTC+10`, `+10:00`, `GMT+10`, `Australia`, an empty value, injection text, over-length text and extra fields are all refused.
- **No silent change:** reading settings changes nothing, and another organisation stays `Australia/Perth` and unconfirmed. Configured and owner-confirmed states stay distinct: after a configured zone changes (fixture), the zone is no longer reported as confirmed.
- **Validity:**
  - follows local dates across the Sydney April DST change and the New York March change;
  - through the hub at `Pacific/Kiritimati`, a quotation is valid through its local day and refused after it.
- **Deferred:** the initial-registration Perth default is an onboarding follow-up, not a C02 blocker.

Minor findings on E13:
- **E17.** `Etc/GMT-10`, a fixed offset without daylight saving, is accepted, although the code comment says numeric offsets are not business time zones. Consider refusing `Etc/GMT±N`.
- **E18.** The time-zone confirmation controls are English-only.

**E14 — Accepted.** Section I covers the localised controls. The shipped `exactScaled`, `decimal` and `displayLedger` functions were extracted from the browser bundle and tested.

| Input | Result |
|---|---|
| Latin, Arabic-Indic, Persian and Devanagari digits with `.` or `٫` | Converted exactly |
| Grouping (`,` and `٬`), spaces inside numbers, signs, exponents, bare or trailing points | Refused |
| Quantity with a 7th decimal place | Refused |
| Value beyond safe integers | Refused |
| AUD | Two places (`1.005` refused) |
| JPY | Whole units only |
| KWD | Third place only when it is zero (hundredths ledger) |
| Display | `9.90 AUD`, `12 JPY`, `1.230 KWD` |

**E15 — Accepted for C02 stock; pre-existing limitation recorded.**

- **Pinned v6 `121979b`:** the identical same-dialog retry after a definitive refusal, following replenishment, reused the same key. It replayed 409 and recorded no movement (historical defect reproduced).
- **Version 7:**
  - the corrected retry gets a new key and records one movement;
  - a lost response on enrolled stock replays with the same key, with no duplicate (`[-2,-1]`).
- **E19 (pre-existing).** For legacy unenrolled stock the browser keeps the key, but the legacy route ignores `Idempotency-Key`. A lost-response retry therefore records the movement twice (`[-1,-1]`). This predates CP073; Codex documented that legacy stock gains no durable receipt semantics. It is a release follow-up, not a C02 blocker.

**E16 — Accepted.** Each quotation state gets distinct safe guidance through the C02 draft route:

| State | Guidance |
|---|---|
| Booked | `already_booked` |
| Expired (unaccepted) | `expired` |
| Withdrawn | `withdrawn` |
| Superseded revision | `superseded` |
| Accepted without issue | `accepted_without_issue` (original reissue instruction) |
| Foreign or unknown quotation | 404 `C02_TARGET_UNAVAILABLE`, no reason, no foreign data |

An already accepted quotation drafts (201) after its offer date passes. A reviewed-total mismatch returns `reviewed_total_mismatch` with its own guidance, while allocation errors keep `fixed_discount`.

---

## K. Historical exceptions and coverage reconciliation

**F1–F4 are preserved exactly.**

| Exception | Status |
|---|---|
| F1 | Still exactly the six authorised C02 routes. A static route extraction over `src` shows no route change from v6 (`121979b`) to v7 (`e525cb8`). The single matrix failure is the historical O1 broad route assertion (`prg05c-c01-pack-identity-independent.test.mjs:306`) on both runtimes. The mandatory route successor passes in the focused group. |
| F2 | Unchanged. |
| F3 | Unchanged: the CP067 file passes on its pinned tree, as recorded in CP072. |
| F4 | Remains limited to the two CP072 successors and their published diffs. Both still pass on pinned v6 (`hist-cp072-v6-121979b`: 21/21 on both runtimes) and are **not** extended to v7. |

### The three files removed from the active v7 selection

| File | Pinned v6 `cba81a0` (current bytes) | Unchanged on v7 | Literal-only v7 probe |
|---|---|---|---|
| `c02-v6-migration.test.mjs` | 3/3 | 2/3 | 3/3 |
| `c02-v4-acceptance.test.mjs` | 5/5 | 3/5 | 5/5 |
| `c02-operational-invoice.test.mjs` | 6/6 | 3/6 | 6/6 |

- The pinned results are counted (`hist-removed-v6-cba81a0`, 14/14 on both runtimes).
- The unchanged-on-v7 and probe results are from development (`evidence/c75/probe-log.txt`).
- `121979b`'s own older copies also pass on `121979b`.

Every v7 failure of the unchanged files is a `6` literal asserted by `installC02Schema`, `verifyC02Schema` or the marker row. None of their 14 tests' other operational assertions is covered elsewhere in the active v7 selection. Examples are v4 acceptance behaviour, v5→v6 migration staging, and operational-invoice contention and backup.

I therefore created **separately owned v7 successors**. Each changes only those literals to `7` and adds a three-line header; every other line is byte-identical.

| Successor | Changes | Diff |
|---|---|---|
| `qa/programme/c02-v6-migration-v7-successor.test.mjs` | 4 lines: lines 40–42 and line 44, `version:7` | `evidence/c75/c02-v6-migration-v7-successor.diff` |
| `qa/programme/c02-v4-acceptance-v7-successor.test.mjs` | 3 lines: 117, 120, 132 | `evidence/c75/c02-v4-acceptance-v7-successor.diff` |
| `qa/programme/c02-operational-invoice-v7-successor.test.mjs` | 3 lines: 166, 353, 412 | `evidence/c75/c02-operational-invoice-v7-successor.diff` |

They pass 14/14 on both runtimes.

One assertion changes meaning. The migration file's marker check, `after.c02_schema` equal to `before` with `version:7`, now asserts that the v5→v7 path keeps `installed_at`. That is the same preservation property, applied one version later.

**Central approval is requested** for this as a new historical exception (proposed **F5**), limited to exactly these three files and diffs. The historical files remain byte-identical.

### Coverage reconciliation by exact test identity

Identity is (file, title). I counted from TAP (`evidence/c75/reconcile.json`), separately per runtime.

| Set | Executions | Pass | Fail | Unique identities | Overlap |
|---|---|---|---|---|---|
| CP074 matrix (adaptive 74, backend 59, finance 53, foundation 15, queue 22, restore 4) | 227 | 226 | 1 (F1/O1) | 221 (six onboarding titles run in both adaptive and backend) | — |
| Codex focused (`c02-cp074` 5, `cp068-operational`, `c02-foundation`, durability, route preservation) plus `c02-cp073` 2 | 15 | 15 | 0 | 15 | 8 already in the matrix; 7 new |
| Claude v7 independent (9) and v7 successors (14) | 23 | 23 | 0 | 23 | 0 identities in the matrix (successor titles equal the historical removed files') |
| Historical pinned (not added to v7 totals): removed files on `cba81a0` 14; CP072 files on `121979b` 21; v5 baseline on `6de651c` 15 | 50 | 50 | 0 | separate trees | — |

**Unique active v7 test identities per runtime: 221 + 7 + 23 = 251.** The identity multiset is identical on both runtimes.

This reproduces CP074's 227 executions and 221 distinct titles. Browser checks are counted separately (section L).

---

## L. Regression results and reliability limitations

### CP074's reported results (preserved)

| Runtime | Result |
|---|---|
| Node 22.22.0 | 227 executions, 224 passes, three failures |
| Node 22.23.5 | 227 executions, 226 passes, one failure |

- **The three Node 22.22.0 failures** were F1/O1 plus two C01 transport failures. The two exact titles were `Regulatory default denial…` and `Upgrade from the accepted baseline…` in `prg05c-c01-independent.test.mjs`, and both exist in the file. CP074's targeted rerun (`--test-name-pattern='Regulatory default denial|Upgrade from the accepted baseline'`) passed 2/2.
- **Builds.** CP074's first plain build failed 72/73: an AI-video assertion observed `joining` and a voice assertion observed zero actions. The manifest build passed 74/74, and the plain rerun passed 73/73. No root cause is established.
- **Port collision.** CP073's random-port `EADDRINUSE` in `scripts/workorder-runtime-auth.test.mjs` remains historical evidence. The IPC readiness marker attests identity, not port exclusivity.
- **Source of these results.** I verified these from the published receipts and the test titles. I did not re-execute CP074's runs.

### My counted runs

These ran strictly sequentially from the immutable launcher `final.sh` (then `rerun.sh` and `post.sh`), with isolated scratch and `qa/reports` restored after each step. Rate limits and runtime protections were unchanged.

- **Matrix:** 227 / 226 / 1 on both runtimes. The only failure is F1/O1. Both C01 tests that CP074 saw fail passed in-matrix on both runtimes.
- **Every C02 and Finance group, successor, pinned historical group and browser passed** on both runtimes.
- **Builds:** both passed on the first attempt (plain 73/73, manifest 74/74).

**One failure, preserved: `prg05a-reacceptance-browser.mjs`** (PRG-05A onboarding rollback, unrelated to C02). It failed at `ur 1280px`, "translated restored-from label", both in `final.sh` and in the first targeted rerun on Node 22.22.0.

It passed (5/5) in these runs:
- the targeted rerun on Node 22.23.5 against `e525cb8`;
- the targeted rerun on Node 22.22.0 against the pinned v6 `121979b`;
- two diagnostic runs on Node 22.22.0 against `e525cb8` with an instrumented copy (assertion replaced by logging; the copy was deleted afterwards and the runs are not counted). Both showed the label present immediately.

No onboarding, interview or locale-interview source changed between `121979b` and `e525cb8`; the only `saas` changes are Finance, Stock and `c02.*` locale keys. I classify it as an **intermittent verification limitation, not attributed to C02**. Its root cause is not established.

### Browsers (counted)

| Check | 22.22.0 | 22.23.5 |
|---|---|---|
| Claude v7 browser (`c02-v7-browser-independent.mjs`) | 10 | 10 |
| CP072 browser parts 0, 3 and 4 (translations, B3 A–I, E7) on the v7 tree | 6 | 6 |
| CP072 browser, full, on pinned v6 | 15 | 15 |
| Codex CP073 localisation | 5 PASS lines | 5 PASS lines |
| Codex CP073 stock | 1 PASS line | 1 PASS line |
| C01 N5 | 6 | 6 |
| C01 O1 | 6 | 6 |
| `test:ui` | 37 | 37 |
| `test:finance-ui` | 12 | 12 |
| `test:onboarding-ui` | 24 | 24 |
| `test:reel-maker-ui` | passed | — |
| PRG-05A | 6 | — |
| PRG-05B | 5 and 4 | — |

**Not independently executed (inspected only):**
- CP074's initial failing runs and its reruns;
- CP073's ENOSPC attempts;
- CP073's disposable trigger probe.

---

## M. Remaining release dependencies

| Dependency | Status |
|---|---|
| D1 | External writer fencing and authentication. A writer that copies the v7 contract, or forges a withdrawal event's own hash, is accepted by SQL and detected only by chain verification. |
| D2 | Purchase-tax evidence and valuation. |
| P1 | Retention, deletion and legal holds. |
| O4 | Database scalability. |
| E5 | Product review communications (deferred). |
| Onboarding follow-up | Initial-registration timezone default. |
| Unsupported financial operations | Previous billing, deposit allocation, invoice-level payment allocation, customer credit and historical tax adjustment remain excluded. |
| Future readiness gate | Classify only coherent stale approvals as recovery candidates. Never repair or withdraw automatically (as CP074 states). |
| Release follow-ups | E17, E18 and E19. |
| Production | Migration, activation and deployment are not authorised. The fence stays active. |

---

## N. Changed files, commands and exit codes

### Claude-owned files (this checkpoint)

| File | Purpose |
|---|---|
| `docs/programme/CLAUDE-PRG05C-C02-V7-FINAL-ACCEPTANCE.md` | This report |
| `qa/programme/c02-v7-independent.test.mjs` | 9 tests: B4 prevention, v7 schema and trigger, historical B4 recovery with migration and restore, withdrawal authority, approval evidence, financial invariants, ABA, rollback and contention, E13/E16, E14 conversion |
| `qa/programme/c02-v7-browser-independent.mjs` | 10 browser checks |
| `qa/programme/c02-v6-migration-v7-successor.test.mjs` | Proposed F5 successor |
| `qa/programme/c02-v4-acceptance-v7-successor.test.mjs` | Proposed F5 successor |
| `qa/programme/c02-operational-invoice-v7-successor.test.mjs` | Proposed F5 successor |
| `docs/programme/evidence/c75/*` | Launchers, logs, reconciliation, diffs, probe log |
| `.claude/project-memory/*`, `SHA256SUMS.txt` | Updated through `npm run memory:*` and `manifest:update` |

No application file (`src`, `saas`, `scripts`, `server.js`, `render.yaml`) was changed.

### Environment

- Node 22.22.0 and 22.23.5; npm 10.9.9.
- Playwright Chromium.
- Pinned Litestream v0.3.13.
- `NODE_ENV` and `OPRUN_TEST_STRIPE_COMPAT` unset; `SUPERPRO_SKIP_DOTENV=1`.
- Builds ran under `env -i`.
- Fixture trees as in CP072, plus `OPRUN_C02_V6_TREE=121979b` (`evidence/c75/env.sh.txt`).

### Commands and exit codes (`evidence/c75/final-log.txt`)

| Command | 22.22.0 | 22.23.5 |
|---|---|---|
| Matrix: adaptive, backend, finance, foundation, queue, restore | 1, 0, 0, 0, 0, 0 | same |
| Focused (5 files) / `c02-cp073` | 0 (13/13) / 0 (2/2) | same |
| `c02-v7-independent` | 0 (9/9) | 0 (9/9) |
| v7 successors | 0 (14/14) | 0 (14/14) |
| Removed files on `cba81a0` | 0 (14/14) | 0 (14/14) |
| CP072 files on `121979b` | 0 (21/21) | 0 (21/21) |
| v5 baseline on `6de651c` | 0 (15/15) | 0 (15/15) |
| Browsers (section L) | 0 each | 0 each |
| `npm test` (env -i) | 0, 73/73 | — |
| `npm test -- --manifest` | 0, 74/74 | — |
| `verify:modules` | 0, 66 modules, 0 problems | — |
| `check:site` | 0 | — |
| `smoke:test` | 0 | — |
| `verify:manifest` | 0, 1122 files | — |
| `security:secrets` | 0, 1103 files | — |
| `memory:validate` | 0 | — |
| `test:ui`, `test:finance-ui`, `test:onboarding-ui` | 0 | 0 |
| `test:reel-maker-ui` | 0 | — |
| Preservation audit `--base 234f56d` | 0 | — |
| Tenant sweep | 0 (1/1) | — |
| Design catalogue `--check` | 0 | — |
| `npm audit --omit=dev` | 0, 0 vulnerabilities | — |
| PRG-05A / PRG-05B browsers | 0 / 0 | — |
| PRG-05A reacceptance browser | **1** (ur 1280) | — |
| Rerun: reacceptance on `e525cb8` | **1** | 0 |
| Rerun: reacceptance on `121979b` | 0 | — |
| CP072 browser parts 0, 3 and 4 on v7 | 0 (6) | 0 (6) |

### Development notes

The following fixture errors in my own tests were corrected before the counted runs:
- missing `retention_until` and `created_by` columns;
- forging the withdrawal writer through the actor field;
- the foreign-quotation status (404, not 409);
- stock-move baselines;
- a stock row locator;
- the legacy item stock quantity.

No counted run was repeated or discarded except the documented targeted rerun.

## Next action

Stop for central coordinator review. Central acceptance is needed for C02 engineering closure and for the proposed F5 successor exception. Production activation, migration and deployment remain unauthorised, and the startup fence stays active.
