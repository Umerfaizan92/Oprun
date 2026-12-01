# CP099 · Targeted private worker identity engineering corrections

## A. Provenance and preservation

This correction branch starts at CP098 `58acd072b16f5f8da0286ed65cff00020b909c11`. The original engineering baseline is `8703ca4d5c7355559cb2ebe08c4e19a1c2877bc3`, with CP097 executable `bc4a675ef2bc1df416c8f45c0363b25fa1709588` and publication `94a4ed3dc15e83d06171cbd76d0d405a5fc1337d`. The correction plan including disposition semantics was pushed before implementation at `2e0fd1f77e6a937093f8292c0b97c7f47cc8ba71`. [Plan](evidence/c99/plan.md) · [CP098 review](CLAUDE-PRG05C-C03-CHECKPOINT-097-ENGINEERING-REVIEW.md)

## B. Changed files

Implementation changes are confined to `src/worker-identity-schema.sql`, `src/worker-identity-schema.js`, `src/worker-identity.js` and `qa/programme/worker-identity.test.mjs`. The additional `qa/programme/worker-identity-cp099-child.mjs` is the isolated OS-process harness. Other changes are the plan, this publication, receipts under `docs/programme/evidence/c99/`, programme memory and `SHA256SUMS.txt`. The Git publication diff from CP098 is the complete file inventory. Historical files, independent probes, accepted route declarations and deployment configuration are preserved.

## C. A1 · Independent engineered-service concurrency

The scratch creator retains the live control channel and grants a specific child access over IPC. Its private scratch directory contains a creation record tying a random seal to the parent PID and database device/inode. The child accepts only the scratch filename from the parent handshake, verifies its creation record and file identity, opens an existing file, enforces connection settings and verifies exact schema/instrumentation before registering its local writer guard. It does not run the installer. The arbitrary-file installer refusal remains. This is a trusted test-controller boundary. It assumes the operating-system parent and scratch owner are trusted and does not address an unrestricted writer or filesystem administrator (D1).

The focused suite exercises actual service calls in independent processes. Two publishers competing for the same sequence produce one commit and one stale refusal. A material workforce change over a separate connection fences a prepared capture. Two independent adjudicators with separate grants and reviews compete on a live three-case component, after an earlier prepared component is refused when a third case joins. The losing adjudicator cannot produce a partial batch or duplicate releases, and a fourth independent hold survives. The test kills writers after staging, publication and adjudication writes and before commit. It verifies rollback of the respective capture, publication and per-case outcomes, and checks database integrity. The overlapping case test also checks foreign keys. No timeout was increased to obtain these results.

## D. A2 · Roster integrity

Roster insertion requires that the exact revision is live and the worker exists in the same tenant at insertion. Closure requires the claimed count to match both captured rows and every tenant worker, with an exact membership check. This includes inactive and archived records, subject to the existing readiness boundary. The 200-worker complete count still gates the service. Tests cover fabricated and foreign members, duplicate stage membership, missing workers, incorrect count, a material writer fencing staging, and persistence of historical roster evidence after ordinary worker deletion. Historical rows keep IDs without introducing a worker-row FK that would prevent deletion.

## E. A3 · Successor integrity

An insert guard requires the tenant-qualified predecessor to be finalised and to match the subject. A different reviewer must pin the same or newer publication, which must also be current. Tests assert the specific successor guard for an unfinalised predecessor, same reviewer, different subject, an actual older publication, foreign tenant scope and missing predecessor. A valid successor preserves the finalised predecessor and continues to use the service's existing live authority checks.

## F. A4 · Disposition and outcome binding

Candidate `supported` expresses a recorded peer match. `refused` denies a match to that candidate and `unresolved` fails accounting completion. The subject's own row participates in completeness but is excluded as peer evidence. The top-level decision disposition expresses whether the reviewer supports the proposed operation. A valid distinct outcome therefore does not need a supported peer.

| Outcome | Required matching evidence |
| --- | --- |
| Distinct establishment and correction to new | No supported peer. The proposed identity must be new at finalisation. |
| Continuity and correction to existing | At least one supported confirmed peer contributes the exact requested identity. Every supported peer must be usable for that same target. Held, retired, privacy-restricted, or disputed anchors are refused. |
| Same-identity reaffirmation | The target is the exact disputed predecessor. The subject's recorded historical relationship permits zero supported peers. Any supported peer must agree with the target. |

For a positive case decision the service writes an immutable outcome intent at finalisation. Typed references bind the review, publication, case revision, supported anchor and anchor relationship revision. A structurally complete `wi_final` is required. The lifecycle writer revalidates case, subject, authority, exact proposed action and identity, candidate support and current anchor. The SQL guards enforce key intent and outcome associations. Live positive replay revalidates pinned anchor evidence without changing the historical record. Decisions that are not linked to a case remain accounting-only and cannot produce a lifecycle outcome.

Tests cover all-supported distinct with a peer, all-refused continuity, contradictory support across two identities, wrong target, valid distinct and continuity, reaffirmation, correction to existing and new, and a previously pinned anchor later disputed. They preserve the existing unresolved, privacy and replay refusals. Support never infers matching from the data or measures human accuracy.

## G. Historical and independent regressions

F6, F7 and CP079 run on their accepted historical pins. The current F7 identity successor stays byte-identical and passes on the corrected candidate. The added process harness is in QA and requires no further source-inventory successor.

The frozen CP098 independent harness is retained unchanged. Old positive lifecycle calls there omit the new case outcome intent. Those two old contract cases fail on the candidate, and the legacy disposition reproduction also stops at that earlier intentional refusal. The new focused suite exercises the same lifecycle entry points with the explicit outcome, including both contradiction cases and overlapping adjudication as positive and negative cases. Other independent probes were exercised as recorded, and the old outputs are retained as historical evidence.

## H. Verification

| Run | Node 22.22.0 | Node 22.23.5 |
| --- | --- | --- |
| Private identity plus unchanged F7 identity successor | 14/14, exit 0 | 14/14, exit 0 |
| Current C02 v7 successors, C02 v7 independent, C03 Slice A | 27/27, exit 0 | 27/27, exit 0 |
| Historical F6, F7 and CP079 on their original pins | 5/5, exit 0 | 5/5, exit 0 |
| Unchanged CP098 independent harness on corrected runtime | 9/11, exit 1 | 9/11, exit 1 |
| Unchanged CP098 disposition-linkage driver | Exit 1 at the new intent requirement | Exit 1 at the new intent requirement |
| Established syntax and storage slices using tmpfs | Passed | Passed |
| Established plain and manifest-inclusive on required scratch | Both exit 1 at `mkdtemp` ENOSPC, before checks | Both exit 1 at `mkdtemp` ENOSPC, before checks |

The 73/73 and 74/74 gates remain unmet on CP099. The syntax and storage slices do not substitute for them. The current selection used the CP097 pinned fixture paths and Litestream. Full attempts used `node scripts/verify-all.mjs` and its `--manifest` form with `TMPDIR=/tmp`. Partial execution used `--only=syntax --manifest` and `--only=storage --manifest` with `TMPDIR=/dev/shm`. The current regression selection used the C02 v4 and v6 migration v7 successors, operational invoice v7 successor, C02 v7 independent and C03 Slice A. Independent output was directed outside the historical probe directory. Receipt output has trailing whitespace normalised. [Verification receipts](evidence/c99/verification/)

During development the expanded overlap fixture reused a fixed negative-review ID. Its initial failure is retained as r2. The rerun uses distinct review IDs. The frozen candidate then adds exact predecessor, historical anchor and live anchor replay checks. Fixture tests use both explicit Node paths under `/tmp/oprun-node22220/node_modules/node/bin/node` and `/tmp/oprun-node22/node_modules/node/bin/node`.

## I. Engineered durable regression

**Unmeasured on CP099.** The filesystem containing `/tmp` reported zero available bytes. This prevents a sequential 200-worker WAL NORMAL durable run with sufficient scratch and samples. CP098 measured a 7.36–8.44 ms identity-call p95 and 8.42–18.57 ms added ordinary-write p95 across its main six runs, with zero attributable failures. Its later material-writer races detected six and nine stale captures. Those are retained CP098 measurements. CP099's functional writer test exercises stale refusal, but cannot quantify CP099 throughput, lock duration or latency. The original 50 ms timeout and acceptance thresholds remain in force. No larger-roster test or durability-mode selection was made.

## J. WI and V dispositions

| Findings | CP099 disposition |
| --- | --- |
| WI-07/08 and WI-13 | A1 process and rollback coverage passes in scratch. Durable production contention, D1 and recovery remain open. |
| WI-06/17 | A2 roster checks pass. Full real-route writer coverage and instrumented migration remain open. |
| WI-11 | A3 successor and A4 candidate semantics pass in focused fixtures. Human quality and production privacy remain open. |
| WI-04/12 | A4 binds case outcomes. Full lifecycle and representative model remain restricted. |
| WI-01–03, WI-09/10 | CP098 authority scope preserved. Absolute session age and production privilege adapter remain activation requirements. |
| WI-05, WI-14–16 | Scale, B2, orphan handling and interrupted-write recovery policy stay deferred or gated. |

V-1 through V-5, V-7, V-9 and V-11 retain their bounded engineering or partial validation status. V-6 stays deferred to recovery design. V-8 is unmeasured for the corrected durable candidate. V-10 remains unmeasured. CP098's accepted historical measurements are preserved.

## K. Deferred activation requirements

Representative claims fail closed. The identity service remains disabled by default and outside application startup, public HTTP and subscriber configuration. Preserve CP098 category B limitations and category C blockers, including absolute session age, production authentication and approved privileges, account and organisation deletion, schema instrumentation migration, conservative tenant-wide privacy, orphan staging retention, reconciliation and authenticated recovery custody, real-media qualification and full real-route writer coverage. D1, D2, P1, PRG08, O4 and E19 stay open. V3-1, V3-2, H-1 and L-1 stay on the programme register.

## L. Tested and published commits

Tested runtime `bd36fd2de8ee2e8b0e1f99286e081fddbd2286e0`. The publication commit adds the report and receipts on top of that exact runtime. The remote head is verified separately. [Evidence](evidence/c99/)
