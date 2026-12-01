# Claude independent review: CP095A final bounded functional acceptance (Checkpoint 096A)

Reviewer: Claude (independent). Author of CP095A: Codex. Date: 1 December 2026 (UTC).

**Scope.** This is a disposable review covering:

- independent reproduction of the eight final fixture tests on both runtimes;
- adversarial probes that import CP095A's modules unchanged or slice its schemas verbatim;
- the corrected-mechanism 200-worker durable regression, run through a documented timing adapter;
- the readiness decision the assignment requests.

**What was not touched.** No application code, production schema, installer, route, service, deployment, production data, human trial, automated matching or expenditure was involved.

**Where the evidence lives.** New evidence is in `docs/programme/evidence/c96a/`. `c95a/` and CP095A's report are unchanged.

## A. Provenance and preservation

| Item | Value |
| --- | --- |
| Publication commit | `cf23bd403cd44e69ca9d199986b9c6878a251291`, the remote head of `codex/prg05c-c03-worker-identity-validation-095a` (verified with `git ls-remote`) |
| Pre-execution plan | `f056daf17723970359c87728b87547eb4193bf81`. It adds only `evidence/c95a/plan.md` plus the manifest. `plan.md` is byte-identical at publication. |
| Ancestry | `8703ca4`, then `09c928a` (CP094A), then `f056daf` (plan), then `cf23bd4` (results). All are ancestors of the publication commit. |
| Changed files `09c928a..cf23bd4` | **55**: `A PRG05C-C03-CHECKPOINT-095A.md`, `M SHA256SUMS.txt`, and **53** files under `evidence/c95a/` |
| Review branch | `claude/prg05c-c03-worker-identity-validation-review-096a`, from `cf23bd4` |

**The 53 evidence files:**

- 12 probe and module sources: `publication(.test|-initial|-initial.test).mjs`, `authority(-initial).test.mjs`, `accounting.test.mjs`, `lifecycle(.mjs|.test.mjs)`, `overlap(.mjs|.test.mjs)`, `instrumentation.test.mjs`;
- `run.sh`, `plan.md`, `inventory.md`, `capacity.txt`, `probes.sha256`;
- 36 receipts: 6 selections × 2 runtimes × (TAP, exit and env).

**Negative-case inventory.** The plan lists, before execution, the negatives for publication, authority, accounting, lifecycle, overlap and mutation. Every listed class appears in a test, apart from two gaps:

- the plan's lifecycle negative for "unknown privacy" at establishment is not asserted in `lifecycle.test.mjs`. CP096A covers it in LC, and it holds;
- "subsequent append" applies only to staged and published rows, not to roster revisions (section C, PB1).

**Preservation.**

- `src/`, `scripts/`, `qa/`, `saas/`, `server.js`, `render.yaml` and evidence `c70`–`c82` are byte-identical to `8703ca4`.
- `c84` and `c89a`–`c94a`, plus the CP094A review, are byte-identical to `09c928a`.

**Integrity.** `sha256sum -c c95a/probes.sha256` gives 15 of 15 OK. All 12 CP095A exit receipts are `0`.

**Initial sources.** The retained initial sources (`publication-initial*`, `authority-initial*`) also pass on both runtimes (`repro/`). That is consistent with CP095A's statement that no TAP run failed: they are superseded fixture versions, not failures.

## B. Independent functional reproduction

`c96a/reproduce.sh` ran the release selection (all six files, 8 tests) on both runtimes. The result was **8 of 8 pass**, exit 0, on Node 22.22.0 with SQLite 3.50.4 and on Node 22.23.5 with SQLite 3.54.1 (`repro/release-*.tap`).

**Reading the assertions changes the picture from CP093A.** CP093A enforced decision authority, lifecycle edges and coordinator restrictions through **SQL triggers**. CP095A moves most of that into **trusted service functions**: `issue()` and `decide()` in the authority test, `transition()`, `resolve()` and `publish()`. The database keeps immutability, foreign keys, uniqueness, and a few guards.

| Domain | Trusted-service enforcement (JavaScript, inside `BEGIN IMMEDIATE`) | Database-level guarantees (hold without the service) |
| --- | --- | --- |
| Publication | Exact clock revision, expected predecessor sequence, count, digest and exact historical roster equality | `publication_order` (contiguous sequence plus capture revision equal to the clock); `stop_append` on staged rows of a published capture; UPDATE and DELETE refused on roster, capture, staged and publication; composite primary keys and foreign keys |
| Authority | Owner role and live periods at issuance; field allowlist (refuses request timestamps); closure clock; live requester, appointee and original issuer; expiry and review; R ≠ A; current snapshot; replay equality | `issuance_audit` (the audit row must name the issuer as actor and match the details exactly); immutability of period, ended, audit, issuance and decision; `UNIQUE(tenant, generation)` |
| Accounting | — | Completeness trigger; `CHECK` vocabulary; post-final immutability triggers for INSERT, UPDATE and DELETE; successor-attribution trigger |
| Lifecycle | Every edge predicate: role, head and case predecessor, state, anchor, holds, privacy and supersession | Immutable histories; monotonic `UNIQUE(c, n)` and `UNIQUE(worker, n)`; foreign keys |
| Overlap | Adjudicator role, component and revision recheck | Immutable hold, resolved and release; hold-insert clock trigger |
| Instrumentation | `ready()` trigger-inventory digest | — |

The probes that label each guarantee SERVICE or DB are in `c96a/adversarial.test.mjs`. The results are identical on both runtimes.

## C. Publication integrity

| Property | Assessment |
| --- | --- |
| Atomic count, digest and exact roster | **Holds through `publish()`.** All checks run under `BEGIN IMMEDIATE`. A self-consistent substitute fails against the exact historical roster (PB3 via the service). |
| Tenant-qualified capture identity | **Holds.** Capture, staged and publication rows are keyed by `(tenant, id)`, and a cross-tenant publish is refused (PB4). |
| Immutable staged and published evidence | **Holds at the database level:** UPDATE, DELETE, REPLACE and UPSERT are refused, and appends after publication are refused. |
| Monotonic ordering | **Holds at the database level** (`publication_order`). |
| Current-version selection | **Holds for supported clock advancement:** the maximum sequence with capture revision equal to the clock, and no fallback to an older one. |
| Stale and incomplete refusal | **Holds** (PB4: partial, duplicate, stale publisher, stale capture after a roster change). |
| Concurrent independent publishers | **Holds:** OS-process race gives one commit and one `stale publication`; current is independent of capture id. |
| Interrupted staging and publication rollback | **Holds:** injected failure rolls back; SIGKILL inside a staging transaction rolls back; no current state. |

**CP094A P1–P6 regression** (PB4, both runtimes):

- P1: the partial publish is refused, with 0 view rows.
- P2: a duplicate row fails the primary key.
- P3: after a roster change there is no current publication, and a stale publish is refused.
- P4: editing staged rows is refused even before publication, and in-transaction exact-roster checks now close the CP094A substitution window.
- P5: the stale publisher is refused.
- P6: the interrupted publish is refused, with 0 view rows.

**Can a fixture write path change verified content or expose stale content as current? Yes, through two schema-permitted paths:**

- **PB1, roster append to a published revision.** `INSERT INTO roster VALUES('t',1,'c','z')` after revision 1 was published is **accepted**. The clock is unchanged, so `current` still serves the 2-row capture, which **no longer equals the roster at its revision**. Roster rows are UPDATE/DELETE-protected but not insert-protected for existing revisions.
- **PB2, clock regression.** `UPDATE clock SET rev=1` after revision 2 was published is **accepted**. A newly staged revision-1 capture then publishes as sequence 3 and becomes current. `clock` has no monotonic guard.

**Raw writes (D1).** A direct `INSERT INTO publication` of a substituted capture with the correct next sequence is **accepted**, and `current` serves the substituted rows (PB3). The SQL guard checks sequence and revision, not content. CP095A states that the digest check is a trusted-publisher operation. This confirms that the database alone does not prevent substitution.

**Required in engineering (category B, section J):**

- refuse roster inserts for any revision at or below the current clock (or any revision with a capture);
- make the clock monotonic;
- keep publication writes behind the trusted publisher with raw access excluded (D1).

## D. Trusted authority and issuance

**Positive verification (service path, both runtimes):**

- explicit owner issuance with issuer and appointee incarnations, scope, server timestamp, expiry and review, recorded in audit;
- the field allowlist refuses `at` (a request timestamp);
- both incarnations are live at issuance;
- at decision time: live requester, appointee and original issuer;
- exact boundaries (`at >= min(expires, review)` is denied);
- the snapshot must be current;
- R ≠ A;
- replay is equal only if authority is still live, and is refused after issuer loss and reincarnation;
- historical details survive;
- `INSERT OR REPLACE` on decision is refused while the adjudicator is still authorised.

**Database-level boundary (AU, both runtimes):**

| Probe | Result |
| --- | --- |
| A decision row with no issuance, period or authority | **Accepted.** No decision authority trigger exists. CP093A's SQL `authorize` trigger is not carried forward. |
| Issuance by a non-owner, with an audit row written to match | **Accepted.** `issuance_audit` binds the audit actor to the named issuer but checks neither role nor liveness. |
| Backdated audit `at` | **Accepted.** Time integrity is service-only. |
| A second subject's decision with generation 1 in the same tenant | **Refused.** `UNIQUE(tenant, generation)` makes generation tenant-wide, not per subject. |
| Decision columns | `tenant, id, generation, details, audit`. **There is no subject or person column.** Snapshot, disposition (`confirmed` only) and generation appear only inside the `details` JSON. |

**Assessment.**

- **What the service does:** within the trusted service, issuance, the server-controlled clock (a closure the request cannot set), incarnation association, the issuance-time and decision-time checks, the boundaries, replay and historical attribution all hold.
- **What the fixture does not authenticate:** sessions or SQLite connections, as CP095A itself states.
- **Engineering must:**
  - add a subject column with a per-subject generation;
  - bind disposition and snapshot as typed, foreign-keyed columns rather than JSON;
  - decide which authority checks to restate as database guards for defence in depth, under D1;
  - restore the account-wide loss fan-out that CP093A modelled and CP095A's `live` view omits, as there is no `account` table.

## E. Candidate accounting

**Verified, at the database level, on both runtimes:**

- The vocabulary is constrained by `CHECK`: `supported`, `refused` and `unresolved`, and an empty string fails.
- Finalisation requires at least one member and a `supported` or `refused` disposition for **every** member. Visible-only and unresolved selections are refused.
- An unpinned worker fails the foreign key.
- The `shown` flag is ignored by completeness, so the display filter has no effect.
- After finalisation, all 13 attempts are refused: INSERT, UPDATE, DELETE, REPLACE and UPSERT on member and disposition, `final` REPLACE and DELETE, and a review UPDATE.
- A successor review must reference a finalised predecessor and be made by a different actor.

**Integration requirements:**

1. Bind `member` to the published roster: `(tenant, capture id)` with a foreign key to `published`, rather than a review-scoped copy.
2. Bind a review to the decision it supports.
3. Require a successor's membership to derive from the same or a newer publication.
4. Attribute reviewers to live authority incarnations, as in section D.

**V-10 remains unmeasured.** This is row accounting, not evidence of human review.

## F. Lifecycle and overlapping cases

**Against CP095A's transition matrix and CP087A** (service path; `lifecycle.test.mjs` plus LC, both runtimes):

| Edge or area | Finding |
| --- | --- |
| Intake (receive), join, admit, inadmissible, both withdrawal paths | Exercised and pass. Stored case predecessor (`caseBefore`) and head predecessor (`headBefore`) are required, and stale values are refused (LC). |
| Distinct and continuity establishment | Pass. **Unknown and suppressed privacy refuse both** (LC, which isolates the service `known()` check). This covers the plan's negative that CP095A's test omitted. |
| Dispute, reaffirm, correct | Pass. A hold is created on dispute and released on resolution. The prior adjudicator and a different or same target are refused as appropriate. The correction anchor must be another worker's reliant head. |
| Supersession | Pass for the stated negatives. **Gap:** supersession accepts **any** resolved case of **any** worker as its authority. An unrelated identity was retired via worker y's case (LC). The case is not associated with the retired identity. |
| Restrictive privacy | `privacy` moves the worker to `unknown` or `suppressed` and the head to `E`, which makes it non-reliant. **`worker.privacy` is mutable at the database level** (a direct restore is accepted), and there is no privacy event log of values. U/D, tenant-wide uncertainty and erasure are not modelled, as CP095A states. |
| Immutable case history | Database level: UPDATE and DELETE are refused on all histories, and numbering is monotonic and unique. **However, a raw `link_event` insert with a valid actor is accepted and creates reliance on a forged identity with no case or transition** (`repro/raw-link.jsonl`). The predicates are service-only. |
| Exact connected component, stale component | Pass. A recursive hold graph excludes resolved cases. Revision and full sorted membership are rechecked under the lock. Missing, changed-revision and newly attached members are refused. |
| Independent holds; concurrent adjudication | Pass. Case 5 is unaffected. Two OS processes give one whole-component commit and one `component changed`. |
| Coordinator restrictions | **Service-only.** A raw `resolved` and `release` insert by the coordinator is **accepted** (OV). CP093A's SQL role triggers are not carried forward. |
| No automatic deadline closure | **Trivially true.** `due` is inert and no mechanism exists. |

**Missing relational guarantees** (database layer; needed for defence in depth or D1):

- edge predicates on `link_event` and `case_event`;
- role guards on `resolved` and `release`;
- `worker.privacy` immutability or an append-only privacy log;
- an association between the supersession case and the identity.

**Application integration requirements (engineering):**

- supersession scope;
- privacy states for U/D and tenant-wide uncertainty;
- newly birthed correction targets;
- representative intake;
- evidence admissibility;
- linking overlap resolution to the actual lifecycle outcomes: `resolve()` releases holds but records no reaffirm or correct transition per case;
- application permission mapping.

None of these needs another isolated experiment. They belong in engineering with independent tests.

## G. Instrumentation coverage

**Verified:**

- a full ordered trigger-set fingerprint on `worker` and `account` detects missing, altered and unexpected triggers;
- non-material updates leave the clock unchanged, and material worker and account changes advance it;
- ordinary updates still succeed under each failure while `ready()` is false.

**Undetected within the stated scope (IN):**

1. **A TEMP trigger** on `worker` that cancels the clock increment. `sqlite_schema` excludes `sqlite_temp_schema`, so `ready()` stays true while a material change fails to advance the clock.
2. **A trigger on another table** that rewinds `clock`. The inventory covers only the triggers on `worker` and `account`.
3. Direct writes to `clock` (D1).

The inventory must include `sqlite_temp_schema` and the trigger set of every table that writes the clock, and the clock must be monotonic.

**Writer checklist completeness** (`c95a/inventory.md`) was checked against a single-line scan of `src/*.js` at the baseline (`writer-grep.txt`: 49 statements on `workers`, `memberships`, `users`, `worker_documents`, `worker_compliance_requirements`, `c03_*` and `organisations`).

**Writers the checklist omits:**

- `src/server.js:4281` and `:4327` (`UPDATE workers`), which CP091A listed;
- `src/team-accounts.js:63` and `:103` (`UPDATE workers`), which CP091A listed;
- `src/business-ops.js:47` (`UPDATE workers`);
- `src/saas-platform.js:256` and `:288` (`UPDATE workers`);
- `src/server.js:2799` (`DELETE FROM organisations`, in the account-deletion path);
- organisation-level writers: `src/module-rules.js:82,87`, `src/onboarding-proposal.js:152`, `src/workspace-activation.js:84` and `src/server.js:2971,3068,3572`. These need classification as identity-material or not, for example tenant suspension;
- `src/preview-seed.js:19,41,44`, which needs classification as preview-only.

The scan is single-line, so multi-line statements need a parser-level pass during engineering. **The checklist is not complete against the accepted baseline.** The corrected list above should seed WI-17.

## H. Corrected 200-worker durable regression

**Preflight** (`c96a/preflight.txt`, `medium-ext4.json`):

- 2 logical Intel Xeon processors @ 2.10 GHz; 8,413,327,360 bytes of memory;
- `/tmp` on ext4 `/dev/vda` (virtio, `write_cache = write back`) with **27,407,351,808 bytes free**;
- expected use of about 10–20 MB per run;
- `fdatasync` p50 0.24 ms, p99 3.4 ms, maximum 47.4 ms;
- Node 22.22.0 with SQLite 3.50.4, and Node 22.23.5 with SQLite 3.54.1.

**Capacity was adequate.** CP095A's overlay had 0 bytes free, so it correctly left this unmeasured.

**Adapter** (`c96a/adapter.mjs`, written before the runs and documented in `plan.md`):

- **Mechanism:** it imports `c95a/publication.mjs` **unchanged** (SHA-256 `b913993f…5780f2`, which matches `c95a/probes.sha256`) and uses its `install()`, `open()`, `digest()` and `publish()`. Every publication is decided by `publish()`, which runs the exact revision, sequence, count, digest and exact-roster checks plus the SQL order and immutability triggers.
- **Additions:**
  - an unrelated-writer process on a non-roster table `other`, with CP092A semantics;
  - a synthetic material roster change before each capture: a new immutable 200-row revision with the clock advanced;
  - a one-transaction stage of the capture plus 200 staged rows;
  - a pass-through `Proxy` that timestamps `BEGIN IMMEDIATE`, `COMMIT` and `ROLLBACK` without altering SQL.
- **Final verification:** a contiguous sequence; each served publication's count, digest and exact historical roster; `current` equal to the latest sequence; and `integrity_check`.
- **Settings:** `busy_timeout=50` (from `open()`), WAL (from `install()`), `synchronous=NORMAL`, `wal_autocheckpoint=1000`, 3 attempts, and a 4 ms back-off.
- **Validation:** one non-gate tmpfs validation run behaved as specified, with 400 identity transactions and 200 of 200 published (`validation/`).

**Gate:** 200:10:NORMAL on ext4, 3 replicates per runtime, run strictly sequentially and interleaved (`runs/order.txt`, load average at most 0.10). Results are in `gate-evaluation.json`.

| Run | Identity lock hold p50/p95/p99/max (ms) | Stage / publish / roster-change p95 (max) | Baseline / capture write p95 (n) | Added p95 | Failures | Observed rate (10 offered) | End-to-end p95 |
| --- | --- | --- | --- | ---: | ---: | --- | ---: |
| 22.22.0 r1 | 0.73 / **1.09** / 4.12 / 12.60 | 1.10 (12.6) / 1.07 (6.0) / 0.75 (11.3) | 0.148 (200) / 0.188 (200) | 0.040 | 0 | 9.97 / 9.98 | 8.7 |
| 22.22.0 r2 | 0.68 / **1.14** / 3.73 / 15.63 | 1.22 (15.6) / 1.10 (3.7) / 0.78 (12.6) | 0.175 / 0.148 | −0.027 | 0 | 9.96 / 9.97 | 8.7 |
| 22.22.0 r3 | 0.80 / **1.13** / 2.88 / 12.38 | 1.23 (12.4) / 1.03 (1.7) / 0.82 (12.6) | 0.172 / 0.196 | 0.024 | 0 | 9.96 / 9.97 | 8.9 |
| 22.23.5 r1 | 0.58 / **0.92** / 2.94 / 13.22 | 0.90 (13.2) / 0.93 (4.8) / 0.74 (11.8) | 0.147 / 0.118 | −0.029 | 0 | 9.97 / 9.98 | 7.7 |
| 22.23.5 r2 | 0.62 / **0.99** / 2.10 / 13.37 | 1.15 (13.4) / 0.92 (1.9) / 0.67 (13.7) | 0.141 / 1.141 | 1.000 | 0 | 9.96 / 9.97 | 7.9 |
| 22.23.5 r3 | 0.68 / **1.30** / 3.14 / 18.05 | 1.43 (18.0) / 1.09 (2.6) / 0.81 (12.9) | 0.163 / 0.133 | −0.030 | 0 | 9.97 / 9.97 | 9.3 |

**Constant across every run:**

- 200 of 200 published and verified, with 0 unresolved, 0 retries and 0 busy errors;
- 0 invalidations of any kind;
- lock wait p95 of 0.08–0.10 ms;
- 5 sampled WAL-salt changes, which are checkpoint cycles.

**Verdict: PASS, 6 of 6.**

- Lock-hold p95 was at most 1.30 ms against the 50 ms limit.
- The added p95 was at most 1.000 ms against 25 ms.
- There were no failures attributable to identity work.
- There were no unrelated invalidations.
- Count, digest, exact roster, sequence, current and integrity were all verified.

The CP092A 200-worker durable experimental boundary is **re-confirmed for the corrected publication mechanism.**

**Limits.**

- The fence never fires in this workload. The roster change happens before the read, and the unrelated writer never touches the clock. So "0 unrelated invalidations" is true but not a stress test; stale refusal is shown functionally (PB4).
- The host has a write-back cache, so power-loss durability is unverified.
- This is not production capacity, and no durability mode is selected.
- The 10,000-worker programme was not repeated: CP094A's failure stands.

## I. Canonical WI and V registers

**Tracking correction.** This is recorded here; CP095A's report is not modified.

- **WI-09 is authenticated appointment issuance.** CP095A's remaining-work text for WI-09 ("Bind server clock and authentication…") belongs to WI-10.
- **WI-10 is the trusted clock and backdating prevention.** CP095A's text for WI-10 ("Issue via authorised actor action…") belongs to WI-09.
- **WI-14 to WI-16** are mapped below, using the central definitions.
- **Source of definitions.** WI-07, WI-08, WI-11, WI-12 and WI-13 are used as CP095A applied them. This review does not re-define them.

| WI | Definition | Status | Category (section J) |
| --- | --- | --- | --- |
| WI-01 | Decision-time authority | Passed within disposable scope (service). DB guard dropped since CP093A. | B |
| WI-02 | Appointment history and expiry | Passed within scope (service and immutable issuance) | B |
| WI-03 | Requester and periods in audit association | Passed within scope. Snapshot, disposition and generation only in JSON; no subject column; generation tenant-wide. | B |
| WI-04 | Anchored lifecycle | Partial. Service edges pass. Database edge predicates are absent and raw links forge reliance. | B |
| WI-05 | Large-roster contention | **Failed** at 10,000 durable (CP094A). 200-worker corrected regression passes (section H). | D (scale); 200 boundary retained |
| WI-06 | Unnecessary capture invalidation | Passed within scope. The fence is untriggered under load. | B (with WI-17) |
| WI-07 | Atomic publication verification | Passed within scope (service). Raw publication insert bypasses content (D1). | B |
| WI-08 | Ordering and current rule | Passed for supported clock advancement. **Roster append (PB1) and clock regression (PB2) expose stale content as current.** | B |
| WI-09 | **Authenticated appointment issuance** | Passed within scope (service owner action plus audit-bound issuance). The database accepts non-owner issuance with a matching audit; no session authentication. | B (engineering), C (authentication, D1) |
| WI-10 | **Trusted clock and backdating prevention** | Passed within scope (closure clock; request timestamps refused). The database accepts backdated audit rows; no production clock or session binding. | B, C (D1) |
| WI-11 | Finalised candidate accounting | Passed within scope (database-level immutability and completeness). | B (bind to publication) |
| WI-12 | Lifecycle completion | Partial. Supersession scope gap; privacy U/D and tenant-wide; overlap-to-lifecycle linkage. | B |
| WI-13 | Overlap coordination | Partial. Exact component and race pass. Coordinator restriction is service-only. | B |
| WI-14 | **B2 reconstruction integrity** | **Deferred.** CP094A gaps (continuity check misses change rows; no tombstones). B2 not selected. | D |
| WI-15 | **Abandoned staging retention and cleanup** | **P1 dependency.** Orphans persist (CP094A P3/P6). No cleanup automation. | C (P1) |
| WI-16 | **Interrupted-write recovery and reconciliation** | **PRG08 dependency.** Local predicates only; transaction-level rollback verified. | C (PRG08) |
| WI-17 | **Application mutation coverage** | Partial. Fixture fingerprint gaps (TEMP and other-table triggers). **Checklist incomplete against the baseline** (section G). | B, with activation gating C |

| V | Status after CP095A and CP096A |
| --- | --- |
| V-1 Relational integrity and audit | Partial. Service-enforced; the database proves immutability and association but not authority (D1). |
| V-2 Lifecycle | Partial. The service covers the CP095A matrix; database predicates absent; listed integration gaps. |
| V-3 Authority continuity | Partial. Incarnations, reincarnation and loss pass (service). Account-wide fan-out not carried into the CP095A fixture (CP093A evidence stands). |
| V-4 Candidate accounting and reproducibility | Partial. Accounting and publication pass. Binding of review to publication, plus erasure, outstanding. |
| V-5 Overlapping holds | Partial. Component and atomic race pass. Coordinator and lifecycle linkage are service and integration items. |
| V-6 Recovery | Deferred (PRG08). |
| V-7 Storage | Partial (CP094A). Long-lived allocation deferred (P1 and O4). |
| V-8 Performance | **200-worker durable gate passed twice** (CP092A publisher; CP096A corrected mechanism). **10,000-worker durable failed** (CP094A). |
| V-9 Capture fence and publication | Partial. Passed via the service; PB1, PB2 and PB3 database gaps. |
| V-10 Review quality | **Unmeasured.** |
| V-11 Mutation coverage | Partial (as WI-17). |

## J. Engineering versus activation prerequisites

**A. Material blockers before engineering begins.** **No unresolved experimental blocker remains.** Every remaining item below can be built and independently tested only inside the service itself, which disposable fixtures cannot reproduce further. Two central inputs should be recorded at authorisation, because they are decisions rather than experiments:

1. **The trusted-writer boundary (D1 design).** State explicitly which guarantees the service enforces and which the database restates as triggers for defence in depth. CP095A moved authority, lifecycle and coordinator checks out of SQL, and this review shows each is bypassable by raw writes. The decision is whether raw access is excluded by deployment (a separate database, file permissions or a connection broker), or partly mirrored in triggers, or both.
2. **The corrected writer inventory as the WI-17 baseline** (section G).

**B. Implement and independently test during disabled-by-default engineering:**

- Roster revision append refusal and a monotonic clock (PB1 and PB2).
- Publication writes restricted to the publisher (PB3).
- A decision schema with subject, per-subject generation, and typed snapshot, disposition and generation columns.
- Account-wide loss fan-out.
- Issuance and clock bound to authenticated service sessions (WI-09 and WI-10 engineering part).
- Review membership foreign-keyed to the published capture, and the review bound to its decision.
- Lifecycle: supersession scoped to the case's identities, the privacy states, overlap resolution emitting per-case lifecycle transitions, and database edge and role guards as chosen under A1.
- An instrumentation inventory including `sqlite_temp_schema` and every clock-writing table.
- Parser-level writer coverage for the full corrected inventory.
- **Re-run** the 200-worker durable regression on the engineered service with the same unchanged criteria, plus P1–P6, PB1–PB3 and the CP095A negatives as regression.

**C. Blocks activation or release, not isolated engineering:**

- D1: authenticated sessions, raw-access exclusion and production audit chain binding.
- P1: privacy dispositions, erasure, retention, and orphan cleanup (WI-15).
- PRG08: custody, seals, interrupted-write recovery and reconciliation (WI-16), and the durability mode.
- O4: capacity above 200 workers and real-media fsync.
- V-10: a separately authorised human review-quality pilot.
- D2 and E19 remain open.

**D. Deferred scalability and research:**

- 10,000-worker durable contention (WI-05, `50:FULL` failure);
- B2 (WI-14);
- long-lived storage allocation and freelist behaviour;
- concurrent multi-tenant load.

## K. Final recommendation

**Option 1: proceed to separately authorised, bounded private identity service engineering.** Conditions:

- **Disabled by default.** No public routes, no verification authority, no eligibility effects and no operational assignment.
- **Bounded to 200 workers per tenant.** This is the only independently accepted durable experimental boundary, confirmed for both publishers. It is not a production capacity claim.
- **Record decisions A1 and A2 at authorisation.**
- **Category B is the engineering acceptance list.** Each item needs independent tests, and the engineered service is re-run against the 200-worker regression and the accumulated negative suites.
- **Category C gates any activation.**

**Why not another experimental checkpoint.** Every open item depends on the real service's write boundary, session model, schema or source writers, and none can be established further with disposable fixtures. The gaps this review found (PB1, PB2, AU, LC, OV and IN) are specific constraints that must be built and tested into the engineered schema, not unknowns that need experiments.

**What stays closed and open.**

- **Not authorised:** activation, production schema installation, migration, production data access, storage architecture selection beyond the experimental candidate (B1 with bounded staging and the corrected publisher), and any durability mode.
- **Open:** D1, D2, P1, O4 and E19. V-10 remains unmeasured.

## L. Complete changed-file inventory (this review, from `cf23bd4`)

| Status | File |
| --- | --- |
| A | `docs/programme/CLAUDE-PRG05C-C03-CHECKPOINT-095A-VALIDATION-REVIEW.md` |
| A | `docs/programme/evidence/c96a/preflight.txt`, `medium.mjs`, `medium-ext4.json` |
| A | `docs/programme/evidence/c96a/plan.md` (pre-execution), `adapter.mjs`, `run-durable.sh`, `run-durable.log`, `probes.sha256` |
| A | `docs/programme/evidence/c96a/validation/**` (non-gate tmpfs adapter validation: JSONL, stderr, exit and `order.txt`), `validation-evaluation.json` |
| A | `docs/programme/evidence/c96a/runs/**` (6 gate replicates: JSONL, stderr and exit; `order.txt`; `done`), `evaluate.py`, `gate-evaluation.json` |
| A | `docs/programme/evidence/c96a/adversarial.test.mjs`, `raw-link.mjs`, `reproduce.sh`, `writer-grep.txt` |
| A | `docs/programme/evidence/c96a/repro/**` (release selection, initial sources and adversarial TAP and exit files for each runtime; `raw-link.jsonl`) |
| M | `.claude/project-memory/PROGRESS.md` (progress line through `npm run memory:task`) |
| M | `SHA256SUMS.txt` (`npm run manifest:update`) |

`docs/programme/evidence/c95a/`, CP095A's report and all earlier evidence are unchanged. No application, schema, `render.yaml` or production file is changed.
