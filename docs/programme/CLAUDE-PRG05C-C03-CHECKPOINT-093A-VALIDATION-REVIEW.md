# Claude independent review: CP093A staged B1 and worker identity validation (Checkpoint 094A)

Reviewer: Claude (independent). Author of CP093A: Codex. Date: 1 December 2026 (UTC).

This review is disposable assessment only. It covers four kinds of work:

- the mandatory 10,000-worker staged B1 durable-disk extension, run with CP093A's **unchanged** probe;
- independent recomputation and reproduction of CP093A's results;
- adversarial probes that load CP093A's schemas verbatim from its sources;
- a pre-declared diagnostic addendum, run after the gate result was known.

It involved no application code, production schema, installer, route, service, deployment, production data, human trial, automated matching or expenditure. New evidence is in `docs/programme/evidence/c94a/`, and `c93a/` is unchanged.

## A. Provenance and preservation

| Item | Value |
| --- | --- |
| Publication commit | `fec24d390ca2d97e2ac5f07f40d79a634cca09bc`, the remote head of `codex/prg05c-c03-worker-identity-validation-093a` (verified with `git ls-remote`) |
| Pre-execution plan | `e669b6ffd932fd3ef19141aafc368a9ec71183f1`. This adds only `evidence/c93a/plan.md` and updates `SHA256SUMS.txt`. `plan.md` is unchanged between the plan commit and the publication commit. |
| Ancestry | `8703ca4`, then `d26e52a`, then `f99be10` (CP092A), then `e669b6f` (plan), then `fec24d3` (results). `f99be10`, `e669b6f` and `8703ca4` are all ancestors of the publication commit. |
| Review branch | `claude/prg05c-c03-worker-identity-validation-review-094a`, from `fec24d3` |

**Changed-file inventory, `f99be10..fec24d3`** (141 files):

- `A docs/programme/PRG05C-C03-CHECKPOINT-093A.md`
- `M SHA256SUMS.txt`
- 139 files added under `docs/programme/evidence/c93a/`:
  - probes: `load.mjs`, `authority*.test.mjs`, `lifecycle*.test.mjs`, `candidates*.test.mjs`, `fence.test.mjs`, `overlap.mjs`, `recovery.mjs`, `retention.mjs`;
  - launchers and notes: `run.sh`, `functional.sh`, `summarize.py`, `matrix.json`, `plan.md`, `commands.md`, `capacity.txt`, `probes.sha256`;
  - TAP and exit files for each runtime;
  - JSONL for overlap, recovery and retention;
  - 72 files in `runs/`: 24 cells × (JSONL, stderr and exit), plus `order.txt` and `environment.txt`.

**Preservation.**

- `src/`, `scripts/`, `qa/`, `saas/`, `server.js`, `render.yaml` and evidence `c70`–`c82` are byte-identical to `8703ca4`.
- `c84` and `c89a`–`c92a`, plus the CP092A review, are byte-identical to `f99be10`. `c84` was added by CP084A after the baseline.
- The application runtime, schemas, installers, routes and historical tests are therefore unchanged.

**Preserved failure.** CP093A's initial authority failure is preserved: `authority-22220.exit` and `authority-22235.exit` are `1`, with "12 pass, 1 fail" in the TAP. The corrected `authority-r2-*` files are `0`, with 13 of 13 passing. The original source is retained as `authority-initial.test.mjs`. The correction is a single line: `trusted_time()` becomes `CAST(trusted_time() AS INTEGER)` inside the audit-metadata `json_array`.

**Probe integrity.** `c93a/load.mjs` hashes to `711311b2…66cb59fa`, which matches `c93a/probes.sha256`.

**How CP094A used CP093A's files.** It read every CP093A file read-only and wrote only to `c94a/`. The CP093A launchers write into their own directory, so CP094A replaced them with `c94a/run-durable.sh`, `run-diag.sh` and `reproduce.sh`, which refuse to overwrite an existing receipt.

## B. Independent raw measurement verification

`c94a/verify_c93a.py` parses the raw JSONL. It is independent of `summarize.py`: it computes its own overlap attribution, write rates, per-kind lock holds and criteria. Output is in `c93a-recomputed.json`.

| Claim | Recomputed | Supported |
| --- | --- | --- |
| Completed tmpfs cells | 24, all exit 0, no duplicates | Yes |
| Scheduled captures | 4,800 | Yes |
| Baseline | 0/8 cells passed; 1,571 published; 29 unresolved; 22 failures, all overlapping identity work; **1,010 `unrelated_writer` invalidations** across 981 retries plus exhausted third attempts; lock p95 maximum 39.72 ms; added p95 maximum 33.43 ms | Yes |
| Scoped full write | 2/8 passed (22.22.0 and 22.23.5, both `10:FULL`); 1,600 published; 9 failures, all overlapping; 0 invalidations; lock p95 maximum 37.13 ms; added p95 maximum 33.29 ms | Yes |
| Staged B1 | 8/8 passed; 1,600 published; 0 failures; 0 invalidations; lock p95 maximum 2.62 ms; added p95 maximum 0.94 ms | Yes |
| End-to-end p95: staged 152.49–178.79 ms, scoped 49.16–54.34 ms | Matches | Yes |
| Samples | At least 200 baseline and capture writes in every cell; 200 scheduled captures in every cell | Yes |
| Observed write rates | Baseline 9.89–9.98/s against 10 offered, and 48.5–49.3/s against 50. At 50/s the capture phase fell to **45.4–47.8/s** for baseline and scoped, and stayed at 49.35–49.50/s for staged. | Yes (measured from phase timestamps) |
| Checkpoint markers | Sampled WAL-salt changes: 61–67 per cell for full-write variants and 110–111 for staged. These are markers of checkpoint cycles sampled after each transaction. They do not isolate checkpoint duration, as CP093A discloses. | Yes, with that limitation |

**Additional findings from the raw data:**

1. **The staged variant does not keep the capture schedule.** A staged capture is 21 transactions: 20 chunks plus a publish, with 4 ms yields. Its end-to-end p50 is about 140–170 ms. All 200 captures therefore take about 29 s in every staged cell, at 10 and at 50 writes/s alike.
   - That is about **6.9 captures/s**, against the scheduled 10 or 50.
   - The full-write variants complete 200 captures in about 8–9 s at 50 writes/s.
   - Staging passes partly by spreading identity work more thinly. Capture throughput at 10,000 workers is a real capacity boundary, and is reported here rather than judged.
2. **The roster-scoped fence never fires in the load cells.**
   - The probe's own roster mutation commits before `before` is read.
   - The unrelated writer never touches the roster.
   - "Zero unrelated invalidations" is therefore true, but trivially so, under this workload.
   - Stale-capture refusal is shown only by the functional fence fixture and by CP094A test P3 (section E).
3. **Short probes overlapped the timing sequence.**
   - CP093A's `overlap.mjs` runs carry timestamps: 06:32:28.960–06:32:29.233 UTC. That falls within the **baseline phase** of 22.22.0 `10:FULL` scoped (06:32:10–06:32:30), where the nearby writes stayed at 0.06–2.1 ms, so there is no visible effect (`overlap-window.txt`).
   - The authority, lifecycle, candidate, fence, recovery and retention runs carry no timestamps, so their overlap can be neither confirmed nor excluded.
   - The verdicts of individual tmpfs cells are therefore accepted with a host-interference caveat.
   - The CP094A durable cells were isolated (section D).

**Verdict:** every CP093A performance number is supported by its raw evidence. The two qualifications are findings 1 and 2.

## C. Environment and durable capacity

These figures are in `c94a/preflight.txt` and `medium-ext4.json`.

| Item | Value |
| --- | --- |
| Host | 2 logical Intel Xeon processors @ 2.10 GHz; 8,413,327,360 bytes of memory (about 7.8 GB available); kernel 6.18.44. No cgroup v2 CPU or memory limit files. |
| Runtimes | Node 22.22.0 with SQLite 3.50.4; Node 22.23.5 with SQLite 3.54.1 |
| Durable root | `/tmp` on **ext4** `/dev/vda` (virtio, 256 GB, `write_cache = write back`), with **27,493,326,848 bytes free**. The free space fell by about 0.7 MB per cell, because each probe removes its own database. |
| Medium | Before the runs: `fdatasync` 4 KiB p50 0.18 ms, p99 0.80 ms, maximum 3.59 ms; 1 GiB fsynced at 300 MiB/s. Before the diagnostic replicates: p99 0.51–1.29 ms, maximum 2.5–11.0 ms, and 358–486 MiB/s. **The device's tail latency varies from run to run.** |
| Expected consumption | 200 published versions × 10,000 rows × about 150–200 B gives about 300–400 MB, plus WAL. That is under 1 GB per cell, against 27.49 GB available. |
| CP093A host | Its overlay had **0 bytes free**, so it correctly left the durable cells unmeasured. |

**Capacity was adequate,** so the mandatory extension was executable.

**Durability limitation:** the host write-back cache means power-loss durability is unverified, as in CP092A. These are not production-capacity figures (O4).

## D. Staged B1 durable-disk results

**Pre-declared plan** (`c94a/plan.md`):

- **Probe:** `c93a/load.mjs`, unchanged, with `C93_VARIANT=staged`, 500-row chunks, 4 ms yields, `busy_timeout=50`, `wal_autocheckpoint=1000` and 3 attempts.
- **Cells:** 10,000 workers, WAL, 10 and 50 writes/s, `NORMAL` and `FULL`, both runtimes.
- **Order:** 8 cells on ext4, run strictly sequentially, with nothing else running (`runs/order.txt`, load average 0.16–0.67).
- **Pass rule:** fixed in advance. **All 8 cells must meet all criteria.**

Evaluation is in `durable-evaluation.json`.

**Lock hold and capture timing:**

| Cell | Lock hold p50/p95/p99/max (ms) | Stage p95 / publish p95 | Commit p95/max | End-to-end capture p50/p95 | Captures/s |
| --- | --- | --- | --- | --- | ---: |
| 22.22.0 `10:NORMAL` | 0.93 / **1.72** / 16.7 / 23.9 | 1.74 / 1.10 | 0.71 / 22.9 | 145 / 168 | 6.8 |
| 22.22.0 `10:FULL` | 1.84 / **3.41** / 10.8 / 29.8 | 3.47 / 2.11 | 1.93 / 28.7 | 163 / 189 | 6.0 |
| 22.22.0 `50:NORMAL` | 0.95 / **2.76** / 14.8 / 40.8 | 2.88 / 1.31 | 1.06 / 38.0 | 148 / 173 | 6.7 |
| **22.22.0 `50:FULL`** | 2.02 / **21.75** / 46.1 / 74.4 | 22.34 / 11.24 | **20.58 / 73.5** | 216 / 358 | 4.3 |
| 22.23.5 `10:NORMAL` | 0.78 / **1.44** / 16.2 / 40.2 | 1.46 / 0.99 | 0.61 / 39.6 | 139 / 152 | 7.2 |
| 22.23.5 `10:FULL` | 1.61 / **2.83** / 9.6 / 25.3 | 2.88 / 1.86 | 1.67 / 24.3 | 154 / 170 | 6.4 |
| 22.23.5 `50:NORMAL` | 0.79 / **2.08** / 15.1 / 21.7 | 2.29 / 1.07 | 0.88 / 20.3 | 140 / 158 | 7.1 |
| 22.23.5 `50:FULL` | 1.57 / **3.11** / 8.6 / 15.9 | 3.18 / 1.96 | 2.01 / 15.3 | 153 / 168 | 6.5 |

**Unrelated writes and verdicts:**

| Cell | Baseline / capture write p95 (n) | Added p95 | Write failures (attributable) | Observed rate, baseline / capture | Verdict |
| --- | --- | ---: | ---: | --- | --- |
| 22.22.0 `10:NORMAL` | 0.153 (200) / 1.170 (293) | 1.02 | 0 | 9.97 / 9.97 | Pass |
| 22.22.0 `10:FULL` | 1.922 (200) / 3.918 (332) | 2.00 | 0 | 9.96 / 9.95 | Pass |
| 22.22.0 `50:NORMAL` | 0.095 (200) / 1.200 (1,479) | 1.11 | 0 | 49.0 / 49.4 | Pass |
| **22.22.0 `50:FULL`** | 1.217 (200) / **34.574** (2,009) | **33.36** | **45 (45)** | 49.2 / **43.0** | **FAIL** |
| 22.23.5 `10:NORMAL` | 0.145 (200) / 1.211 (275) | 1.07 | 0 | 9.97 / 9.95 | Pass |
| 22.23.5 `10:FULL` | 1.125 (200) / 3.830 (310) | 2.70 | 0 | 9.96 / 9.97 | Pass |
| 22.23.5 `50:NORMAL` | 0.086 (200) / 1.148 (1,390) | 1.06 | 0 | 49.5 / 49.6 | Pass |
| 22.23.5 `50:FULL` | 0.986 (200) / 3.797 (1,534) | 2.81 | 0 | 49.5 / 49.6 | Pass |

**Constant across all 8 cells:**

- 200 of 200 captures were published and verified by count, digest and `integrity_check`;
- there were 0 unresolved captures and 0 fence invalidations of any kind;
- there were 5 retries in total, all in the failed cell;
- each cell ran 4,200–4,242 transactions;
- there were 109–111 sampled WAL-salt changes per cell;
- the final passive checkpoint was never busy.

**Gate verdict: FAIL (7/8).**

- The failing cell is 22.22.0 `50:FULL`. It had 45 unrelated-write failures, all `SQLITE_BUSY` (errcode 5, "database is locked") after 50.7–57.4 ms. Every one overlapped identity staging transactions.
- Its added write p95 was 33.36 ms, above the 25 ms limit.
- Its lock-hold p95 of 21.75 ms passed the 50 ms limit.
- **The 10,000-worker durable boundary is not accepted. The CP092A 200-worker durable boundary remains the applicable experimental boundary.**

**Cause.**

- In the failed cell, **300 of 4,242 commits took more than 10 ms, up to 73.5 ms**, spread across the whole 47-second run (`failure-attribution.txt`). The 22.23.5 `50:FULL` cell two minutes later had 6.
- Under `synchronous = FULL` every WAL commit fsyncs **while the write lock is held**. Fsync tail latency therefore becomes exclusion of the unrelated writer directly.
- Under `NORMAL` (no per-commit fsync), all 4 cells passed with an added p95 of at most 1.11 ms.

**Diagnostic addendum** (`plan-addendum.md`, written after the verdict, which it cannot change):

- **Setup:** 3 further replicates per runtime of `10000:50:FULL` staged, run sequentially, each preceded by an fsync characterisation (`diag/`, `diag-evaluation.json`).
- **Failures:**
  - 22.22.0 had 1, 2 and 0 attributable failures;
  - 22.23.5 had 1, 0 and 0;
  - the added p95 was 1.68–2.54 ms in every replicate.
- **Cause of each failure:** each overlapped one stage or publish transaction whose `COMMIT` took 35–79 ms.

**Conclusion:**

- The `50:FULL` failure is **not runtime-specific.** It is a recurrent, **intermittent fsync-tail effect** on this medium.
- The zero-failure criterion is not reliably met at 10,000 workers × 50 writes/s under `FULL`.
- `NORMAL` passed every time it was measured.

**Other recorded values:**

- Lock wait p95 was 0.05–0.13 ms. The maximum reached 51 ms under `FULL`, where the identity side waits on the unrelated writer's own fsynced commit.
- The final passive checkpoint was never busy.

## E. Publication integrity

The schemas are sliced verbatim from `c93a/load.mjs` by `c94a/integrity.test.mjs`. The publisher mirrors the probe exactly: fenced chunk transactions, a digest verified **outside** the lock, and a publish transaction that checks the fence plus the **row count only**. It ran on both runtimes, on ext4 and tmpfs: 9 of 9 pass ×4 (`repro/integrity-*.tap`).

| Property | Result |
| --- | --- |
| Partial staging stays unpublished (P1) | **Holds.** 1,000 of 2,000 rows staged: 0 rows through `published_rows`. However, **1,000 rows are visible in raw `captured`, and the `version` row (id and digest) is visible before publication.** |
| Missing or duplicate chunks cannot publish (P2) | **Holds.** A missing chunk fails the count check under the lock (1,500 ≠ 2,000). A duplicate chunk fails `PRIMARY KEY(version, worker)`. Publications: 0. |
| Material roster change during staging (P3) | **Holds.** The next chunk raises `revision fence` and so does the publish. **1,000 orphaned staged rows remain;** no cleanup exists. |
| Unrelated writes do not invalidate (P3) | **Holds.** Unrelated updates between every chunk; published. |
| Published content matches its digest (P4) | **Not guaranteed against a raw-table writer.** After the digest was verified outside the lock, a second connection altered one staged row. The publish (count check only) was **accepted**, and `published_rows` serves content that does **not** match the recorded digest. The roster clock was unchanged. The probe's end-of-run verification would detect this afterwards, but the authorised view serves it in the meantime. |
| Concurrent publishers (P5) | **Each published version is self-consistent, but ordering is undefined.** Publication rows carry no roster-clock or sequence column. With ids 20 (older roster) and 10 (current roster) both published, "latest by id" returns the **stale** roster. A reader-side current-version rule is absent. |
| Interrupted staging (P6, 5 × SIGKILL at 10,000 workers per run) | **Holds.** 0 publications, 0 view rows, row counts always a multiple of 500 (chunk atomicity), `integrity_check ok`. **There is no positive identity authority, because nothing is published, but orphaned rows remain** (1,000–10,500 rows). |

**What this establishes.**

- **Visibility through the authorised view.** The publication view `published_rows` is correct against the trusted single publisher, and against partial, missing, duplicate, stale and interrupted staging.
- **Raw table access.** Raw `captured`, `version` and `publication` have no access control in the fixture. A writer with raw access can substitute staged content after verification.

**Remaining dependencies (no cleanup automation was introduced):**

1. Recheck the digest, or protect staged rows immutably, **inside** the publication lock.
2. Bind each publication to a roster clock or sequence and define the "current" rule.
3. Restrict raw staging tables to the trusted writer (D1).
4. Retain or clean orphaned and unpublished staging (P1).
5. Define how staging survives backup and restore (PRG08).

## F. WI-01 to WI-06 dispositions

The initial failure and the correction reproduce independently on both runtimes: `authority-initial` gives 12 of 13 with exit 1, and `authority` gives 13 of 13 with exit 0 (`repro/`). CP094A probe **AU** runs on a file-backed copy of the verbatim fixture, so that a second connection can be opened.

| Item | Disposition | Basis and limits |
| --- | --- | --- |
| **WI-01** Decision-time authority | **Passed within disposable scope** | See the WI-01 notes below. |
| **WI-02** Appointment history, expiry, overdue review | **Passed within scope; issuance unauthenticated** | UPDATE, DELETE, REPLACE and UPSERT on `appointment` are refused. Expiry and review are exact boundaries (`<`). **Gap:** an appointment row naming a live owner as issuer is accepted, and authorises decisions, **without any issuer action** (AU `appointmentInsertedWithoutIssuerAction: decision accepted`). Issuance is trusted-writer only (D1). |
| **WI-03** Requester and periods in audit metadata | **Passed within scope** | See the WI-03 notes below. |
| **WI-04** Anchored lifecycle | **Partial** | Section G. |
| **WI-05** Large-roster contention | **Failed at the 10,000-worker durable boundary**; passed for staged on tmpfs (8/8) and on ext4 `NORMAL` (4/4) | Section D. The original and scoped full-write models fail on tmpfs (0/8 and 2/8). |
| **WI-06** Unnecessary invalidation | **Passed within scope** | Roster-scoped clock: 0 unrelated invalidations across 24 + 8 + 6 staged and scoped cells. P3 shows unrelated writes don't invalidate and material changes do. The fence never fires in load cells (section B, finding 2). Full writer coverage is a dependency (V-11). |

**WI-01 notes.**

- **What is enforced at insert.** The `authorize` BEFORE INSERT trigger requires live requester, adjudicator and issuer periods, account activity, the adjudicator's role (admin or manager), the issuer's role (owner), `trusted_time()` before expiry and review, and exact metadata.
- **Negatives.** All 12 negatives refuse on both runtimes:
  - ended periods for the requester, adjudicator and issuer;
  - issuer deactivation and reinstatement, where periods stay ended because there is no reinstatement trigger;
  - account-wide loss, which ends 3 tenant periods;
  - exact review and expiry boundaries;
  - 4 substitutions;
  - self-adjudication (`CHECK`).
- **Historical decisions** keep their attribution after later loss.
- **Trusted-clock boundary.** `trusted_time()` is a per-connection function:
  - a connection without it is refused ("no such function", so it fails closed);
  - **a connection that registers its own clock can backdate**: a decision written with a clock of 5, when the real clock is 25 and past expiry, was **accepted** (AU).
- **Trusted-writer boundary.** Inserting a new `period` row grants authority: an inserted owner period became a valid issuer (AU). Period and appointment insertion are trusted-writer operations, so **D1 stays open**.

**WI-03 notes.**

- **Bound fields.** Metadata binds tenant, decision, person, requester and period, adjudicator and period, appointment, issuer and period, audit id and trusted time. The 4 substitutions are refused.
- **Clock normalisation.** The `CAST(... AS INTEGER)` truncates. A fractional clock (10.5) makes the canonical metadata (`10.5`) differ from the trigger's value (`10`), so it **fails closed** (AU). That is safe, but the fixture requires an integer clock unit.
- **Narrower than CP091A's binding:** disposition, snapshot and generation are absent, and it is a per-row JSON comparison, not the production hash chain (D1).
- **Untested path:** `INSERT OR REPLACE` on `decision` was refused here by the authority trigger, because the clock had moved past expiry, so the immutability path was not isolated.

## G. Lifecycle and overlapping-case findings

**Reproduction.** `lifecycle` (2 tests), `fence` and `overlap` reproduce on both runtimes, on ext4 and tmpfs. Overlap gives exactly one committed batch per trial, both winners occurred, and the loser error is `UNIQUE constraint failed: decision.case_id`.

**Derived from stored relations:**

- predecessor and head (latest stored event per person);
- case membership and closed cases;
- the prior adjudicator (actor of the event preceding the dispute);
- the dispute's requirement for a stored hold;
- the correction anchor (another person's confirmed head) with no retirement and no outstanding hold;
- supersession (`retired`), refused while the identity is any head target or has outstanding holds;
- the connected component (recursive CTE over `case_identity`).

The requester ≠ actor rule uses the stored `case_file.requester`.

**Represented edges:** establish, dispute, reaffirm, correct, retire/supersede, plus case closure as a static row.

**CP087A edges not represented:**

- intake and receive (U and C), join, admit;
- the **continuity versus distinct** distinction (establish is undifferentiated);
- withdraw (intake and open);
- inadmissible;
- **privacy** edges (all states);
- case status progression (intake → open → resolved, withdrawn or inadmissible) as an independently versioned case history. `case_closed` is a static, immutable marker with no event.

**Assessment by area:**

| Area | Finding |
| --- | --- |
| Case status and history | Not modelled beyond static closure |
| Intake and withdrawal | Not modelled |
| Dispute admission | Derived from a stored hold. Hold insertion itself is unguarded (trusted writer). |
| Reaffirmation and correction | Derived: same versus different target, anchor, prior adjudicator, case match, stale predecessor and duplicate are all refused |
| Supersession | Derived (`retire_guard`) |
| Privacy restrictions | Not modelled in the relational fixture. The CP091A tuple whitelist remains the only privacy-edge evidence. |
| Atomic overlapping batches | Atomic and all-or-nothing across OS processes. **However, the losing batch is refused by `decision.case_id` uniqueness, so any second decision on a case fails, overlap or not.** `overlap.mjs` does not derive components or require a batch to cover its component. Component derivation is tested separately, in `lifecycle.test.mjs`. |
| Independent holds preserved | Holds (case 4 / z and the non-batch case remain outstanding; rollback leaves 5 holds) |
| Coordinator restrictions | Refused for decide and release (role triggers) |
| No automatic deadline closure | **Trivially true.** `case_file.deadline` is inert and no closure mechanism exists. `deadlinePast: true` is a constant in the output. |

**The complete lifecycle is not accepted.** The selected edges pass; the rest are listed above.

## H. Candidate accounting and B2 reconstruction

**Candidates.** All 15 incomplete subsets are refused, and the complete subset finalises. A wrong-version disposition is refused by the composite foreign key. The display filter (`shown`) does not change the required set. All of this reproduces on both runtimes.

CP094A probe **CA** found these gaps:

- after finalisation, **a disposition can be deleted and a new pinned candidate added** (no immutability), which leaves a finalised review with 2 unaccounted members;
- `result` is unconstrained, and an empty string counts as a disposition.

This is **complete accounting of rows, not evidence that a human reviewed anyone** (V-10 stays unmeasured).

**B2 reconstruction.**

- Equality with B1 at 200 and 10,000 workers reproduces on both runtimes. Reconstruction took 0.15–0.85 ms at 200 workers and 6.5–13.4 ms at 10,000 (CP093A: 8.06–20.90 ms).
- **Limitation:** the B1 comparison table is built from the same in-memory map that generates B2, so equality validates the "latest change ≤ v" query, not independent capture.
- History is only 3 single-row edits.

CP094A probe **B2**:

- **The continuity wrapper counts rows in a separate `history` table, not B2 change rows.** Deleting one B2 change row makes the rebuilt roster **silently differ** from the truth with no refusal.
- Insertion is represented: a new worker is absent at v3 and present at v4.
- **Deletion is not representable:** there is no tombstone.

**Remaining requirements:**

- per-version count and digest verification of the reconstruction;
- tombstones for deletion;
- long histories (thousands of versions) with timing;
- erasure gaps (P1);
- reconstruction after restore and replay (PRG08).

**B2 is not selected.**

## I. Synthetic recovery findings

**Reproduction.** Recovery reproduces on both runtimes, on ext4 and tmpfs: 20 trials per run (10 `after_intent`, 10 `after_commit`), 80 in total, plus CP093A's 40.

**What the trials show:**

- In every trial, the restored pre-suppression backup `{generation 1, suppressed 0, positive 1}` is **denied** with an unsealed frontier, and also denied with no frontier and unknown privacy.
- After the replayed suppression, the state is `{generation 2, suppressed 1, positive 0}`, which is denied even with a sealed frontier.
- So incomplete frontier evidence prevents positive reliance, and suppression replay does not restore withdrawn authority, **within the predicate.**

**Limits:**

1. **The SIGKILL hits an idle child after it reports `ready`, which is after its boundary write has completed.** The trials test restore-and-deny at two well-defined boundaries, not a write torn mid-transaction. CP094A P6 adds mid-staging kills for publication only.
2. `allows()` is a JavaScript predicate, and replay is a hand-coded `UPDATE`.
3. The journal and seals are local, unauthenticated SQLite rows.

Independent custody, authenticated seals, authoritative completeness, ordered multi-action replay and real privacy dispositions remain **PRG08 and P1**.

## J. Equivalent retention and mutation coverage

**Retention.**

- `retention.mjs` re-run on **ext4** with both runtimes produces output **identical** to CP093A's tmpfs output (36 of 36 rows per runtime, excluding `node`).
- The day-365 table is confirmed:
  - ratio 0.1, all retained: A = B1 = 149,647,360 B;
  - ratio 0.1, completed plus open: 15,065,088 B;
  - ratio 1: 14,962,688 B;
  - ratio 10: A 14,766,080 B against B1 1,507,328 B.
- The day-30 and day-90 rows are in the same files, and the ratios produce the stated version counts.

**Interpretation:**

- **A and B1 can differ only at ratio 10.** At ratios 0.1 and 1 each version carries exactly one assessment, so sharing is impossible and A = B1 by construction.
- With equivalent retention, B1 is never larger than A. This confirms the CP092A inference.
- **Fresh versus long-lived allocation:** each checkpoint is a **fresh database**. Under the `referenced` policy, refreshed and abandoned rosters are **never captured** rather than captured and later deleted.
- The figures are therefore **retained-content** allocation. Peak use, deletion cost, freelist growth, `VACUUM` behaviour and fragmentation of a long-lived database are **unmeasured**. A real policy must capture at display time, before the outcome is known.

**Mutation coverage.**

- **The fence fixture** reproduces:
  - unrelated and scheduling-only writes leave the clock unchanged;
  - a material change fences publication;
  - an altered trigger body fails the fingerprint, and publication is refused while ordinary writes continue.
- **It does not detect:** an *added* extra trigger, or changes to other tables' triggers. Fingerprints cover one named trigger.
- **The load probe's clock triggers** are column-filtered for `roster`. Insert and delete always count.
- **No real application writer was executed** beyond CP091A's six verbatim statements. Remaining real-writer coverage:
  - the `src/server.js` registration, document setup and review writers (`:2673`, `:3942`, `:3994`, `:4000`, `:4104`);
  - compliance creation (`:3889`, `:4047`);
  - the `src/team-accounts.js` acceptance and removal writers (`:51`, `:102`);
  - the account writers (`src/server.js:2734–2749`, `:2802`, `:3169–3179`; `src/team-accounts.js:87`, `:101`, `:106`);
  - `src/saas-platform.js:257` erasure and `:860`;
  - `src/business-ops.js:36`;
  - `c03_subjects`.

  This is consistent with `c91a/inventory.md`. No application writer change and no legal-hold writer was made.

## K. V-1 to V-11 and WI acceptance matrix

| Item | Passed within disposable scope | Failed | Partial | Unmeasured | Deferred dependency |
| --- | --- | --- | --- | --- | --- |
| WI-01 | Decision-time authority (12 negatives, exact boundaries, historical survival) | — | Trusted clock is per-connection (backdating possible) | — | D1 |
| WI-02 | Appointment immutability and expiry | — | Issuance unauthenticated | — | D1 |
| WI-03 | Requester, periods and time bound in metadata | — | Disposition, snapshot and generation not bound; no production chain | — | D1 |
| WI-04 | Selected edges derived from stored relations | — | Missing CP087A edges and case history (section G) | — | — |
| WI-05 | Staged: tmpfs 8/8; ext4 `NORMAL` 4/4 | **Durable 10,000 gate (`50:FULL`); full-write models on tmpfs** | — | — | O4 |
| WI-06 | Roster-scoped fence | — | Fence untriggered under load | — | V-11 coverage |
| V-1 Relational and audit | WI-01 and WI-03 | — | Trusted writer and clock; production chain | — | D1 |
| V-2 Lifecycle | Selected anchored edges; CP091A tuple whitelist | — | Missing edges and case history | — | — |
| V-3 Authority continuity | 3-tenant loss, ended periods, reinstatement, expiry | — | Issuance, membership lifecycle | — | D1 |
| V-4 Candidate accounting and reproducibility | 15/15 incomplete refused; B1 and B2 equality (query); staged verification | — | Post-final mutability; B2 continuity, deletion and long history; raw-table substitution (P4) | — | P1 (erasure) |
| V-5 Overlapping holds | Atomic batch; independent holds; coordinator refused | — | Uniqueness, not component-aware; escalation | — | — |
| V-6 Recovery | Deny-before-seal and suppression replay (predicate) | — | Not mid-write; local seals | — | PRG08, P1 |
| V-7 Storage | Equivalent-retention retained content (byte-identical on ext4) | — | Long-lived allocation and deletion | — | P1 |
| V-8 Performance | Durable 200-worker gate (CP092A); 10,000-worker ext4 staged `NORMAL` 4/4 | **10,000-worker durable gate: 7/8; intermittent at `50:FULL`** | Capture throughput about 6–7/s at 10,000 | Concurrent tenants; slow-fsync media | O4 |
| V-9 Capture fence and publication | Unrelated writes ignored; stale, partial, missing, duplicate and interrupted refused | — | Digest not rechecked under lock; publication ordering; orphans | — | D1, P1 |
| V-10 Review quality | — | — | — | **Unmeasured** | — |
| V-11 Mutation coverage | Materiality and altered-body fingerprint | — | Real writers not executed; added triggers undetected | — | — |

## L. Remaining material implementation prerequisites

These must be settled before a bounded private identity service could be centrally considered.

**Implementation prerequisites (must be designed in; small fixtures suffice):**

1. **Publication integrity.**
   - Verify the digest, or freeze staged rows, inside the publish lock.
   - Bind publications to the roster clock and a monotonic sequence with a defined "current" rule.
   - Make raw staging inaccessible to non-publisher writers.
2. **Trusted clock and issuance.**
   - A single server-side clock source that callers cannot register.
   - Appointment issuance recorded as an authorised, audited act by the issuer, with the issuer's authority checked at issuance.
3. **Post-finalisation immutability** of dispositions and pinned candidates. A constrained result vocabulary.
4. **Lifecycle completeness.** The missing CP087A edges, including privacy, intake and withdraw, and the continuity/distinct split, plus independently versioned case status, in the relational model.
5. **A durability-mode decision for identity writes.**
   - `NORMAL` passed every measured 10,000-worker durable cell.
   - `FULL` couples fsync tails to unrelated-writer exclusion.
   - Either choose `NORMAL` with an explicit, documented loss window, or bound the identity transaction size or fsync exposure under `FULL`. This is a central decision with P1 and PRG08 input.

**Safely deferred:**

- custody, seals, replay and runbooks (**PRG08**);
- erasure, retention durations and orphan cleanup policy (**P1**);
- real-media capacity, concurrent tenants and production thresholds (**O4**);
- B2 (not selected);
- human review quality (**V-10**, a separately authorised pilot);
- application writer instrumentation (D1 and the implementation phase itself).

## M. Final recommendation

1. **Accept the CP093A evidence as accurate and reproducible within its disposable scope.** Every matrix total recomputes from raw output, and the initial failure and correction reproduce. Retention reproduces byte-identically on ext4, and the functional, recovery and overlap probes pass on both runtimes. Read it with the qualifications in sections B, E, G, H and I.
2. **The mandatory 10,000-worker staged B1 durable extension was measured, and it fails (7/8).** The failure is at 22.22.0 `50:FULL`: 45 identity-attributable failures and an added p95 of 33.4 ms. Diagnostic replicates show recurring intermittent failures on both runtimes under `FULL`.
   - **Keep the CP092A 200-worker durable boundary.**
   - Staged `NORMAL` passed all 4 durable 10,000-worker cells, which is useful evidence, but it does not meet the pre-declared all-cells rule.
3. **Smallest remaining validation assignment (CP095A, disposable).**
   - **Publication integrity:** a digest check under the lock or a frozen-stage variant, clock-bound sequence publication, and ordering under 2 publishers. Re-run P1–P6 as regression.
   - **Durability-mode question:** 10,000-worker staged at `50:FULL`, at least 5 isolated replicates per runtime with fsync characterisation, comparing the unchanged chunking against a variant that reduces fsync exposure under the lock. Report pass or fail against the unchanged criteria, and separately confirm `NORMAL` at 5 replicates per runtime.
   - **Authority closure:** a server-only clock (refuse caller-registered clocks), authenticated issuance, post-final immutability, and binding of disposition, snapshot and generation.
   - **Lifecycle completion:** the missing edges and independent case history, as relational predicates with a published negative list.

   Do not repeat: the CP092A 200-worker gate, the tmpfs 24-cell comparison, retention, B2 equality, or the recovery predicate trials.
4. **No V item is complete. V-10 remains unmeasured.**

**What stays closed and open.**

- **Not authorised:** architecture acceptance, storage selection, implementation, schema installation and production capacity claims.
- **B1** with bounded staging remains the preferred experimental candidate.
- **Open:** D1, D2, P1, O4 and E19.

## N. Complete changed-file inventory (this review, from `fec24d3`)

| Status | File |
| --- | --- |
| A | `docs/programme/CLAUDE-PRG05C-C03-CHECKPOINT-093A-VALIDATION-REVIEW.md` |
| A | `docs/programme/evidence/c94a/preflight.txt`, `medium.mjs`, `medium-ext4.json` |
| A | `docs/programme/evidence/c94a/plan.md` (pre-execution), `plan-addendum.md` (pre-diagnostic) |
| A | `docs/programme/evidence/c94a/run-durable.sh`, `run-durable.log`, `run-diag.sh`, `run-diag.log`, `reproduce.sh`, `probes.sha256` |
| A | `docs/programme/evidence/c94a/runs/**` (8 durable cells: JSONL, stderr and exit; `order.txt`; `done`) |
| A | `docs/programme/evidence/c94a/diag/**` (6 diagnostic cells with fsync characterisation: JSONL, stderr, exit and `medium.json`; `order.txt`; `done`) |
| A | `docs/programme/evidence/c94a/verify_c93a.py`, `c93a-recomputed.json`, `durable-evaluation.json`, `diag-evaluation.json`, `failure-attribution.txt`, `overlap-window.txt`, `compare-c93a.txt` |
| A | `docs/programme/evidence/c94a/integrity.test.mjs`, `repro/**` (authority-initial, authority, lifecycle-initial, lifecycle, candidates-initial, candidates, fence, overlap, recovery, integrity and retention outputs, with exits, per runtime and filesystem) |
| M | `.claude/project-memory/PROGRESS.md` (progress line through `npm run memory:task`) |
| M | `SHA256SUMS.txt` (`npm run manifest:update`) |

`docs/programme/evidence/c93a/` and all earlier evidence are unchanged. No application, schema, `render.yaml` or production file is changed.
