# CLAUDE PRG05C-C03 Checkpoint 105: Independent C03 Slice C1 Owner Evidence Register Acceptance

Reviewer: Claude (independent). Owner: Faizan. Date: 2026-12-01 (UTC).
Review branch: `claude/prg05c-c03-slice-c1-acceptance-105`. Reviewed publication: `1040fa7fe002fc6579e0460ddf304157775ed9e7`
(runtime tree-identical to the tested runtime `668d749895b1cfef5d333d8d0ca5868b9eb1e371`).
Evidence: `docs/programme/evidence/c105/`.

## Summary

**Recommendation: 2. Return one narrowly defined correction** (section K).

**What is acceptable as delivered.** The backend list contract, tenant and owner authorisation, cursor integrity, the
isolated capability boundary, creation, revision and history, privacy and evidence semantics are all acceptable as
delivered.

**Full verification.** 73/73 without the manifest and 74/74 with it, on both runtimes, with every run passing first
time.

**Historical inventory.** The one remaining wider-regression failure (45/46) is the historical O1 route assertion
alone. Every route behind it is accounted for by an existing approved successor (section I).

**The correction (C1-UI-01).** If an owner on the **first page** presses "Next page" after the server process has
restarted or the cursor has become invalid:
- the register keeps the dead cursor, so "Next page" fails every time;
- "First page" stays disabled;
- it shows the metadata-validation message "Check the evidence fields and dates.".

Inside the register there is no way back to the list. The owner has to leave Workforce and return, or reload the page.

This fails the CP105 criterion that invalid-cursor or restart recovery must not leave the owner in a broken UI state.
No private data is exposed. The fix is a few lines in `saas/workspace-evidence.js` plus one copy key.

No Codex-owned implementation file was modified. All tests and scripts are Claude-owned under `evidence/c105/`.

## A. Provenance and preservation

Recorded in `evidence/c105/provenance.txt`.

| Item | Commit | Verified |
|---|---|---|
| Accepted baseline (CP103) | `0dee7f81c1bd7b2043d23acc4a03e1ce35e374e4` | Descends from CP102 `69281f8` |
| CP104 plan | `bc89279574f8ce7e091cce56f63b22003584215d` | Adds only `evidence/c104/plan.md` and its checksum. Committed 22:32, before the first runtime commit `982b01d` at 22:41 (+08:00) |
| Runtime chain | `982b01d` → `1d10b48` → `668d749` | Linear |
| Tested runtime | `668d749895b1cfef5d333d8d0ca5868b9eb1e371` | `src`, `qa`, `scripts`, `saas`, `render.yaml` and the package files are tree-identical to the publication |
| Publication | `1040fa7fe002fc6579e0460ddf304157775ed9e7` | Exact remote head of `codex/prg05c-c03-slice-c-owner-evidence-register-104` |

**Changed files, `0dee7f8..1040fa7`** (complete):
- **Backend:** `src/c03-evidence.js` and `src/server.js` (M).
- **User interface:** `saas/workspace.html` and `saas/design-system.html` (M); `saas/workspace-evidence.js`,
  `saas/workspace-evidence-copy.js` and `saas/workspace-evidence.css` (A).
- **Tests:** `qa/programme/c03-slice-c1.test.mjs` and `qa/programme/c03-slice-c1-route-successor.test.mjs` (A).
- **Records:** `docs/programme/PRG05C-C03-CHECKPOINT-104.md` (A), 112 added files under `docs/programme/evidence/c104/`,
  and `.claude/project-memory/PROGRESS.md` and `SHA256SUMS.txt` (M).

**Scope:**
- The `src/server.js` change is exactly the `enableC03Register` condition, the owner-only `c03_owner_register` field in
  `/api/saas/me`, and passing the flag to `installC03EvidenceRoutes`.
- `src/c03-evidence.js` adds `list` and the conditional GET only. No other backend file changed, so the
  implementation stays within the authorised Slice C1 scope.

**Preserved unchanged since the baseline:**
- C01 workspace configuration;
- `src/db.js`;
- the C03 schema (`c03-schema.js` and `c03-schema-v*.sql`) and review service;
- every `worker-identity*` file;
- `render.yaml`;
- every prior `docs/programme/evidence/*` directory;
- all existing QA files (only two were added).

Manifest and secret scanning passed inside both `--manifest` verifications, and again at publication (section M).

## B. Environment

Recorded in `evidence/c105/preflight.txt`.

**Runtimes and tools:**
- Node 22.22.0 and 22.23.5.
- `better-sqlite3` 12.4.1 bundles **SQLite 3.50.4**, which is used. `node:sqlite` reports 3.50.4 and 3.54.1
  respectively.
- Playwright 1.62.1.
- Chromium: Chrome for Testing **153.0.8010.12**, revision 1243, at `/opt/pw-browsers`.

**Litestream.** The pinned `eb75a3de…818ba0` is the hash of the **archive**, and it matches. `bin/litestream` is
byte-identical to the binary in that archive, whose own hash is `bbd8b9ba…`. This preserves the CP100 clarification.

**Capacity:** durable `/tmp` on ext4 `/dev/vda` with 26.3 GB available. Nothing was deleted.

**Environment adaptations** (initial failures preserved in `selection/env-initial/`):
1. **Missing fixture variable.** The wider regression requires `OPRUN_CP080_REVIEW_MODULE` for
   `c03-slice-b-hardening.test.mjs`. My first run lacked it ("Cannot find package 'undefined'"), giving 44/46. It was
   set to the CP080 pin `5478d38`.
2. **Browser revision mismatch.** The repository's Playwright 1.62.1 expects Chromium revision 1234 (151.0.7922.34),
   but only revision 1243 is installed. The module sweep uses the default launcher, so `/tmp/c105-pw` maps 1234 to
   1243. All module checks and browser tests therefore ran on Chromium 153. CP104 reported the same class of browser
   path issue.

## C. Backend list contract and pagination. **Accepted.**

Tested with `c105-api.test.mjs` against the real server process and the actual routes. Results are identical on both
runtimes.

**Contract:**
- Default limit 20. Permitted limits 1–50, walked exhaustively at 1, 2, 7, 10, 22, 23, 24, 49 and 50 with exact page
  boundaries:
  - 23 records give 1 page at limit 23 and 2 pages at limit 22;
  - exactly 20 records at the default limit give `nextCursor: null`;
  - the union of pages is complete, duplicate-free and in strict UUID order.
- Response fields are `ok`, `items` and `nextCursor`. The platform-wide `responseEnvelope` mirrors them under `data`.
- Summaries contain exactly `evidence_id`, `category`, `kind`, `status` and `revision`, and show the latest revision.
- `Cache-Control: no-store` is set on every response, refusals included.
- There are no totals, search, filters or export.

**Refusals, all `400 C03_INVALID_PAGE`:**
- invalid limits: `0`, `51`, `01`, `1.5`, `-1`, empty, `abc`, repeated `limit`, array and object forms;
- unsupported parameters: `offset`, `q`, `search`, `total`, `export`, `subject`, `category`, `revision`, `workerId`;
- malformed or tampered cursors: random, flipped signature, swapped id, upper-case, truncated, extra segment, id only,
  non-UUID, short signature;
- a cursor presented by the **foreign tenant's owner**.

**Cursor behaviour:**
- **Replay:** the same cursor returns an identical page.
- **Live traversal (accepted scope):** 12 records were created between pages. The 3 with ids after the cursor appeared
  and the 9 before it did not, with no duplicates.
- **Process binding:**
  - A cursor issued by the server is refused by a service instance in a separate OS process on the same database, and
    that process's cursors are refused by the server.
  - A real server restart with populated C03 data is impossible: the accepted startup fence refuses it ("C03 populated
    data requires approved writer cutover"). The cross-process test is therefore the restart evidence.
  - After an invalid page, a fresh first page works.

**Code review** (`src/c03-evidence.js`):
- The HMAC-SHA256 key is random per process and the signature binds the version, tenant and evidence id.
- The comparison is constant-time.
- Authorisation and readiness are checked inside the transaction before any query validation, so non-owners learn
  nothing from parameter errors.

## D. Authorisation and isolation. **Accepted.**

**Authorisation matrix** (real sessions, separate users):

| Actor | List | Detail and history (known equals unknown) | POST |
|---|---|---|---|
| Active owner | 200 | 200 | 201 |
| Admin, super_admin, director, manager, employee, worker, contractor, owner demoted to manager | 403 "restricted to authorised senior roles" | Identical 403 | 403 |
| Revoked former owner; suspended or invited owner; expired session; session older than `SESSION_MAX_AGE_DAYS` (7) | 401 | Identical 401 | 401 |
| Locked-plan workspace owner | 404 `C03_UNAVAILABLE` | Identical 404 | 404 |
| Foreign-tenant owner | 200 with only their own (empty) list | 404, identical for foreign and non-existent ids | Their own tenant |
| Foreign owner who is a manager here, selecting this tenant by header | 403 | 403 | — |
| Foreign owner selecting a tenant they don't belong to | 403 "You do not have access to that organisation." | — | — |
| Unauthenticated | 401 | 401 | 401 |

- No refusal body contained any evidence id or private value.
- Tenant and actor come only from the session (`req.saas`).
- In-transaction recheck: active owner membership plus `authorizeActiveWorkspaceSession`, which covers session expiry,
  absolute age, role and plan lock.
- **Exact schema readiness:** dropping a C03 trigger makes list and detail fail closed with `500 C03_RETRY` and no data.
  `verifyC03Schema` throws rather than returning false, so the status is 500 rather than 404. This is the same path as
  the accepted detail route.

**Isolated capability** (`c105-isolation.test.mjs`, 12 real server launches per runtime). The collection GET and the
`c03_owner_register` capability exist **only** with `NODE_ENV=test`, a connected IPC channel, a 64-hex readiness token
and the flag `OPRUN_TEST_C03_REGISTER=1`. Each of these returns an express 404 with no capability:
- flag absent, `0` or `true`;
- no IPC;
- a malformed or missing token;
- `NODE_ENV` set to development, unset, or production;
- `NODE_ENV=test` alone;
- the flag alone.

In every variant the existing C03 detail and POST routes keep their accepted behaviour.

**Browser** (`c105-browser.test.mjs` D):
- **Normal deployment:** an owner opening Workforce makes **zero** collection requests and gets no capability, and the
  register stays hidden.
- **Manipulated capability, ordinary server:** forcing `c03_owner_register` into `/me` client-side makes the UI try
  once; the server returns 404 and the register stays hidden.
- **Manipulated role and capability, isolated server:** as a manager with owner role and capability forced
  client-side, the backend returns 403 and nothing renders.

**Trust assumption.** The IPC condition is also met by any parent process that forks with an IPC channel (for example
a cluster or process manager). Enabling still needs all three test-only variables. No general activation mechanism was
introduced. The populated-schema startup fence is still binding, and no installer or migration was added.

## E. Creation, revision and history. **Accepted.**

**API:**

*Creation:*
- An organisation record and an active-worker record are created (201).
- Foreign, non-existent, archived and inactive workers all get an identical `404 C03_UNAVAILABLE`.
- An activity and location scope produces jurisdiction `declared AU/WA` at configuration revision 1.
- These return 409: an unknown activity, a location without an activity, an unknown location, a future configuration
  revision, and a stale revision after revision 2 is approved.
- All 8 accepted categories are created. `medical_clearance` and `verified_licence` are refused (400).

*Validation, all refused `400 C03_INVALID_METADATA`:*
- submitted without a source;
- a URL issuer, or a markup issuer (`<img …>`);
- a long or unmasked reference;
- an impossible date (`2025-02-30`), or dates out of order;
- an unknown condition, an extra field, or a top-level `approved`;
- a worker statement on an organisation record;
- not supplied together with issuer data.

*Revision and history:*
- Revisions 1→2→3→4 succeed.
- A stale `expectedRevision` gets `409 C03_REVISION_CONFLICT`. After a reload shows revision 2, a retry with a new key
  succeeds.
- These are also refused with 409: submitted back to declared, revising to not supplied, and a foreign owner's
  revision (404).
- History reads return exact values at revisions 1–4.
- Invalid revisions get 400; a revision beyond the latest gets 404.
- Raw UPDATE or DELETE of revisions is refused ("C03 history is immutable").

*Idempotency:*
- The same key and payload return byte-identical results with no new rows.
- The same key with a different payload, or by another owner, gets `409 C03_COMMAND_CONFLICT`.
- A revise replay returns the same response.
- My API-level attempt to lose the acknowledgement could not drop it: the response arrived before the abort. The retry
  was still idempotent. The genuine committed-then-dropped case is covered by CP104's browser test, which passed on both
  runtimes inside the focused 8/8.

**Browser:**
- **Stale revision:** another session revises while the editor is open. Save shows "The record or configuration
  changed…", "Reload latest" shows revision 2 with the concurrent value, and the editor's value is never written.
- **Authority loss with an open editor:** the owner is demoted before Save. The POST is refused, the editor, detail and
  list are cleared, and the "Evidence is unavailable." message appears. The next access refresh hides the register
  entirely. Nothing was saved.
- **Late responses:** a detail response delayed past a workspace or access change, past leaving the view, or past
  logout never repopulates the register. No private text remains anywhere in the page.

## F. Privacy. **Accepted.**

**Collection summaries** exclude conditions, issuer, masked reference, dates, worker ids, activity, location,
jurisdiction, source and method.

**Audit:** C03 audit rows hold only `reason_code`, `revision` and `status`, and no audit row anywhere contains a private
value.

**Other surfaces, all clean:**
- the server log contains no private value or evidence id;
- `/api/saas/live-activity` excludes C03;
- browser `localStorage`, `sessionStorage` and readable cookies hold no evidence id or private value;
- the register module has no storage, beacon, analytics, AI, search, export, `innerHTML` or console usage
  (`static-checks.txt`);
- only `saas/workspace-evidence.js` calls the C03 API;
- C03 tables are read only by C03 modules and the identity instrumentation map.

**Inert text:** an approved activity label containing `<img onerror>` markup is rendered literally, with no image
element and no execution. All DOM is built with `textContent`.

**Pre-existing observation (not caused by CP104):** the ordinary tenant data export returns **500** once C03 evidence
rows exist in an isolated fixture. It returns 200 with an empty C03 schema. The same 500 occurs on the CP103 baseline
(`probes/export-probe-22235.txt`). Nothing leaks; the export fails closed. This belongs to P1 (export, deletion and
retention with populated C03 data), which the startup fence already keeps out of normal deployment.

## G. Evidence semantics. **Accepted.**

- Statuses are limited to `not_supplied`, `declared` and `submitted` ("Not supplied", "Declared", "Submitted").
- Every view shows the disclaimer "Unverified metadata only. Dates and declarations do not establish approval or
  eligibility.", present in all four languages.
- The only copy containing approval or eligibility words is:
  - the disclaimer;
  - "Approved configuration revision" (the C01 owner configuration);
  - "Work eligibility evidence", a category label for unverified metadata.
- Nothing claims verification, a licence, regulatory approval, certification, eligibility, official-source checking
  or identity matching.
- Dates are displayed as entered, with no validity computed.
- No new categories or authority were added. Categories beyond the accepted eight are refused.

## H. Interface and localisation. **Accepted, apart from C1-UI-01.**

**Locale and viewport matrix.** Five locales (English, Hindi, Urdu, Arabic, and Japanese falling back to English) at
1440×900, 820×1180 and 390×844, on both runtimes. List, detail and form were each checked.
- **Direction:** correct, with RTL for Urdu and Arabic.
- **Overflow:** none, either across the document or inside the register.
- **Controls:** none clipped, none empty, and every input and select is labelled.
- **Copy:** no raw keys appear.
- **Errors:** zero page errors, console errors, failed requests or HTTP errors.
- **Pagination:** the first page shows 10 rows.
- Screenshots are in `screens/c105-22235/`, stored as 256-colour quantised PNG. CP104's own screenshots were reproduced
  in `screens/cp104-22235/`.

**Keyboard:** Tab moves from the page-heading control to "Add evidence" and "View record", and on through the form
fields. Every focused register control matches `:focus-visible` with a 2 px solid outline.

**States:**
- empty ("No evidence recorded yet.");
- loading ("Loading…" with controls disabled, on page navigation);
- unavailable (hidden, empty DOM);
- later error ("The request failed. Try again.", with rows retained);
- stale-revision recovery.

All work. Recovery from page 2 works.

**Stylesheets:** `workspace-evidence.css` sits immediately before `ds/layout.css`, which remains last. The design
catalogue is up to date (`design-catalogue.test.mjs`, inside the 8/8).

**Other modules:** all 66 module checks pass on both runtimes, including Workforce.

**C1-UI-01** (section K) is the only functional interface failure.

Non-blocking refinements are listed in K.B.

## I. Historical route-inventory disposition. **Historical supersession; no exception granted.**

The route inventory was computed with O1's own expression (`static-checks.txt`):

| Comparison | Added routes |
|---|---|
| CP075 `0901169` vs defective C01 `0d22405` | The 6 C02 routes (historical O1 difference) |
| Baseline CP103 `0dee7f8` vs defective C01 | Those 6, plus Slice A `post /api/saas/c03/evidence` and `get /api/saas/c03/evidence/:id` |
| **Candidate vs CP103** | **Exactly `get '/api/saas/c03/evidence'`** |

Nothing was removed in any comparison.

**Reproduction on both runtimes:**
- O1 fails on its original CP075 pin, and on the CP103 baseline, at the route `deepEqual` only.
- The C02 six-route successor passes on its CP075 pin.
- F6 passes on CP078 `08eff83`.
- F7 passes on `8703ca4`.
- The F7 identity successor passes on its CP103 pin.
- The CP104 route successor passes. It requires exactly the one isolated GET, both source files otherwise unchanged in
  declarations, the guard conditions, and C03 schema and identity sources unchanged.
- On the candidate, the C02 six-route test and the F7 identity successor fail only because of routes and files added
  after their pins. This is expected historical scope, preserved unchanged.

**Disposition of the wider 45/46:** the only failure is O1's historical route assertion. Its behavioural assertions
pass first. It is **historical supersession**, and the current successor covering each added route is:

| Routes | Current successor |
|---|---|
| The 6 C02 routes | `qa/programme/c02-route-preservation.test.mjs` on the CP075 pin |
| The 2 Slice A routes | `qa/programme/c03-route-f6-successor.test.mjs` on the CP078 pin |
| The new collection GET | `qa/programme/c03-slice-c1-route-successor.test.mjs` on the candidate |

Existing C03 command and detail routes keep their behaviour and authority (sections D and E). No general
route-inventory exception is granted.

## J. Regression and full verification

| Run | 22.22.0 | 22.23.5 |
|---|---|---|
| CP104 focused (route successor, Slice C1 API and browser, breakpoints, design catalogue) | **8/8** | **8/8** |
| Slice A behavioural selection | **3/3** | **3/3** |
| Wider regression (C01 pack identity, C02 v7 successors and independent, C03 Slice B hardening, identity) | **45/46**; only O1's historical route assertion (I) | **45/46**; same |
| Module sweep | **66/66**, 0 problems | **66/66**, 0 problems |
| F6, F7 and F7 identity successor, each on its pin | 1/1 each | 1/1 each |
| C02 six-route successor on the CP075 pin | 1/1 | 1/1 |
| CP105 API (`c105-api.test.mjs`) | **5/5** | **5/5** |
| CP105 isolation variants (`c105-isolation.test.mjs`) | **12/12** | **12/12** |
| CP105 browser (`c105-browser.test.mjs`) | **5/5** | **5/5** |
| `verify-all.mjs` | **73/73** | **73/73** |
| `verify-all.mjs --manifest` | **74/74** | **74/74** |

**Notes:**
- Full verification ran in a clean detached worktree at `1040fa7`, so the final runtime was tested, on durable `/tmp`.
  No `/dev/shm` substitution and no bypass were used. `qa/reports` was restored afterwards.
- **CP104 assertions reviewed.** They do test real routes and the browser, but they check role refusals only by mutating
  the owner's own role, and only for `>=400`. The CP105 matrix adds distinct users, disclosure-equality and session-age
  checks.
- **My initial failures** are preserved in `probes/dev-initial/`. Each was my test's assumption, not a service failure:
  - the response envelope's `data` field;
  - the audit column name;
  - the schema-drift status;
  - child-process pragmas;
  - the keyboard start point;
  - the loading state on first load;
  - session reuse after logout;
  - the authority-loss rendering.

## K. Final acceptance recommendation

| Disposition | Result |
|---|---|
| A. Backend list contract | **Accepted** |
| B. Tenant and owner authorisation | **Accepted** |
| C. Cursor integrity | **Accepted** at the API. UI recovery: see C1-UI-01 |
| D. Isolated capability boundary | **Accepted** within the test-controller trust assumption |
| E. Creation, revision and history | **Accepted** |
| F. Privacy and sensitive-field exclusion | **Accepted** |
| G. Localisation and responsive interface | **Accepted** except C1-UI-01 |
| H. Historical route-inventory disposition | **Historical supersession**, with successors named in I |
| I. Full verification | **Passed** (73/73 and 74/74 on both runtimes) |

### A. Functional blocker

**C1-UI-01. An invalid or restart-expired cursor on the first page leaves the register unrecoverable in place.**

- **Requirement:** CP105 item 4: restart or invalid-cursor recovery must let the owner restart listing without entering
  a broken UI state.
- **Source:** `saas/workspace-evidence.js`:
  - `load()`'s catch maps 400 to the `invalid` message and keeps `cursor` and `nextCursor`;
  - "First page" is disabled while `cursor` is null;
  - the copy key `invalid` reads "Check the evidence fields and dates.".
- **Reproduction:** `c105-browser.test.mjs`, "H states and recovery", on both runtimes, with screenshot
  `screens/c105-22235/state-invalid-page-page1.png`. From page 1, the "Next page" response is `400 C03_INVALID_PAGE`,
  exactly what the server returns after a restart (C).
- **Expected:** a pagination-specific message, and a working way back to a fresh first page inside the register.
- **Observed:**
  - the alert reads "Check the evidence fields and dates.";
  - "First page" is disabled;
  - "Next page" stays enabled and fails again with the same dead cursor;
  - only leaving and re-entering Workforce, or reloading, recovers.
  - From page 2 "First page" works, but the message is equally misleading.
- **Smallest correction:**
  - On `C03_INVALID_PAGE`, discard `cursor` and `nextCursor` and reload the first page, or enable "First page".
  - Show a dedicated key in all four languages, for example "The list position expired. Showing the first page.".
  - Add one browser assertion for both page 1 and page 2.

  No backend change is needed.

### B. Accepted limitations and graphical refinements (non-blocking)

- **First-load error states:**
  - the first list load shows nothing until data arrives, so the loading state appears only on later page loads;
  - a first-load network failure, or a 500 without `C03_RETRY`, leaves the register hidden rather than showing an
    error.
- **Contradictory copy after authority loss:** after authority loss, "Evidence is unavailable." sits beside the empty
  copy "No evidence recorded yet." until the next access refresh hides it.
- **RTL and date display:**
  - in RTL details, left-to-right values such as issuer, masked reference, digits and dates align to the left edge;
  - date inputs follow the browser's locale format (`mm/dd/yyyy`).
- **Existing overlays:** the mobile dock and the floating "Office chat" and "Ask Oprun" widgets overlay register
  content while scrolling. This is pre-existing global UI.
- **Schema-drift status:** schema drift returns `500 C03_RETRY`, not `404 C03_UNAVAILABLE`. It fails closed, and it is
  the same path as the accepted detail route.
- **Cursor binding:** cursors are bound to the tenant, not the actor, so another active owner of the same tenant can
  use them. Live traversal, not a snapshot, is accepted.
- **Pre-existing export failure:** the ordinary data export fails with 500 when C03 rows exist, on baseline and
  candidate alike (F). Recorded under P1.

### C. Activation dependencies

Regular deployment stays fenced. That requires the populated-schema startup cutover, an approved writer and retention
decisions (D1 and P1), with no general activation switch. Reviewer-facing Slice C is deferred.

**Recommendation: 2.** Return C1-UI-01 only. After it, a targeted re-check is enough:
- the CP104 focused suite;
- `c105-browser.test.mjs`;
- one `verify-all.mjs` pair per runtime.

No backend, schema, route or authority change is required.

## L. Remaining dependencies

Kept open:

| Item | Scope |
|---|---|
| D1 | Production authentication and trusted writers |
| D2 | Purchase tax and valuation |
| P1 | Privacy, deletion and retention, including the export-with-C03 observation |
| PRG08 | Recovery, custody, reconciliation and durability |
| O4 | Infrastructure qualification |
| E19 | Legacy stock idempotency |
| ACT-LT | Identity transaction availability |
| V-10 | Human review quality |
| V-11 | Complete real-route writer coverage |

V3-1, V3-2, H-1, L-1 and the instrumented migration requirements are preserved. The CP102 durable gate remains 3/4
under the recorded disabled-engineering exception.

Reviewer-facing Slice C, the Slice D licence registry, Slice E shadow eligibility and Slice F attachments and providers
remain separate. Worker identity engineering is not reopened.

## M. Exact changed-file inventory

No Codex-owned implementation file and no historical test or evidence file was modified.

**Added:**
- `docs/programme/CLAUDE-PRG05C-C03-SLICE-C1-ACCEPTANCE-105.md`, this report.
- `docs/programme/evidence/c105/`:
  - records: `preflight.txt`, `provenance.txt`, `probes.sha256`, `static-checks.mjs`, `static-checks.txt`;
  - tests: `c105-api.test.mjs`, `c105-browser.test.mjs`, `c105-isolation.test.mjs`, `export-probe.mjs`;
  - runners: `run-verify.sh`, `run-selection.sh`, `run-rerun-env.sh`;
  - `verify/`: four full runs and `order.txt`;
  - `selection/`: focused, Slice A, wider and module results, plus `env-initial/`;
  - `historical/`: pin receipts;
  - `probes/`: results on both runtimes, `export-probe-22235.txt`, and `dev-initial/`;
  - `screens/`: `c105-22235/` and `cp104-22235/`.

**Modified:**
- `SHA256SUMS.txt`, through `npm run manifest:update`.
- `.claude/project-memory/PROGRESS.md`, through `npm run memory:task -- progress`.

**Not committed:** `node_modules` (symlink), `bin/litestream` and the `/tmp/c105-pw` browser mapping.
