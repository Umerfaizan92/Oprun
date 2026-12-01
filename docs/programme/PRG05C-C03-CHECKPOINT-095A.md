# CP095A · Final bounded disposable worker identity validation

## A. Provenance and preservation

This separate branch starts at CP094A `09c928a4be18f20af8489f94adc31b6d0d357470`, following CP093A `fec24d390ca2d97e2ac5f07f40d79a634cca09bc` and engineering baseline `8703ca4d5c7355559cb2ebe08c4e19a1c2877bc3`. The plan and expected negative cases were pushed before execution at `f056daf17723970359c87728b87547eb4193bf81`. All additions are disposable and isolated from application runtime. [Independent CP094A report](CLAUDE-PRG05C-C03-CHECKPOINT-093A-VALIDATION-REVIEW.md) · [Pre-execution plan](evidence/c95a/plan.md)

## B. Experimental plan and environment

Both exact runtimes were used. Node 22.22.0 provided SQLite 3.50.4 and Node 22.23.5 provided SQLite 3.54.1. Linux x64 exposed three logical AMD EPYC cores and a cgroup limit of two CPU equivalents and 8 GiB. Tests used memory and temporary tmpfs files. File-backed publication and overlap used WAL with a 50 ms busy timeout. Application database files were outside the fixture. Every run has a TAP, exit code and runtime receipt. The final selection passed eight tests per runtime. The initial selections and source versions preceding later refinements are retained. No CP095A TAP run failed. [Capacity](evidence/c95a/capacity.txt) · [Final 22.22.0 TAP](evidence/c95a/release-22220.tap) · [Final 22.23.5 TAP](evidence/c95a/release-22235.tap)

## C. Publication integrity

The trusted publisher reads the capture, tenant roster clock, staged membership and exact historical roster under `BEGIN IMMEDIATE`. It checks the supplied expected predecessor sequence, count, digest and exact roster content. Publication is the sole transaction that reveals rows through the publication view. The current view uses the maximum publication sequence for the tenant and requires that capture to match the live revision. A newer live revision with no published capture yields no current capture. The SQL sequence guard also rejects a sequence gap or mismatched revision. Staging and publication evidence have update/delete protections, and published membership cannot be appended.

| CP094A regression | CP095A observed |
| --- | --- |
| P1 Partial staging | No published/current rows. |
| P2 Missing and duplicate | Missing rows fail count, duplicate candidate fails composite key. A cross-tenant lookup cannot publish. |
| P3 Stale and unrelated activity | Stale capture denied and stale current removed. Prior unrelated-write regression evidence preserved. |
| P4 Post-verification substitution | A self-consistent substitute is rejected against the exact roster inside the transaction. Edit and replacement attempts against immutable evidence fail. |
| P5 Concurrent publishers and ordering | Two independent OS publishers with equal observed sequence yield one commit and one stale result. A later capture with a lower ID becomes current by sequence. |
| P6 Interruption | Injected publication failure rolls back the marker. SIGKILL of a child inside its staging transaction rolls back the uncommitted row, and the earlier partial stage yields no current state. |

Transactional digest validation is a trusted publisher operation. SQL sequence and immutability checks are defense in depth. D1 is required to exclude arbitrary raw writes. P1 owns retained orphan policy.

## D. Trusted authority and issuance

The synthetic clock is closed over inside the test harness. Time fields supplied as request data fail the allowlist. The fixture records a separate owner issuance operation with tenant, issuer and appointee incarnations, scope, timestamp, expiry, review and audit metadata. Both authority periods are checked at issuance. A relational trigger refuses attaching the wrong audit to an issuance. At decision time the fixture verifies live requester, appointee and original issuer, checks exact expiry and review boundaries, requires a current published snapshot, rejects self-adjudication, and binds disposition and generation along with the historical actors and periods. A repeat must match the recorded decision metadata and still pass authority checks.

The probe refused non-owner issuance, request timestamp injection, altered scope, missing or mismatched issuance, actor/period/snapshot/result substitutions, conflicting replay, expiry, overdue review and replay after issuer loss and reincarnation. Evidence remained readable after loss. A direct conflicting replacement was rejected while the adjudicator was still authorised and a valid replay succeeded immediately afterwards. The fixture does not authenticate a session or connection, run the application audit chain, model every account/membership transition, or grant authority through a historical appointment.

## E. Finalised candidate immutability

The constrained vocabulary is `supported`, `refused`, and `unresolved`. The first two count as completed. A visible-only selection, unresolved member, empty value and unpinned member all failed the differing constraints. After finalisation, append, update, delete, replace and conflicting upsert were refused against membership and dispositions, and the final marker could not be removed or replaced. A correction references the finalised predecessor and a separately attributed reviewer. The fixture models the pinned roster as review-scoped membership. Production integration would bind it to the publication relation. V-10 remains unmeasured.

## F. Relational lifecycle transition matrix

The trusted transition writer runs in an immediate transaction and derives identity head, case version/status, requester, eligible anchor, held/released state and supersession references from stored relations. Separate immutable logs record case and identity events. No caller-provided Boolean establishes any of those predicates.

| Edge | Stored predecessor and effect | Observed or remaining |
| --- | --- | --- |
| Receive | U or C, new case → intake. Relationship unchanged. | Pass for both. Duplicate/disputed intake is represented by join. |
| Join | D with open dispute → append case item and retain D. | Pass. Representative intake is unmodelled. |
| Admit assessment | U + intake → open. Relationship unchanged. | Pass. Evidence admissibility remains required during implementation. |
| Inadmissible | Intake → inadmissible, relationship unchanged. | Pass. |
| Establish distinct | U + open and known privacy → create identity and C, resolve case atomically. | Pass. Full birth-provenance and candidate integration remain partial. |
| Establish continuity | U + open and known privacy, with current confirmed unheld anchor → C and resolved. | Pass. Archived-anchor lawful use is deferred. |
| Dispute | C + intake, exact target → D, open dispute and a hold. | Pass. Holds for additional implicated identities require integration. |
| Reaffirm | D + open dispute and corresponding hold → C on same identity, release that case hold. | Pass. Prior adjudicator and different target denied. |
| Correct | D + open dispute and corresponding hold → C on different eligible anchor, resolve and release that case hold. | Pass for existing destination. Newly birthed correction target and review of a shared cohort remain partial. |
| Withdraw intake or assessment | Requester and usable case → withdrawn, no identity authority. | Pass for U intake and open assessment. |
| Withdraw admitted dispute request | Requester and D + open dispute → append withdrawal, hold and status remain. | Pass. |
| Supersede | Reviewed resolved case, target with no current references or holds → retirement. | Pass after correction. Held/referenced target denied. |
| Restrictive privacy disposition | Scoped test privacy actor → unknown/suppressed marker and non-reliant identity head. | Unknown on C exercised. Full U/D, tenant-wide uncertainty and approved erasure workflows remain deferred. |

Other observed refusals were premature determination, stale case predecessor, missing anchor, same-target correction, and mutation of case or identity history. CP087A application-level completeness remains partial because the fixtures do not unify every scope, evidence and privacy precondition.

## G. Overlapping-case enforcement

A recursive stored hold graph yields the exact component. Both the revision and full sorted membership are rechecked inside the batch transaction. Missing membership, changed revision, and a newly attached fourth case even after refreshing only the revision were refused. Two independent adjudicator processes then attempted the same complete component. One committed the whole batch and one received a stale-component refusal per runtime. The fifth case's independent hold survived. Coordinator authorisation alone was refused before any decision or release. Existing overdue timestamps caused no implicit decisions or holds to be released. General multi-component escalation, scheduling and application permission integration remain partial.

## H. Mutation coverage

The synthetic check fingerprints the full ordered trigger set on two covered tables and refuses missing, altered and unexpected definitions. Non-material scheduling writes leave the clock alone. Material worker and account changes advance it. Ordinary updates still succeed under each instrumentation failure. This fixture does not inspect production schema or execute its writers. [Implementation writer checklist](evidence/c95a/inventory.md)

## I. Bounded performance regression

**Unmeasured.** Preflight showed zero available bytes on the durable overlay, while tmpfs retained free capacity. The corrected mechanism's 200-worker, 10 writes/s WAL NORMAL run was therefore unavailable on both runtimes. No tmpfs performance substitution was made. The CP092A 200-worker durable experimental boundary remains applicable. CP094A's 10,000-worker durable gate remains failed. No durability mode is selected.

## J. Consolidated WI and V registers

WI-14 through WI-16 have no canonical definitions in the retrieved reports or the assignment. They are listed as unmapped numerals to avoid creating new finding meanings.

| WI | Status | Remaining implementation or review work |
| --- | --- | --- |
| WI-01 | Passed within fixture scope | Trusted session adapter, live source integration and writer fencing (D1). |
| WI-02 | Passed within fixture scope | Integrate appointment lifecycle and real authority events. |
| WI-03 | Passed within fixture scope | Bind to authenticated application audit chain and actual tenant data. |
| WI-04 | Partial | Complete joined state/evidence enforcement and all lifecycle cases. |
| WI-05 | Failed at 10,000 durable per CP094A | O4 optimisation deferred. 200-worker corrected durable regression unmeasured here. |
| WI-06 | Partial | Synthetic scoped clock and drift checks pass. Full real-writer coverage is required. |
| WI-07 | Passed within fixture scope | Preserve atomic count and digest check and raw table isolation (D1). |
| WI-08 | Passed within fixture scope | Integrate persisted current rule and restore behavior. |
| WI-09 | Passed within fixture scope | Bind server clock and authentication to authorised private operations. |
| WI-10 | Passed within fixture scope | Issue via authorised actor action and production audit association. |
| WI-11 | Passed within fixture scope | Integrate published roster, attributed correction and retention. |
| WI-12 | Partial | Remaining CP087A cases and privacy transitions require integration. |
| WI-13 | Partial | Exact component and atomic races passed. Complete overlap coordination remains required. |
| WI-14 | Unmapped | Independent numbering confirmation required. Existing B2 and privacy evidence remains preserved. |
| WI-15 | Unmapped | Independent numbering confirmation required. Recovery custody and authenticated reconciliation remain deferred. |
| WI-16 | Unmapped | Independent numbering confirmation required. No additional historical benchmark was run. |
| WI-17 | Partial | Implement and test exact instrumentation across every permitted source writer. |

| V | Status | Remaining |
| --- | --- | --- |
| V-1 | Partial | Trusted writer/session and audit integration. |
| V-2 | Partial | Full lifecycle/case and evidence integration. |
| V-3 | Partial | Complete live account, role, membership and authority-event coverage. |
| V-4 | Partial | Publication and accounting fixture pass. Real privacy and retention remain open. |
| V-5 | Partial | Component fixture passes. Full escalation and lifecycle integration remain open. |
| V-6 | Deferred production dependency | PRG08 custody, authenticated seals and recovery reconciliation. Prior predicate evidence preserved. |
| V-7 | Partial | Prior equivalent-retention evidence retained. Production retention and long-lived costs deferred. |
| V-8 | Failed at 10,000 durable | CP092A boundary remains 200. Corrected mechanism's durable regression unmeasured. |
| V-9 | Partial | Atomic fixture succeeds. Real writer and storage/recovery integration remain open. |
| V-10 | Unmeasured | Human review quality requires separate approval. |
| V-11 | Partial | Complete application writer coverage remains untested. |

## K–L. Readiness and dependencies

Before central consideration of a private, disabled-by-default service, require a unified trusted write boundary and authenticated actor context, complete real-writer coverage and integrity fencing, integrated publication/pinning/finalisation, complete lifecycle and overlap integration, and a corrected durable 200-worker regression. Preserve fail-closed behavior when authority or privacy is uncertain. A private service evaluation grants no public route, verification authority, eligibility effect or operational assignment.

Staged B1 remains the preferred experimental candidate. Defer further 10,000-worker optimization to O4, durability mode and recovery custody to PRG08, and retention, actual privacy dispositions and orphan handling to P1. B2 development remains suspended with prior evidence retained. D1, D2, P1, O4 and E19 stay open.

## M. Commands and changed files

For each selection, `bash run.sh LABEL FILE...` runs the exact paths `/tmp/oprun-node22220/node_modules/node/bin/node` and `/tmp/oprun-node22/node_modules/node/bin/node`, with `--disable-warning=ExperimentalWarning --test`. Selections were `publication publication.test.mjs`, `service authority.test.mjs accounting.test.mjs`, `lifecycle lifecycle.test.mjs`, `safeguards overlap.test.mjs instrumentation.test.mjs`, and `final` then `release` with all six test files in that order by domain (publication, authority, accounting, lifecycle, overlap, instrumentation). Retained initial sources correspond to the first runs and superseded fixture parts. Probe hashes use `sha256sum -c probes.sha256`.

The only changes from CP094A are this report, the additions under `docs/programme/evidence/c95a/`, and the checksum manifest. The remote commit diff is the exact file inventory. [Evidence directory](evidence/c95a/)
