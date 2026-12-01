# Claude independent review: PRG-05C C03 v3 authority and conflict hardening (Checkpoint 082)

Reviewer: Claude (independent). Implementer: Codex. Date: 1 December 2026 (UTC).

## Summary

**Recommendation: accept the C03 v3 authority and conflict hardening, and the separate harness change, within their bounded scope**, subject to central acceptance. C03 is not closed.

- **SB-1, SB-2, SB-3, SB-6, SB-5 and SB-7 are resolved** for the private review foundation, and were independently verified.
- **The mandatory full-build gate passes.** On the exact frozen executable, with storage physically under `/tmp` (ext4, about 27.2 GB free before every build):
  - plain builds: 73/73 on Node 22.22.0 and 22.23.5;
  - manifest builds: 74/74 on both runtimes.
  The executable's committed manifest verifies 1,307 files.
- **No blocking defect was found.** There is one new non-blocking defence-in-depth finding (V3-1, under D1). Re-creating a worker record still escapes recorded conflicts; this is a worker-identity lifecycle dependency (W-1), not an implemented guarantee.
- **Proposed F7** is a current inventory successor for the SB-9 static assertions, for central approval. It is separately identified and does not broaden F6.

| Item | Value |
| --- | --- |
| Implementation branch | `codex/prg05c-c03-licence-workforce-evidence-20261201` |
| Remote head (verified with `git ls-remote`) | `bf4179398a5fc121713b52f605113a2c5b8ee706` (CP081 publication) |
| Exact tested executable | `e170d396cf796ae555bf7880cbf9964f6accb501` |
| Harness commit | `ca856543` (`ca85654`), parent of `e170d39` |
| CP080 independent acceptance | `5478d385f0d8b2637c3b2ad9c44e86e5edeb0882` |
| Review branch | `claude/prg05c-c03-v3-hardening-acceptance-20261201` (from `bf41793`) |

### Finding classification

| ID | Finding | Classification |
| --- | --- | --- |
| SB-1 | Reviewer authority changes permanently invalidate a bound grant | Accepted (resolved) |
| SB-2 | Grantor authority changes permanently invalidate that owner's grants only | Accepted (resolved) |
| SB-3 / SB-6 | Recusal and `revoked_conflict` bar the reviewer from the worker subject across evidence, categories, jurisdictions, grants, owners and re-admission | Accepted (resolved) |
| SB-4 | Recusal replay needs a live grant and the current revisions; owner receipts confer no reviewer authority | Accepted |
| SB-5 | `scopeStatus` continuity statuses | Accepted, with the documented physical-premises limitation; label-only changes not independently exercised (L-1) |
| SB-7 | The executable carries a regenerated manifest; full manifest builds pass | Accepted (resolved) |
| SB-8 | Undisclosed relationships cannot be inferred | Accepted limitation (unchanged) |
| SB-9 | The CP078 static C03-reader assertion and the F6 exact source inventory fail on the current tree only because of later C03 files | Historical assertions unchanged and counted as failures; **proposed F7** successor (section M) |
| W-1 | Conflicts follow the worker record. Archiving a worker and creating a new record for the same person allows a new grant to the recused reviewer. | Existing dependency: worker-identity lifecycle (deferred architecture) |
| V3-1 | `c03_grant_authority_events` has no insert guard. An authorised direct writer can append `bound` for a grant that never had one, such as a migrated predecessor, and so confer authority. | Non-blocking defect (defence in depth), tracked with D1 |
| V3-2 | The v3 grant-revision trigger checks the recorder's owner membership but not `users.status`. The service's live authorizer covers this. | Non-blocking (D1 scope; found by code reading only) |
| H-1 | The harness closes connections only for `s.call`. Tests that call `fetch` directly still hit the keep-alive stall failure: 3/6 at 7 s. | Non-blocking test defect |
| R-B, R-C, R-E | CP079 port collision, socket failures and AI video joining state | Unresolved test instability. They did not recur. Not resolved by absence. |
| R-D | CP079 restore `ENOSPC` | Confirmed environment failure. The harness now forwards `TMPDIR`. |
| CP081-B | CP081's 72/73 and 73/74 builds | Confirmed environment failure (no physical `/tmp` space). Passes here. |
| U | Intermittent Urdu desktop onboarding finding | Unresolved test instability (preserved) |
| D1, D2, P1, O4, E19 | External writers; purchase tax and valuation; retention, legal hold and actor retention; scalability; legacy stock idempotency | Existing release dependencies (open) |
| SA | Source applicability, reviewer decisions, conflict clearance, a production route | Deferred architecture |

## A. Provenance

- **Ancestry.** The remote head is `bf41793`. Ancestry is `5478d38` (CP080), then `ca85654` (harness), then `e170d39` (executable), then `bf41793` (publication).
- **Publication-only changes.** `e170d39..bf41793` changes only the CP081 report, `docs/programme/evidence/c81/` (64 files) and `SHA256SUMS.txt`. No runtime or test file changed after the executable.
- **Harness commit `ca85654`.** It changes only `scripts/test-server.mjs`, `scripts/restore-drill.test.mjs` and `scripts/ai-video-projects.test.mjs`.
- **Executable commit `e170d39`.** It changes `src/c03-review.js` and `src/c03-schema.js`, adds `src/c03-schema-v3.sql` and `qa/programme/c03-slice-b-hardening.test.mjs`, and updates `SHA256SUMS.txt`.
- **No other source changes.** No other file under `src/`, `saas/`, `server.js` or `render.yaml` changed since CP080. Under `scripts/`, only the three harness files changed.
- **CP078 and CP080 evidence** (reports, tests and evidence folders) is byte-identical at `e170d39` and `bf41793`.
- **Executable state.** It was clean at `e170d39` before every build. Its committed `SHA256SUMS.txt` matches the four C03 source files and verifies 1,307 files.
- **C01, C02 and Slice A behaviour is preserved.** On the executable:
  - the preserved matrix gives 239 of 240, the one failure being O1;
  - the CP079 focus passes 27/27 (Slice A and C02 v7);
  - C02 regression passes 14/14;
  - Slice A current gives 13/14, failing only the SB-9 static inventory;
  - the N5 and O1 browsers pass.
- **Routes.** The route multiset in `src` is identical to the accepted Slice A executable `42f2a75`. There is no new production route, and no runtime or script imports `src/c03-review.js` (F7 test).
- **Startup fences.** Both populated-schema startup fences remain active (section I; the CP078 Slice A suite on current covers C02).
- **F1–F6.** F6 passes on its approved CP078 pin. On the current tree, F6 and the CP078 reader assertion fail on exact source inventories only. They are not counted as passes and F6 is not broadened (section M).

## B. Schema

`src/c03-schema-v3.sql` defines the following. Every other C03 object stays byte-identical to version 2.

- **Event table.** The append-only `c03_grant_authority_events` table:
  - primary key on (tenant, grant, event);
  - event is `bound` or `invalidated`;
  - tenant-qualified foreign key to the immutable grant;
  - no-update and no-delete triggers.
- **Views.**
  - `c03_current_grant_authority` requires a `bound` event, no `invalidated` event, and the granting owner and the reviewer both currently active, with active accounts, in their required roles.
  - `c03_review_conflicts` projects recusals and `revoked_conflict` revisions onto (tenant, reviewer, worker subject).
- **Triggers.**
  - A bind trigger fires on grant insert.
  - A conflict trigger refuses a grant for a recorded (tenant, reviewer, subject).
  - Six authority triggers cover `memberships` and `users` insert, update and delete. Updates fire only on changes to identity, role, status or inception time (`created_at`) for memberships, and to identity or status for users.
  - The v2 grant-revision and recusal triggers are replaced. The overlap check now counts only grants with current authority, `active` revisions need current authority, and recusal requires current authority.
- **Fresh installation** gives 10 tables, 2 views, 32 triggers and 2 indexes, with marker version 3.

The authority events are derived facts. They are not audit records: no audit row is written when a grant is invalidated, and the audit chain verifies throughout. Grants, revisions, receipts and recusals keep their hash-chained audit associations.

**V3-1.** The event table has no insert guard. On a migrated version 2 copy, an authorised writer appended `bound` for the unbound predecessor grant, and inspection then returned 200. Ordinary application paths never do this, but the database does not prevent it. This is tracked with D1.

## C. Reviewer authority (SB-1)

Verified with `c03-v3-hardening-independent` test 1, on both runtimes.

**Changes that permanently invalidate a bound grant.** Each was made against a freshly bound grant, and authority was then restored to an active manager:

- demotion to employee and back, through the team role route;
- manager to administrator and back, through the route;
- administrator to manager and back, through the route, for an administrator reviewer;
- removal through the team route, then re-admission (the application's admission `INSERT`);
- suspension and reinstatement;
- user deactivation and reactivation;
- membership replacement with identical values (delete and insert);
- `INSERT OR REPLACE` with identical values;
- an `UPSERT` that changes the role and changes it back;
- promotion to owner and back;
- a membership inception-time change;
- several changes inside one transaction between two inspection requests.

For each one:

- exactly one `invalidated` event is appended;
- the view reports no authority;
- inspection, shortening and recusal are refused after restoration;
- no C03 audit row is written.

**Changes that do not invalidate:**

- same-value role, status and user-status updates;
- `UPSERT … DO NOTHING`, an identical-value `UPSERT` and `INSERT OR IGNORE`;
- the application's own password-reset, failed sign-in and lock-out, successful sign-in, MFA secret, MFA enable and disable, and e-mail verification statements;
- profile name and e-mail changes;
- a failed sign-in through `POST /api/saas/login` (HTTP 401);
- the same user's membership changes in another tenant. A user-level status change does invalidate in every tenant, as it should.

**Atomicity.**

- The invalidation is visible inside the changing transaction. If that transaction throws, the invalidation is rolled back with it.
- A rolled-back `SAVEPOINT` removal leaves no event.
- A statement refused by a constraint (a primary-key collision) leaves no event.
- Events cannot be updated or deleted.

**Private service versus production route.** The service relies on its caller's live-session authorizer (fixture as in CP080). Session, plan-lock and CSRF behaviour of a future route cannot be tested yet.

## D. Grantor authority (SB-2)

Verified with test 2. Each of these permanently invalidates only the grants made by the second owner:

- demotion to administrator and reinstatement;
- removal and re-admission;
- suspension and reinstatement;
- deactivation and reactivation;
- membership replacement.

In each case:

- The first owner's concurrent grant stays bound and usable.
- Grant, revision, receipt and recusal history is unchanged.
- The invalidated grant cannot be inspected, recused, or shortened by either owner.
- The reinstated owner replays its original grant receipt unchanged, but the receipt confers no reviewer authority: inspection is still 404.
- A fresh eligible grant by the reinstated owner is created and usable.
- An invalidated grant can still be revoked under current owner authority. Ordinary revocations created no conflict: a later grant was accepted.

## E. Conflict persistence (SB-3 and SB-6)

Verified with test 3.

**What a recusal blocks.** After the reviewer recused on one evidence identity:

- An existing active grant in another category is blocked at inspection.
- New grants are refused with 409 for: the same scope, another category, another subdivision, no subdivision, a future interval, and another granting owner.
- The service refuses inspection of a later revision, a reassessment identity and another jurisdiction.
- Removing and re-admitting the reviewer does not help: grants in any category are still refused.
- The schema also refuses a conflicted grant written directly by an authorised writer.

**What it does not block.** These still work: another reviewer for the same worker, the same reviewer for another worker, and the same user in another tenant. Conflicts are tenant-bound.

**SB-6.** A `revoked_conflict` revision, with no recusal, has the same effect. A `revoked_by_owner` revision does not create a conflict.

**No clearance.** Recusals and revisions cannot be updated or deleted. There is no clearance, override or expiry object, and the service has only `execute`, `inspect` and `recuse`.

**W-1 (dependency).** Conflicts follow the worker record (`subject_id`), not the person. After archival, a new worker record for the same person received a grant (201) for the recused reviewer. The archived record's conflict remains. Reliable person continuity needs an approved worker-identity lifecycle. It is not an implemented guarantee.

Undisclosed relationships still depend on the declaration and recusal (SB-8).

## F. Scope continuity (SB-5)

Verified with test 4, through real C01 interview, operating-context and rollback routes:

| Change | `scopeStatus` |
| --- | --- |
| Initial | `current_scope` |
| Another activity declared | `current_scope` |
| Location order reversed | `current_scope` |
| Model changed | `historical_or_changed` |
| Model then restored | `historical_or_changed` (the restored head does not erase the change) |
| New evidence identity pinned after that | `current_scope` |
| Its location's region changed | `historical_or_changed` |
| Location removed | `removed_scope` |
| Location restored | `historical_or_changed` |
| Third evidence identity: payer changed | `historical_or_changed` |
| C01 rollback to its pinned head | `historical_or_changed` |
| Activity removed from the configuration | `removed_scope` |

Malformed or contradictory history was tested on a disposable copy, because configuration history is immutable in place. A fresh evidence identity at `current_scope` was used, and each corruption was then reversed:

| Corruption of the pinned revision | Result |
| --- | --- |
| Malformed JSON | `unresolved_applicability` |
| Missing activities | `unresolved_applicability` |
| Invalid operating context | `unresolved_applicability` |
| Unknown pack for the activity | `unresolved_applicability` |
| Site state `unknown` | `unresolved_applicability` |
| Conflicting model | `unresolved_applicability` |

- **Disclosure.** The response adds only `scopeStatus` to the CP080 allowlist. No other activity, location, pack, payer or label appears. `reviewAvailability` is always `source_applicability_required`, so no status implies regulatory applicability.
- **Limitation (preserved).** Identical recorded attributes cannot establish that the physical premises are the same.
- **L-1.** Label-only edits and shared-pack identity changes were not exercised through routes. From code reading, the fingerprint excludes labels and uses C01 pack-identity history.

## G. Receipts and audit

Verified with tests 2, 5 and 7.

- **Grant receipts.**
  - They replay the original result after the reviewer's grant is invalidated.
  - A conflicting payload and another owner using the same key are refused.
  - The same key in another tenant is independent.
  - A demoted former owner cannot replay: authority is checked before replay.
- **Authority events.**
  - Each v3 grant has exactly one `bound` event.
  - Events must reference an existing grant in the same tenant, accept only `bound` and `invalidated`, and are unique per grant and event.
  - No authority event appears in `audit_logs`, and the chain verifies.
- **Migration and restore.** A predecessor grant's receipt replays after migration. Restored databases replay grant and recusal receipts without writes.
- **D1.** External-writer limitations remain: V3-1 here, and the CP080 receipt-replacement finding.

## H. Concurrency

Verified with test 6, using independent OS processes against one database, three rounds where stated. Both orderings were observed.

| Race | Results | What was checked |
| --- | --- | --- |
| Grant creation vs demotion of the reviewer | 404, 404, 201 | No usable grant remained after the demotion |
| Inspection plus shortening vs a role change | `[404,409]`, `[404,200]`, `[200,409]` | Always exactly one invalidation; revision count consistent; always refused afterwards |
| Recusal vs regrant in another category | 201, 409 | A regrant that wins is blocked at inspection by the conflict |
| Conflict revocation vs inspection | 200, 404 (a development run gave 200, 200) | Later grants for the reviewer and subject are refused |

The audit chain verifies after every race.

## I. Migration and restore

Verified with test 7.

- **Fresh installation.** It is exact and idempotent. The Slice A and version 2 installers refuse version 3.
- **Version 1 to version 3, and version 2 to version 3.**
  - Failures injected at `before-create`, `created` and `before-verify` leave the exact predecessor.
  - History and receipts are preserved, together with the installation time.
  - There is no audit row and no authority event, so no authority is fabricated.
  - The Slice A receipt replays.
- **Version 2 predecessor grant after migration.**
  - Its receipt replays.
  - Inspection, recusal and shortening are refused.
  - A fresh grant overlapping it is accepted and usable.
  - It can still be revoked.
- **Old writers.** The version 2 writer (CP080 pin) and the version 1 writer (`42f2a75`) both treat version 3 as drift.
- **Drift.** Each of these is refused by both the verifier and the installer: a missing view, an altered view, a missing trigger, an altered trigger, an extra index, a missing index, an unknown version, and a version 2 marker on version 3 objects.
- **Startup.**
  - Populated version 3 (from version 1 or version 2) refuses startup. Empty version 3 starts.
  - Populated C02 still refuses (CP078 Slice A test 10 on current).
- **Restore.**
  - A SQLite backup and a pinned Litestream v0.3.13 restore (SHA-256 checked) give identical rows and events and a verified chain.
  - The invalidation survives the restore.
  - Grant and recusal replays need no writes.
  - Restored files are fenced at startup.
- **No automatic migration.** Startup installs nothing, and there is no production activation.
- **P1.** Worker erasure and account deletion still refuse, and a referenced reviewer user cannot be deleted. P1, including retention, legal hold and actor retention, stays open.

## J. Harness review (`ca85654`)

**`TMPDIR` forwarding.** Both `restore-drill` and test-server children now receive `TMPDIR` from `os.tmpdir()`. Restore passed 4/4 in every run, with `/tmp` on ext4.

**Port collision retry.** `freePort` now probes the same default address family the server binds. `startServer` retries only when all of these hold:

- no explicit `PORT` was given;
- the child exited;
- its log contains `Error: listen EADDRINUSE:`.

It retries at most twice. Diagnostic: an occupied explicit port fails once with `code EADDRINUSE` after about 1 s, with no retry. Every retry starts a new child with a new random readiness token, so readiness is still authenticated through IPC per child.

**Loopback connections.** `s.call` sends `connection: close`. It performs one `fetch` and never retries.

| Check across six 7 s event-loop stalls | Requests | Connections | Failures |
| --- | ---: | ---: | ---: |
| Through `s.call` | 12 | 12 | 0 |
| Raw `fetch` (not routed through `s.call`) | 12 | 9 | 3, `UND_ERR_SOCKET` |

**H-1.** Raw `fetch` keeps the old behaviour, so only harness-routed requests are protected.

**AI video.** The test now has a bounded 90-second deadline with an explicit `assert.fail`. It asserts that each refresh returns 200, and its terminal-status assertions are unchanged. It passed 2/2 on both runtimes.

**Earlier failures.** The earlier intermittent failures (R-B, R-C, R-E and the Urdu finding) did not recur. This does not classify them as resolved.

## K. Full-build evidence (mandatory)

Run with `env -i`, npm 11.19.1, `TMPDIR` unset, `NODE_ENV` and `OPRUN_*` unset, and `SUPERPRO_SKIP_DOTENV=1`. `/tmp` is the ext4 root filesystem `/dev/vda`, not tmpfs. Before every build the script recorded:

- the executable SHA;
- a clean `git status`;
- `findmnt`;
- `df`;
- `verify-manifest`, which passed for 1,307 files each time.

Complete logs and final `exit=` receipts are in `evidence/c82/builds/`.

| Build on `e170d39` | `/tmp` free before | Node 22.22.0 | Node 22.23.5 |
| --- | --- | --- | --- |
| `npm test` | 27.26 GB / 27.23 GB | **73/73, exit 0** (142 contract files pass) | **73/73, exit 0** |
| `npm test -- --manifest` | 27.25 GB / 27.22 GB | **74/74, exit 0** | **74/74, exit 0** |

- The three preview assertions blocked in CP081 passed unmodified inside the contract stage: synthetic preview diagnostics, symlink escape protection and safe real preview startup.
- No preview check was weakened, nothing was redirected outside `/tmp`, and the executable was not modified.
- CP081's 72/73 and 73/74 results are therefore a confirmed environment failure, caused by no physical `/tmp` space.

## L. Regression matrix

All runs were on the exact executable unless a pin is named. The final runs were strictly sequential (`evidence/c82/final.sh`), with real `/tmp` and every historical fixture configured before execution. That included `PRG04_ORIGINAL_TREE`, the CP075, CP078 and CP080 pins, and `OPRUN_CP080_REVIEW_MODULE`.

Results were reconciled by TAP identity (`reconcile.py`, output in `reconcile.json`). Rows overlap and are **not summed**.

**Preserved programme matrix:**

| Runtime | Executions | Pass | Fail | Distinct identities | Distinct titles |
| --- | ---: | ---: | ---: | ---: | ---: |
| Node 22.22.0 | 240 | 239 | 1 (O1, F1/F6) | 234 | 234 |
| Node 22.23.5 | 240 | 239 | 1 (O1, F1/F6) | 234 | 234 |

- Groups on each runtime: adaptive 86/87, backend 59, finance 53, foundation 15/15 (with its exact PRG-04 fixture on the first execution), queue 22, restore 4.
- The identities are identical across runtimes.
- CP081's initial foundation run, which lacked its fixture (14/15), is retained in CP081's evidence and is not overwritten.

**Separate rows.** These are identical on both runtimes. "Overlap" counts identities shared with the matrix.

| Row | Tree | Result | Overlap |
| --- | --- | --- | ---: |
| Scoped O1 skip | executable | 3/3 | 3 |
| **CP081 six-test suite** (`c03-slice-b-hardening`) | executable | **6/6** | 0 |
| CP079 v2 foundation | CP080 pin | 3/3 | 0 |
| CP080 v2 independent | CP080 pin | 10/10 | 0 |
| CP079 v2 foundation | executable | 0/3: requires schema version 2; version-specific (M) | 0 |
| CP080 v2 independent | executable | 0/10: requires schema version 2; version-specific (M) | 0 |
| CP079 focus (Slice A plus C02 v7 successors) | executable | 27/27 | 14 |
| C02 regression | executable | 14/14 | 9 |
| Slice A current (Codex plus CP078 independent) | executable | 13/14: SB-9 reader inventory only | 0 |
| CP078 design probes | executable | 2/2 | 0 |
| **F6 successor on approved CP078 pin** | pin | **1/1** | 0 |
| F6 successor on current | executable | 0/1: SB-9 inventory | 0 |
| Historical C02 route check on CP075 pin | pin | 1/1 | 0 |
| Historical O1 on CP075 pin | pin | 0/1 (approved F1 history) | 1 |
| Historical C02 route check on current | executable | 0/1: the two C03 routes (F6) | 0 |
| Historical O1 on current | executable | 0/1 (F1 plus F6) | 1 |
| **Claude `c03-v3-hardening-independent`** (new) | review tree, runtime identical | **8/8** | 0 |
| `ai-video-projects` | executable | 2/2 | 0 |
| N5 and O1 browsers | executable | 6 and 6 | — |
| `test:ui` and `test:onboarding-ui` | executable | 37 and 24 | — |

**Other checks** on the executable, Node 22.22.0:

- `verify:modules`: 66 modules, 0 problems.
- `check:site` and `smoke:test`: pass.
- `verify:manifest`: 1,307 files.
- `security:secrets`: 1,288 tracked files, clean.
- `memory:validate`: pass.
- `test:finance-ui`: 12.
- Preservation audit against `234f56d`, tenant sweep and design catalogue: pass.
- `npm audit --omit=dev`: 0 vulnerabilities.
- PRG-05A/B browsers: 6, 5, 5 and 4.

Synthetic restore was covered by the restore group (4/4) and by v3 test 7 (SQLite backup and pinned Litestream).

**No new failure appeared.** Every failure above is either a historical assertion under its approved disposition (O1, the CP075 C02 route check on current) or a version-specific or SB-9 inventory expectation explained in section M. The Urdu finding did not recur and stays open.

**Race outcomes on Node 22.23.5:**

| Race | Results |
| --- | --- |
| Grant vs demotion | 404, 404, 201 |
| Inspection plus shortening vs a role change | `[404,409]`, `[200,409]`, `[404,200]` |
| Recusal vs regrant | 201, 409 |
| Conflict revocation vs inspection | 200, 404 |

## M. Historical assertion dispositions

- **F1 to F6 are unchanged and not broadened.** O1 remains a counted failure under F1/F6. The historical C02 exact-route check passes on its CP075 pin. F6 passes on its CP078 pin.
- **Version 2 suites.** CP079 `c03-slice-b-foundation` and CP080 `c03-slice-b-independent` pass on the CP080 pin (3/3 and 10/10). On the current executable they fail (0/3 and 0/10), because the service requires schema version 3 (`verifyC03Schema === 3`). These are version-specific expectations, recorded as failures and not counted as passes. The behaviour they covered is re-covered for version 3 by the CP081 suite and test 1 to 8.
- **SB-9.** The CP078 `c03-slice-a-independent` reader assertion (13/14 overall with `c03-slice-a`) and the F6 exact changed-source inventory still fail on the current tree, only because of later approved C03 files.
- **Proposed F7, for central approval.**
  - **Scope:** exactly those two static inventory assertions, on trees after CP078 that contain approved C03 review files.
  - **Successor:** `qa/programme/c03-v3-hardening-independent.test.mjs` test 8. It asserts:
    - a route-declaration multiset identical to `42f2a75`, with more than 800 declarations;
    - changed `src`, `saas` and `server.js` paths since `42f2a75` are exactly the five C03 files;
    - changed paths since CP080 are exactly the three CP081 files;
    - C03 tables are read only by `c03-evidence.js`, `c03-review.js` and `c03-schema.js`;
    - the same five non-C03 modules as before reference C03;
    - no runtime or script imports the review service;
    - the fail-closed source checks.
  - **What F7 does not do:** the historical assertions keep running unmodified on their pins, and F7 does not alter F6.

## N. Changed-file inventory

| Commit range | Status | File |
| --- | --- | --- |
| `5478d38..ca85654` (harness) | M | `scripts/ai-video-projects.test.mjs` |
| | M | `scripts/restore-drill.test.mjs` |
| | M | `scripts/test-server.mjs` |
| `ca85654..e170d39` (executable) | M | `SHA256SUMS.txt` |
| | A | `qa/programme/c03-slice-b-hardening.test.mjs` |
| | M | `src/c03-review.js` |
| | A | `src/c03-schema-v3.sql` |
| | M | `src/c03-schema.js` |
| `e170d39..bf41793` (publication) | A | `docs/programme/PRG05C-C03-CHECKPOINT-081.md` |
| | A | `docs/programme/evidence/c81/*` (64 files) |
| | M | `SHA256SUMS.txt` |

This review (from `bf41793`) adds review files only; there is no runtime change:

- `docs/programme/CLAUDE-PRG05C-C03-V3-HARDENING-ACCEPTANCE.md`
- `qa/programme/c03-v3-hardening-independent.test.mjs`
- `docs/programme/evidence/c82/`: launchers, build logs, TAP output, diagnostics and reconciliation
- memory and manifest updates

## O. Acceptance recommendation and remaining dependencies

**Recommendation.** Accept, subject to central acceptance:

- the C03 v3 authority and conflict hardening (`e170d39`), as a bounded private foundation;
- the harness change set (`ca85654`).

All mandatory requirements pass, including the full-build gate. Approve F7 separately if central review agrees.

**Before any production reviewer route, decision writer or activation:**

- decide W-1 (worker-identity lifecycle continuity for conflicts);
- consider guarding event inserts (V3-1) and adding the users-status check (V3-2);
- extend connection handling to raw `fetch` in tests, or avoid long synchronous blocks (H-1).

**Remaining:**

- source applicability, reviewer decisions, conflict clearance and a production route (deferred);
- D1, D2, P1, O4 and E19 (open);
- E5, E17, E18 and the initial-registration timezone follow-ups;
- the unsupported financial-operation exclusions;
- R-B, R-C, R-E and the Urdu onboarding finding (unresolved instability).

Both populated-schema startup fences remain active. C03 remains open.

**Not authorised:** runtime correction, Slice C, a main merge, deployment, production migration, production data access, provider operations, external communication, payment, deletion or expenditure.
