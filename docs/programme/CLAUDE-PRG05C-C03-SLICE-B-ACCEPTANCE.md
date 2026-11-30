# Claude independent review: PRG-05C C03 Slice B acceptance and regression investigation (Checkpoint 080)

Reviewer: Claude (independent). Implementer: Codex. Dates: 30 November to 1 December 2026 (UTC).

## Summary

**Recommendation: accept the bounded C03 Slice B private reviewer-grant foundation (engineering only)**, subject to central acceptance. Every mandatory bounded requirement passed independent testing, and no blocking defect was found.

This is not acceptance of anything beyond the foundation. Not accepted, and not authorised:

- source applicability;
- any reviewer decision or verified outcome;
- a production route;
- activation;
- C03 closure.

Before any production route, decision writer or activation, three things must be resolved:

- two non-blocking defects in the grant model: SB-1 (grants survive reviewer membership changes) and SB-3 (recusal does not cover reassessment);
- one provenance defect, SB-7: the tested executable's manifest is stale, so its full manifest build fails. The publication commit's full manifest build passes.

Regression investigation (section K):

- **Restore ENOSPC** is a confirmed environment failure. It was reproduced with a full private `/tmp`, and the cause is that the restore test harness does not pass `TMPDIR` to its child process.
- **The other CP079 regressions did not reproduce** under adequate resources:
  - the C01 port collision;
  - the fetch and socket failures;
  - the AI video joining failure.
  Their mechanisms are narrowed with evidence, but they stay **unresolved test instability**. They are not passes.
- **Matrix result.** On the exact executable `526df6f`, on Node 22.22.0 and 22.23.5, the preserved matrix gives 240 executions, 239 passes and 1 failure (historical O1, F1/F6), with 234 distinct identities.
- **Builds.** Full plain builds pass 73/73 on both runtimes. Full manifest builds fail 73/74 on the executable (SB-7) and pass 74/74 on the publication commit on both runtimes.

| Item | Value |
| --- | --- |
| Implementation branch | `codex/prg05c-c03-licence-workforce-evidence-20261201` |
| Remote head (verified with `git ls-remote`) | `eb6418983c0f27c72411b951c1f20ef776706ee1` (CP079 publication) |
| Exact tested executable | `526df6fa4efe176fc251e219a7362e48fa4916b7` |
| Accepted CP078 (parent of `526df6f`) | `08eff83ca7e29cb9abde2622aac7f008167e41c0` |
| Accepted Slice A executable | `42f2a75decbac7312ae50a4ed7e7cda85bc1d9eb` |
| Accepted C02 | `e525cb8e4f9f59994247ba6eaf5220aae179f274` |
| Review branch | `claude/prg05c-c03-slice-b-acceptance-20261201` (from `eb64189`) |

### Finding classification

| ID | Finding | Classification |
| --- | --- | --- |
| SB-1 | A grant is not ended by a reviewer's role change, removal or deactivation. When re-promoted or re-admitted as administrator or manager, the reviewer regains the unexpired grant without a new grant. `revoked_membership_change` is manual only. | Non-blocking defect. Resolve before any route or decision writer. |
| SB-2 | The grantor's owner authority is checked only when the grant is created. A grant stays usable after its grantor is demoted. | Deferred architecture (central decision) |
| SB-3 | Recusal is keyed to one evidence identity. A reassessment of the same worker, category and jurisdiction under a new identity can be inspected by a reviewer who recused. | Non-blocking defect. Resolve before any decision writer. |
| SB-4 | A recusal receipt replays only while the same grant and evidence revisions are current, because target authority is checked first. The recusal persists and keeps inspection blocked. | Accepted |
| SB-5 | Inspection returns the stored historical C01 scope, with no indication of whether that scope is still current. | Deferred architecture |
| SB-6 | After a revocation, including `revoked_conflict`, the same reviewer and tuple can immediately receive a new grant. No conflict is remembered. | Deferred architecture |
| SB-7 | `SHA256SUMS.txt` at the tested executable `526df6f` is stale. It holds Slice A hashes for `src/c03-evidence.js` and `src/c03-schema.js` and omits the new files. As a result, `npm test -- --manifest` gives 73/74 and `verify:manifest` fails on the executable. Publication `eb64189` regenerates the manifest: 74/74 on both runtimes, and `verify:manifest` passes with 1,199 files. | Non-blocking defect (provenance). The runtime is identical. |
| SB-8 | Undisclosed relationships (family, outside representation) cannot be inferred. They rely on the declaration and recusal. | Accepted limitation |
| SB-9 | The CP078 F6 successor and the CP078 static C03-reader assertion fail on the current tree, only because of the new Slice B files. | Accepted. Historical assertions are unchanged and not counted as passes. F6 passes on its pin and is not broadened. A separate Slice B inventory assertion was added. |
| R-A | Historical O1, which fails only on the approved F1 routes plus the two C03 routes | Existing F1/F6 disposition retained (counted as a failure) |
| R-B | C01 test-server `EADDRINUSE` (CP079) | Unresolved test instability |
| R-C | Generic fetch and socket failures (CP079) | Unresolved test instability |
| R-D | Restore-drill `ENOSPC` (CP079) | Confirmed environment failure. The harness not passing `TMPDIR` on is a non-blocking test defect. |
| R-E | AI video project left in `joining` (CP079, Node 22.23.5) | Unresolved test instability |
| R-F | CP079 plain build 72/73 and manifest builds without receipts | Plain: confirmed environment failure (R-D); passes 73/73 here on both runtimes. Manifest: see SB-7. |
| U | Intermittent Urdu desktop onboarding browser finding (CP075) | Unresolved test instability, preserved. It passed in this run. |
| D1 | An external writer without the pragmas can replace receipts; audit hashes are checked for shape only | Existing release dependency |
| D2, P1, O4, E19 | Purchase tax and valuation; retention, deletion, legal holds and actor retention; scalability; legacy stock idempotency | Existing release dependencies (open) |
| SA | Source applicability and the future reviewer-decision architecture | Deferred architecture |

## A. Provenance

- **Remote head and ancestry.** The remote head is `eb64189` and its parent is `526df6f`. `08eff83` (CP078) is an ancestor of both.
- **Publication-only changes.** `526df6f..eb64189` changes only four files: `docs/programme/PRG05C-C03-CHECKPOINT-079.md`, `SHA256SUMS.txt`, `.claude/project-memory/CHECKPOINTS.md` and `PROGRESS.md`. No runtime file changes after the tested executable.
- **Executable changes (`08eff83..526df6f`).** These add `src/c03-review.js`, `src/c03-schema-v2.sql` and `qa/programme/c03-slice-b-foundation.test.mjs`, and modify `src/c03-schema.js` and `src/c03-evidence.js`. Section N gives the full inventory.
- **CP078 evidence.** It is byte-identical at both `526df6f` and `eb64189`. This covers the report, the three CP078 test files and `docs/programme/evidence/c78/`. The 49-path CP078 inventory reproduces.
- **C01 and C02 sources.** They are unchanged. Since the accepted Slice A executable `42f2a75`, the only changes under `src`, `scripts`, `saas` and `server.js` are the four C03 files. This is checked by `c03-slice-b-independent` test 6. Nothing under `qa/` changed except the added CP079 test, so no historical assertion was modified. `render.yaml` is unchanged.
- **Slice A authority and privacy.** The only change to the Slice A route module is its readiness check, which now accepts version 1 or 2 (`verifyC03Schema(db) === 1` became `Boolean(verifyC03Schema(db))`). Owner-only authority, the no-store header and the refusals are unchanged. The CP078 Slice A independent suite passes on the current executable in every behavioural assertion (section M).
- **Routes.** The route declarations in `src` are identical to `42f2a75`. `src/c03-review.js` is imported by no runtime module and no script; its only importer is the CP079 test. No production route exists for Slice B.
- **Fences.** Both populated-schema startup fences remain active (section J).
- **F1–F6.** The historical dispositions are intact:
  - F6 passes on its approved CP078 pin.
  - On the current tree, the F6 successor and the CP078 static reader assertion fail only on exact Slice A inventories that Slice B legitimately changes. They are reported as failures, not counted as passes, and F6 is not broadened.
  - New, separate inventory assertions for Slice B are in `c03-slice-b-independent` test 6.

## B. Schema

`src/c03-schema-v2.sql` adds four tables and twelve triggers, and changes the marker to version 2. The ten Slice A triggers, two indexes and five tables stay byte-identical. Verified:

- **Tables.**
  - `c03_review_grants`: candidate categories only, `manual_official` only, a `reviewer_user_id<>granted_by` check, and tenant-qualified foreign keys to `users`, `c03_subjects` and `audit_logs`.
  - `c03_review_grant_revisions`: adjacency, canonical UTC checks (GLOB plus a `strftime` round trip), `expires_at>effective_at`, and a 366-day bound in rounded milliseconds.
  - `c03_review_commands`: receipts with fingerprint version 1.
  - `c03_review_recusals`: composite references to the exact grant and evidence revisions, a reason enum, a unique key and a unique audit row.
- **Insert triggers.** They check the granting owner and the reviewer role; the linked worker user, archived and inactive workers, and organisation subjects; the exact audit row; overlap on revision 1; recorded-at within 300 s; that the recorder is an active owner and not the reviewer; shorten-only, terminal revocation and an immutable start; the receipt actor; and every recusal precondition.
- **Immutability.** No-update and no-delete triggers cover all four tables.
- **No outcome objects.** There is no decision, outcome, verified, exemption, URL, provider, attachment or eligibility object (test 6).

## C. Grant authority

Verified with `c03-slice-b-independent` tests 1 to 3.

- **Who can grant.** Only an active owner of the tenant. Another active owner can also grant.
- **Who can review.** Only an active administrator or manager of the same tenant.
- **Refused as reviewers**, with no write and no audit row: an owner, the grantor, an employee, a contractor, an invited or suspended manager, a foreign or unknown user, and the worker's linked login.
- **Refused as subjects:** archived, inactive, foreign and unknown workers, and workers without a C03 subject.
- **Delegation.** Administrators, managers and reviewers cannot grant, so there is no delegation.
- **Reciprocal grants.** A reviewer later promoted to owner cannot shorten or revoke its own grant and cannot inspect. An owner can never receive a grant, so no reciprocal grant is possible.
- **Organisation subjects and self-grants** are refused by the schema even for an authorised writer.
- **Exact binding.** Category, country, subdivision and method are bound exactly. Work eligibility, insurance, lower-case or unknown codes, other methods, source URLs, provider fields and extra properties are refused with 400.
- **Intervals.**
  - Timestamps must be canonical UTC with milliseconds. Eight non-canonical forms are refused for both bounds.
  - Intervals are half-open. An empty, reversed or already-expired interval is refused.
  - Exactly 366 days is allowed and 366 days plus 1 ms is refused. The SQL bound agrees with exact millisecond arithmetic for 2,000 random start times.
  - An overlap of 1 ms with a current or future grant for the same tuple is refused.
  - Adjacent half-open intervals, disjoint future grants and other tuples (subdivision, none, another reviewer) are allowed. Another owner cannot bypass the overlap check.
- **Shortening and revocation.**
  - Shortening needs the current revision and a strictly earlier expiry.
  - Shortening cannot reach or pass the start, extend the grant, keep the same expiry or move the start.
  - Shortening frees the remainder for a new adjacent grant.
  - Revocation is terminal. Direct reactivation or extension by an authorised writer is refused by the schema.
- **Current authority.** Every command, replay, inspection and recusal calls the supplied authorizer with the role read from the database. A refused session, a locked tenant, an expired owner or reviewer session, demotion through the team role route, removal through the team route, user deactivation and promotion to owner all remove authority before any receipt lookup. A demoted former owner cannot replay its own grant receipt.
- **Private service versus production route.** The service relies on the caller's live-session authorizer. Tests use a fixture modelled on `authorizeActiveWorkspaceSession`. Cookie handling, session age, the plan lock and the CSRF and origin checks of a future route cannot be tested until a route exists.

Findings (see the classification table):

- **SB-1.** A grant is not ended when the reviewer's membership changes. A reviewer demoted to employee and later re-promoted to administrator, or removed and re-admitted, regains the unexpired grant without a new grant. `revoked_membership_change` exists only as a manual reason.
- **SB-2.** The grantor's owner authority is checked only when the grant is created. A grant stays usable after its grantor is demoted.

## D. Scoped inspection

Verified with test 4.

- **What is returned.** Inspection returns data only for the exact current grant revision and the exact latest submitted evidence revision. The evidence must be for the granted worker, category and declared jurisdiction, and an explicit `none_declared` conflict statement is required.
- **Response fields.** The response has exactly `evidence_id`, `category`, `country_code`, `subdivision_code`, `config_revision`, `activity_key`, `location_key`, `revision` and `reviewAvailability: 'source_applicability_required'`.
- **Excluded from the response.** No issuer, masked reference, source reference, method, condition codes, dates, worker name, worker identifier or owner identifier.
- **Refusals.** Each of these returns the same `404 C03_UNAVAILABLE`:
  - a missing or different conflict statement;
  - another worker, another subdivision, unresolved jurisdiction, declared-only evidence or another category;
  - foreign-tenant or unknown evidence;
  - a stale grant revision or a stale evidence revision;
  - another manager, an owner or a foreign manager, or a manipulated tenant selector;
  - a future grant, a grant expired at its half-open end, a revoked grant or its earlier active revision;
  - an archived worker.
- **Categories.** All three candidate categories return the same fail-closed `source_applicability_required`.
- **Historical scope.** After the activity is removed from the current C01 configuration, inspection returns the stored historical scope unchanged. It does not say whether that scope is still current (SB-5).

## E. Conflict and recusal

Verified with test 5.

- **Exclusions.**
  - An author of any evidence revision cannot inspect or recuse. The test used a former owner who wrote a revision and was later made a manager and granted.
  - A worker login linked after the grant is excluded.
  - The grantor and owners are excluded.
- **Recusal command.**
  - It needs a structured reason (`representative_interest` or `other_conflict`) and the exact current revisions. A missing reason, an unknown reason, free text and stale revisions are refused.
  - It is idempotent per key. Another payload under the same key, or a second recusal for the same grant and evidence, is refused.
  - It is immutable.
  - It creates no outcome object: the set of `c03_*` tables is unchanged.
  - It blocks later inspection of that evidence under a shortened grant, a new grant identity issued after revocation, and later evidence revisions.
- **No override.** A different eligible reviewer can continue. The service exposes only `execute`, `inspect` and `recuse`, with no decision, override or withdrawal command.
- **Finding SB-3.** Recusal is keyed to an evidence identity. A reassessment under a new evidence identity, for the same worker, category and jurisdiction, is inspectable by the reviewer who recused on the earlier identity.
- **Detection limits.** The deterministic checks cover authors, the linked login, the grantor, owners and recorded recusals. Undisclosed relationships, such as a family member or an outside representative, cannot be inferred and rely on the declaration and recusal.
- **Recusal replay (accepted).** A recusal receipt replays only while the same grant and evidence revisions are current, because target authority is checked first. The recusal itself persists and keeps inspection blocked.

## F. Official verification boundary

Verified with test 6, together with the schema and service source:

- no decision writer, decision table, verified outcome or exemption outcome;
- no trusted URL field, provider call, `fetch`, attachment or object access;
- no C03 reference in any AI, assistant, allocation, eligibility or scheduling module;
- workforce, compliance, allocation and search responses unchanged (test 9);
- inspection always returns `source_applicability_required`, and no category or jurisdiction is approved automatically.

Source applicability and any future reviewer-decision architecture remain **deferred architecture**. They are distinct from the grant foundation implemented here.

## G. Receipts and audit

Verified with test 7.

- **Grant receipts.** They replay the original result after a lost acknowledgement, a later shortening and a revocation. Key case is canonicalised.
- **Refusals.** A conflicting payload, a malformed key and another owner using the same key are refused.
- **Key scope.** Keys are tenant-scoped. The recusal key namespace is separate from the grant namespace.
- **Audit rows.**
  - Grant actions write owner rows with metadata `{}` or `{revision}`.
  - Recusals write a reviewer-role row with `{grant_revision, evidence_revision}` only.
  - The chain verifies.
- **Injected failures.** Failures were injected at the grant, revision, receipt and recusal inserts using temporary triggers on the test connection. Each one rolls back every row and every audit row, and the chain still verifies.
- **D1.** On a disposable copy, a writer without the pragmas replaced a grant receipt's fingerprint. Database constraints do not authenticate external writers. This remains the open D1 release dependency.

## H. Concurrency

Verified with test 8, using independent OS processes against one database:

- overlapping grants: three rounds, each exactly one 201 and one 409;
- the same key from three processes: one identity;
- shorten versus revoke on the same revision: one 200 and one 409, and exactly two revisions;
- two recusals plus a concurrent inspection: one 201 and one 409; the inspection sees either the earlier or the later state and is refused afterwards;
- stale revision conflicts: one 200 and one 409;
- the chain verifies.

## I. Privacy and visibility

Verified with test 9. Grants, revisions, recusals, inspections and their audit rows are excluded from all of these:

- ordinary JSON export, audit JSON export and audit CSV export;
- live activity, owner and reviewer team activity, and the governance overview;
- the automation event aggregate;
- search and the reviewer's own staff views.

No C03 table is exported. Workforce, compliance, allocation and search responses are unchanged.

Static check (test 6): only `c03-evidence.js`, `c03-review.js` and `c03-schema.js` read C03 tables. The non-C03 modules that mention C03 are the same five as in CP078, for the filters and retention guards.

## J. Migration and restore

Verified with test 10, plus the CP078 Slice A suite on the current executable for the C02 fence.

- **Fresh installation.** It installs exactly nine tables, ten plus twelve triggers and the two indexes. It is idempotent. The Slice A installer refuses version 2.
- **Version 1 to version 2 migration.**
  - Slice A history and receipts are preserved, together with the installation time.
  - There is no backfill and no audit row.
  - The Slice A receipt still replays.
  - Failures injected at `before-create`, `created` and `before-verify` leave the exact version 1 schema.
- **Refusals.**
  - Each of these is refused by both the verifier and the installer: a missing trigger, an altered trigger, an extra index, a missing index, an unknown version, and a version 1 marker on version 2 objects.
  - Parent drift (a renamed `workers.user_id`) leaves nothing behind.
  - The accepted Slice A writer (`42f2a75`) treats version 2 as drift.
- **Startup.**
  - Populated version 1 and populated version 2 refuse startup. Empty version 2 starts.
  - Populated C02 still refuses startup (CP078 Slice A test 10 on the current executable).
- **Restore.**
  - A SQLite backup and a pinned Litestream v0.3.13 restore (SHA-256 checked) give identical rows and a verified chain.
  - Grant and recusal replays return the original results with no writes.
  - Restored files are fenced at startup.
- **Retention (P1).**
  - Worker erasure and account deletion still refuse.
  - Grant and recusal history survives removal of the reviewer's membership, because grants reference users, not memberships.
  - A referenced reviewer user cannot be deleted.
  - P1, including actor retention and legal holds, remains open.

## K. Regression failure investigation

Evidence is in `docs/programme/evidence/c80/`. These runs were used:

- `probe.sh`: CP079 and CP078 executables, ordinary conditions.
- `tmpfull.sh`: a private mount namespace where `/tmp` is a 2 MiB tmpfs filled to capacity and `TMPDIR` points to real disk, against a 4 GiB control.
- `diag.sh` and `diag2.sh`: diagnostics, run after the counted matrix.
- `final.sh`: the counted runs.

Nothing outside the namespace was mounted or changed. No workspace or evidence was deleted.

### A. Historical O1

The F1/F6 disposition is retained.

- On the current tree, O1 fails only on the six approved C02 routes plus the two C03 routes.
- On the CP075 pin, it fails only on the six F1 routes.
- The adaptive group's single failure on every run is this title. It is counted as a failure, never a pass.

### B. C01 test-server collision (`EADDRINUSE`)

This did not reproduce. Runs on the CP079 and CP078 executables: four ordinary adaptive groups, four in the full-`/tmp` and control namespaces, and two counted runs, all on both runtimes. None raised `EADDRINUSE`.

CP079 published no logs, so the exact failing test cannot be named from its evidence.

Mechanism found in `scripts/test-server.mjs`, unchanged since CP078:

- `freePort()` binds `127.0.0.1:0`, closes it, then passes the number to a child server, which binds `0.0.0.0` more than a second later.
- The window is a time-of-check to time-of-use race. The probe address differs from the bind address. There is no retry.
- A diagnostic holding the port shows the resulting failure: `server exited: … listen EADDRINUSE: address already in use 0.0.0.0:<port>`.

An experiment ruled out ordinary outbound loopback connections as the competitor. Over 300 trials with 300 connections each, no outbound connection took the freed port, on either runtime. This is consistent with Linux using different port parities for `bind(0)` and `connect()`.

What took the port in CP079 is not established. **Classification:** unresolved test instability, with a harness weakness identified. Product code is not implicated: no server code changed between CP078 and CP079.

### C. Fetch and socket failures

**Comparison.** Under equivalent ordinary conditions, CP078 (`42f2a75`) and CP079 (`526df6f`) give identical results: adaptive 86/87 with only O1, on both runtimes.

**Full `/tmp` ruled out.** With `/tmp` full, both executables still give 86/87. Exhausting `/tmp` does not produce the fetch failures.

**Keep-alive mechanism shown.** The CP079 selection that failed is the three C01 restore cases plus I9.

- Those C01 restore cases call `spawnSync` (Litestream restore) in loops, which blocks the test process's event loop while undici holds idle keep-alive connections. Node's default server `keepAliveTimeout` is 5 s.
- `diag/keepalive.mjs` runs against the real test server, makes one request, blocks the event loop for *B* ms, then makes a second request. The results are the same on both runtimes:

| Block | Failures |
| --- | --- |
| 3 s, 4.8 s, 5.1 s or 5.6 s | 0/6 |
| 7 s | 3/6, with `UND_ERR_SOCKET` (socket closed by the other side) |

- This matches CP079's own diagnostic, in which disabling loopback connection reuse made 4/4 pass.

**Interpretation.** The likely cause is long event-loop stalls in a slow environment, which hit the race between keep-alive reuse and the server closing idle sockets. Neither part is product code. It has not been proved that this is what happened in CP079. The periodic connection refusals CP079 reported are not explained.

**Classification:** unresolved test instability, with the mechanism demonstrated. These failures are not treated as harmless, and no pass is claimed for the CP079 runs.

### D. Restore `ENOSPC`

**Capacity.** Free space on `/tmp` was measured before every counted run: 27.4–27.5 GB.

**Cause found in the test.** `scripts/restore-drill.test.mjs` launches `scripts/restore-drill.mjs` with a fresh environment: `PATH`, `HOME`, `BACKUP_FILE_DIR` and `LITESTREAM_BIN` only. `TMPDIR` is dropped, so the child creates `/tmp/sp-restore-*` whatever `TMPDIR` the parent has. `scripts/test-server.mjs` likewise drops `TMPDIR` for server children.

**Reproduced.** With `/tmp` full and `TMPDIR` on real disk:

- Restore was 3/4 on both runtimes and on both the CP079 and CP078 executables.
- The failure was `litestream restore exited with 1`, writing `/tmp/sp-restore-…/restored.sqlite.tmp`. A `/tmp/sp-restore-*` directory was left; none appeared under `TMPDIR`.
- With a roomy `/tmp`, restore was 4/4. It was 4/4 again in every ordinary and counted run.

**Classification:** confirmed environment failure, not a product restore failure. The harness not passing `TMPDIR` on is a non-blocking test defect.

### E. AI video joining state

This did not reproduce:

- 2/2 in each counted run;
- 2/2 under a full `/tmp`;
- 2/2 in 12 controlled runs pinned to one CPU, both with and without two competing busy loops, on both runtimes.

The test's `until()` helper allows a fixed budget of about 40 refreshes at 700 ms intervals. A slower join can therefore end the wait in `joining`. That is a plausible timing mechanism, not a proven one.

CP079's initial Node 22.23.5 failure is preserved, and its 1/1 rerun does not replace it. **Classification:** unresolved test instability.

### F. Plain and manifest builds

Section L gives the full results. Summary:

- With adequate real `/tmp`, the plain build passes on both runtimes.
- The manifest build fails on the tested executable, deterministically, because its committed manifest is stale (SB-7). This was not an incomplete run: final exit receipts were captured.
- The same build passes on the publication commit, whose runtime is identical.

## L. Full build evidence

Run with `env -i`, npm 11.19.1, `TMPDIR` unset (real `/tmp`, about 27.5 GB free), `NODE_ENV` and `OPRUN_*` unset, and `SUPERPRO_SKIP_DOTENV=1`. Complete logs and final `exit=` receipts are in `evidence/c80/final/`.

| Build | Tree | Node 22.22.0 | Node 22.23.5 |
| --- | --- | --- | --- |
| `npm test` (plain) | executable `526df6f` | 73/73, exit 0 (13 m 23 s) | 73/73, exit 0 (13 m 14 s) |
| `npm test -- --manifest` | executable `526df6f` | 73/74, exit 1: `file manifest matches` (hash mismatch `src/c03-evidence.js`, `src/c03-schema.js`) | 73/74, exit 1: same |
| `npm test -- --manifest` | publication `eb64189` (runtime identical) | 74/74, exit 0 (13 m 8 s) | 74/74, exit 0 |
| `npm run verify:manifest` | `526df6f` / `eb64189` | exit 1 / exit 0 (1,199 files) | — |

Other checks on the executable (Node 22.22.0 unless stated):

- `verify:modules`: 66 modules, 0 problems.
- `check:site` and `smoke:test`: pass.
- `security:secrets`: 1,179 tracked files, clean.
- `memory:validate`: pass.
- `test:finance-ui`: 12.
- `test:ui`: 37 and `test:onboarding-ui`: 24, on both runtimes.
- Preservation audit against `234f56d`, tenant sweep and design catalogue: pass.
- `npm audit --omit=dev`: 0 vulnerabilities.
- PRG-05A/B browsers: 6, 5, 5 and 4.

## M. Reconciled test matrix

Reconciled by TAP identity (file and title) with `evidence/c80/reconcile.py`, output in `reconcile.json`. Rows overlap and are **not summed**.

**Preserved programme matrix** (exact CP077 and CP078 selection, exact executable):

| Runtime | Executions | Pass | Fail | Distinct identities | Distinct titles |
| --- | ---: | ---: | ---: | ---: | ---: |
| Node 22.22.0 | 240 | 239 | 1 (O1) | 234 | 234 |
| Node 22.23.5 | 240 | 239 | 1 (O1) | 234 | 234 |

- Group counts are identical on both runtimes: adaptive 86/87, backend 59/59, finance 53/53, foundation 15/15, queue 22/22, restore 4/4.
- The identities are identical across runtimes.
- Six onboarding titles repeat, because their files occur in two groups.
- This differs from CP079's 234/240 and 238/240: the other five failures CP079 recorded did not recur here (section K).

**Separate rows.** These are executions per runtime and are identical on both runtimes. "Overlap" counts identities shared with the matrix.

| Row | Tree | Result | Overlap |
| --- | --- | --- | ---: |
| Scoped O1 skip (`--test-skip-pattern=^O1:`) | executable | 3/3 | 3 |
| CP079 `c03-slice-b-foundation` | executable | 3/3 | 0 |
| CP079 focus (Slice A plus preserved C02 v7) | executable | 27/27 | 14 |
| C02 regression (cp074, activity context, cp068, foundation, durability) | executable | 14/14 | 9 |
| CP078 `c03-slice-a-independent` on current | executable | 9/10: only the static C03-reader inventory (SB-9); all behavioural assertions pass | 0 |
| CP078 F6 successor on current | executable | 0/1: exact changed-source inventory (SB-9) | 0 |
| CP078 design-draft probes | executable | 2/2 | 0 |
| **F6 successor on approved CP078 pin `08eff83`** | pin | **1/1** | 0 |
| Historical C02 route check on CP075 pin | pin | 1/1 | 0 |
| Historical O1 on CP075 pin | pin | 0/1 (approved F1 history) | 1 |
| Historical C02 route check on current | executable | 0/1: only the two C03 routes (F6) | 0 |
| Historical O1 on current | executable | 0/1: F1 plus the two C03 routes (F6) | 1 |
| **Claude `c03-slice-b-independent`** (new) | review tree, runtime identical | **10/10** | 0 |
| `ai-video-projects` (ordinary single execution) | executable | 2/2 | 0 |
| N5 and O1 browsers | executable | 6 and 6 | — |

**Other evidence**, diagnostic only and not counted:

- `probe.log`: adaptive and restore groups on CP079 and CP078, both runtimes, 86/87 and 4/4 everywhere.
- `tmpfull.log`: full `/tmp` versus control.
- `diag.log`, `diag/keepalive-*.txt`, `diag/port-race-*.txt` and `diag/eaddrinuse-rerun.txt`.

The first `eaddrinuse.mjs` run failed because of a wrong import path in the diagnostic script itself. It was corrected and rerun, and both runs are kept.

The CP079 failures are not replaced by these results. They remain recorded as CP079 observations.

## N. Changed-file inventory

Implementation, CP078 `08eff83` to the tested executable `526df6f`:

| Status | File |
| --- | --- |
| A | `qa/programme/c03-slice-b-foundation.test.mjs` |
| M | `src/c03-evidence.js` (one line: readiness accepts schema version 1 or 2) |
| A | `src/c03-review.js` |
| A | `src/c03-schema-v2.sql` |
| M | `src/c03-schema.js` |

From `526df6f` to `eb64189`, publication only: `docs/programme/PRG05C-C03-CHECKPOINT-079.md`, `SHA256SUMS.txt`, `.claude/project-memory/CHECKPOINTS.md` and `.claude/project-memory/PROGRESS.md`.

This review (from `eb64189`) adds only review files; there is no runtime change:

- `docs/programme/CLAUDE-PRG05C-C03-SLICE-B-ACCEPTANCE.md`
- `qa/programme/c03-slice-b-independent.test.mjs`
- `docs/programme/evidence/c80/`: launchers, logs, diagnostics and reconciliation
- memory and manifest updates

## O. Acceptance recommendation and outstanding dependencies

**Recommendation.** Accept the C03 Slice B private reviewer-grant foundation in its bounded engineering scope, subject to central acceptance. Mandatory requirements 1 to 7 and 9 are met. In requirement 8, D is a confirmed environment failure, and B, C and E are unresolved test instabilities that do not implicate product code.

**Conditions before any production route, decision writer or activation:**

1. Resolve SB-1. Either end or suspend grants when a reviewer's membership or role changes, or require a new grant after re-admission.
2. Resolve SB-3. Recusal should cover reassessments of the same subject, category and jurisdiction, or be recorded at subject level.
3. Correct SB-7 as a process rule: the tested executable must carry its own regenerated manifest, so that a full manifest build on the executable passes.
4. Decide SB-2, SB-5 and SB-6.
5. Harness follow-ups for Codex. They are test-only and recommended, not required here:
   - forward `TMPDIR` to `restore-drill` and test-server children;
   - make the test-server port selection collision-tolerant;
   - widen or make event-driven the AI video `until()` budget;
   - avoid long `spawnSync` blocks while keep-alive connections are open.

**Outstanding:**

- source applicability and the future reviewer-decision architecture (deferred);
- D1, D2, P1, O4 and E19 (open);
- E5, E17, E18 and the initial-registration timezone follow-ups;
- the unsupported financial-operation exclusions;
- the intermittent Urdu onboarding finding.

Both populated-schema startup fences remain active. C03 is not closed.

**Not authorised by this review:** runtime correction, Slice C or C04, a main merge, deployment, production migration, production data access, live provider operation, external communication, payment, deletion or expenditure.
