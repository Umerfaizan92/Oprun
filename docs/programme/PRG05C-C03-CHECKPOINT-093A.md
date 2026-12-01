# CP093A · Disposable identity authority, lifecycle and contention validation

## A. Provenance and preservation

This validation branch starts at independent CP092A `f99be1026424de53e1bcb8a73a0bde918c5ac039`, following CP091A `d26e52ae5ebc1a2de6bf42be24ffb45194cbaade` and engineering baseline `8703ca4d5c7355559cb2ebe08c4e19a1c2877bc3`. The experimental plan was pushed before execution at `e669b6ffd932fd3ef19141aafc368a9ec71183f1`. Scope follows CP092A sections I and J. The new probes run independently of the application against disposable synthetic databases. [Independent review](CLAUDE-PRG05C-C03-CHECKPOINT-091A-VALIDATION-REVIEW.md) · [Pre-execution plan](evidence/c93a/plan.md)

## B. Environment and capacity

Node 22.22.0 provided SQLite 3.50.4 and Node 22.23.5 provided SQLite 3.54.1. The Linux x64 host exposed three logical AMD EPYC 9V74 processors, with two CPU equivalents and 8 GiB under the cgroup. The initial tmpfs had about 3.5 GiB free. The only candidate durable writable filesystem was the overlay, with **zero available bytes** at preflight. No ext4-equivalent benchmark storage was available on this host. CP092A's accepted 200-worker ext4 gate remains the applicable durable result and was not repeated. [Environment receipt](evidence/c93a/runs/environment.txt)

## C. WI disposition

| Finding | Classification | Evidence and limit |
| --- | --- | --- |
| WI-01 Decision-time authority | Passed within fixture scope | A SQLite trigger checks live requester, adjudicator and issuer periods, account status and a writer-supplied trusted clock at decision insertion. Twelve planned negative tests refused the write. This models authorised writers and leaves D1 open. |
| WI-02 Appointment history and expiry | Passed within fixture scope | Exact expiry and overdue-review boundaries deny. UPDATE, DELETE, REPLACE and conflicting UPSERT were refused. The fixture does not enact an application appointment lifecycle. |
| WI-03 Requester and period in audit association | Passed within fixture scope | The decision binds tenant, decision, person, requester and period, adjudicator and period, appointment, issuer and period, audit identifier and timestamp against canonical metadata. The fixture does not call the production hash-chain routine. |
| WI-04 Anchored lifecycle | Partial | Relational probes reject missing or stale predecessor, duplicate event, case mismatch, wrong identity relationship, prior adjudicator, absent or held anchor and held/referenced supersession. The remaining CP087A edges and independently versioned case status need an expanded fixture. |
| WI-05 Large-roster contention | Failed for the original and scoped full-write models in some tmpfs cells. Staging passed within tmpfs scope. | Durable comparisons remain unmeasured. |
| WI-06 Unnecessary capture invalidation | Passed for scoped variants within fixture scope | Scoped and staged filters compare a roster revision. The separate fence fixture verifies a material change, an unrelated write and a nonmaterial roster edit. Full writer coverage remains a dependency. |

## D. Contention comparison

The original traced full-row baseline is reproduced from the CP092A approach, with the same database-wide fence, busy timeout and attempt bound. The shared harness records invalidation reasons explicitly and uses a 4 ms delay after a busy error. The scoped full-row model reads the roster and revision in a single read transaction, then checks that revision within the publication write transaction. The staged model uses 500-row transactions, with a 4 ms cooperative yield between chunks. Both scoped models also yield after the synthetic roster mutation. This comparison varies scheduling as well as fencing and chunk size. The published-row view joins to a publication marker, which is inserted atomically after count and digest verification and a final roster revision check. A separate connection checks that staged rows are invisible through the view after every chunk. The raw staging tables are operationally private by convention in this fixture. No claim is made about unrestricted database readers or writers.

All load cells use WAL, `wal_autocheckpoint=1000`, `busy_timeout=50` ms and at most three attempts. The launcher schedules one load cell at a time. Short functional and storage probes also ran on the host during parts of the sequence. The three variants use an independent writer process. The traces retain epoch-aligned transaction starts, durations, commit timings, writer phases and per-write timings. WAL salt changes are checkpoint-cycle markers sampled after transactions. They do not measure the exact checkpoint interval or distinguish all checkpoint work from commit. Successful rates use measured phase elapsed times. The number of writes that landed during scheduled captures is reported independently from the phase total. A failed writer overlapping an identity transaction window is flagged. Overlap evidence does not identify SQLite's exact lock-release instant.

All 24 tmpfs cells completed, comprising 4,800 scheduled captures. Every applicable phase had at least 200 successful unrelated writes. Each published version was reread and verified by row count and digest. The SQLite integrity check passed in every cell. The comparison below applies the unchanged criteria to each measured cell. Durable 10,000-worker cells remain unmeasured.

| Variant | Cells meeting all measured criteria | Published / 1,600 | Unrelated write failures | Unrelated fence invalidations | Highest cell lock-hold p95 | Highest cell added-write p95 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Database-wide baseline | 0/8 | 1,571 | 22 | 1,010 | 39.72 ms | 33.43 ms |
| Roster-scoped full transaction | 2/8 | 1,600 | 9 | 0 | 37.13 ms | 33.29 ms |
| Roster-scoped staged publication | 8/8 | 1,600 | 0 | 0 | 2.62 ms | 0.94 ms |

All 31 capture-phase unrelated-write failures overlapped recorded identity work, including the synthetic roster mutation. The baseline left 29 scheduled captures unresolved. The two scoped variants had no unresolved scheduled captures in these cells. Staging increased successful end-to-end capture p95 to 152.49–178.79 ms across cells, versus 49.16–54.34 ms for the scoped full-write variant. [Cell criteria and rates](evidence/c93a/matrix.json) · [Raw sequential runs](evidence/c93a/runs/)

## E. Authority and lifecycle validation

The authority fixture exercises loss in three tenants, ended requester/adjudicator/issuer periods, issuer deactivation followed by reinstatement, expiry, overdue review, same-person adjudication, four attribution substitutions and immutable appointments. It also verifies that a valid decision and its historical attribution survive later account loss. The first run had 12 passing negative tests and a failing positive control per runtime. The mismatch was SQLite's real-versus-integer JSON encoding of the injected clock. The initial source and TAP are retained. After normalizing the timestamp to an integer, all 13 tests passed per runtime with the valid decision checked.

The lifecycle fixture derives the predecessor from stored history and derives holds, dependencies and the target anchor from stored relations. It exercises six admitted writes and ten refused event writes across establishment, dispute, reaffirmation and correction. It separately tests supersession with a current dependency, with an unreleased hold and after release. The CP091A/CP092A tuple evidence remains intact. This relational fixture does not model all intake, withdrawal, privacy and case-stage transitions. The synthetic trusted actor checks do not authenticate application users.

## F. Overlapping cases

A three-case connected component is derived through shared identities, while a fourth case is independent in the OS-process fixture. The release events are append-only. A rollback probe leaves all original holds intact. Across three process races per runtime, exactly one overlapping batch commits and the losing batch leaves no decisions or releases. The coordinator is refused for both operations. The surviving chain digest and case assignments are checked, and independent holds remain. Deadlines are inert in the fixture. Escalation, complete lifecycle integration and other race pair designs are unmeasured.

## G. Candidate dispositions

A four-member pinned roster contains two display-hidden members. All 15 incomplete subsets are refused, the full subset finalises, and a disposition against a different roster version is refused by the composite foreign key. Display filtering does not change the required roster. This establishes accounting only. It does not authenticate a claim that a human actually encountered and assessed a candidate.

## H. B2 reconstruction

Four ordered revisions were replayed for both 200 and 10,000 workers on both runtimes. Reconstructed worker/hash rows equalled the B1 query output for every version. TAP records eight timings per runtime and per-object SQLite payload/allocation with query plans. Reconstruction elapsed about 0.16–2.46 ms for 200 workers and 8.06–20.90 ms for 10,000 in the gap-checking rerun. Removing a version caused the reconstruction wrapper to refuse the request on a continuity check. The history fixture models edits to existing workers. Insert/delete reconstruction, long-lived histories, erasure policy and recovery remain unvalidated.

## I. Synthetic privacy and recovery

Twenty SIGKILL trials per runtime, ten at each boundary, interrupted a writer after committing an intent but before the local commit, or after the local commit but before a seal. Each run restored a copied pre-suppression SQLite backup, denied reliance with missing or incomplete frontier evidence, replayed the separately recorded suppression, and refused positive reliance after replay. These are synthetic predicates over local files. Independent custody, cryptographic seal authentication, authoritative completeness and real privacy dispositions remain PRG08 and P1 dependencies.

## J. Equivalent retention

Both A and B1 were measured at ratios 0.1, 1 and 10 and at days 30, 90 and 365 under both retention predicates. A retains a copy per retained assessment. B1 shares retained versions. Each checkpoint is materialized in a fresh database, so allocation measures retained content without historical freelist pages. The probes record referenced and unreferenced logical bytes and SQLite object allocation. Both runtimes produced identical allocation and payload evidence across the 36 cases. At day 365:

| Ratio | Policy | A allocated | B1 allocated | Unreferenced captures in each model |
| ---: | --- | ---: | ---: | ---: |
| 0.1 | All displayed | 149,647,360 B | 149,647,360 B | 2,189 |
| 0.1 | Completed and open | 15,065,088 B | 15,065,088 B | 0 |
| 1 | Either | 14,962,688 B | 14,962,688 B | 0 |
| 10 | Either | 14,766,080 B | 1,507,328 B | 0 |

These are measured synthetic allocations, with no retention or deletion automation. The workload uses a fixed completed/open/refresh/abandon schedule. It does not claim the same mix for an operating workforce.

## K. Mutation coverage

The new fence probe checks exact synthetic trigger-body fingerprints. An unrelated write and scheduling-only edit leave the roster clock unchanged. A material revision changes it and blocks stale publication. Altering the trigger body leaves a normal workforce update available while publication is fenced. These results extend CP091A's missing-trigger check. They do not establish coverage of real application writer statements.

## L. V-1 through V-11

| Category | Status |
| --- | --- |
| V-1 | Partial. Write-time authority and appointment integrity pass in the fixture. Application trust and full audit association remain open. |
| V-2 | Partial. Stored relational predicates now cover selected edges. Complete CP087A lifecycle remains open. |
| V-3 | Partial. Three-tenant loss, appointment history and expiry pass in the fixture. Full appointment and membership lifecycle remains open. |
| V-4 | Partial. Pinned disposition accounting and B1/B2 equality pass within the fixtures. Human observation and erasure semantics remain unmeasured. |
| V-5 | Partial. Three-case component and overlapping batch semantics pass within the finite test. Complete case coordination remains open. |
| V-6 | Partial. Both synthetic interruption boundaries and suppression restore pass. Custody and complete reconciliation remain deferred. |
| V-7 | Partial. Equivalent-retention measurements pass within their schedule. Broader retention policy remains open. |
| V-8 | Tmpfs measurements reported separately. Durable 10,000-worker gates unmeasured. CP092A durable 200-worker gate remains accepted. |
| V-9 | Partial. Publication visibility and verification pass within measured scope. Confirm actual instrumentation coverage and large-roster liveness on durable media. |
| V-10 | Unmeasured. No human trials and no automated identity matching. |
| V-11 | Partial. Materiality and trigger-alteration fixtures pass. Actual writer coverage remains open. |

## M–N. Prerequisites and storage recommendation

Retain B1 as the preferred experimental candidate and bounded staging for further laboratory comparison. Keep the existing **200-worker experimental boundary** for any acceptance claim that requires the measured durable gate. Applying a higher experimental workforce-size boundary requires an isolated durable rerun at that size. D1, D2, P1, O4 and E19 remain open. No production storage architecture or retention policy is selected.

## O. Changed files and reproduction

Changes from CP092A comprise this report, the additions under `docs/programme/evidence/c93a/` and the updated checksum manifest. The publication commit tree is the complete inventory. Original reports, application files, historical tests and previous probe files were preserved. The evidence includes pre-execution plan, fixtures, launchers, raw measurements, TAP, exit receipts, environment, analysis and content hashes. [Evidence directory](evidence/c93a/) · [Exact commands](evidence/c93a/commands.md)
