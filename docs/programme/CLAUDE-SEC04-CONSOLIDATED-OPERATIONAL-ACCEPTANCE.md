# Claude SEC-04: consolidated operational acceptance (ENG-07, ENG-08, ENG-09)

| Item | Value |
|---|---|
| Tested executable | `81e1a3095bec6099f4a5c695291d3753e81b4700` |
| Verified publication | `2cda747a3228612bcfb611d09d8d7ecd8099610b` (`codex/accelerated-connected-workflow-09`) |
| Accepted predecessor | SEC-03 `9918d9a9c270f10f74b184091318827569999c82` |
| Review branch | `claude/consolidated-operational-acceptance-sec04` (based on `2cda747`) |
| Evidence | `docs/programme/evidence/sec04/` |

## Summary

**ENG-07 (C05 consent foundation) and ENG-09 (connected quotation-to-Finance workflow) are qualified together. ENG-08
is confirmed documentation-only.**

The consolidated full qualification that ENG-09 could not run (scratch capacity) passed on both Node versions:

| Check | Node 22.22.0 and 22.23.5 |
|---|---|
| Full | 73/73 |
| Manifest | 74/74 |
| Security | 21/21 |
| Production AI | 2/2 |
| Harness and route inventory | 3/3 |
| Browser | 37 UI checks |
| ENG-09 browser handoff | desktop and mobile |
| Foundations | 58/58 |
| SEC-04 independent probes | 4/4 |

The unchanged `contracts` profile is **11/12 raw**. Its only failure is the preserved CP108 assertion, superseded for
current verification by the SEC-03-accepted successor.

No material defect was demonstrated. **Recommendation: accept ENG-07, ENG-08 and ENG-09 as engineering.** Three
non-blocking observations are recorded in the register. This is not a release authorisation.

## 1. Provenance

Record: `evidence/sec04/provenance.txt`.

- **Remote head:** `2cda747…`, read with `git ls-remote`.
- **Ancestry:** `9918d9a` (SEC-03) → `ab90d08` (ENG-07 code) → `d64e9f7` (ENG-07 evidence) → `6a333ff` (ENG-08) →
  `81e1a30` (ENG-09 code) → `2cda747` (ENG-09 publication).
- **Tested versus published:** `saas`, `src`, `scripts`, `qa`, `.github`, `render.yaml`, `package.json` and
  `package-lock.json` have identical tree hashes at `81e1a30` and `2cda747`.

### ENG-08

ENG-08 (`6a333ff`) changes **0** executable paths. It adds only:
- the integration plan, capability matrix and GEM-02 handover;
- two evidence files;
- register, `PROGRESS.md` and manifest updates.

### Runtime changes since SEC-03

**ENG-07 additions:** `src/c05-communications-foundation.{js,sql}` and its test.

**ENG-09 modifications** (the only modified executable files):
- `src/pipeline.js`, which moves quotation formalisation into the creation transaction;
- `saas/workspace-pipeline.js`, which adds the "Open quotation in Finance" link;
- `saas/workspace-finance-platform.js`, which opens a document by its UUID from the hash.

**ENG-09 additions:** the connected-workflow test and browser script.

### Preservation

No historical evidence file, SEC-02 or SEC-03 report, or the CP108 assertion was modified or deleted.

## 2. ENG-09: quotation and Finance atomicity, isolation, journeys

### Code

In `src/pipeline.js` `createQuoteFromEnquiry`, these now happen in one SQLite transaction:
- the quote insert;
- `formaliseQuote` (number, valid-until date, GST line and audit row, as a nested savepoint);
- the enquiry `quoted` transition.

A failed formalisation result or any thrown error rolls all of them back. `formaliseQuote` is synchronous and touches
only the database, so nothing escapes the transaction.

### Independent probes (`sec04-probes` tests 1 to 3, both runtimes)

| Area | Result |
|---|---|
| Failure after formalisation | A trigger made the enquiry transition fail *after* the number, line and audit were written. The response is 500, with 0 quotes, 0 `fin_lines`, 0 `finance.quote_formalised` audit rows, 0 `fin_sequences` rows, and the enquiry still `open`. The next success is numbered `QUO-00001`, so there is no gap. (ENG-09's own test covers a failure at the line write.) |
| Error body | Production returns a generic `Internal Server Error` page. Test mode shows Express's development stack trace, both before and after ENG-09 (`leak-probe.mjs`, observation S4-O1). |
| Tenant isolation | Another tenant quoting this tenant's enquiry gets 404, and reading its Finance document gets 404. No document is created in either tenant. |
| Role isolation | `employee` and `viewer` roles get 403 on both quotation creation and the Finance document. |
| Hash handoff (pinned-equivalent Chromium, 390 px) | The own UUID opens the quotation. A foreign UUID makes one request, receives 404 and shows "Document not found.". Malformed and script-like values make no request. No page errors and no dialogs. |
| Replay | Quotation creation has no command key. A second submission creates a second numbered quotation (S4-O2, pre-existing and unchanged). C02 operations and the Finance draft invoice replay exactly (ENG-09 tests). |

### ENG-09 suite (inside foundations 58/58, both runtimes)

The service, product and hybrid journeys each run end to end:
- interview, then approved adaptive configuration, then the approved operating context;
- customer, enquiry, quotation, Finance edit, approval, issue and acceptance (a stale revision gives 409);
- C02 order and confirmation;
- service booking and completion, and/or product fulfilment;
- an **unissued** Finance draft invoice with the correct totals and no payment.

The suite also checks:
- stale configuration refusal (`C02_ACTIVITY_UNAVAILABLE`);
- tenant 404 and role 403;
- exact command replay;
- preservation of the historical activity revision and location label after a later configuration revision.

**Browser:** `eng09-connected-workflow-browser.mjs` passes at 1280 px and 390 px on both runtimes.

## 3. ENG-07: C05 consent and approval foundation (`src/c05-communications-foundation.{js,sql}`)

### Isolation

- It uses a private `:memory:` ledger.
- It accepts only an authority callback: no application database, provider, destinations or dispatch.
- `readiness` always reports `sendAuthorised:false`.
- ENG-07's C05-20 confirms that no tracked production path references it.
- The SQL enforces adjacent revisions and refuses `UPDATE`, `DELETE`, `REPLACE` and `UPSERT`.

### ENG-07 suite

The C05 suite is inside foundations, on both runtimes. It covers:
- explicit consent sources;
- no crossing of channel, purpose, sender, recipient or activity;
- withdrawal after approval;
- suppression precedence;
- exact-content approval binding;
- stale authority and tenant or entity boundaries;
- SQL immutability.

### Independent probes (`sec04-probes` test 4, both runtimes)

**Refused:**
- an observer or author recording consent;
- a granted consent backed only by an inferred source;
- an observer drafting;
- an author approving;
- the drafter approving under an approver role;
- the same command key reused under another role;
- a stale approval after a revised draft;
- an approval while the contact is suppressed.

**Readiness transitions** (re-checked live at each step):
- after approval: satisfied;
- after consent expiry: `consent_expired`;
- after renewing consent: `approval_required` (an old approval is not revived);
- after re-approval of the revised draft: satisfied;
- after an all-channel suppression: `suppressed`.

**Other boundaries:** another entity reads `null`, and a re-entrant authority call is blocked ("already running").

**Disposition: Accepted**, as an isolated synthetic foundation. There is no live sending or provider operation.

## 4. Consolidated verification

**Capacity:** checked before execution (`preflight.txt`): `/dev/vda` ext4 with 24,584,564,736 bytes free.

**Setup:** every profile ran with `engineering-check.mjs` and fresh absolute receipts on the clean detached `81e1a30`.
Each receipt records the commit and Node version, and a clean worktree. Runners: `run-verify.sh` and
`run-selection.sh`.

| Selection | Node 22.22.0 | Node 22.23.5 |
|---|---|---|
| full (unchanged 73) | **73/73** | **73/73** |
| manifest (unchanged 74) | **74/74** | **74/74** |
| security | 21/21 | 21/21 |
| production-ai | 2/2 | 2/2 |
| harness and route inventory | 3/3 | 3/3 |
| contracts (raw, unchanged) | **11/12**, only CP108 test 5 | **11/12**, only CP108 test 5 |
| browser profile (`test-ui.mjs`) | 37 UI checks passed | 37 UI checks passed |
| foundations (C04, Finance, payment currency, D2, CP108 successor, C05, ENG-09) | 58/58 | 58/58 |
| ENG-09 browser handoff | 1280 px and 390 px | 1280 px and 390 px |
| SEC-04 probes | 4/4 | 4/4 |

**Adaptive corrections** are inside the full profile's contract suite.

**Manifest integrity and secret scanning** pass inside the manifest profile and again before publication.

**Qualification limitations:**
- **Browser pin:** Playwright 1.62.1 pins Chromium revision 1234, which is not installed here. The browser receipt
  records the installed revision 1243 (Chromium 158.0.8127.36), aliased as 1234 (S4-O3). This is the same
  substitution used since CP105.
- **Hosted CI** was not executed.

**Initial runs.** My first probe run failed one assertion: I had assumed the test-mode 500 body would be generic, and
my foreign-tenant browser fixture was invalid because the enquiry had no customer. Both are preserved in
`probes/dev-initial/`. I corrected and reran them, and the body finding is recorded as S4-O1. No environmental failure
occurred.

## 5. Findings and disposition

**No material or release-blocking defect.**

**Non-blocking observations** (appended to `OPRUN-OUTSTANDING-REQUIREMENTS-REGISTER.md`):

| ID | Observation |
|---|---|
| S4-O1 | A failed quotation transaction returns the default HTML 500. It is generic in production, with no leak, but is not the JSON error envelope. |
| S4-O2 | Quotation creation takes no idempotency key. |
| S4-O3 | Browser revision substitution (1243 aliased as 1234). |

| Item | Disposition |
|---|---|
| ENG-07 (C05 consent, suppression, approval binding, immutable history, isolation) | **Accepted** |
| ENG-08 | **Accepted as documentation-only** |
| ENG-09 (quotation and Finance atomicity, recovery, isolation, replay, stale configuration, history, journeys) | **Accepted** |
| Consolidated dual-runtime qualification of `81e1a30` | **Qualified**: full 73/73 and manifest 74/74; raw contracts 11/12 (historical CP108 only) |
| Final recommendation | **Accept ENG-07, ENG-08 and ENG-09 as engineering** |

**Engineering acceptance versus release.** Production release, deployment, activation, live provider operation and a
main merge remain unauthorised.

## 6. Remaining dependencies (unchanged)

**Open:**
- hosted CI;
- P1 and P1-C03-EXPORT;
- D1, and programme D2 (purchase tax and valuation);
- PRG08, O4, E19, ACT-LT, V-10 and V-11.

**ENG-02 and ENG-05 dependencies:**
- historical OAuth migration;
- shared transport authority;
- provider account-version custody;
- historical payment reconciliation;
- notification recovery;
- callback configuration;
- sandbox and multi-instance refresh;
- backup custody and restore.

**ENG-04 dependencies:** platform authority, custody, restore and applicability.

**ENG-07 dependencies:** C05 production consent sources, provider and channel isolation, and verified sending.

**Also preserved:**
- S2-O1 to S2-O3, S3-O1 to S3-O5, and S4-O1 to S4-O3;
- Master Owner Requirements preservation;
- all earlier activation and release gates.

## 7. Changed files (this review)

**Added:**
- this report;
- `docs/programme/evidence/sec04/`:
  - `preflight.txt` and `provenance.txt`;
  - the runners: `run-verify.sh` and `run-selection.sh`;
  - the probes: `sec04-probes.test.mjs` and `leak-probe.mjs`;
  - the result directories: `verify/` (with receipts), `selection/` (with browser receipts) and `probes/` (including
    `dev-initial/`).

**Modified:**
- `docs/programme/OPRUN-OUTSTANDING-REQUIREMENTS-REGISTER.md` (SEC-04 observations section appended);
- `.claude/project-memory/PROGRESS.md`, through `npm run memory:task -- progress`;
- `SHA256SUMS.txt`, through `npm run manifest:update`.

No executable path was changed. The publication commit and verified remote head are reported in the hand-off message.
