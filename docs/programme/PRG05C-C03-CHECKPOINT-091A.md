# CP091A · Targeted disposable worker identity validation

## A. Provenance and preservation

The separate validation branch starts directly at independent CP090A `ebae367d270b39853b34501debfcd7e232a770bd`, after CP089A `8b53269885cb33d8961d58fa285f737e2aca0fd9` and engineering baseline `8703ca4d5c7355559cb2ebe08c4e19a1c2877bc3`. This checkpoint follows [CP090A §H](CLAUDE-PRG05C-C03-CHECKPOINT-089A-VALIDATION-REVIEW.md#h-proposed-cp091a-specification-bounded-extension-disposable-only). All new code is disposable and confined to the evidence directory. The application, schemas, routes, historical tests and prior independent evidence are preserved.

## B. Environment

Node 22.22.0 includes SQLite 3.50.4 and Node 22.23.5 includes SQLite 3.54.1. The host exposed three logical AMD EPYC 9V74 processors and about 10.45 GB OS-reported RAM, Linux x64. The cgroup allowed two CPU equivalents and 8 GiB RAM. The environment logs record the exact per-launch values. Approximately 3.5 GiB was initially available on `/dev/shm` (tmpfs). The application checkout and `/tmp` share a full overlay with zero available bytes reported. Small 4 KiB write/fsync smoke probes succeeded. Those probes establish neither sufficient capacity nor an independently characterised durable medium. No durable load cell was attempted. The ordinary sandbox launcher itself initially exited 101 while creating a mount marker. All later tests used an isolated shared-memory checkout. See [preflight](evidence/c91a/preflight.log).

## C. Complete B1 persistence

A capture varies one opaque revision, gathers ordered rows, hashes outside the immediate transaction, and rechecks the same connection's data version before and inside the lock. Under the lock it inserts both the version row and all its members. The probe then rereads every committed version and verifies row count, digest and SQLite integrity. A separate Node OS process updates a synthetic unrelated row in the same file. The writer uses separate baseline and capture phases and waits for 200 actual successful writes per phase. Timed captures may extend the second phase. Rate-zero cells have no unrelated samples. Three attempts bound an individual capture, with explicit unresolved results. Separate cells for `NORMAL` and `FULL` use WAL, a 50 ms busy timeout and 1,000-page auto-checkpoint.

All 48 tmpfs cells completed across both Node versions, with 200 scheduled captures per cell. Of 9,600 captures, 9,558 persisted and verified, and 42 finished unresolved after bounded retries. There were 1,003 retries. Across nonzero-rate cells the writer logged 7,202 successful baseline observations, 7,982 successful capture observations and 55 failed writes. All 55 were in 10,000-worker capture phases: one at 10 writes/s in FULL on 22.22.0, and 54 across the four 50 writes/s cells. The latter also account for all 42 unresolved captures. The larger roster cells do not meet a zero-unrelated-failures condition under this workload.

At 200 workers, tmpfs WAL/NORMAL and 10 offered writes/s, both runtimes completed 200 captures. Lock-hold p95 was 0.788 and 0.841 ms respectively. Unrelated-write p95 changed by −0.052 and −0.020 ms, with 200 writes in each phase and zero failures per runtime. These figures are descriptive of tmpfs only.

The [cell matrix](evidence/c91a/matrix.json) gives explicit measured and missing cells. The raw JSONL includes p50, p95, p99 and maximum for preparation, acquired-lock wait, lock hold, end-to-end successful persistence, and observed unrelated writes. Reported commit timing includes any synchronous auto-checkpoint work. The final passive probe reports frame counts. Auto-checkpoint stalls were not isolated as independent latency samples. A separate explicit TRUNCATE checkpoint control on both runtimes and both synchronous modes returned busy after 20.45–20.59 ms with a pinned reader, and finished in 0.07–0.11 ms after reader release. Lock-hold distributions include both commits and rollbacks after fencing. Failed acquisition attempts are recorded separately. The timed workload includes a roster mutation ahead of capture, which is outside identity lock timing but can contribute to unrelated writer latency. Cells overlap on the same shared host. The offered timer rate does not establish a measured sustained write rate. This is a controlled correctness and latency experiment with synthetic contention. It does not qualify any production or durable-disk gate.

## D. Realistic storage comparison

The 200-worker fixture stores 216 text bytes per member before SQLite record overhead, with opaque worker and engagement keys, evidence and revision hashes, and a policy token. One worker changes every half-hour (1% per hour). Assessment completion is approximately 20 per 30 days, using deterministic bursts. A stores one complete roster per completed decision; B1 captures once per selected version; B2 records a baseline and every simulated worker change. At 0.1, nine of every ten captures represent refreshes or unfinished assessments, retained in B1. A keeps their version metadata without a full retained candidate copy for incomplete decisions. This difference is part of the measured retention policy and is not an inherent B1 storage penalty.

Both runtime files include measurements at days 30, 90 and 365. The table gives day-365 physical allocation in bytes. JSONL includes logical payload, per-object page allocation including the secondary index, and physical bytes per completed decision.

| Completed decisions per captured version | Completed | Unreferenced versions | A | B1 | B2 |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 0.1 | 243 | 2,190 | 15,663,104 | 155,152,384 | 5,877,760 |
| 1 | 243 | 0 | 15,503,360 | 15,503,360 | 5,718,016 |
| 10 | 240 | 0 | 15,306,752 | 1,613,824 | 5,697,536 |

These are allocations measured on synthetic databases at simulated dates, with no planning extrapolation or proposed retention duration. Review-specific dispositions and lawful erasure are excluded. B2 whole-roster reconstruction remains deferred.

## E–I. Functional results

| Area | Disposition | Evidence and limitation |
| --- | --- | --- |
| Relational and audit integrity | Partially validated | The fixture refuses seven single-field canonical metadata substitutions, same-person requester/adjudicator, mismatched period FK, and tested history changes. A derived view agrees with retained decisions. Historical attribution binds to appointment period by composite FK. The fixture uses an experimental hash check. It does not call the production audit routine, prove every history mutation is guarded, or authenticate an unrestricted writer. |
| Lifecycle | Partially validated | The fixture admitted 36 tuples, refused 3,708 complement tuples and refused six additional witness, anchor and hold negatives on each runtime. The whitelist distinguishes same-identity reaffirmation and different-identity correction. Anchor, source dependencies and holds use supplied synthetic predicates; the probe does not derive them from a complete relational case graph, execute append-only hold effects, or cover every actor and historical edge in CP087A. Privacy is a synthetic approved-executor tuple only. |
| Membership and appointments | Partially validated | The expanded fixture exercises account loss across three tenants, no-op active update, restoration, role reversals and re-admission. It separately exercises expiry and missed review and checks that an experimental receipt cannot replay after loss. Ordinary subject creation succeeds with old authority unavailable. Issuer periods, all original actor and inception mutations, full duplicate-command semantics and membership replacement coverage are incomplete. |
| Concurrent operations | Partially validated | Three OS-process races per pair per runtime. Each output records serialised order, row state, busy retries and a synthetic audit chain. If valid before the competing change, a decision can commit before membership loss or dispute, both of which still take effect. The batch pair allows at most one batch write. This is a minimal state model. Batch rows do not implement a real overlapping-case graph, and the functional stale-roster race is separate from the full-row load probe. |
| Mutation coverage | Partially validated | Synthetic fixtures ran ten representative statements, including source SQL for self-upload, compliance update/reset, C03 inserts, team worker status and role updates, plus a synthetic account status writer. Dropping a test trigger leaves an ordinary write available and denies identity readiness. Other application statements remain inventory-only. No application writer was changed. [Source inventory](evidence/c91a/inventory.md) |

The first race launcher failed on both runtimes with exit 1 because it flattened an IPC callback's optional argument into a result row. Its exact original and stderr are retained. The corrected launcher selects the message argument, and all recorded corrected trials passed. Functional TAP and reruns are retained separately.

## J. Acceptance comparison

| CP090A §H criterion | Disposition |
| --- | --- |
| 200 captures and phase observations per applicable measured cell | Passed for all 48 tmpfs cells. Durable cells are explicitly null. |
| 200 workers, durable WAL/NORMAL at 10 writes/s: p95 lock ≤50 ms, added unrelated-write p95 ≤25 ms, zero attributable failures | Unmeasured. There was insufficient verified durable volume capacity. Tmpfs timings do not substitute for the gate. |
| A/B1/B2 at 0.1, 1 and 10 with realistic row width | Passed within the stated synthetic storage schedule. |
| All authoritative witness, audit substitutions and history paths | Partially validated. See E–I and the pre-execution plan. |
| All CP087A edges and complement with relational effects | Partially validated. The generated complement covers the tuple fixture. |
| Account fan-out, expiry, status loss, replay and appointments | Partially validated within synthetic membership and receipt scope. |
| Three races per requested pair, bounded handling and audit | Passed for repetition and verified ordering/chain in the finite synthetic model. Full functional semantics remain partially validated. |
| Every C-5 and CP087A §7 source statement exercised verbatim | Partially validated. Inventory separates statements actually used from source review. |

## K–L. Gaps and recommendation

B1 remains the preferred experimental candidate. The ratio-0.1 result supports testing a bounded retention policy for unreferenced captures under P1 rather than projecting savings at 10:1 across all workloads. The next performance priority is the durable WAL gate with sufficient free space and isolated host-level cells. Complete overlap coordination, review-specific dispositions, B2 reconstruction, lawful erasure gaps, and complete recovery interruption/reconciliation remain deferred. V-10 human quality remains unmeasured. D1, D2, P1, O4 and E19 remain open. This checkpoint selects no production storage architecture and closes no V category.

## M. Evidence, commands and changed files

All new evidence is under [evidence/c91a](evidence/c91a/). The pre-execution functional plan, expected transition arrays, schema fixtures, raw JSONL, TAP, stderr, per-run exits, query plans and recomputed matrix are retained. The only modified pre-existing file is `SHA256SUMS.txt`. This report and the evidence directory are additions. Use the publication commit's changed-file list as the exact inventory. [Commands and launch groups](evidence/c91a/commands.md)

Run launchers with the appropriate explicit Node path and `/dev/shm`. The paths used here were `/tmp/oprun-node22220/node_modules/node/bin/node` and `/tmp/oprun-node22/node_modules/node/bin/node`. Run `bash run-load.sh NODE ROOT OUTPUT SIZE:RATE:SYNC ...` for cells in the matrix. The recorded storage command was `NODE --disable-warning=ExperimentalWarning storage.mjs /dev/shm`. The functional reruns use `bash run-functional.sh NODE /dev/shm LABEL`. Run `python3 summarize.py` to reproduce the consolidated matrix. The repository checksum manifest, secret scan and staged whitespace check are verified before publication.
