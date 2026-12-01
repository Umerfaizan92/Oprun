# Claude independent review: CP089A disposable worker identity validation (Checkpoint 090A)

Reviewer: Claude (independent). Author: Codex. Date: 1 December 2026 (UTC).

This review reproduces and assesses the recorded CP089A disposable experiments:

- no application code, production schema, installer, route or operational service was created or changed;
- no production data was used, and there were no human trials, automated identity matching or simulated reviewer accuracy;
- every database was synthetic and temporary.

The independent output is in `docs/programme/evidence/c90a/`. The CP089A evidence is unchanged.

## A. Provenance and preservation

| Item | Value |
| --- | --- |
| Exact reviewed commit | `8b53269885cb33d8961d58fa285f737e2aca0fd9` (remote head of `codex/prg05c-c03-worker-identity-validation-20261201`, verified with `git ls-remote`) |
| Ancestry | `8703ca4` (CP082), then `843768e` (V2), then `bbaccda` (CP087A), then `dce435e` (CP088A), then `8b53269` |
| Review branch | `claude/prg05c-c03-worker-identity-validation-review-20261201` (from `8b53269`) |

**Changed-file inventory, `dce435e..8b53269`:**

- `A docs/programme/PRG05C-C03-CHECKPOINT-089A.md`
- `docs/programme/evidence/c89a/`, 25 files added:
  - `contract.md`, `integrity.sql`, `quality-fixture.json`;
  - `integrity.test.mjs`, `policy.test.mjs`, `transitions.test.mjs`, `storage.mjs`, `load.mjs`;
  - the paired runtime logs: integrity, transitions, policy and the initial policy run, as `.tap`; storage and load, as `.jsonl` with `.stderr`.
- `M SHA256SUMS.txt`

**Preservation.** These are byte-identical between `dce435e` and `8b53269`, and between `8703ca4` and `8b53269`:

- `src/`, `scripts/`, `qa/`, `saas/`, `server.js` and `render.yaml`, so the application runtime, schemas, installers, routes and historical tests are unchanged;
- `docs/programme/evidence/` from c78 to c84;
- all earlier independent reports.

**Experimental contract versus the central C-1 to C-5 decisions.** `evidence/c89a/contract.md` records C-1 to C-5 exactly as stated in CP088A section C, and as the central coordinator recorded them:

- C-1: successor periods on material change; historical attribution survives.
- C-2: a restrictive re-baseline only, with unknown privacy dispositions blocking.
- C-3: an owner may hold a coordinator appointment, with no adjudication or release.
- C-4: A, B1 and B2 compared, with B1 the initial candidate.
- C-5: the three additional writer classes; no legal-hold writer, and none to be added.

I verified the C-5 citations:

- `src/c03-evidence.js:39–44` (command schema) and the inserts at `:129–142`;
- `src/server.js:3889`, `:4047` and `:4284–4287` (compliance requirements);
- `src/server.js:4314` (self-upload);
- `src/saas-platform.js:243` (`legal_hold` is only read, never written).

## B. Independent reproduction results

**Environment** (`evidence/c90a/reproduce.log`):

- 2 logical Intel Xeon processors @ 2.10 GHz; kernel 6.18.44;
- 8,413,327,360 bytes of memory, about 7.97 GB available;
- Node 22.22.0 with SQLite 3.50.4, and Node 22.23.5 with SQLite 3.54.1, through the built-in `node:sqlite` module;
- each runtime ran once on **tmpfs** (`/dev/shm`, about 8.2 GB free, matching CP089A) and once on **ext4** (`/tmp` on `/dev/vda`, about 26.9 GB free). The ext4 runs model a durable disk, which CP089A did not have.

CP089A used a different host: 3 AMD EPYC processors, about 10.4 GB of memory, kernel 6.18.57.

**Commands.** These are the unchanged CP089A commands, run read-only from `docs/programme/evidence/c89a/` with a fresh `TMPDIR` for each runtime and filesystem (`evidence/c90a/reproduce-r2.sh`):

```sh
node --disable-warning=ExperimentalWarning --test --test-reporter=tap docs/programme/evidence/c89a/{integrity,policy,transitions}.test.mjs
node docs/programme/evidence/c89a/storage.mjs
node --disable-warning=ExperimentalWarning docs/programme/evidence/c89a/load.mjs
```

`probes.sha256` records the hashes of the probe files that were run.

| Runtime and filesystem | integrity | policy | transitions | storage | load |
| --- | --- | --- | --- | --- | --- |
| 22.22.0, tmpfs | 3/3 | 4/4 | 1/1 | exit 0, 12 scenarios | exit 0, 480 captures |
| 22.22.0, ext4 | 3/3 | 4/4 | 1/1 | exit 0 | exit 0, 480 |
| 22.23.5, tmpfs | 3/3 | 4/4 | 1/1 | exit 0 | exit 0, 480 |
| 22.23.5, ext4 | 3/3 | 4/4 | 1/1 | exit 0 | exit 0, 480 |

- **No experimental assertion failed.** That is 32 test executions (8 distinct tests × 4 runs), 48 storage scenarios and 1,920 load captures.
- **One environment failure.** The first launcher (`reproduce.sh`, log `reproduce-attempt1.log`) failed when starting storage on the first run, with exit 127, because `/usr/bin/time` is not installed. I stopped it, kept its partial output in `repro-attempt1/`, and ran the corrected launcher `reproduce-r2.sh`. This was a launcher problem, not a probe failure.
- **CP089A's own environment failure.** Its full overlay and sandbox exit 101 is a separate environment failure, which it disclosed.

## C. V-1 to V-11 acceptance matrix

Legend:

- **SQL**: a SQLite constraint, trigger or foreign key was tested.
- **Policy**: a JavaScript predicate or a hand-built fixture table was tested.
- **Untested**: application behaviour that no probe exercises.

| Item | CP089A | Independent assessment | What the scripts actually test |
| --- | --- | --- | --- |
| V-1 Relational integrity and audit | Partially validated | **Agree: partial.** | **SQL:** the reciprocal deferred birth foreign key fails at commit, and rollback leaves no identity; tenant-qualified worker foreign key; audit binding on action, entity, generation, actor and witness role; decisions cannot be updated, deleted, replaced or upserted. **Not tested:** canonical metadata binding. The `head` projection and the `period` table are mutable, with no guard. `witness` rows are inserted by hand and are **not derived from or tied to `period`**, so no immutable historical authority witness is modelled. `CHECK(requester<>actor)` exists but no test exercises it. Only the `confirm_distinct` action is modelled. |
| V-2 Lifecycle transitions | Partially validated | **Partial, and weaker than described.** | **SQL mechanism only.** The edges are inserted into an `edge` table, and a trigger refuses tuples that are not in that table. This proves the lookup-table guard works. It cannot detect a wrong edge, and it does not model case, actor, anchor, hold or supersession predicates. Only one invalid successor is tried for each (head, status, event). The edge list omits `identity_superseded` and does not distinguish *same* from *different* identity for reaffirm and correct. Requester-adjudicator inequality is **specified, not tested**. |
| V-3 Authority continuity | Partially validated | **Agree: partial (SQL).** | **SQL:** insert, material update, same-value `UPDATE`, `INSERT OR REPLACE`, and delete then re-insert give the expected period generations, and a partial unique index allows one open period. **Not tested:** `period.ended` is updated in place, so period history is not immutable; account-wide (`users`) fan-out; appointments, expiry, missed review and replay; competing writers. |
| V-4 Candidate accounting and reproducibility | Partially validated | **Partial, and weak.** | **Policy:** a hand-built `version` table and an `EXCEPT` query show that an omitted candidate stays outstanding. "Pinned versions survive churn" checks rows that are never modified. **Not tested:** reconstruction under B1 or B2, erasure gaps, display filters and counts, review dispositions. The storage benchmark adds indexed point lookups only. |
| V-5 Overlapping holds | Partially validated | **Partial, and weak.** | **SQL:** a `holds` flag table and a transaction rollback. This shows SQL rollback semantics, not the hold model. Holds are released by `UPDATE`, which is not append-only. **Not tested:** component assignment, coordinator limits, atomic batch over decisions, lock ordering between processes, escalation. |
| V-6 Recovery boundaries | Partially validated | **Agree: partial (policy).** | **Policy:** a JavaScript boolean `positive(...)` over a two-column `app` table, plus a separate journal file whose withdrawal is replayed. It shows the intended fail-closed predicate. **Not tested:** any schema-level fence, the intent, commit and seal crash windows, authenticated seals, ordered replay of privacy suppression, positive reliance after reconciliation. |
| V-7 Comparative storage | Passed within disposable scope | **Measurements accepted and reproduced exactly. The generalisation is not accepted.** | Section D. The sizes are deterministic and matched on all four runs. The B1 and B2 reductions follow from the fixture's **fixed ratio of 10 decisions per roster version**, and from integer-only rows. |
| V-8 Cross-tenant performance | Partially validated | **Agree: partial.** | The load probe's unrelated-writer samples are **n = 2** at 1 write/s and about **21–25** at 10 writes/s per phase. Those are too small for p95 claims. The writer is a single-row update on a second table in one shared file. Storage-probe lookups are uncontended. |
| V-9 Capture fence | Passed within disposable scope | **Accepted for the digest-capture fence mechanism only.** | The `data_version` check on the same connection across the sorted read, the hash and `BEGIN IMMEDIATE` is logically correct. It succeeded for every capture: 960 in CP089A and 1,920 here, with at most 11 retries per run. Only a 64-hex digest is persisted under the lock. **A complete B1 roster is not persisted under contention** (section E). |
| V-10 Review quality | Unmeasured | **Agree: unmeasured.** | `quality-fixture.json` (4 records, with sealed ground truth) is preserved. No trials or simulated accuracy. |
| V-11 Mutation coverage | Partially validated | **Agree: partial (policy).** | **Policy:** a synthetic `worker` and `material` projection changes on the listed mutation classes and not on a payroll edit. **Not tested:** any application write path, triggers on real tables, coverage-gap fail-closed behaviour. The inventory text additions are verified (section A). |

**Summary.** No item is complete. V-7 and V-9 are accepted only for their narrow measured scope. V-2, V-4 and V-5 have weaker evidence than their descriptions suggest.

## D. Storage verification

**Reproduced exactly.** On all four independent runs, every one of the 12 scenarios matched CP089A's recorded physical bytes, per-object allocated and payload bytes, and capture counts (`compare.json`).

| Check | Finding |
| --- | --- |
| Identical fixture sizes | Yes: 100, 200, 1,000 and 10,000 records, the same for each model. |
| Decision reference counts | 1,000 decisions per scenario. A references 1,000 captures; B1 and B2 reference 101 generations. |
| Roster change frequency | 100 single-worker mutations, **one every tenth decision**. B1 takes a full capture on every change, so it stores 101 full copies against A's 1,000. **The about-10× B1 reduction is produced by this schedule.** |
| Logical payload | Rows are `(generation, worker, version)` integers: about 24 bytes per member at 10,000 records under A. Real members (opaque text keys, revision hashes) are larger. CP087A's planning figure is 256 bytes. So absolute sizes are optimistic, and only the ratios carry over. |
| Physical size and indexes | Measured with `dbstat` after commit, without `VACUUM`. The secondary index `captured_by_worker` takes about 46% of the allocation in A and B1. |
| Transaction durations | Uncontended. They include the capture inside `BEGIN IMMEDIATE`. |
| Backup and restore | SQLite online backup, then a second backup of that copy into a fresh file, then reopen, `integrity_check` and a decision count. Restore time is dominated by `integrity_check` at large sizes. |
| Integrity checks | Passed in every scenario. |

**Durable disk (not measured by CP089A).** The storage probe uses SQLite's default rollback journal with synchronous `FULL`, unlike the load probe's WAL. On ext4 the transaction p95 rises sharply:

| Records | A | B1 | B2 |
| ---: | ---: | ---: | ---: |
| 10,000 | 371–404 ms | **46–47 ms** (max 95–138 ms) | about 2 ms |
| 1,000 | about 39–41 ms | about 6.2–6.6 ms | — |
| 200 | about 10 ms | about 2.7–2.9 ms | — |

For comparison, B1 at 10,000 on tmpfs was 10.9–11.5 ms. B1 at 10,000 records therefore sits at the edge of CP087A's proposed **≤50 ms identity write-lock** target on a durable disk, without contention. These are environment-specific measurements, not production capacity.

**Are the B1 and B2 reductions supported?**

- **For the measured schedule (10 decisions per roster version): yes,** and they reproduce exactly.
- **As a general property: no.** B1's saving depends on how many decisions share one roster version.
  - Under the provisional pilot parameters (arithmetic, not measured): a 200-record roster at 1% churn per hour has about 2 material changes an hour, or about 1,440 in 30 days. The 10% start cap gives about 20 positive starts in 30 days.
  - Almost every decision, and every stale-snapshot refresh, would therefore pin a **new** version. B1 would then store close to one full capture per decision, approaching A.
  - B1 is still preferable to A where decisions or refreshes share a version, as in overlapping-case batches and re-reads, and it never stores more than A.
- **B2** is tiny because it stores one changed row per version. Whole-roster reconstruction, erasure and ordered recovery are untested, so its footprint cannot yet be weighed against its costs.

B1 stays the central preferred experimental candidate. **No storage architecture is selected.**

## E. Performance verification

- **Captures.** CP089A recorded 960 scheduled captures (480 per runtime, 12 scenarios × 40), all successful, with 3 retries per runtime. I reproduced 1,920 captures: 0 failed, 2–11 retries per run, and no unrelated-write failures. Worst preparation p95 was 7.7–13.9 ms, and worst lock-held p95 was 0.048–0.133 ms.
- **Digest versus snapshot persistence.** **Confirmed by reading the code.** `load.mjs` reads and hashes the roster outside the lock, then under `BEGIN IMMEDIATE` stores only the digest (`INSERT OR IGNORE INTO capture VALUES(?)`). The sub-millisecond lock times therefore measure a digest insert. The cost of persisting a **complete B1 roster** under the lock is measured only by `storage.mjs`, **without contention**: 11 ms p95 on tmpfs and 46–47 ms on ext4 at 10,000 records.
- **Offered versus observed writes.** At 1 write/s the unrelated writer produces **2** baseline and **2** capture-phase samples per scenario (about 2.2 s phases). At 10 writes/s it produces about **21–25**. These samples support "no failure observed". They do not support p95 latency comparisons; CP089A's "worst positive change in unrelated-write p95: 0.080 ms" rests on n = 2 at 1 write/s.
- **Measurement method.**
  - The writer is a `worker_threads` thread in the same process, using `setInterval`.
  - `busy_timeout` is 20 ms.
  - There is one capture connection, captures are spaced 56 ms apart, and there are three preparation attempts.
  - It is a WAL database on tmpfs, so there is no fsync cost.
- **Sample sufficiency and the conflict window.** At 10,000 records with 10 writes/s, a capture window of about 15–20 ms predicts a conflict on roughly 15–20% of attempts. The observed retries (at most 6 in one scenario) are consistent with that, but the 40-attempt samples are small.
- **Shared-memory limits.** tmpfs removes durable-storage latency. The ext4 runs show that durability raises write-transaction costs about 4–5×. **None of these figures is durable production capacity.**
- **Production relevance.** These results establish that the fence mechanism is correct and that capture is not starved at these offered loads, on these hosts. They do not establish multi-tenant production throughput, contended B1 persistence, multi-process writers or fsync-bound WAL behaviour.

## F. Experimental limitations

1. The probes use simplified schemas, not the V2 relational contract: no `wi_*` tables, actor contexts, appointments, cases or snapshots.
2. Several "validations" are policy predicates or fixture tables, not constraints (V-4, V-5, V-6, V-11).
3. There are mutable projection and period tables, and witnesses are not derived from periods.
4. Storage uses integer rows and a fixed 10:1 decisions-per-version schedule.
5. The load probe has tiny unrelated-write samples, one in-process writer thread, and tmpfs only.
6. No application write path, trigger on a real table, recovery crash window, erasure or human review was exercised.
7. Two different hosts were used (CP089A and this review). Timings are not comparable across them; sizes are.

## G. Prioritised remaining validation requirements

| Priority | Gap | Evidence needed for acceptance |
| --- | --- | --- |
| 1 | Complete B1 snapshot persistence under contention | Full roster rows inserted under `BEGIN IMMEDIATE` at 200, 1,000 and 10,000 records. Independent writer **processes** at 0, 1, 10 and 50 writes/s. Durable disk with WAL, `synchronous=NORMAL` and `FULL`. At least 200 captures per cell. Report the p95 and p99 of lock hold and unrelated-write latency, capture success and retries, busy errors, and checkpoint stalls. |
| 2 | Realistic decision-to-version ratio for storage | A, B1 and B2 under churn derived from pilot parameters (1% per hour) with decisions at the capped rate, plus refreshes. Realistic row width, with text keys and revision hashes. Report bytes per decision and growth over 30, 90 and 365 simulated days. |
| 3 | Immutable historical authority witnesses | Append-only periods (open and close events, no in-place `UPDATE`). Witnesses derived from, and foreign-keyed to, periods. Decisions bind the witness for the period that was current at write time. Refuse tampering with history. |
| 4 | Exact audit metadata association | Binding of canonical metadata (tenant, subject, decision ID or batch commitment, generation, disposition, appointment, snapshot). Refuse each single-field substitution. Check the chain link with the existing audit hash routine (D1 caveat recorded). |
| 5 | Complete lifecycle predicates | A V2 `wi_decision`, `wi_case` and `wi_identity_event` schema with SQL guards for every §1 edge, including actors, R≠A, a challenge adjudicator different from the earlier one, the anchor's current confirmed head, holds, same-versus-different identity, and supersession. Test the complement of every (head, case, event, actor-role) combination. |
| 6 | Account-wide authority changes | `users` status and identity changes fan out to every tenant period. Same-value updates do not. |
| 7 | Appointment expiry and replay | Appointment and event tables; denial on expiry or missed review at the time of use; permanent invalidation on period change; replay denied after loss; no revival after re-admission. |
| 8 | Independent writer concurrency | Separate OS processes for decision, membership, roster and dispute writes. Overlapping-batch lock ordering without deadlock. Exactly one outcome for each race. |
| 9 | Overlapping case holds and coordinator limits | Append-only hold events, connected-component computation, an atomic batch over decisions, and a coordinator role that cannot decide or release. No closure on a deadline. |
| 10 | Review-specific dispositions | Per-candidate disposition rows, display-filter counts, refusal to finalise with unaccounted candidates, and no attestation of hidden candidates. |
| 11 | B2 whole-roster reconstruction | Rebuild the full roster at a pinned generation from the change log. Byte-equality with B1 capture. Reconstruction time at 10,000 records. |
| 12 | Lawful erasure gaps | Suppressing a roster leaf leaves an explicit gap, keeps active review unresolved, and survives restore and replay. No resurrection. |
| 13 | Recovery interruption scenarios | Crashes between intent and commit and between commit and seal (process kill). Restore of a sealed backup taken before an unsealed withdrawal. Ordered replay, including privacy suppression. Re-baseline (C-2) withdrawal only. Positive reliance only after fresh appointment and sealed reconciliation. |
| 14 | Mutation coverage | Triggers or derivation on minimal copies of the real `workers`, `worker_documents`, `worker_compliance_requirements`, `memberships`, `users` and C03 evidence tables. Execute each C-5 writer statement verbatim. Show that an uncovered writer fails identity review closed and never fails the ordinary write. |
| — | V-10 human review quality | Remains unauthorised. Keep the fixture and method. |

## H. Proposed CP091A specification (bounded extension; disposable only)

**Scope:** priorities 1–8 above, plus 14. Priorities 9–13 move to a later CP093A unless time allows, and V-10 stays out. CP089A's successful V-1 birth and audit-action tests, the V-3 period-generation tests and the V-9 digest fence should not be repeated, except as regression controls.

**Constraints:**

- disposable SQLite files only;
- separate OS processes for writers;
- no `src` change, installer, route, service or production data;
- Node 22.22.0 and 22.23.5;
- durable disk (ext4 or equivalent) **and** tmpfs, both stated;
- environment (CPU, memory, filesystem, free space, SQLite version, journal and synchronous modes) recorded for every run.

**Experiments and measurable acceptance criteria:**

1. **Contended B1 persistence** (priority 1).
   - Capture succeeds or reports unresolved; never a forced decision.
   - At 200 records on a durable disk with WAL and `synchronous=NORMAL`, unrelated-write p95 rises by **≤25 ms** and identity lock-hold p95 is **≤50 ms**, both at 10 writes/s. These are the CP087A proposed targets: report pass or fail, do not tune.
   - Zero unrelated-write failures caused by identity work.
   - At least 200 captures per cell.
   - The same measurements at 1,000 and 10,000 records, reported without thresholds.
2. **Realistic storage** (priority 2). Bytes per decision for A, B1 and B2 at the pilot-derived ratio, with realistic row width. Report **how B1's saving varies with the decisions-per-version ratio** across 0.1, 1 and 10.
3. **Authority witnesses and audit metadata** (priorities 3 and 4). Every single-field substitution is refused, and so is every attempt to edit witness or period history. 100% of planned negative cases are refused, and the planned list is published.
4. **Lifecycle predicates** (priority 5). Every addendum §1 edge is accepted with the correct actors and state. The full generated complement over (head, case state, event, actor role, same or different identity) is refused. The counts of the complement and of accepted cases are published.
5. **Account-wide authority and appointments** (priorities 6 and 7). Fan-out across at least 3 tenants. Every expiry, missed-review, loss and re-admission scenario is denied as specified, and replay after loss is denied.
6. **Process concurrency** (priority 8). At least 3 races of each pair: decision against membership loss, decision against dispute, roster write against capture, and batch against batch. Exactly one outcome per race, verified state, no deadlock or busy error escaping its bounded retry, and an intact audit chain.
7. **Mutation coverage** (priority 14). Each C-5 and CP087A §7 writer statement runs verbatim on a minimal table copy. The expected projection or invalidation effect is observed. Dropping one trigger, to simulate a coverage gap, makes identity review fail closed while the ordinary write still succeeds.

**Required evidence:**

- immutable launchers;
- TAP and JSONL for both runtimes and both filesystems;
- the environment record;
- query plans;
- the published lists of negative cases and complements;
- a comparison table against these criteria, with every target reported as pass, fail or unmeasured;
- environment failures listed separately.

No result is to be generalised to production capacity.

## I. Deferred dependencies

| Dependency | Scope |
| --- | --- |
| **P1** | Lawful-use predicate, identity confirmation, retention of snapshots and witnesses, erasure, holds, backups |
| **PRG08** | Checkpoint and journal custody, seals, operator runbook, re-baseline approval |
| **D1** | Trusted writers and insert guards |
| **O4** | Durable-disk capacity and thresholds |
| **D2, E19** | Unaffected |

D1, D2, P1, O4 and E19 remain open. C03 remains open.

## J. Final acceptance recommendation

**Accept the CP089A recorded results as accurate and reproducible within their disposable scope.**

- No assertion failed across 32 independent test executions.
- The storage sizes match exactly on both runtimes and both filesystems.
- All 1,920 captures succeeded.

**Do not accept any V item as complete.**

- V-7 is accepted as a measurement of the stated schedule only. The B1 and B2 reductions are not general properties.
- V-9 is accepted for the digest-capture fence only.
- V-2, V-4 and V-5 have weaker evidence than their CP089A descriptions, and should be read as mechanism or fixture checks.
- V-10 stays unmeasured.

**Proceed to a separately authorised CP091A disposable extension (section H),** prioritising contended B1 persistence on a durable disk and the relational and authority gaps. No application implementation, storage architecture selection, schema installation or activation is authorised.

## K. Complete changed-file inventory (this review, from `8b53269`)

| Status | File |
| --- | --- |
| A | `docs/programme/CLAUDE-PRG05C-C03-CHECKPOINT-089A-VALIDATION-REVIEW.md` |
| A | `docs/programme/evidence/c90a/reproduce.sh` (attempt 1 launcher, failed on missing `/usr/bin/time`) |
| A | `docs/programme/evidence/c90a/reproduce-attempt1.log` |
| A | `docs/programme/evidence/c90a/repro-attempt1/*` (9 files: partial attempt-1 output for 22.22.0 on tmpfs; its load run was interrupted when the launcher was stopped) |
| A | `docs/programme/evidence/c90a/reproduce-r2.sh` (launcher used) |
| A | `docs/programme/evidence/c90a/reproduce.log`, `docs/programme/evidence/c90a/reproduce-done` (completion marker) |
| A | `docs/programme/evidence/c90a/probes.sha256` |
| A | `docs/programme/evidence/c90a/repro/*` (36 files: TAP, JSONL, stderr and exit files for 2 runtimes × 2 filesystems) |
| A | `docs/programme/evidence/c90a/compare.py`, `docs/programme/evidence/c90a/compare.json` |
| M | `.claude/project-memory/PROGRESS.md` (progress line through `npm run memory:task`) |
| M | `SHA256SUMS.txt` (`npm run manifest:update`) |

`docs/programme/evidence/c89a/` and all other existing evidence are unchanged.
