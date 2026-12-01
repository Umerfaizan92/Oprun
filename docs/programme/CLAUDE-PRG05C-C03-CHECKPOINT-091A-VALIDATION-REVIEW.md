# Claude independent review: CP091A validation extension and durable-disk gate (Checkpoint 092A)

Reviewer: Claude (independent). Author of CP091A: Codex. Date: 1 December 2026 (UTC).

**Scope.** This review covers the following:

- a disposable assessment of the CP091A evidence;
- the mandatory durable-disk pilot gate, run with CP091A's **unchanged** B1 persistence probe;
- a bounded, targeted reproduction of the large-roster contention;
- independent functional, race, checkpoint and storage reproduction.

**What was not touched.** No application code, production schema, installer, route, service, deployment, production data, human trial or expenditure was involved. All databases were synthetic and temporary, and each probe removed its own scratch directory.

**Where the evidence lives.** All new evidence is under `docs/programme/evidence/c92a/`. The `c91a/` evidence is unchanged.

## A. Provenance and preservation

| Item | Value |
| --- | --- |
| Reviewed commit | `d26e52ae5ebc1a2de6bf42be24ffb45194cbaade`. This is the remote head of `codex/prg05c-c03-worker-identity-validation-extension-20261201`, verified with `git ls-remote`. |
| Ancestry | `8703ca4` (baseline), then `dce435e`, then `8b53269` (CP089A), then `ebae367` (CP090A), then `d26e52a`. This is a single commit, and both `ebae367` and `8703ca4` are its ancestors. |
| Review branch | `claude/prg05c-c03-worker-identity-validation-extension-review-20261201`, from `d26e52a` |
| `origin/main` at review | `234f56d`. It is not an ancestor-relevant change and was not touched. |

**Changed-file inventory, `ebae367..d26e52a`** (240 files):

- `A docs/programme/PRG05C-C03-CHECKPOINT-091A.md`
- `M SHA256SUMS.txt`
- 238 files added under `docs/programme/evidence/c91a/`:
  - **Probes:** `load.mjs`, `storage.mjs`, `checkpoint.mjs`, `races.mjs`, `races-initial.mjs`, `authority.test.mjs`, `authority-initial.test.mjs`, `lifecycle.test.mjs`, `mutation.test.mjs`, `mutation-initial.test.mjs`.
  - **Launchers and summary:** `run-load.sh`, `run-functional.sh`, `run-storage.sh`, `summarize.py`, `matrix.json`.
  - **Notes and checksums:** `plan.md`, `inventory.md`, `commands.md`, `preflight.log`, `probes.sha256`.
  - **Cell directories:** 16 cell directories (`n*`, `slow*`, `extra*`), each with JSONL, stderr, exit and environment files.
  - **Runtime outputs:** paired runtime outputs for storage, checkpoint, functional, the races and the retained failed initial race run.

**Preservation.** These paths are byte-identical between `8703ca4` and `d26e52a`:

- `src/`, `scripts/`, `qa/`, `saas/`, `server.js` and `render.yaml`;
- evidence `c70` to `c84`.

Evidence `c89a` and `c90a` are byte-identical between `ebae367` and `d26e52a`. The application runtime, schemas, routes, installers and historical tests are therefore unchanged.

**Original evidence is intact.** CP091A's original scripts, measurements, failures and exit receipts are unchanged:

- the `races-initial-*.exit` files are `1`;
- all 48 load cells and all other receipts are `0`;
- `c91a/load.mjs` hashes to `3ff8ea2f…604c6a`, which matches `c91a/probes.sha256`.

CP092A ran every CP091A script read-only from `c91a/`, with output directed only to `c92a/`. `run-load.sh` and `run-functional.sh` write into their own directory, so they were **not** used. `c92a/run-cells.sh` and `c92a/reproduce-functional.sh` replace them and refuse to overwrite an existing receipt.

## B. Environment and capacity preflight

These figures are recorded in `c92a/preflight.log`, `medium-*.json` and each run's `environment.log`.

| Item | Value |
| --- | --- |
| Processor and memory | 2 logical Intel Xeon processors @ 2.10 GHz; 8,413,327,360 bytes of memory (about 7.8 GB available); kernel 6.18.44 |
| Runtimes | Node 22.22.0 (`node:sqlite` with SQLite 3.50.4) and Node 22.23.5 (SQLite 3.54.1) |
| Durable root | `/tmp` on **ext4** `/dev/vda` (virtio, 256 GB device, `write_cache = write back`). **27,560,321,024 bytes free** before the runs; 27,560,308,736 after the medium probe. |
| Shared-memory root | `/dev/shm` tmpfs with 8,413,302,784 bytes free |
| Medium characterisation | A 1,000-sample 4 KiB `fdatasync` series gave p50 0.17 ms, p95 0.38 ms, p99 0.46 ms and a maximum of 0.92 ms. A 1 GiB write followed by `fsync` ran at 954 MiB/s. The tmpfs control gave 0.0004 ms and 2,692 MiB/s. |
| Expected consumption | **Gate cell:** 200 captures × 200 rows × about 200 B gives about 8 MB, plus WAL (1,000-page checkpoint, about 4 MB). **10,000-worker cell:** about 300–400 MB plus WAL. The peak need is under 1 GB, against 27.5 GB available. |
| Host load | Load average 0.00–0.53 during runs. The runs were strictly sequential with no other benchmark workload (`runs/*/cells.log`). |

**Capacity verdict.** Adequate durable scratch capacity is available, so the mandatory gate was executable. The capacity verdict rests on the measured free space against expected consumption, not on the success of the medium probe.

**Durability limitation.** The ext4 filesystem issues real `fsync` calls to a virtio block device. Its sub-millisecond `fdatasync` latency shows that a host-side write-back cache sits behind it, and power-loss durability of that host layer **cannot be verified**. The gate results below therefore characterise a real filesystem and fsync path on this VM. They do not characterise a power-safe medium, and they are not production capacity (O4 open).

CP091A's own preflight shows that its overlay root had **0 bytes available**. Its decision not to attempt a durable cell was correct.

## C. Independent CP091A evidence verification

`c92a/verify_c91a.py` recomputes every cell from raw JSONL, independently of `summarize.py`. The output is in `c91a-recomputed.json`.

| Claim | Recomputed | Supported |
| --- | --- | --- |
| Completed tmpfs cells | 48, no duplicates, all exit `0` | Yes |
| Scheduled captures | 9,600 | Yes |
| Persisted and verified | 9,558 | Yes. Exit 0 means each version reread matched its count and digest, and `integrity_check` returned `ok`. |
| Unresolved | 42: 6, 11, 6 and 19 in the four 10,000-worker cells at 50 writes/s | Yes |
| Retries | 1,003 | Yes |
| Successful baseline writes | 7,202 | Yes |
| Successful capture-phase writes | 7,982 | Yes |
| Failed unrelated writes | 55, all in capture phases: 1 in 22.22.0 `10000:10:FULL`, plus 15, 5, 16 and 18 at `10000:50` | Yes |
| At least 200 observations in every nonzero phase | Every phase has at least 200 | Yes |
| 200-worker tmpfs `10:NORMAL` lock-hold p95 of 0.788 and 0.841 ms, and added write p95 of −0.052 and −0.020 ms | Matches | Yes |
| Checkpoint control returning busy after 20.45–20.59 ms | Matches. **However, this value is the control's own `busy_timeout = 20` expiring, not a measured checkpoint stall.** | Number supported; interpretation limited |
| Write rates recorded (CP091A `plan.md`: "Record actual counts and rates") | Counts are recorded; **rates are not.** The probe emits no timestamps. | Partly. CP091A §C discloses this. |

**Additional findings from the raw data:**

1. **Capture busy errors: none.** All 48 cells have an empty `errors` array, so every one of the 1,003 retries and 42 unresolved captures came from the `PRAGMA data_version` fence, not from lock acquisition. The capture connection's own roster mutation does not change `data_version`. The only other connection writes the unrelated `other` table. **Every fence invalidation was therefore caused by an unrelated write that could not change the roster.** The fence is correct, because it is conservative, but it works at database scope, and at 10,000 workers and 50 writes/s it converts unrelated traffic into unresolved identity captures.
2. **The 10,000-worker cells breach the unchanged ≤25 ms added-write target in 7 of 8 nonzero-rate tmpfs cells.**
   - At 10 writes/s: 22.22.0 `NORMAL` 33.2 ms, 22.23.5 `FULL` 33.2 ms, and the others about 18.3 ms.
   - At 50 writes/s: 32.6–33.5 ms.
   - Even at 1 writes/s: 7.9–18.3 ms.

   CP091A reported the failures but not these added-p95 values. The 1,000-worker cells stay at or below 3.1 ms.
3. **The added-write distributions are quantised** near 3, 8, 18 and 33 ms. These are the retry instants of SQLite's default busy handler under `busy_timeout = 50`: cumulative sleeps of 1, 2, 5, 10 and 15 ms, then a final 17 ms. A write that waits for the lock resumes only at those instants, so its latency reflects that schedule rather than the actual lock-hold time (section E).
4. **Lock-hold samples include fenced rollbacks and the auto-checkpoint work** that runs inside `COMMIT`, as CP091A disclosed. At 10,000 workers on tmpfs, lock-hold p95 is 32–39 ms and the maximum reaches 107 ms.

**Verdict:** every number CP091A reported is supported by its retained evidence. The omissions are those in items 2 and 3 above, and the rate statement it disclosed.

## D. Durable-disk pilot gate results

These criteria were declared before execution in `c92a/plan.md`.

**Run conditions:**

- **Probe:** `c91a/load.mjs`, unchanged.
- **Cell:** 200 workers, 10 offered unrelated writes/s, WAL, `synchronous = NORMAL`, `busy_timeout = 50`, `wal_autocheckpoint = 1000`.
- **Root:** `/tmp` (ext4).
- **Replicates:** 3 per runtime, run sequentially and interleaved.
- **Pass rule:** fixed in advance. The gate passes only if **every** replicate on **both** runtimes meets every criterion.

Evaluation: `evaluate_gate.py`, written to `gate-evaluation.json`.

**Lock hold and unrelated-write latency:**

| Run | Lock hold p50/p95/p99/max (ms) | Baseline write p95 (n) | Capture write p95 (n) | Added p95 | Write failures |
| --- | --- | --- | --- | ---: | ---: |
| 22.22.0 r1 | 0.42 / **0.64** / 8.82 / 12.36 | 0.088 (200) | 0.085 (200) | −0.003 | 0 |
| 22.22.0 r2 | 0.43 / **0.52** / 10.06 / 14.34 | 0.079 (200) | 0.077 (200) | −0.002 | 0 |
| 22.22.0 r3 | 0.42 / **0.74** / 10.71 / 15.57 | 0.077 (200) | 0.106 (200) | +0.029 | 0 |
| 22.23.5 r1 | 0.35 / **0.45** / 10.22 / 13.41 | 0.098 (200) | 0.077 (200) | −0.021 | 0 |
| 22.23.5 r2 | 0.40 / **0.63** / 9.57 / 12.84 | 0.091 (200) | 0.071 (200) | −0.020 | 0 |
| 22.23.5 r3 | 0.44 / **0.67** / 10.81 / 15.41 | 0.147 (200) | 0.120 (200) | −0.027 | 0 |

**Captures, retries and integrity:**

| Run | Captures persisted and verified | Unresolved | Retries |
| --- | --- | ---: | ---: |
| 22.22.0 r1 | 200 | 0 | 1 |
| 22.22.0 r2 | 200 | 0 | 0 |
| 22.22.0 r3 | 200 | 0 | 0 |
| 22.23.5 r1 | 200 | 0 | 4 |
| 22.23.5 r2 | 200 | 0 | 4 |
| 22.23.5 r3 | 200 | 0 | 0 |

Every replicate exited 0, so each committed snapshot was verified by count, digest and `PRAGMA integrity_check`.

**Gate verdict: PASS on all 6 replicates (1,200 scheduled captures in total).**

- Lock-hold p95 was 0.45–0.74 ms against a 50 ms limit.
- Added write p95 was −0.027 to +0.029 ms against a 25 ms limit.
- There were no unrelated-write failures.
- Every snapshot verified.
- Every phase had at least 200 observations.
- No capture went unresolved, and nothing was forced.

**Other recorded values:**

- Lock wait p95 was 0.006–0.009 ms, with a maximum of 1.17 ms.
- Capture-phase write maximum was 0.94–3.91 ms.
- Acquisition never failed.

**Rates and checkpoint behaviour.** These come from the instrumented copy at the identical cell (`runs/trace-ext4-*`, `trace-analysis.json`). The instrumentation diff is in `load-instrumented.diff`, and these runs do not decide the gate.

- **Write rates:** with 10/s offered, the observed successful rate was **9.968–9.975/s** in both phases on both runtimes. 198 of the 200 capture-phase writes fell while captures were active, so dilution was negligible.
- **Checkpoint commits:** exactly **3 WAL restarts (completed auto-checkpoints) in 200 commits** per runtime. Each restart was immediately preceded by one slow `COMMIT` of **9.6–13.3 ms**. Ordinary commit p95 was 0.08–0.09 ms.
- **The ext4 lock-hold p99 and maximum (9–16 ms) are checkpoint work** measured inside `COMMIT`. The tmpfs control at the same cell had a p99 of 0.72–0.97 ms and a maximum of about 2 ms.
- **Checkpoints did not delay the unrelated writer.** Its capture-phase maximum was 1.2–1.6 ms. This is consistent with SQLite running the WAL hook's checkpoint after the write lock is released, so the lock-hold metric is a conservative upper bound for those commits.

**Interpretation.**

- **What it shows:** the mandatory 200-worker WAL/`NORMAL` gate is now **measured and passes** on this VM's ext4 path on both runtimes.
- **What it does not establish:** behaviour on media where `fsync` costs milliseconds. Checkpoint commits fsync both the WAL and the database, so their tails would grow.
- **Also not established:** `FULL` mode, larger rosters, concurrent tenants, or production capacity. D1, P1 and O4 stay open.

## E. Large-roster contention findings

**Method.** This is a bounded, isolated reproduction of the two failure-bearing cell types, `10000:10:FULL` and `10000:50:NORMAL`:

- both runtimes, on both tmpfs and ext4, giving 8 runs;
- run strictly sequentially, with load average at or below 0.53;
- using the instrumented probe, with **unchanged timeouts, thresholds and retry bounds**.

Analysis: `analyse_trace.py`, written to `trace-analysis.json`.

| Run | Failed writes | Unresolved | Retries | Lock-hold p95 / max | Added write p95 | Observed rate (offered) |
| --- | ---: | ---: | ---: | --- | ---: | --- |
| tmpfs 22.22.0 `10:FULL` | 0 | 0 | 41 | 21.4 / 27.3 | 18.4 | 9.98 (10) |
| tmpfs 22.22.0 `50:NORMAL` | **4** | 3 | 221 | 19.7 / 31.3 | 18.5 | 48.0 (50) |
| tmpfs 22.23.5 `10:FULL` | 0 | 0 | 36 | 19.0 / 29.4 | 18.6 | 9.97 (10) |
| tmpfs 22.23.5 `50:NORMAL` | 0 | 3 | 198 | 18.6 / 25.8 | 18.5 | 48.4 (50) |
| ext4 22.22.0 `10:FULL` | 0 | 0 | 70 | 35.3 / 50.7 | **32.6** | 9.98 (10) |
| ext4 22.22.0 `50:NORMAL` | 0 | 11 | 186 | 33.1 / 40.3 | 18.8 | 48.6 (50) |
| ext4 22.23.5 `10:FULL` | 0 | 0 | 29 | 32.2 / 49.1 | 20.7 | 9.97 (10) |
| ext4 22.23.5 `50:NORMAL` | 0 | 3 | 180 | 29.0 / 62.5 | 18.7 | 48.4 (50) |

Each row is one isolated run of 200 scheduled captures.

**Findings:**

1. **Exact error.** Every failed write, in CP091A (55) and here (4), is `ERR_SQLITE_ERROR` with `errcode 5` (`SQLITE_BUSY`) and the message "database is locked". Each was raised after **50.6–62.2 ms**, which is when `busy_timeout = 50` expires. No baseline-phase write ever failed in either review.
2. **Attribution to identity work.** In the instrumented runs, **every** failed write overlapped 2–3 consecutive identity transactions, with at least one capture commit and the roster mutation(s) between them. Each also started while an identity lock was already held.
   - No single overlapping hold reached 50 ms; the maximum was 19–25 ms.
   - The waiter's busy-handler retries at about 1, 3, 8, 18 and 33 ms each found the lock held by the next identity transaction.
   - This is **starvation from back-to-back identity transactions**: the busy handler polls rather than queues.
   - Of the 968 slow capture-phase writes (over 5 ms) across the 8 runs, 962 overlapped an identity lock, 6 overlapped only a roster mutation, and **none** were unexplained.

   **The failures are attributable to identity work.** They come from the capture, plus the synthetic roster mutation that the probe performs immediately before each capture.
3. **Host interference amplified the CP091A counts but did not cause them.** CP091A ran its launch groups overlapping on a shared host and recorded 55 failures. Isolated runs recorded 4 failures in 1,600 captures. Starvation still occurs without interference.
4. **Busy-handler quantisation.** Blocked writes complete in clusters near 3, 8, 18 and 33 ms. The "added p95" of about 18.4–18.8 ms, seen in most 10,000-worker runs, is the 18 ms retry instant, not a measured lock duration. A hold of 19 ms costs a waiter about 33 ms. **The ≤25 ms added-write criterion is exceeded at 10,000 workers on ext4 `FULL`** (32.6 ms on 22.22.0), and in 7 of the 8 CP091A tmpfs cells.
5. **Roster mutation before capture.** On ext4 the probe's single-row mutation commit had a p95 of 7.8–9.5 ms, against 0.12–0.27 ms on tmpfs. That is because auto-checkpoint frequently runs on that commit: 57–66 WAL restarts per 200 captures at 10,000 workers. The mutation's lock interval adds to the back-to-back sequence in finding 2.
6. **Auto-checkpoint contribution.**
   - At 10,000 workers a capture writes about 350 or more WAL pages, so a checkpoint follows about every third capture.
   - Under ext4 `FULL` every capture `COMMIT` exceeded 2 ms, with checkpoint commits up to 26 ms.
   - Checkpoint work inflates the measured hold. Writer exclusion comes from the capture insert itself (lock-hold p95 of 18.6–21.4 ms on tmpfs and 29–35 ms on ext4).
7. **Unresolved captures** (3–11 per run at 50 writes/s) come entirely from the database-wide `data_version` fence observing unrelated writes. No capture lock acquisition failed.
8. **Offered versus observed rates.** These are within 0.3% at 10/s and within 4% at 50/s (48.0–48.6/s during captures). Some setInterval drift occurs while writes are blocked.

**Recommended experimental corrections.** These are for a later checkpoint. Timeouts and thresholds stay unchanged.

1. Replace the database-wide `data_version` fence with a **roster-scoped revision fence**: a revision row read in the same snapshot as the roster and rechecked under the lock. Then unrelated writes cannot invalidate captures.
2. **Bound the duration of a single identity write transaction at 10,000 workers.** For example, persist a large capture in one transaction but measure it on its own, or test chunked staging into an unpublished version that is published atomically. Report waiter latency separately from hold.
3. **Enforce spacing between consecutive identity transactions,** or yield between the mutation and the capture, so a waiting unrelated writer gets a turn. Measure starvation explicitly as the number of consecutive identity transactions a waiter observes.
4. **Record per-write timestamps and per-commit checkpoint markers in the standard probe,** as the CP092A instrumentation does. Report busy-handler-quantised latency as a distribution, not only as p95.
5. **Run cells in isolation,** with one cell at a time on the host.

## F. Storage verification and retention-policy limitations

**Verification.**

- I recomputed the CP091A day-30, day-90 and day-365 table from raw JSONL. All 27 rows per runtime match, and they are identical across runtimes.
- I also re-ran `storage.mjs` on **ext4** with both runtimes (`repro/storage-*-ext4.jsonl`). The output is **byte-identical** to CP091A's tmpfs output, apart from the `node` and `sqlite` fields.
- The row width is 216 text bytes per member (32 + 32 + 64 + 64 + 24).
- The ratios behave as stated: 0.1 gives 2,433 versions, 2,190 unreferenced and 243 decisions; 1 gives 243 and 243; 10 gives 24 versions and 240 decisions.

Day-365 physical bytes (the day-30 and day-90 values are in `c91a/storage-*.jsonl`):

| Ratio | A | B1 | B2 | B1 ÷ A |
| ---: | ---: | ---: | ---: | ---: |
| 0.1 | 15,663,104 | 155,152,384 | 5,877,760 | 9.9 |
| 1 | 15,503,360 | 15,503,360 | 5,718,016 | 1.0 |
| 10 | 15,306,752 | 1,613,824 | 5,697,536 | 0.105 |

**Inherent characteristics versus policy-dependent allocation.**

**Inherent:**

- B1 stores at most one full roster per *distinct captured version*, and A one per *completed decision*.
- With equal retention, B1 is never larger than A, and is smaller when decisions share a version (ratio above 1).
- At ratio 1 the two are byte-identical.
- B2 is about 5.7–5.9 MB, set by churn (17,520 single-worker deltas a year) and independent of the ratio. Whole-roster reconstruction is not measured.

**Policy-dependent:** the 0.1 result.

- At this ratio B1 retains **every** captured version, including 2,190 refreshes and unfinished assessments that no decision references, as full rosters (about 89% of its allocation).
- A retains only metadata for those, and copies the roster only when a decision completes.
- A therefore also embodies a semantic difference. It does not pin the candidate set at capture time for an assessment still in progress, so it cannot reproduce what an unfinished reviewer saw.
- Under equivalent retention there are two options. Either discard unreferenced B1 captures on completion or abandonment, or retain A copies for in-progress assessments. B1 at 0.1 would then hold about 243 referenced rosters, close to A.
  - This is derived from the measured ratio-1 rows, not measured at 0.1 itself.

**Recommended future comparison** (bounded, with no deletion automation and P1 open):

- **Equivalent retention models:** two explicit, equivalent retention models applied to A and B1 alike:
  1. keep everything a review displayed;
  2. keep only rosters referenced by completed decisions plus open assessments.
- **Measured events:** abandonment and refresh events.
- **Measured points:** days 30, 90 and 365, at ratios 0.1, 1 and 10.
- **Reported quantities:** referenced versus unreferenced bytes for each model.
- **B2:** reconstruction cost reported alongside.

## G. Functional reproduction

**Reproduction.** Run by `reproduce-functional.sh`, with outputs in `repro/` and everything on both runtimes:

| Probe | Result |
| --- | --- |
| `authority`, `lifecycle` and `mutation` tests | **4/4 pass**; `{"accepted":36,"refused":3708,"extraNegative":6}` |
| `races.mjs` | Exit 0 on ext4 and tmpfs: 48 trials with ordering, row state and audit chain verified. Both orderings occurred for most pairs, and there were no busy retries. |
| `checkpoint.mjs` | Exit 0. Pinned TRUNCATE returned busy at 20.5–21.7 ms, the 20 ms timeout. Release took 0.87–1.5 ms on ext4 and 0.04–0.07 ms on tmpfs. |
| CP092A `adversarial.test.mjs` | **6/6 pass.** It loads CP091A's fixture and edges verbatim and records the behaviour below. |

**Counts verified.**

- **Edges:** 36 = 12 base edges, plus 3 heads × 2 intake terminals, plus 3 heads × 6 privacy edges.
- **Complement:** the grid is 6 heads × 6 states × 13 events (12 used plus `override`) × 4 roles × 2 identity relations = 3,744 tuples. Removing the 36 edges leaves 3,708, and all are refused. The 6 additional negatives cover R = A, actor = previous, a missing anchor for `correct` and `continuity`, and holds and dependencies on `supersede`.
- **Wrong successor:** CP092A also tested every admitted key with each **wrong successor**. All **1,260/1,260** were refused, so the whitelist binds the full tuple.

| Property | Classification | Basis |
| --- | --- | --- |
| Historical authority witnesses | **Derived relational guarantee (partial).** | `period` and `ended` are append-only by trigger. `INSERT OR REPLACE` on `period` is refused because `recursive_triggers` is on. Decisions bind `(tenant, appointment, actor, seq)` by composite foreign key. **Gap:** `appointment` rows are **mutable**. CP092A A2 shows that extending `expires` and `review_due` succeeds and revives eligibility. |
| Canonical audit metadata | **Derived (partial).** | Substitution of each of the 7 bound fields is refused. **Gap:** the **requester** (and the period `seq`) is not in the metadata, so substituting the requester is accepted (A3). The "chain" is a per-row digest, not a linked chain, and not the production audit routine. |
| Requester and adjudicator separation | **Derived** (`CHECK(requester<>actor)`) | Tested |
| Append-only history | **Derived** for `period`, `ended`, `decision` and `audit`. UPDATE, DELETE, REPLACE and UPSERT are refused (A4). | `account`, `member` and `appointment` are mutable sources, and `appointment` mutability is the material gap. |
| Current projection | **Derived view** (`current_head`) | It cannot be written, so there is no projection-tamper surface. It is a trivial maximum-generation view. |
| Lifecycle transition predicates | **Supplied synthetic predicates.** | Head and case state, requester, actor, previous adjudicator, holds, dependencies and anchor are caller-supplied columns. The event table is not linked to stored state, so an unanchored `reaffirm` and a duplicate `admit` are accepted on an empty history (L2). This is a **simplified state model**, not complete behaviour. |
| Account-wide authority changes | **Derived trigger fan-out**, tested across 3 tenants: loss, no-op, restoration, role reversal and re-admission | Restoration opens new periods without reviving old appointments. Correct within the fixture. |
| Appointment expiry and missed review | **Supplied query predicate** (`eligible()`) | **Gap (A1):** a decision insert is **accepted after the actor's account authority is lost**. Authority at the time of use is not enforced on the decision write path, and the decision row has no time column against expiry. |
| Replay after authority loss | **Supplied JavaScript predicate** over a receipt table | Not relational; no duplicate-command semantics |
| Independent-process concurrency | **Derived serialisation** (`BEGIN IMMEDIATE` across OS processes) | A minimal single-row state model with counter "decisions". It has no case graph or real batch overlap. |
| Mutation coverage and coverage-gap fence | **Synthetic.** Verbatim source SQL was confirmed for the self-upload, compliance reset, `c03_evidence`, `c03_evidence_revisions`, team-inactive and membership-role statements. | The `users` writer is synthetic. `c03_subjects` is not exercised. Table-level `AFTER` triggers fire on **any** update, including non-material ones, and no non-material negative is tested. The fence detects a *missing* trigger by name, not an altered body. |

## H. V-1 to V-11 acceptance matrix

| Item | Accepted within measured scope | Failed criteria | Partial or unmeasured | Status |
| --- | --- | --- | --- | --- |
| V-1 Relational integrity and audit | 7-field metadata binding, R ≠ A, append-only `period`, `ended`, `decision` and `audit`, composite authority foreign key | — | Requester not bound; appointment mutable; decision accepted after authority loss; per-row digest, not production chain; D1 | **Partial** |
| V-2 Lifecycle transitions | Full-tuple whitelist (36 / 3,708 / 1,260 / 6) | — | Predicates supplied, not derived; no stored-state anchoring; no complete case graph | **Partial (mechanism)** |
| V-3 Authority continuity | 3-tenant account fan-out, role reversal, re-admission | — | Expiry and missed review are query predicates only; appointment issuer absent; appointment history mutable | **Partial** |
| V-4 Candidate accounting and reproducibility | Complete B1 rows persisted and verified (count, digest, integrity) under load | — | Review-specific dispositions; display filters; B2 reconstruction; erasure gaps | **Partial** |
| V-5 Overlapping holds | Batch pair: at most one batch write | — | No connected-component case graph, coordinator limits or append-only hold effects | **Partial** |
| V-6 Recovery | Checkpoint TRUNCATE mechanics only | — | Intent, commit and seal crash windows; sealed restore; ordered replay | **Unmeasured beyond mechanics** |
| V-7 Comparative storage | Realistic-width A, B1 and B2 at 0.1, 1 and 10, reproduced byte-identically | — | Equivalent-retention comparison; B2 reconstruction; P1 | **Accepted within schedule and policy as stated** |
| V-8 Cross-tenant performance | **Durable gate: 200 workers, 10 writes/s, WAL/`NORMAL`, passes 6/6** on ext4 (VM write-back cache) | **At 10,000 workers:** added p95 above 25 ms (tmpfs 7/8 cells; ext4 `FULL` 32.6 ms) and identity-attributable write failures (55 overlapped; 4 isolated) | Concurrent tenants; millisecond-fsync media; production capacity (O4) | **Gate met at 200; failed at 10,000** |
| V-9 Capture fence | Complete-row B1 persistence with correct fencing: 9,558 + 1,200 + 1,980 verified | — | The database-wide fence causes false invalidation (42 unresolved in CP091A; 20 here) | **Accepted for correctness; liveness gap** |
| V-10 Review quality | — | — | Fixtures preserved; no trials | **Unmeasured** |
| V-11 Mutation coverage | 10 statements on synthetic copies (6 verified verbatim); missing-trigger fence | — | Application writers not executed; no materiality filter; altered trigger bodies undetected | **Partial** |

**Accounting for the V-9 total.** Verified persisted captures across the reviews number 9,558 (CP091A), 1,200 (gate) and 1,980 (CP092A trace and contention: 400 trace, plus 1,600 contention, minus 20 unresolved). The CP092A instrumented runs had 0 unresolved at 200 workers, and 3 + 11 + 3 + 3 = 20 at 10,000 workers at 50 writes/s.

## I. Prioritised remaining gaps

| Priority | Gap | Evidence needed |
| --- | --- | --- |
| 1 | Large-roster contention (V-8 and V-9 at 10,000 workers) | Roster-scoped fence; measured single-transaction bound or staged publish; spacing between identity transactions; isolated cells; zero identity-attributable failures and ≤25 ms added p95, or a recorded failure with an explicit roster-size limit |
| 2 | Authority at time of use enforced on the write path | The decision insert is refused when the period has ended, the appointment has expired or review is overdue (a time column or event-ordinal fence); immutable appointments with an issuer period; requester and seq bound in metadata |
| 3 | Lifecycle anchored to stored state | Events reference the prior event and current head and the case state derived from history; refuse unanchored or duplicate transitions; derive holds, dependencies and anchor from a relational case graph |
| 4 | Complete overlapping-case coordination | Connected components, append-only hold events, atomic batch over overlapping cases, coordinator cannot decide or release, multi-process lock ordering |
| 5 | Review-specific candidate dispositions | Per-candidate disposition rows; display-filter counts; refusal to finalise with any unaccounted candidate |
| 6 | B2 whole-roster reconstruction | Rebuild at a pinned generation; byte-equality with the B1 capture; time at 200 and 10,000 workers |
| 7 | Lawful erasure gaps | Suppression leaves an explicit gap, keeps review unresolved, and survives backup, restore and replay (P1 boundary) |
| 8 | Recovery interruption and reconciliation | Process kill between intent and commit and between commit and seal; restore of a sealed pre-withdrawal backup; ordered replay including suppression |
| 9 | Equivalent storage retention | Section F comparison |
| 10 | Mutation materiality and real writers | Column-filtered triggers with non-material negatives; altered-trigger detection; remaining writers executed verbatim |
| — | Durable media with millisecond fsync; concurrent tenants | O4. Not available here. |

## J. Proposed CP093A bounded specification (disposable only)

**Scope:** priorities 1–8 of section I, with 9 and 10 if time allows.

**Repeat as regression only, not as new acceptance:** the CP092A-accepted 200-worker durable gate, the 36 / 3,708 / 1,260 whitelist, and the storage byte-identity.

**Constraints:**

- disposable SQLite files under the evidence directory;
- separate OS-process writers;
- no `src` change, installer, route, service or production data;
- Node 22.22.0 and 22.23.5;
- **isolated sequential cells**, on ext4 (or better) and on tmpfs;
- environment, capacity, journal and synchronous modes recorded.

**Experiments and measurable criteria:**

1. **Contention redesign at 10,000 workers.**
   - Setup: roster-scoped fence; per-write timestamps and checkpoint markers; cells `10000:{10,50}:{NORMAL,FULL}`; at least 200 captures and at least 200 writes per phase.
   - Criteria, with thresholds unchanged and pass or fail reported:
     - zero identity-attributable failures;
     - added write p95 ≤25 ms;
     - lock-hold p95 ≤50 ms;
     - **zero fence invalidations caused by non-roster writes.**
   - Variants: the baseline probe against the staged or chunked variant, each reported. A variant passes only if every published snapshot verifies by count and digest and no partially staged version is ever visible to readers.
2. **Write-path authority.**
   - Every decision insert after period end, appointment expiry or overdue review, or with a mutated, substituted-requester or substituted-seq appointment, is refused by a constraint.
   - Publish the negative-case list; 100% must be refused.
3. **Anchored lifecycle.**
   - Every admitted edge requires the stored current head and case state.
   - On an empty or diverged history, unanchored, duplicate and out-of-order events are refused.
   - Holds, dependencies and anchor are derived, not supplied.
   - Publish the counts.
4. **Overlapping cases.**
   - A generated graph of at least 3 overlapping cases.
   - Atomic batch over decisions; coordinator refused for decide and release; at least 3 multi-process races per pair.
   - Exactly one outcome each, and an intact chain.
5. **Dispositions.** Finalisation is refused for every subset with an unaccounted candidate. Hidden-candidate attestation is refused.
6. **B2 reconstruction.** Byte-equal to B1 at 200 and 10,000 workers on both runtimes, with timing reported.
7. **Erasure gaps.** A suppressed leaf produces a gap marker, review stays unresolved, and there is no resurrection after backup and restore.
8. **Recovery.** Process kills at the 2 crash windows, 10 times each. The recovered state is never positive without a sealed reconciliation.

**Evidence:**

- plan written before execution;
- immutable launchers;
- raw JSONL, TAP and exit files for each runtime and filesystem;
- a comparison table with every criterion marked pass, fail or unmeasured;
- environment failures listed separately.

No production generalisation.

## K. Final recommendation

1. **Accept the CP091A evidence as accurate and reproducible within its disposable scope.** Every reported total recomputes exactly from raw output. Storage is byte-identical on ext4, and the functional and race probes pass on both runtimes. Read its tmpfs and checkpoint-control interpretations with the qualifications in sections C and E.
2. **The mandatory durable-disk pilot gate has now been measured and passes:** 200 workers, 10 writes/s, WAL/`NORMAL`, both runtimes, 6/6 replicates. The pass applies to this VM's ext4 path with a host write-back cache. It is not production capacity.
3. **Do not accept large-roster performance.** At 10,000 workers, identity transactions starve unrelated writers. The failures are identity-attributable, and the added p95 exceeds 25 ms. The database-wide fence also turns unrelated traffic into unresolved captures.
4. **No V item is complete.** V-7 is accepted within its stated policy. V-8 is accepted only at the 200-worker gate. V-9 is accepted for correctness but has a liveness gap. Everything else is partial or unmeasured, and V-10 remains unmeasured.
5. **Proceed to a separately authorised CP093A disposable extension (section J).**

**What stays closed and open.**

- **Not authorised:** architecture acceptance, storage selection, application implementation, schema installation and activation.
- **B1** remains the preferred experimental candidate.
- **Open:** D1, D2, P1, O4 and E19.

## L. Complete changed-file inventory (this review, from `d26e52a`)

| Status | File |
| --- | --- |
| A | `docs/programme/CLAUDE-PRG05C-C03-CHECKPOINT-091A-VALIDATION-REVIEW.md` |
| A | `docs/programme/evidence/c92a/preflight.log`, `medium.mjs`, `medium-ext4.json`, `medium-tmpfs.json` |
| A | `docs/programme/evidence/c92a/plan.md` (pre-execution) |
| A | `docs/programme/evidence/c92a/load-instrumented.mjs`, `load-instrumented.diff`, `run-cells.sh`, `run-all.sh`, `run-all.log`, `probes.sha256` |
| A | `docs/programme/evidence/c92a/runs/**`: gate (6 replicates), tmpfs (2), trace (2) and contention (4 directories, 8 cells). Each has JSONL, stderr, exit, `environment.log` and `cells.log`, plus `runs/done`. |
| A | `docs/programme/evidence/c92a/verify_c91a.py`, `c91a-recomputed.json`, `evaluate_gate.py`, `gate-evaluation.json`, `analyse_trace.py`, `trace-analysis.json` |
| A | `docs/programme/evidence/c92a/adversarial.test.mjs`, `reproduce-functional.sh`, `compare-c91a.txt`, `repro/**` (functional, adversarial, races, checkpoint and storage outputs, with exits, per runtime and filesystem) |
| M | `.claude/project-memory/PROGRESS.md` (progress line through `npm run memory:task`) |
| M | `SHA256SUMS.txt` (`npm run manifest:update`) |

`docs/programme/evidence/c91a/` and all earlier evidence are unchanged. No application, schema, `render.yaml` or production file is changed.
