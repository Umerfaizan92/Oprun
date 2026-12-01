# CLAUDE PRG05C-C03 Checkpoint 098: Independent Engineering Review of the CP097 Private Worker Identity Service

Reviewer: Claude (independent). Owner: Faizan. Date: 2026-12-01 (UTC).
Branch: `claude/prg05c-c03-private-worker-identity-review-098`. Reviewed publication: `94a4ed3dc15e83d06171cbd76d0d405a5fc1337d`.
Evidence: `docs/programme/evidence/c98/`.

**Recommendation: 2. Return a precise correction assignment to Codex** (section P). The bounded service passes its
focused tests, full verification and the engineered durable gate on both runtimes. Four engineering blockers remain:
1. The plan's required multi-process publisher and adjudicator race cannot be run through the supported API.
2. Two of the plan's stated database guards are missing (roster-to-workers and successor-prior-finalised).
3. The case outcome is not checked against the reviewed candidate dispositions, which the CP097 report says are verified.

Each blocker has a small, local correction. No architecture change is needed.

No Codex-owned implementation file was modified. All tests, probes and scripts in this review are Claude-owned and
separately named. The test-only context adapter used here is a fixture, not production authentication. No
representative authority model was implemented, no application writer was modified, and no timeout, threshold or
durability mode was changed or selected. D1, D2, P1, PRG08, O4 and E19 remain open. V3-1, V3-2, H-1 and L-1 are
preserved. V-10 remains unmeasured.

## A. Provenance

| Item | Commit | Verified |
|---|---|---|
| Baseline | `8703ca4d5c7355559cb2ebe08c4e19a1c2877bc3` | Clean pinned worktree |
| CP096A | `554bdace` | Ancestor of publication |
| CP097 plan | `1466fd66` | Plan only; precedes implementation commits `ba15aac`, `d365a09`, `bc4a675` |
| Tested runtime | `bc4a675e` | `src`, `qa`, `scripts`, `saas` trees identical to `94a4ed3` |
| Publication | `94a4ed3dc15e83d06171cbd76d0d405a5fc1337d` | Head of `codex/prg05c-c03-private-worker-identity-20261201`; review branch created from it |

- From `554bdac` to `94a4ed3`: 69 files changed, all additions (6,793 insertions, 0 deletions). Earlier evidence and
  `render.yaml` are unchanged.
- Runtime additions are only `src/worker-identity-schema.sql`, `src/worker-identity-schema.js` and
  `src/worker-identity.js`, plus one test, `qa/programme/worker-identity.test.mjs`.
- No runtime, `saas` or script module imports the identity files. They import only each other. Application
  startup does not call the installer.
- The route multiset is identical to `42f2a75` and `8703ca4`. The only route containing "identity" is the
  pre-existing `post /api/operator/workspace-identity`.
- The historical pins used for dispositions were all clean worktrees:

  | Name | Commit |
  |---|---|
  | baseline | `8703ca4` |
  | CP078 | `08eff83` |
  | CP080 | `5478d38` |
  | CP079 | `526df6f` |
  | C02 V3 | `be97ef7` |
  | C02 V4 | `130e7ec` |
  | C02 V5 | `93b52c4` |
  | C02 V6 | `121979b` |
  | Slice A | `42f2a75` |

## B. Environment

Recorded in `evidence/c98/preflight.txt`.

- Runtimes: Node 22.22.0 (`/home/claude/node2222`) and 22.23.5 (`/opt/node22`), with npm 11. `package.json` and
  the lockfile are byte-identical to the publication.
- SQLite: the service uses `better-sqlite3` 12.4.1, which bundles SQLite 3.50.4 on both runtimes. `node:sqlite`
  reports 3.54.1 on 22.23.5, but the service does not use it.
- Browsers: Playwright 1.62.1 with browsers in `/opt/pw-browsers`.
- Litestream: v0.3.13 (amd64). Its SHA-256 `eb75a3de…818ba0` matches the pinned value. The binary is git-ignored
  and not committed.
- Host: 2 CPUs and 8.41 GB memory. Scratch storage is `/tmp` on ext4 `/dev/vda` (virtio, write-back cache), with
  about 27.1–27.4 GB free throughout. This is adequate durable scratch for the preview preflight. No unrelated files
  or historical evidence were deleted to create space.

## C. Focused reproduction

`node --test qa/programme/worker-identity.test.mjs` gives **9/9, exit 0 on both runtimes**
(`evidence/c98/repro/focused-{22220,22235}.{tap,exit}`).

The assertions exercise the actual service and are not tautological. However, the suite does not cover the gaps in
sections H, I and P: rows written directly by the trusted writer, the outcome-to-dispositions binding, and racing
processes. Those gaps are why the independent probes were needed.

## D. Historical regression dispositions

The pinned selection gives 43/48 on both runtimes, with the same 5 failures CP097 reported
(`selection/candidate-*.tap`).

The first selection run had no historical pin variables (`OPRUN_C02_V3_TREE`, `V5_TREE`, `V6_TREE`) and gave 38/48
on 22.22.0. The 5 extra failures there were environment errors (category D). That run is preserved in
`selection/env-missing-pins/` and was repeated with the pins set.

| Test | Baseline `8703ca4` | Own pin | Category | Disposition |
|---|---|---|---|---|
| F6 | Fails at the changed-file list assertion | Passes at CP078 `08eff83` | **C**, obsolete source inventory | Pre-existing. Its route assertions pass on the candidate. No successor needed: the route multiset check is carried in the F7 successor. |
| CP079 × 3 | 0/3, 404 where 201 expected | 3/3 at `526df6f` | **B**, superseded schema assumption (C03 v2 grant model replaced by v3) | Pre-existing. Covered by the passing v3 hardening tests. |
| F7 | Passes | — | **C + B**, introduced by CP097 | The changed-file lists are obsolete, and the rule "C03 tables read only by C03 modules" is superseded only by the identity instrumentation map in `worker-identity-schema.js`, which names three `c03_*` tables. No runtime regression (not category A). |

The F7 successor is `qa/programme/c03-f7-identity-successor.test.mjs` (Claude-owned, separately named; the
historical test is not modified). It passes 1/1 on both runtimes. Its header lists the exact differences from F7
(D1–D3).

It adds these checks:
- the route multiset equals `42f2a75` and `8703ca4`;
- only the three identity files have been added since the baseline;
- nothing outside those files imports them;
- the identity code (with comments stripped) contains no `process.env`, HTTP, fetch, express, request or response
  objects, eligibility logic, or model-provider calls;
- `wi_*` tables are written only by the identity modules.

Four initial runs of the successor failed on my own over-broad expectations (a bare `c03_` match, a route containing
"identity", "provider" in a comment, `eligiblePublication`). They are preserved in
`historical/f7-successor-initial{,2,3,4}-*`.

**No category A runtime regression was found.**

## E. Full verification

`node scripts/verify-all.mjs` was run in a clean detached worktree at `94a4ed3`
(`evidence/c98/verify/{plain,manifest}-{22220,22235}.{txt,exit}`).

| Runtime | Plain | `--manifest` |
|---|---|---|
| 22.22.0 | **73/73**, exit 0 | **74/74**, exit 0 |
| 22.23.5 | **73/73**, exit 0 | **74/74**, exit 0 |

The preview preflight passed on the durable `/tmp` scratch. No preview assertion was weakened and contract
verification was not bypassed. `qa/reports/tenant-sweep.json`, which the runs regenerate, was restored, and the
verification worktree is clean.

## F. Installer and disabled boundary

Probe 1 (`independent.test.mjs`) passes on both runtimes. The installer refuses each of the following:
- the service while disabled (the default);
- an arbitrary existing file;
- an attached database;
- pre-existing TEMP objects;
- installation inside an open transaction;
- a second installation;
- an attached database added after installation.

Drift (probe 2): each of the following makes every identity operation fail closed while ordinary application writes
continue:
- an altered, missing or unexpected trigger;
- a TEMP trigger;
- a TEMP table;
- an indirect clock writer;
- an application column migration.

One side effect: the altered-trigger tamper also blocked material application writes through the clock-sequence
guard. That is a consequence of the tampering, not a defect.

## G. Publication integrity

Probes 3 to 5 run against the actual publisher. Probe 5 is the race probe.

- P1–P6 and PB1–PB3 are refused on both runtimes.
- A non-material application change between staging and publication still publishes. A material change makes the
  staged capture stale.
- There is no stale fallback for "current".
- **SIGKILL inside the staging transaction** leaves 0 staged rows and no capture row. **SIGKILL inside the
  publication transaction** leaves no publication. In both cases integrity checks pass, the prior publication is
  preserved, and the write lock is free afterwards.
- **OS publisher races could not be run.** A second connection or process opening the same scratch file cannot
  obtain the writer function. The refusals are "identity isolated installation required", "disabled" and "no such
  function: wi_test_writer". CP097 itself lists the engineered multi-process publisher race as open (WI-08), and
  the supported API gives no way to close it. See blocker A1.
- **Omitted database guard:** a trusted writer can close a roster containing fabricated worker identifiers. The
  `wi_roster` rows at `worker-identity-schema.sql:9-14` have no association with `workers`, and the `wi_roster_close`
  trigger (`:60-62`) checks the closure count only against `wi_roster`, not against the tenant's workers. The
  service catches the mismatch later ("roster instrumentation mismatch", `worker-identity.js:105,197`), but the
  database does not enforce it. See blocker A2.

## H. Authority and audit

Probe 6 passes on both runtimes.

**Refusals that hold:**
- Sessions: a foreign tenant, an expired session, and another user's session.
- Appointment issuance:
  - with an extra field;
  - by a manager;
  - to a member;
  - to oneself;
  - with the review due after expiry;
  - for longer than a year.
- Requester equal to reviewer.
- Membership deletion, reinstatement and role change.
- Organisation suspension and reactivation.
- Appointment expiry and review-due.
- A conflicting replay, and a replay after account loss.
- Trusted-writer substitutions:
  - the wrong audit action;
  - an appointment by a non-owner;
  - a reused audit event;
  - mutation of an immutable appointment;
  - a review whose requester equals its reviewer.

The per-subject generation progresses correctly (1, 1, 2), and the audit chain verifies.

**Gaps:**
1. **Absolute session age.** A session with a far-future `expires_at` and an ancient `created_at` is accepted. The
   application rejects such sessions through `sessionTooOld` (`server.js:2274`), but the identity context check
   (`worker-identity.js:31-37`) tests only `expires_at`. This is classified as an activation blocker under the
   production authentication boundary (C1), because the context adapter is test-only.
2. **Backdated appointment.** A trusted writer can insert a backdated appointment row. This is within D1 (the raw
   production writer boundary) and stays open.
3. **Decision disposition unbound.** A decision finalised with disposition `supported` when every candidate was
   refused is accepted. See A4.
4. **Foreign-key path not isolated.** The wrong-reviewer-generation and issuer-mismatch substitutions were refused
   by `UNIQUE(review)` before the foreign key could be exercised. The refusal is correct, but the foreign-key path
   itself is untested (B4).

## I. Candidate accounting

Probe 7 passes on both runtimes.

**Refusals that hold:**
- a foreign candidate;
- an invalid vocabulary value;
- a missing or unresolved candidate at finalisation;
- every post-final INSERT, UPDATE, DELETE, REPLACE and UPSERT;
- the service's successor rules;
- a roster that grew;
- loss of authority before finalisation.

**Omitted database guard:**
- **Problem:** a trusted writer can insert a successor review whose `prior` review is not finalised.
  `wi_review.prior` references `wi_review` (`worker-identity-schema.sql:128,137`), not `wi_final`, and no trigger
  requires the same subject or a different reviewer.
- **Requirement:** the CP097 report (`PRG05C-C03-CHECKPOINT-097.md:42`) says successor reviews require a finalised
  predecessor.
- See blocker A3.

V-10 (human review quality) remains unmeasured.

## J. Lifecycle and representative boundaries

Probe 8 passes on both runtimes.

**Lifecycle edges:**
- Representative claims are refused. No representative model was invented.
- Inadmissible and withdrawal work from intake, open and disputed.
- `distinct` and `continuity` work. Continuity is refused when unanchored, and both are refused without a review.
- Dispute works. Receive while disputed is refused. Join works.
- A hold survives withdrawal.
- The prior-adjudicator conflict is enforced.
- `correct` and `correct_distinct` work.

**Retirement:**
- Refused via an unrelated case, via another subject's establishment, on the current head, or by a reviewer without
  an outcome.
- Accepted when case-scoped. A second retirement is refused.

**Privacy:**
- Only the owner may restrict.
- Unknown privacy blocks establishment and reaffirmation.
- A dispute under suppression is allowed.
- A second privacy row after suppression is refused.
- **Any privacy row blocks `closeRoster` for the whole tenant** (`worker-identity.js:79`). This is conservative, not
  unsafe (B2).

Raw case events are refused.

**Outcome-to-dispositions binding:** checked by a supplementary probe, `evidence/c98/disposition-linkage.mjs`, with
results in `probes/disposition-linkage.jsonl`. The results are identical on both runtimes.
- `distinct` (new identity X) is accepted after a review that marked every roster candidate `supported`.
- `continuity` to X is accepted after a review that marked every candidate, including X's anchor worker, `refused`.
- The establishment check (`worker-identity.js:127-136`) verifies only `wi_decision.disposition==='supported'`. It
  never reads `wi_disposition` for the target or anchor.
- The CP097 report states that lifecycle verifies the "supported case outcome, reviewed candidate dispositions"
  (`PRG05C-C03-CHECKPOINT-097.md:18`).

See blocker A4.

## K. Overlapping-case concurrency

Probe 9 passes on both runtimes.

**Refusals that hold:**
- resolving a single case while it overlaps another;
- a missing component member;
- a coordinator;
- a new overlap appearing during preparation;
- a stale member, which rolls back the whole batch with no partial effects;
- a second adjudicator.

Resolution releases 3 holds and records 3 outcomes. The independent hold is kept, a raw release is refused, and
there are no deadline columns.

The OS-process adjudicator race cannot be run, for the same reason as section G (A1). The in-process interleavings
pass.

## L. Writer coverage

The scan uses acorn via `--expose-internals` (`scan-writers.cjs`). Results are in `scan-baseline.json` and
`scan-candidate.json`.

| | Baseline `8703ca4` | Candidate `94a4ed3` |
|---|---|---|
| Modules | **166** | 168 |
| Static DML hits | **53** | 53 |
| Non-constant SQL calls | **193** | 200 |

The baseline matches CP097's **166 / 53 / 193**. The 7 added non-constant calls are all in the identity modules.
Every one of the 53 static hits is referenced in `c97/writers.md`.

The 200 non-constant calls were classified (`nonconst-classification.json`):

| Class | Count |
|---|---|
| Read-only templates | 65 |
| Templates that do not touch identity-instrumented tables | 55 |
| Dynamic calls with no instrumented-table DML in scope | 59 |
| Identity-table DDL | 6 |
| Non-SQL `RegExp.exec` | 8 |

No dynamic path writes an instrumented table outside the identity modules.

Representative writers were run verbatim against an installed fixture (probe 10; SQL in `writer-sql.json`):

- **Non-material, clock delta 0 (correct):** contact edit, organisation address edit, password reset, MFA reset.
- **Material, clock advances (correct):**
  - worker insert;
  - status change;
  - self-onboarding;
  - team removal;
  - invite;
  - document;
  - compliance;
  - role and membership changes;
  - erasure.
- **TEMP and indirect clock writers:** both fail closed (section F).
- **`business-ops.js:47` fails** with "no such column: data_ack_at" on the baseline schema. Adding the column causes
  schema drift. This is an application migration interaction, covered by B3.
- **Organisation deletion (`server.js:2799`, `DELETE FROM organisations WHERE id=?`) fails with a foreign-key
  error** once identity rows reference the organisation. This blocks an ordinary operation. It is classified under
  the P1 retention and deletion boundary as an activation blocker (C2), because the service is disabled by default
  and never installed by the application.

## M. Roster boundary

Probe 11 passes on both runtimes.

- A roster of 199 or 200 closes and must be fully accounted for, including inactive and archived workers. There is
  no truncation.
- A roster of 201 is refused.
- Ordinary application inserts and updates continue above the boundary.

## N. Engineered durable regression

The plan was declared before the runs (`gate-plan.md`). The addendum (`gate-plan-addendum.md`) was written after the
plan race and before `race10`. The driver is `gate-adapter.mjs` with the actual service; the evaluation is
`evaluate-gate.py`, producing `gate-evaluation.json`.

**Configuration:** 200 workers, 10 application writes per second, WAL with `synchronous=NORMAL`, busy timeout
50 ms, both runtimes, on durable `/tmp`. Every run had at least 200 captures and 200 writes per phase.

**Measurement note:** the lock-hold time is measured as the whole duration of each identity call. This is
conservative, because the test context adapter runs inside the transaction.

| Run | Node | Published | Lock p95 (ms) | Lock max (ms) | Added write p95 (ms) | Failures | Stale invalidations | Pass |
|---|---|---|---|---|---|---|---|---|
| runs r1 | 22.22.0 | 200/200 | 8.44 | 19.11 | 18.57 | 0 | 0 | ✓ |
| runs r2 | 22.22.0 | 200/200 | 7.80 | 18.58 | 18.39 | 0 | 0 | ✓ |
| runs r3 | 22.22.0 | 200/200 | 8.37 | 17.77 | 18.44 | 0 | 0 | ✓ |
| runs r1 | 22.23.5 | 200/200 | 7.36 | 17.87 | 8.42 | 0 | 0 | ✓ |
| runs r2 | 22.23.5 | 200/200 | 7.66 | 17.69 | 18.37 | 0 | 0 | ✓ |
| runs r3 | 22.23.5 | 200/200 | 8.26 | 16.80 | 18.34 | 0 | 0 | ✓ |
| race (2/s, plan) | 22.22.0 | 200/200 | 8.07 | 27.48 | −0.03 | 0 | 0 (race not exercised) | ✓ |
| race (2/s, plan) | 22.23.5 | 200/200 | 7.60 | 25.22 | 18.38 | 0 | 0 (race not exercised) | ✓ |
| race10 (10/s, addendum) | 22.22.0 | 200/200 | 7.66 | 18.31 | 1.02 | 0 | 6 `roster_revision` | ✓ |
| race10 (10/s, addendum) | 22.23.5 | 200/200 | 7.44 | 17.45 | −0.03 | 0 | 9 `roster_revision` | ✓ |
| validation (tmpfs) | 22.23.5 | 200/200 | 7.62 | 12.41 | 8.53 | 0 | 0 | ✓ |

**OVERALL PASS** on every criterion:
- lock p95 at most 50 ms;
- added write p95 at most 25 ms;
- zero attributable failures;
- zero unrelated invalidations;
- full verification, exit 0.

**Racer and timing details:**
- Observed write rates were 9.93–10.0 per second. End-to-end p95 was about 24 ms.
- The plan's 2/s race met every criterion but never caused a stale refusal, so stale refusal was not exercised. The
  pre-declared `race10` supplement exercised it on both runtimes: every invalidation was `roster_revision`, with 0
  unresolved and no attributable racer failures.
- Added write p95 is about 18.4 ms in most runs. That is the busy-handler retry step (blocked writes complete at
  about 3, 8, 18 and 33 ms). It is much higher than the earlier disposable publisher, because every identity call
  verifies the schema inside its transaction. It is within the 25 ms threshold but leaves little margin (B1).

## O. WI and V registers

| ID | CP097 | CP098 independent finding |
|---|---|---|
| WI-01 | Passed in scope | Confirmed. Absolute session age not enforced by the identity context (C1). |
| WI-02 | Passed, appointment fixture | Confirmed for issuance refusals. Backdated raw appointment within D1. |
| WI-03 | Passed, decisions and audit | Typed associations and audit chain confirmed. **Decision disposition not bound to candidate dispositions (A4).** |
| WI-04 | Partial | Lifecycle edges confirmed (J). Outcome is not checked against target and anchor dispositions (A4). |
| WI-05 | 10,000 failed; 200 unmeasured | **200-worker engineered durable gate passed on both runtimes (N).** 10,000-worker scale deferred (D1). |
| WI-06 | Partial | Clock correctness confirmed for representative verbatim writers. The material stale race was exercised only at 10/s. |
| WI-07 | Passed; D1 open | Confirmed for the supported publisher. **Roster rows not tied to workers in the database (A2).** D1 open. |
| WI-08 | Passed; multi-process race open | Closure, monotonic clock, current-rule and SIGKILL behaviour confirmed. **Multi-process race not runnable through the supported API (A1).** |
| WI-09 | Partial | Confirmed in the fixture. Production adapter and privilege approval open (C1). |
| WI-10 | Passed; D1 open | Request backdating refused. Raw backdating within D1. |
| WI-11 | Partial | Accounting and finalisation protections confirmed. **Successor `prior` not required to be finalised in the database (A3).** |
| WI-12 | Partial | Edges, scoped retirement and privacy confirmed. Representative authority not modelled (by instruction). Tenant-wide privacy block (B2). |
| WI-13 | Partial | Component rollback confirmed in process. OS adjudicator race not runnable (A1). |
| WI-14 | Deferred, B2 | Deferred (D2). |
| WI-15 | Deferred, P1 | Remains a P1 activation item (C3). Interrupted staging leaves no orphan rows in the tested paths. |
| WI-16 | Deferred, PRG08 | Remains PRG08 (C4). |
| WI-17 | Partial | 166 / 53 / 193 reproduced. Dynamic paths classified. Organisation deletion foreign-key failure (C2) and migration drift (B3). |
| V-1 | Partial, D1 | Unchanged. A4 affects typed outcome binding. |
| V-2 | Partial | Lifecycle confirmed except A4. |
| V-3 | Partial | Membership, account and organisation events confirmed in the fixture. Real integration open. |
| V-4 | Partial | Staged publication and complete accounting confirmed, 199/200/201 included. A2 open. |
| V-5 | Partial | In-process component concurrency confirmed. OS race open (A1). |
| V-6 | Deferred, PRG08 | Unchanged. |
| V-7 | Partial | Unchanged. No durability mode selected. |
| V-8 | Unmeasured | **Measured for the bounded 200-worker engineered service: pass (N).** Not measured at production scale or on production media (O4). |
| V-9 | Partial | Unchanged. D1, P1 and PRG08 dependencies remain. |
| V-10 | Unmeasured | **Remains unmeasured.** |
| V-11 | Partial | Representative real writers confirmed. Full real-route coverage open (C6). |

## P. Exact correction requirements and recommendation

### Category A: engineering blockers

**A1. A multi-process publisher and adjudicator race cannot be run.**

- *Requirement:* CP097 WI-08 and WI-13 call for an engineered multi-process publisher race and an independent
  adjudicator race. The CP098 assignment, items 7 and 11, requires OS-process publisher and overlapping-case races.
- *Source:* `src/worker-identity-schema.js:84-89`. `wi_test_writer` is registered only on the connection that
  installs the schema, and installation refuses any file the module instance did not create.
- *Reproduction:* `evidence/c98/independent.test.mjs`, probe 5. Open the scratch file in a second process and call
  `stage`, `publish` or `transition`.
- *Expected:* two processes contend for the same tenant, with exactly one winner and the other refused or stale.
- *Observed:* the second process is refused with "identity isolated installation required", "disabled" or "no such
  function: wi_test_writer" before any contention happens.
- *Smallest correction:* add a test-only enrolment function in `worker-identity-schema.js`. It would attach an
  additional connection, in the same or another process, to a scratch file that the module created and has already
  verified, register `wi_test_writer` on it, and still refuse arbitrary or production files. Add tests with OS
  processes:
  - two publishers on one tenant;
  - two adjudicators on overlapping cases;
  - SIGKILL of each racer mid-transaction.

  Assert a single winner, stale or refused losers, no partial effects, and that integrity holds.

**A2. The roster is not tied to tenant workers in the database.**

- *Requirement:* CP097 (Publication) requires exact, complete roster closure with a database-backed accounting
  guard.
- *Source:* `src/worker-identity-schema.sql:9-14`, where `wi_roster.worker` has no association, and `:60-62`, where
  the closure count is compared only with `wi_roster`.
- *Reproduction:* use the trusted writer to insert `wi_roster(tenant, rev, 'ghost')` rows, then
  `wi_roster_closed(count = rows)`.
- *Expected:* the database refuses a worker that is not in the tenant's `workers`, and refuses a count that differs
  from the tenant's worker count.
- *Observed:* the database accepts both. Only the service catches them later ("roster instrumentation mismatch").
- *Smallest correction:* in the existing `wi_roster` BEFORE INSERT trigger, require
  `EXISTS (SELECT 1 FROM workers WHERE organisation_id=NEW.tenant AND id=NEW.worker)`. In `wi_roster_close`, also
  require `NEW.count = (SELECT count(*) FROM workers WHERE organisation_id=NEW.tenant)`. Update the expected DDL
  digest and add one refusal test for each guard.

**A3. A successor review's `prior` is not required to be finalised in the database.**

- *Requirement:* `PRG05C-C03-CHECKPOINT-097.md:42`, "Successor reviews require a finalised predecessor, a different
  eligible reviewer".
- *Source:* `src/worker-identity-schema.sql:128,137`.
- *Reproduction:* use the trusted writer to insert a `wi_review` row whose `prior` names an open (not finalised)
  review.
- *Expected:* refused.
- *Observed:* accepted.
- *Smallest correction:* add a BEFORE INSERT trigger on `wi_review`. When `NEW.prior IS NOT NULL`, it requires all
  of the following:
  - a `wi_final` row exists for `(tenant, prior)`;
  - the prior review has the same subject;
  - the prior review has a different reviewer;
  - `NEW.publication` is greater than or equal to the prior review's publication.

  Update the DDL digest and add refusal tests.

**A4. The case outcome is not checked against the reviewed candidate dispositions.**

- *Requirement:* `PRG05C-C03-CHECKPOINT-097.md:18`: lifecycle checks the "supported case outcome, reviewed
  candidate dispositions".
- *Source:* `src/worker-identity.js:127-136` (`reviewed()`), `:152-157` (`distinct` and `continuity`), and
  `:329-345` (`finalise`, which accepts either disposition whatever the per-candidate results).
- *Reproduction:* `evidence/c98/disposition-linkage.mjs`, results in `probes/disposition-linkage.jsonl` (both
  runtimes):
  1. A review marks every candidate `supported`. The finalised decision is `supported`, and `distinct` is accepted.
  2. A review marks every candidate, including X's anchor worker, `refused`. The decision is `supported`, and
     `continuity` to X is accepted.
- *Expected:* the outcome must agree with the reviewed candidate dispositions.
- *Observed:* both are accepted. Only `wi_decision.disposition` is read.
- *Smallest correction:*
  - In `reviewed()`, read `wi_disposition` for the review:
    - for `continuity` to target T, require that some worker anchored to T has result `supported`;
    - for `distinct`, require that no candidate other than the subject has result `supported`.
  - In `finalise`, refuse a `supported` decision when every candidate is `refused`.
  - Add tests for both refusals.
  - If the intended vocabulary differs, Codex states the exact rule in the correction plan before implementing it.
    No new authority or representative model is needed.

### Category B: non-blocking limitations

- **B1.** Added write p95 is about 18.4 ms, set by the busy-handler step because the schema is verified inside every
  transaction. That passes the 25 ms threshold with little margin. Record it; do not change any timeout.
- **B2.** A single privacy row blocks roster closure for the whole tenant (`worker-identity.js:79`). This is
  conservative and safe, but disruptive in operation.
- **B3.** Any application column migration on an instrumented table counts as drift and stops identity operations
  until re-instrumented. One example is `data_ack_at` for `business-ops.js:47`. This fails safe, but needs a
  migration procedure before activation.
- **B4.** The foreign-key path for wrong reviewer generation and issuer mismatch is masked by `UNIQUE(review)`. The
  refusal is correct, but that path is not isolated.
- **B5.** The refusal of TEMP tables is conservative and may conflict with future tooling.

### Category C: activation and release blockers (not engineering blockers for the disabled candidate)

- **C1.** Production authentication (D1). The identity context must enforce absolute session age as `sessionTooOld`
  does (`server.js:2274`). Real adapter and privilege approval are also required.
- **C2.** The organisation deletion writer (`server.js:2799`), and account deletion, fail with foreign-key errors
  once identity rows exist. This needs a P1 deletion and retention design.
- **C3.** Orphan or abandoned staging retention (WI-15, P1).
- **C4.** Interrupted-write recovery and reconciliation (WI-16, PRG08).
- **C5.** Real-media capacity and a durability-mode selection (O4). None was selected here.
- **C6.** Full real-route writer coverage (V-11), and V-10 human review quality.

### Category D: deferred

- **D1.** 10,000-worker scale (WI-05). Not repeated, as instructed.
- **D2.** B2 reconstruction integrity (WI-14).
- D2, E19, H-1, L-1, V3-1 and V3-2 are preserved unchanged.

### Recommendation

**2. Return a precise correction assignment to Codex** covering A1–A4 exactly as specified above, with the
corrections confined to `src/worker-identity-schema.{sql,js}`, `src/worker-identity.js` and the identity test.

After the corrections, an independent check should re-run sections C, G, H, I, K and N on both runtimes, plus the
four refusal and race tests. No new architecture review or experimental programme is recommended. The service
should remain disabled by default.

## Q. Complete changed-file inventory

No file outside the following was created or modified. No Codex-owned implementation file and no historical test was
changed.

**Added:**
- `docs/programme/CLAUDE-PRG05C-C03-CHECKPOINT-097-ENGINEERING-REVIEW.md`, this report.
- `qa/programme/c03-f7-identity-successor.test.mjs`, the separately named F7 successor (Claude-owned).
- `docs/programme/evidence/c98/`:
  - `preflight.txt`;
  - `repro/`: focused TAP and exit files on both runtimes;
  - `run-selection.sh`, `run-pinned.sh`, and `selection/`: the pinned selection, plus `env-missing-pins/` holding the
    first run without pins;
  - `historical/`: baseline and pin receipts for F6, F7 and CP079, the F7 successor's initial and final receipts;
  - `scan-writers.cjs`, `scan-baseline.json`, `scan-candidate.json`, `classify-nonconst.py`,
    `nonconst-classification.json`, `extract-sql.cjs`, `writer-sql.json`;
  - `run-verify.sh`, and `verify/`: plain and manifest results on both runtimes, `order.txt`, `run.log`;
  - `independent.test.mjs`, `interrupt-child.mjs`, `run-probes.sh`, and `probes/`: initial and final TAP,
    `results-*.json`, `disposition-linkage.jsonl`;
  - `disposition-linkage.mjs`;
  - `gate-plan.md`, `gate-plan-addendum.md`, `gate-adapter.mjs`, `run-gate.sh`, `run-race10.sh`, `evaluate-gate.py`,
    `gate-evaluation.json`, and `gate/`: `validation/`, `runs/`, `race/`, `race10/`, `order.txt`, `done`,
    `run.log`;
  - `probes.sha256`.

**Modified:**
- The checksum manifest, regenerated by `npm run manifest:update`.
- The project memory progress log, through `npm run memory:task -- progress`.

**Not committed:** `node_modules` (symlink) and `bin/litestream` are git-ignored.
