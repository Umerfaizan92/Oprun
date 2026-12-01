# CLAUDE PRG05C-C03 Checkpoint 100: Final Independent Engineering Acceptance of the CP099 Worker Identity Corrections

Reviewer: Claude (independent). Owner: Faizan. Date: 2026-12-01 (UTC).
Review branch: `claude/prg05c-c03-worker-identity-review-100`. Reviewed publication: `94fc3ce388658e96fa349261ebed798aced491d2`.
Evidence: `docs/programme/evidence/c100/`.

**Recommendation: 2. Return a narrowly defined correction supported by a reproducible material failure** (section L).

CP099 resolves A1, A2 and A3. A4 is resolved in the service: both CP098 contradictions and every A4 case listed by the
central assignment are refused or accepted as specified, with an explicit outcome intent. The outstanding full
verification and the corrected 200-worker durable gate now pass on both runtimes.

One material A4 failure remains, at the deterministic SQL boundary:
- Two trusted-writer rows added after finalisation give an accounting-only decision lifecycle authority:
  1. a late `wi_case_review` binding;
  2. a late `wi_intent`.
- The actual service then consumes that decision and establishes the subject's identity.
- This directly contradicts the A4 requirement that "an accounting-only decision must never acquire lifecycle
  authority".
- A related determinism gap: the SQL intent guard checks the chosen anchor but not that every supported peer agrees
  with the target. The service refuses that case.

The correction is three trigger clauses in `src/worker-identity-schema.sql`, plus refusal tests. No architecture,
service or performance change is required.

No Codex-owned implementation file was modified. Every test, child process and script in this review is Claude-owned
and separately named under `evidence/c100/`. The original CP098 suite and driver are preserved unchanged.

Other constraints held:
- The test-only context adapter and scratch enrolment are not represented as production authentication.
- No representative model was introduced.
- No timeout, threshold, durability mode or application writer was changed.
- No tmpfs measurement is used as gate evidence.

## A. Provenance and preservation

Recorded in `evidence/c100/provenance.txt`.

| Item | Commit | Verified |
|---|---|---|
| Accepted baseline | `8703ca4d5c7355559cb2ebe08c4e19a1c2877bc3` | Ancestor of every commit below |
| CP097 publication | `94a4ed3dc15e83d06171cbd76d0d405a5fc1337d` | Ancestor of CP098 |
| CP098 review | `58acd072b16f5f8da0286ed65cff00020b909c11` | Base of the CP099 branch |
| CP099 plan | `2e0fd1f77e6a937093f8292c0b97c7f47cc8ba71` | Adds only `evidence/c99/plan.md` (including the A4 semantics) and its checksum. Precedes the implementation `9176133` (19:04 then 19:09, +08:00) |
| CP099 tested runtime | `bd36fd2de8ee2e8b0e1f99286e081fddbd2286e0` | Ancestor of the publication. `src`, `qa`, `scripts`, `saas`, `render.yaml`, `package.json` and the lockfile are tree-identical to the publication |
| CP099 publication | `94fc3ce388658e96fa349261ebed798aced491d2` | Exact remote head of `codex/prg05c-c03-worker-identity-corrections-099` (`git ls-remote`) |

**Changed files from `58acd07` to `94fc3ce`**, which together with `bd36fd2..94fc3ce` covers the complete inventory:

| Path | Change |
|---|---|
| `src/worker-identity-schema.sql`, `src/worker-identity-schema.js`, `src/worker-identity.js` | M (authorised identity modules) |
| `qa/programme/worker-identity.test.mjs` | M (focused tests) |
| `qa/programme/worker-identity-cp099-child.mjs` | A (isolated process harness) |
| `docs/programme/PRG05C-C03-CHECKPOINT-099.md` | A (report) |
| `docs/programme/evidence/c99/*` | 56 files added |
| `.claude/project-memory/PROGRESS.md`, `SHA256SUMS.txt` | M |

Nothing else was modified or deleted.

**Preservation:**
- `docs/programme/evidence/c98/`, the F7 identity successor, and the F6, F7 and CP079 historical test files are
  byte-identical to CP098.
- `render.yaml` is identical to the baseline.
- Since the baseline, the only changes in `src` are the three identity files, and in `qa` the three identity test
  files.
- Nothing outside the identity modules and their QA files imports them. They contain no `process.env`, server,
  listen, express or fetch.
- The route multiset is unchanged; the F7 identity successor passes 14/14 inside the focused run.
- Checksum and secret scanning pass inside both `--manifest` verifications (74/74), and again at publication of this
  review (section N).

## B. Environment preflight

Recorded in `evidence/c100/preflight.txt`.

**Runtimes and tools:**
- Node 22.22.0 and 22.23.5.
- `better-sqlite3` 12.4.1 bundles **SQLite 3.50.4** on both runtimes, and the service uses it. `node:sqlite` reports
  3.50.4 on 22.22.0 and 3.54.1 on 22.23.5, but the service does not use it.
- Playwright 1.62.1, with Chromium 1243 at `/opt/pw-browsers`.

**Litestream (correction to the CP098 wording):**
- The pinned SHA-256 `eb75a3de…818ba0` (`scripts/install-litestream.mjs:10`) is the hash of the **archive**
  `litestream.tgz`, which matches.
- `bin/litestream` is byte-identical to the binary extracted from that archive. The binary's own hash is
  `bbd8b9ba…`.
- CP098 described the pinned hash as the binary's. That wording was inaccurate; the provenance conclusion is
  unchanged.

**Host and capacity:**
- 2 vCPU and 8.2 GB memory.
- Durable scratch `/tmp` is on ext4 `/dev/vda` with a virtio write-back cache. About 26.9 GB was available
  throughout, so the `ENOSPC` that blocked CP099 does not recur here. `/dev/shm` (8.4 GB) was not used for any gate
  or verification evidence.
- No files were deleted to create capacity.

**Environmental failure, preserved separately:**
- The first plain run on 22.22.0 failed one check (72/73). The contract test `scripts/workorder-runtime-auth.test.mjs`
  hit `EADDRINUSE` on a randomly chosen port (`verify/plain-22220-initial-eaddrinuse.txt`).
- My own probe development (no listening sockets) was running at the same time.
- The run was repeated alone and passed 73/73. Every other verification run passed the first time.

## C. A1: concurrency disposition. **Resolved.**

**Mechanism reviewed** (`src/worker-identity-schema.js`):
- `openWorkerIdentityScratch` still creates the scratch file and installs the schema. It now also writes a creator
  record `creator.json` (mode 0600, exclusive create) holding the parent PID, device, inode and a random seal.
- `authoriseChild` answers a per-child IPC challenge with the exact path, device, inode and seal.
- `connectWorkerIdentityScratchChild` performs these checks in order:
  1. it requires IPC;
  2. it accepts only `fixture.sqlite` inside an `oprun-worker-identity-*` directory;
  3. it requires that the creator PID equals its parent PID and that device, inode and seal match;
  4. it re-checks the file's identity;
  5. it opens the existing file without installing;
  6. it sets the connection guards;
  7. it verifies the exact schema and instrumentation;
  8. only then does it register its connection-local trusted writer.
- The installer's refusal of arbitrary files is unchanged.
- Nothing in application startup, configuration, HTTP routes or subscriber settings references the mechanism.

**Enrolment probes** (`a1-concurrency.test.mjs` test E, both runtimes):

Each probe is a forked process, and each refusal is the actual error.

| Probe | Result |
|---|---|
| Authorised child | Connects |
| No IPC | `identity scratch IPC required` |
| Wrong inode, wrong device, wrong seal | `creator not authorised` |
| Creator PID not the parent | `creator not authorised` |
| Ticket mismatch | `capability refused` |
| Arbitrary application database | `capability refused` |
| Application database disguised as a scratch file, no creator record | Refused (missing record) |
| The same with a forged creator record | `identity schema drift` |
| Scratch file replaced after creation (new inode) | `scratch file changed` |
| Schema tampered after creation | `identity schema drift` |
| Plain extra connection: installer | `isolated installation required` |
| Plain extra connection: service | `disabled` |
| Default-constructed service | `disabled` |

**Accepted limitation (B1).** A parent that is itself trusted can byte-copy an installed identity scratch file,
write a matching creator record, and enrol a child on the copy. CP099 explicitly declares this trusted-test-controller
boundary. It reaches only an exact identity-schema scratch copy, never an application database, and stays within D1.

**OS-process races** on durable `/tmp`, actual service, both runtimes, all passing.

Overlap is forced, not hoped for: the first racer reports `holding` from inside its open IMMEDIATE transaction, after
the service work and before COMMIT, and the second racer is released only after that report.

**R1. Two publishers, one publication position.**
- Holder within the 50 ms busy window: the loser started before the winner committed, waited, and was refused
  `stale capture or predecessor`.
- Holder beyond the busy window: the loser was refused `database is locked`; its retry was refused stale.
- 10 rounds released at the same moment: exactly one winner per round (the processes overlapped in 10 rounds on
  22.22.0 and 9 on 22.23.5).
- Final sequence 12, with 12 publications and integrity checks passing.

**R2. Material roster changes from an ordinary application process.**

The application writer is a plain connection with the same 50 ms busy timeout.

| Case | Outcome |
|---|---|
| (a) Application holds a material write; publisher released during the hold | Publisher waits, then is stale |
| (b) Publisher holds; application material write released during the hold | Both commit; the application write does not fail; `current()` becomes null (fenced) |
| (c) Stage holds while the application writes | The later publish is stale |
| (d) Closure holds while an application insert queues | The closed count equals the committed workers; the insert commits |

**R3. Two independently authorised adjudicators on one live 3-case component.**

The adjudicators use separate appointments and separate reviews, and an independent hold exists on another identity.
- Forced overlap: one winner. The loser was refused `component changed` after waiting.
- Exactly 3 releases and 3 outcomes, all from the winner's reviews.
- The loser's retry is refused, with no duplicate release.
- The independent hold is preserved.
- Integrity, foreign keys and the audit chain all verify.

**R3b.** Five fresh scratch files with an unforced simultaneous release: 5 of 5 rounds had exactly one winner and 3
releases.

**R4. A case becomes newly overlapping during preparation.**
- Three separate processes: the requester receives, the adjudicator disputes (holding), and the original adjudicator
  resolves its prepared two-case list.
- The resolution is refused `component changed`, with 0 releases and 0 outcomes.
- Re-prepared with the enlarged component, it resolves all 3.

**R5. SIGKILL inside transactions.**
- Covered: `closeRoster`, `stage`, `publish`, `finalise` (final, intent and decision rows), lifecycle `transition`,
  and `resolveComponent`.
- Every row count in 16 identity and audit tables is unchanged.
- Integrity and foreign keys pass. The parent obtains the write lock immediately (0 ms).
- The subsequent real adjudication succeeds and keeps only the independent hold.

CP099's own process tests (14/14 focused) agree with these results.

**Disposition: A1 resolved within the test-controller boundary.** D1 remains open.

## D. A2: roster integrity. **Resolved.**

**SQL guards** (`a2-a3-a4.test.mjs` A2-1). Each condition is isolated against a positive control that is accepted and
then rolled back:

| Condition | Refusal |
|---|---|
| Fabricated worker | `roster closed or worker not current` |
| Foreign-tenant worker | `roster closed or worker not current` |
| Insert at a stale revision | `roster closed or worker not current` |
| Append after closure | `roster closed or worker not current` |
| Missing member | `count or revision` |
| Missing member with a count claiming everyone | `count or revision` |
| Count +1 | `count or revision` |
| Count −1 | `count or revision` |
| Member deleted before closure | `count or revision` |
| Closure at a stale clock revision | `count or revision` |
| Duplicate member | Primary key |

**Service** (A2-2 to A2-4):
- Archived and inactive workers are included, and foreign workers are excluded.
- A material change before staging or before publishing fences the publication.
- Duplicate, foreign and partial staging are refused.
- Ordinary worker deletion remains available, including for a worker with an established relationship and case
  history. The historical roster, link and case rows are retained, foreign-key checks stay clean, and the current
  publication is fenced.
- No permanent worker foreign key was introduced.

**Boundary:**
- 199 and 200 close, publish and refuse a truncated stage.
- 201 is refused (`exceeds 200`).
- Ordinary insert, update and delete still work at 202 workers.

## E. A3: successor integrity. **Resolved.**

**SQL guard `wi_review_successor`** (A3-1, A3-2).

Each invalid condition is isolated against an accepted positive control. Other-tenant rows are fully provisioned so
that only the predecessor association is invalid:
- unfinalised predecessor;
- same reviewer;
- different subject;
- missing predecessor;
- foreign-tenant predecessor (the no-prior control in that tenant is accepted);
- a non-current publication that is not older than the predecessor.

All are refused `identity invalid review successor`. An "older than predecessor" successor is also refused, but that
condition cannot be separated from "not current", because a predecessor can never pin a publication newer than the
current one.

**Service** (A3-3):
- Unfinalised, same-reviewer, different-subject and missing predecessors are refused.
- A valid successor by a different reviewer is accepted and keeps its exact `prior`.
- Removing the reviewer's membership refuses recording and finalising.
- Demoting the issuer refuses a successor.
- UPDATE or DELETE of a review, finalisation or decision is refused `identity history immutable`.

## F. A4: outcome binding. **Service resolved; SQL boundary incomplete.**

Semantics as accepted centrally:
- `supported` means a peer match; `refused` means no match.
- `unresolved` blocks accounting.
- The subject's own row is not peer evidence.
- The decision expresses support for the proposed operation.

**Service** (`a2-a3-a4.test.mjs` A4-1 to A4-9; results identical on both runtimes, `probes/a2-a3-a4-*.json`).

Both CP098 contradictions were reproduced with the corrected contract, that is, with an explicit intent, not by
omitting the field:

| CP098 contradiction | Refusal |
|---|---|
| Distinct after every candidate supported | `distinct outcome conflicts with supported peers` |
| Continuity to X after every candidate, including X's anchors, refused | `supported target anchor required` |

The CP098-shaped call with no intent is also refused. It is recorded separately, and its message ("review outcome
predecessor changed") is misleading (B2).

The disposition-linkage successor reproduces the same pair on a genuinely established X: exit 0, and only the valid
baseline produces a decision.

| Case | Result |
|---|---|
| Valid distinct, including a self-supported subject | Accepted; intent `(distinct, Z, ∅, ∅)` |
| Distinct to an existing identity | `identity already exists` |
| Lifecycle with a different action or target than the intent | `exact review outcome required` |
| Valid continuity | Accepted; intent pins anchor P2 at its exact relationship revision, bound to case cS at revision 2 and publication 1 |
| Wrong-target support | `supported peer is not a usable target` |
| Contradictory supported targets (X and Y) | Continuity to X, continuity to Y and distinct all refused |
| Unresolved candidate | `identity incomplete review` |
| Supported peer with no identity | Blocks continuity and distinct |
| Held anchor identity | `supported target anchor required` |
| Disputed anchor | `not a usable target` |
| Retired target | `not a usable target` |
| Privacy-restricted anchor after finalisation | Refused `exact supported review required`, because the restriction advances the clock so the pinned publication is no longer current (the per-peer privacy check is therefore defence in depth) |
| Anchor disputed after finalisation | Lifecycle and replay refused |
| Reaffirmation with zero supported peers | Accepted and consumed |
| Reaffirmation with conflicting peer support | Refused |
| Reaffirmation to another identity | `invalid outcome target` |
| Correction to existing | Accepted with an agreeing anchor; refused with no support, the same identity, contradictory support, or the wrong target |
| Correction to new | Accepted; refused with support or an existing identity |
| Stale case (lifecycle, and finalise after a join) | Refused |
| Stale publication (material change, republish) | Refused |
| Reviewer authority loss (lifecycle and replay) | Refused |
| Requester incarnation ended | Refused |
| Replay with the same outcome | Returns the same generation |
| Replay with a different outcome, omitted outcome or different disposition | Refused |
| Accounting-only review with an outcome | Refused |
| Accounting-only decision at lifecycle | Refused |
| Refused case decision at lifecycle | Refused |
| Successor of a refused case review (different reviewer, own intent) | Drives the lifecycle; the predecessor remains unusable; a consumed decision cannot be reused |

The audit chain verifies.

**Deterministic SQL guards** (A4-10 to A4-12; trusted writer only, the service bypassed, each against an accepted
positive control).

Refused:

| Condition | Refusal |
|---|---|
| Distinct intent with a supported peer | `candidate evidence mismatch` |
| Continuity anchor not supported, with another identity, or at the wrong revision | `candidate evidence mismatch` |
| Missing anchor | CHECK constraint |
| Intent without finalisation | Foreign key |
| Intent for an accounting-only review | Foreign key |
| Case-bound supported decision without an intent | `case decision requires intent` |
| Intent UPDATE or DELETE, with or without the writer | `immutable` |

Material failure, reproduced on both runtimes (A4-11):
1. An accounting-only supported decision is produced legitimately by the service.
2. The trusted writer then inserts `wi_case_review('acc','cS',2)` and `wi_intent('acc','continuity','X','P1',rev)`.
   Both are accepted, because no guard requires the binding and the intent to precede finalisation and the decision.
3. The **actual service** `transition` then consumes `acc`, returns revision 3, and links S to X confirmed with case
   outcome `acc`.

Determinism gap (A4-12):
- The SQL accepts a continuity intent anchored on P1 (X) while P3 (Y) is also supported. It also accepts the
  supported decision and fully raw lifecycle rows for it.
- The service refuses lifecycle and replay (`supported peer is not a usable target`).

**Disposition:** A4 is resolved in the service. At the SQL boundary it is not resolved for the accounting-only
requirement (material), and not deterministic for peer agreement. See L.

## G. Historical probe disposition and successor inventory

**Unchanged CP098 suite on CP099: 9/11 on both runtimes** (`historical/c98-independent-unchanged-*`).
- Tests J and K fail only at a case-bound `finalise` that omits the now-required intent. The error is "review outcome
  predecessor changed", raised because a null outcome is treated as a non-initial action.
- That decision call records every candidate `supported`, which A4 now correctly forbids for distinct outcomes.
- The unchanged disposition-linkage driver exits 1 at the same point. That alone does not show the contradiction is
  resolved; section F and the successor below show it.

**Successor `evidence/c100/independent-c98-successor.test.mjs`: 11/11 on both runtimes.** The exact diff is
`independent-c98-successor.diff`. The adaptations are confined to the A4 contract:
- **S1.** `decide()` takes an optional intent and support list. Default behaviour is unchanged.
- **S2.** J and K case-bound decisions pass the consumed intent, with consistent evidence.
- **S3.** The unanchored-continuity refusal is asserted at finalisation of a separate continuity→NOPE review, and
  is refused `supported target anchor required`.
- **S4.** Result and scratch environment variables; the unchanged CP098 child and `writer-sql.json` are used.

Every original assertion keeps its expected verdict. Comparing all recorded observations with CP098, only three
differ, and each change is the intended effect of A2 or A3:
- the fabricated-roster close is now refused;
- the service close then succeeds on the genuine roster;
- the successor with an unfinalised prior is now refused.

**Other historical dispositions are preserved:**
- F6 passes on CP078 `08eff83`.
- F7 passes on the baseline `8703ca4`.
- CP079 passes 3/3 on `526df6f`.
- The F7 identity successor passes on the candidate.

All results hold on both runtimes.

**Successor inventory (Claude-owned):**
- `qa/programme/c03-f7-identity-successor.test.mjs` (CP098, unchanged);
- `evidence/c100/independent-c98-successor.test.mjs`;
- `evidence/c100/disposition-linkage-successor.mjs`.

## H. Focused and current regression results

All runs are on durable `/tmp` and use the pinned historical trees.

| Run | 22.22.0 | 22.23.5 |
|---|---|---|
| CP099 focused (`worker-identity.test.mjs` + F7 identity successor) | **14/14** | **14/14** |
| Current regression (C02 v4/v6/invoice v7 successors, C02 v7 independent, C03 Slice A) | **27/27** | **27/27** |
| Historical pins F6, F7, CP079 | 1/1, 1/1, 3/3 | 1/1, 1/1, 3/3 |
| CP098 suite unchanged (contract supersession) | 9/11 | 9/11 |
| CP098 suite successor | **11/11** | **11/11** |
| Disposition-linkage unchanged / successor | exit 1 / **exit 0** | exit 1 / **exit 0** |
| Independent A2–A4 (`a2-a3-a4.test.mjs`) | **19/19** | **19/19** |
| Independent A1 (`a1-concurrency.test.mjs`) | **7/7** | **7/7** |

**My initial failures are preserved in `probes/dev-initial/`.** The first A2–A4 run was 14/19. The failures were my
test errors, not service failures:
- an expected-message pattern for the omitted-intent refusal;
- the privacy probe not anticipating the clock fence;
- a stage that is not itself refused at a superseded revision (the publish is);
- a nested transaction in the same-reviewer control;
- a probe continuing after the service had already consumed the late-bound decision.

Each was corrected without weakening the assertion it served. The A1 suite passed on its first run.

## I. Full established verification

Run in the clean detached worktree at `94fc3ce`, with `TMPDIR=/tmp` (durable) (`verify/`, `run-verify.sh`).

| Runtime | `verify-all.mjs` | `--manifest` |
|---|---|---|
| 22.22.0 | **73/73** (repeat; the initial 72/73 was environmental `EADDRINUSE`, see B) | **74/74** |
| 22.23.5 | **73/73** | **74/74** |

No preview test was weakened and no contract was bypassed. The regenerated `qa/reports/tenant-sweep.json` was
restored, and the worktree is clean.

## J. Corrected durable performance

The plan (`gate-plan.md`) was written before any timing run. The **unchanged CP098 adapter** was run in place, so its
imports resolve to the CP099 service. Evaluation is `evaluate-gate.py`, with the CP098 logic and 8 runs
(`gate-evaluation.json`).

**Conditions:**
- 200 workers, 10 offered unrelated writes/s, WAL `synchronous=NORMAL` (experimental), the existing 50 ms busy
  timeout.
- Durable `/tmp`, strictly sequential, nothing else running.
- 3 main runs per runtime, plus the 10/s material race per runtime.

| Run | Node | Published | Identity p95 (ms) | Identity max (ms) | Added write p95 (ms) | Failures (attributable) | Stale refusals | Pass |
|---|---|---|---|---|---|---|---|---|
| r1 | 22.22.0 | 200/200 | 10.94 | 22.94 | 18.54 | 0 (0) | 0 | ✓ |
| r2 | 22.22.0 | 200/200 | 11.79 | 27.68 | 18.74 | 0 (0) | 0 | ✓ |
| r3 | 22.22.0 | 200/200 | 11.15 | 22.67 | 18.43 | 0 (0) | 0 | ✓ |
| r1 | 22.23.5 | 200/200 | 10.96 | 33.27 | 18.65 | 0 (0) | 0 | ✓ |
| r2 | 22.23.5 | 200/200 | 10.61 | 27.98 | 18.54 | 0 (0) | 0 | ✓ |
| r3 | 22.23.5 | 200/200 | 10.56 | 24.59 | 18.69 | 0 (0) | 0 | ✓ |
| race 10/s | 22.22.0 | 200/200 | 11.13 | 24.88 | 18.56 | 0 (0) | 8 `roster_revision` | ✓ |
| race 10/s | 22.23.5 | 200/200 | 11.49 | 21.59 | 18.72 | 0 (0) | 3 `roster_revision` | ✓ |

**OVERALL PASS on all 8 runs:**
- lock p95 at most 50 ms;
- added write p95 at most 25 ms;
- zero attributable failures;
- zero `unrelated_writer` invalidations;
- full end-of-run verification passed (count, digest, exact roster, contiguous sequence, current rule, foreign keys,
  integrity, exact schema and instrumentation);
- 200 captures, 200 baseline writes and 200 capture-phase writes in every run;
- observed rates 9.93–10.0/s.

In both race runs stale refusal was exercised, every refusal was `roster_revision`, nothing was left unresolved, and
the racer had no failures (199 updates each).

**Comparison with CP098:**
- **Identity-call p95 rose from 7.36–8.44 ms to 10.56–11.79 ms (about +3 ms).** This is consistent with the new A2
  closure guards, which re-count and re-match every tenant worker. Closure p95 is now about 12 ms.
- Added ordinary-write p95 is 18.43–18.74 ms against 8.42–18.57 ms. Every run now sits on the about-18.4 ms
  busy-handler step, leaving about 6.3 ms of margin to the 25 ms limit (B3).
- No timeout or check was changed.

## K. WI and V registers

| ID | CP100 disposition |
|---|---|
| WI-01 | Live session and authority at use confirmed in the fixture (authority-loss refusals, F and H). Absolute session age and the production adapter remain D1. |
| WI-02 | Appointment scope, issuer loss and expiry confirmed. Raw backdating is D1. |
| WI-03 | Typed decisions, replay, intent immutability and the audit chain confirmed. **SQL late binding of an accounting-only decision is open (L).** |
| WI-04 | Lifecycle edges and outcome binding confirmed in the service (F, G successor). SQL peer agreement is open (L). |
| WI-05 | **200-worker engineered durable gate passed on CP099, both runtimes (J).** Larger workforce is deferred (O4). |
| WI-06 | Material stale fences confirmed across processes (R2) and in the 10/s race. Real-route coverage is V-11. |
| WI-07 | Publication guarded at the database and in the service, including A2 roster integrity. D1 is open. |
| WI-08 | **A1 resolved:** OS publisher race, process interruption and monotonic sequence confirmed (C). |
| WI-09 | Issuance confirmed in the fixture. Production privilege approval is D1. |
| WI-10 | Service clock and request backdating refusal confirmed. Raw backdating is D1. |
| WI-11 | **A3 resolved** (E). Candidate accounting is complete. Human quality is V-10. |
| WI-12 | Edges, scoped retirement and restrictive privacy confirmed. Representative claims fail closed; no representative model exists. |
| WI-13 | **A1 resolved:** independent OS adjudicator race, newly overlapping case and interruption confirmed (C). |
| WI-14 | Deferred (B2 reconstruction integrity). |
| WI-15 | P1. Interrupted staging leaves no orphan rows in the tested paths. Retention and cleanup policy is open. |
| WI-16 | PRG08. |
| WI-17 | Writer coverage as CP098. The instrumented migration procedure remains required. |
| V-1 | Partial. Typed and audit constraints confirmed. SQL late-binding gap (L). D1. |
| V-2 | Lifecycle confirmed in the service. SQL items in L. |
| V-3 | Fixture lifecycle confirmed. Real integration open. |
| V-4 | **Staged publication and exact accounting confirmed, including 199/200/201 and the A2 guards.** |
| V-5 | **OS-process component concurrency confirmed (A1).** |
| V-6 | Deferred, PRG08. |
| V-7 | Unchanged. No durability mode selected. |
| V-8 | **Measured for the corrected bounded 200-worker service: pass (J).** Production media and scale are O4. |
| V-9 | Partial. D1, P1 and PRG08 dependencies remain. |
| V-10 | **Unmeasured.** Synthetic fixtures do not measure human identity-review accuracy. |
| V-11 | Open: complete real-route writer coverage. |

## L. Final acceptance recommendation

### A. Material engineering blocker

**A4-SQL. Accounting-only decisions can acquire lifecycle authority at the SQL boundary, and supported-peer
agreement is not deterministic there.**

- **Requirement.** Central CP100 item 6: "An accounting-only decision must never acquire lifecycle authority",
  "Review deterministic SQL guards independently of service-level checks", and "Every supported peer must agree with
  that target". CP099 says "Unbound decisions may complete accounting but cannot drive lifecycle outcomes".
- **Source.** `src/worker-identity-schema.sql`:
  - `wi_case_review` has no insert-order guard.
  - `wi_intent` has no guard against insertion after a decision.
  - `wi_decision_requires_intent` checks only at decision insert.
  - `wi_intent_anchor` checks only the chosen anchor.
  - The service consumes whatever those rows assert (`src/worker-identity.js` `reviewed()`).
- **Reproduction.** `evidence/c100/a2-a3-a4.test.mjs` tests A4-11 and A4-12; results in `probes/a2-a3-a4-*.json`
  keys `A4.sql.lateBinding` and `A4.sql.peerAgreement`.
- **Expected.** Both late rows are refused, and the continuity intent with a disagreeing supported peer is refused.
- **Observed.**
  - The late rows are accepted, and the service `transition` then establishes S as X with case outcome `acc`.
  - The disagreeing-peer intent, its supported decision and the raw lifecycle rows are all accepted. The service
    itself refuses them.
- **Smallest correction** (schema only, with refusal tests and the DDL digest update):
  1. `BEFORE INSERT ON wi_case_review`: refuse when `wi_final` already holds `(tenant, review)`. The binding must
     precede finalisation.
  2. `BEFORE INSERT ON wi_intent`: refuse when `wi_decision` already holds `(tenant, review)`. The intent must precede
     the decision.
  3. Extend `wi_intent_anchor`: for `continuity`, `correct` and `reaffirm`, refuse when any `supported` disposition of
     the review for a worker other than the subject has no `wi_head` row that is `confirmed` with
     `identity = NEW.target`.

  No service, timeout or architecture change is needed. Afterwards, re-run A4-10 to A4-12, the focused suite, and one
  durable main run per runtime.

### B. Accepted limitations of the disabled private service

- **B1.** A trusted parent can enrol a child on a byte copy of an identity scratch file. This is the declared
  test-controller boundary and part of D1.
- **B2.** The misleading refusal message for an omitted case intent ("review outcome predecessor changed").
- **B3.** Identity-call p95 is about +3 ms against CP098, and added write p95 sits on the about-18.4 ms busy step,
  about 6.3 ms below the limit.
- **B4.** A supported peer without an identity blocks both continuity and distinct (conservative).
- **B5.** Tenant-wide privacy blocking; a privacy restriction also fences the pinned publication.
- **B6.** CP098 B-items otherwise preserved: TEMP conservatism, and migration drift until re-instrumentation.

### C. Activation and production-release blockers

D1, P1 (including account and organisation deletion and staging cleanup), PRG08, O4, E19, V-10, V-11, and the
instrumented migration procedure. All are kept open in section M.

### D. Deferred research and scalability

10,000-worker and larger-workforce qualification (WI-05/O4), B2 reconstruction (WI-14), and D2.

**Recommendation: 2.** Return the single narrowly defined A4-SQL correction above. A1, A2 and A3 should be recorded
as resolved, and A4 as resolved in the service.

## M. Remaining activation dependencies

Kept open:

| Item | Scope |
|---|---|
| D1 | Production authentication, absolute session age, privileges, trusted-writer boundary |
| D2 | Purchase tax and valuation |
| P1 | Privacy, account and organisation deletion, retention, staging cleanup |
| PRG08 | Recovery, independent custody, reconciliation, durability qualification |
| O4 | Larger-workforce and real-media qualification |
| E19 | Legacy stock idempotency |
| V-10 | Human review quality |
| V-11 | Complete real-route writer coverage |

V3-1, V3-2, H-1 and L-1 are preserved. The instrumented migration procedure is still required. Representative
claims fail closed.

There is no production activation or operational reliance. The service stays disabled by default and outside
application startup, HTTP and subscriber configuration.

## N. Complete changed-file inventory

No Codex-owned implementation file, historical test or CP098 evidence file was modified.

**Added:**
- `docs/programme/CLAUDE-PRG05C-C03-CHECKPOINT-099-FINAL-ENGINEERING-ACCEPTANCE.md`, this report.
- `docs/programme/evidence/c100/`:
  - `preflight.txt`, `provenance.txt`, `probes.sha256`;
  - verification: `run-verify.sh`, `verify/`, including `plain-22220-initial-eaddrinuse.*`;
  - selection: `run-selection.sh`, `repro/`, `selection/`, `historical/` (unchanged CP098 suite and driver, and pin
    receipts);
  - independent tests: `a1-child.mjs`, `a1-app-writer.mjs`, `a1-concurrency.test.mjs`, `a2-a3-a4.test.mjs`;
  - successors: `independent-c98-successor.test.mjs`, `independent-c98-successor.diff`,
    `disposition-linkage-successor.mjs`;
  - `probes/`: TAP, exit and JSON results on both runtimes, with initial development failures in `dev-initial/`;
  - gate: `gate-plan.md`, `run-gate.sh`, `evaluate-gate.py`, `gate-evaluation.json`, `gate/` (`runs/`, `race10/`,
    `order.txt`, `done`).

**Modified:**
- `SHA256SUMS.txt`, through `npm run manifest:update`.
- `.claude/project-memory/PROGRESS.md`, through `npm run memory:task -- progress`.

**Not committed:** `node_modules` (symlink) and `bin/litestream` are git-ignored.
