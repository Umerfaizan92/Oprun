# CP097 · Bounded private worker identity engineering

## A. Provenance and preservation

The engineering branch starts at independent CP096A `554bdace46a17fe9456430d84730280c58b769a6`, with CP095A `cf23bd403cd44e69ca9d199986b9c6878a251291` and engineering baseline `8703ca4d5c7355559cb2ebe08c4e19a1c2877bc3` in its ancestry. The plan was published before engineering at `1466fd661609550876b153181eb305a0c1c0c106`. The tested runtime tree is `bc4a675ef2bc1df416c8f45c0363b25fa1709588`. The publication adds reporting and verification evidence to that tree. [Plan](PRG05C-C03-CHECKPOINT-097-PLAN.md) · [CP096A](CLAUDE-PRG05C-C03-CHECKPOINT-095A-VALIDATION-REVIEW.md)

## B. Changed files

The three added runtime files are `src/worker-identity-schema.sql`, `src/worker-identity-schema.js` and `src/worker-identity.js`. The focused regression is `qa/programme/worker-identity.test.mjs`. Documentation changes comprise this report, the plan, the writer inventory and verification receipts in `evidence/c97/`, programme memory and the checksum manifest. The Git diff from CP096A is the exact file inventory. Existing runtime paths, historical C02/C03 schemas, route registrations, deployment configuration and acceptance evidence retain their original bytes.

## C. Trusted-writer enforcement matrix

| Guarantee | Trusted service | SQLite defense in depth |
| --- | --- | --- |
| Actor, tenant and time | Server-context adapter with the existing session field shape. Re-read session, account, membership and organisation under the write lock. Use server clock. | Tenant-qualified relationships, immutable historical periods and event role checks. |
| Installation and mutation coverage | Explicit isolated fixture enrollment. Verify readiness plus exact DDL and complete trigger fingerprint during each identity operation. | Foreign keys, recursive trigger requirements, SQLite transaction and monotonic clock guards. |
| Publication | Validate exact live roster, closed revision, complete staged membership, digest and predecessor under one immediate transaction. | Closed roster append refusal, staged membership foreign key, immutable historical rows, contiguous sequence and revision guards, connection-local writer check. |
| Review and decision | Verify live issuer, reviewer and requester, current snapshot, supported case outcome, reviewed candidate dispositions and reauthorised replay. | Typed composite links for the roster, subject, periods, appointment and decision. Per-subject progression and finalised record protection. |
| Lifecycle and overlaps | Check stored case status, current head, exact live component, role, supported case review and privacy. | Contiguous predecessor links, selected action guards, role checks, scoped retirement, and hold/release associations. |
| Audit | Existing `appendAuditLog` in the same transaction. Session supplies the actor and role. | Typed references to audit ID, with the action, tenant and reviewer/issuer association checked for appointment and decision writes. |

D1 stays open. Connection-local capabilities and SQLite triggers assume the application controls the connection. Unrestricted database administration can replace database objects or register a different function. The readiness adapter has test-only provenance and cannot establish production authority by itself.

## D. Schema and private installer

Version 1 is additive and separately named. The application startup does not invoke the installer. It accepts an empty isolated memory database or a new disposable scratch file the module itself creates. An arbitrary existing file or attached database is refused. The installer compares exact identity DDL, the schema marker and trigger inventory, checks foreign keys and integrity and uses a single immediate transaction. Mid-install interruption rolls back the DDL. The C03 v1→v2→v3 fixture coexists without altering its schema, and both existing startup validators remain callable. The C02 service's separately pinned regression is reported below. There is no identity schema predecessor or production upgrade work.

## E. Staged B1 publication

The full roster is counted before enumeration, sorted by worker ID and closed with its count and digest. Staging is bound to an exact tenant/revision and to members of that immutable roster. All staged candidates must match the closed digest and current application roster inside the publication lock. Current is the highest publication sequence only when its revision equals the live clock. An unserved latest revision cannot fall back to a prior publication.

PB1–PB3 protections cover closure, clock monotonicity and publisher-only insertion. P1–P6 coverage on the engineered service includes unpublished staging, duplicate/foreign candidates, raw marker refusal, stale sequence and revision, exact current ordering, and a material write by an independent OS process between staging and publication. Atomic installer interruption and batch rollback are tested. CP095A/CP096A preserve the independent publisher race and process-kill staging experiments. This engineering suite does not rerun those two tests against the actual publisher. That remains a material verification gap. No orphan cleanup is installed.

## F. Authority and typed decisions

The private API consumes a server-side adapter for `req.saas`-shaped actor context, verifies its exact session-to-tenant membership and current time under SQLite serialization, and derives tenant and actor outside request identifiers. Authenticated production integration remains a separate gate. Owner appointment issuance records issuer and appointee incarnations, scope, issue time, expiry, review deadline and audit. Account status transitions end all affected tenant incarnations. Membership deletion/replacement and material changes end the previous period. Re-admission cannot restore an old grant.

Decision rows bind the subject worker, the full review tuple, publication, requester, reviewer, issuer, their incarnations, disposition and audit reference. Generation increments per subject. Reuse of a decision requires live authority and matching disposition. The fixture exercises lost issuer replay, multiple tenant incumbent loss, backdating-field refusal and raw replacement under the authorized test writer while the session is still live. It exercises existing audit chain verification.

## G. Candidate accounting

The immutable candidate universe is the exact published roster pinned by the review. Review dispositions reference both that revision's candidate and the review's publication tuple. Finalisation requires every distinct candidate with a completed allowed disposition. Unresolved values block it. Display fields do not participate. Finalisation prevents updates, deletes and replacements. Successor reviews require a finalised predecessor, a different eligible reviewer and the same or newer eligible publication. Established publication and review operations recheck the current live roster boundary. Human review quality remains V-10.

## H. Lifecycle and overlapping cases

Stored case and relationship histories use independent revisions and exact predecessors. The service has linked-worker intake, admission, inadmissibility, joining a dispute, distinct/continuity, dispute, reaffirmation, correction to an existing or newly established identity, withdrawal, and case-scoped retirement after correction. Representative claims fail closed in the absence of an approved representation authority model. A withdrawn admitted challenge retains its outstanding hold. Unknown and suppressed privacy produce immutable restrictions and suspend positive action. No actual erasure is implemented.

The stored overlap graph and expected member revisions are recomputed inside one write transaction. Each batch member must emit its own case and relationship outcome before release. Fixture tests refuse a missing member, roll back the entire batch if one member is stale, then resolve the exact component. A repeat cannot re-release its holds. Coordinator-only authority cannot satisfy an adjudicator appointment. Progress dates do not cause mutations. Remaining engineered tests include a second independently authorised service writer racing a batch, changed component membership at submission, and full coverage of all individual transition and privacy variants. Historical oracle tests by themselves do not close those gaps.

## I. Writer coverage

The baseline AST pass parsed 166 source modules and found 53 static DML hits and 193 nonconstant prepare/exec arguments requiring classification or exclusion. The implementation tracks committed changes on the selected authoritative tables regardless of statement formatting. It fingerprints all main triggers and TEMP objects. Tenant revision advances on material changes and preserves unrelated tenant writes. The exact team-removal worker SQL was exercised from a separate connection. Representative source coverage is not full real-route coverage. Unresolved call paths, alternate writers and authorisation outside the explicit test composition remain blocked. [Corrected writer inventory](evidence/c97/writers.md)

## J. Disabled boundary and roster size

No public route, production switch, outbound effect, automated matching or operational eligibility consumer was added. Only explicit isolated fixture installation can give the private service a writer. A missing session, uncertain test readiness or changed instrumentation refuses identity operations. The test counts 200, rejects 201 and still allows further ordinary workforce inserts. Review uses a conservative complete worker-ID cohort until P1 can approve a narrower lawful selection. A recorded privacy restriction suspends positive review rather than silently dropping workers.

## K. Regression and durable performance

The required actual-engineered-service 200-worker durable run is **unmeasured**. The scratch host's overlay reported zero available bytes and tmpfs does not qualify. No 10,000-worker programme or production durability selection was performed. The prior corrected CP096A durable result applies to the disposable mechanism only. CP094A's 10,000-worker gate remains failed.

| Run on frozen runtime unless noted | Node 22.22.0 | Node 22.23.5 |
| --- | --- | --- |
| New private identity fixture | 9/9, exit 0 | 9/9, exit 0 |
| Selected C02/C03 programme and identity tests with fixture pins and Litestream | 43/48, exit 1 | 43/48, exit 1 |
| Historical CP079 foundation on its executable pin | 3/3, exit 0 | 3/3, exit 0 |
| Historical F6 on CP078 and F7 on CP082 | Both pass | Both pass |
| Established plain verification | 72/73, exit 1 | 72/73, exit 1 |
| Established manifest verification | 73/74, exit 1 | 73/74, exit 1 |

The initial programme selection lacked the historical fixture paths and Litestream. The rerun used the original historical checkout paths and Litestream; the remaining five failures on each runtime were the F6 and F7 historical source inventories on the new tree, and three CP079 foundation tests run against the later C03 state. Both source inventories pass on their historical pins and the CP079 foundation passes on its own pin. Existing runtime files and route declarations are preserved. A current independent inventory successor is still needed.

The contract-test stage in both full runs failed with preview preflight assertions because the only usable scratch root was `/dev/shm` and isolated preview requires `/tmp`. The manifest check itself passed. The full gate is therefore incomplete. Reproduce the focused suite with the exact Node paths below and `--test qa/programme/worker-identity.test.mjs`. The programme selection additionally used `--test-concurrency=1` and the C02 v4/v6/operational-invoice v7 successors, C02 v7 independent, C03 F6, C03 Slice A, C03 Slice B foundation and C03 v3 independent. Full runs used `node scripts/verify-all.mjs` with and without `--manifest`, `TMPDIR=/dev/shm` and `SUPERPRO_SKIP_DOTENV=1`. Exact runtimes: `/tmp/oprun-node22220/node_modules/node/bin/node` and `/tmp/oprun-node22/node_modules/node/bin/node`. [22.22.0 receipts](evidence/c97/node-22220/) · [22.23.5 receipts](evidence/c97/node-22235/)

The receipts preserve command output with trailing whitespace normalized. The original installer fixture tried to drop a column still referenced by an index, then a broadened worker schema check required an optional field absent in core bootstrap. The coexistence fixture also initially omitted C02 and C01 bootstrap prerequisites. Retained failures and corrected runs are in the receipts. No historical assertion was rewritten.

## L. WI and V dispositions

| WI | CP097 disposition |
| --- | --- |
| WI-01 | Passed within isolated engineered service scope. Live session/authority at use. Production caller deployment is open. |
| WI-02 | Passed within scoped appointment fixture. Full authority event and policy integration remains partial. |
| WI-03 | Passed for typed decision associations and audit chain fixture. Exact runtime audit policy review remains required. |
| WI-04 | Partial. Stored lifecycle and structural guards exist. Exhaustive relational acceptance remains open. |
| WI-05 | Failed historically at 10,000 durable. Corrected engineered 200-worker run unmeasured on this host. |
| WI-06 | Partial. Scoped clock and independent material stale race pass. Complete production writer verification remains open. |
| WI-07 | Passed for supported publisher in tested cases. Production raw boundary D1 open. |
| WI-08 | Passed for closure, monotonic clock and current rule. Engineered multi-process publisher race remains open. |
| WI-09 | Partial. Explicit authenticated-context issuance tested in fixture. Production adapter and privilege approval open. |
| WI-10 | Passed for service clock and request backdating refusal. D1 open. |
| WI-11 | Partial. Typed roster linkage and finalisation protections tested. Full successor and review coverage open. |
| WI-12 | Partial. Stored edges, scoped retirement and restrictive privacy implemented. Representative authority and complete exercise open. |
| WI-13 | Partial. Exact component/outcome rollback tested. Independent adjudicator race and integration coverage open. |
| WI-14 | Deferred, B2 reconstruction integrity. |
| WI-15 | Deferred, abandoned staging retention and cleanup under P1. |
| WI-16 | Deferred production dependency, interrupted-write recovery and reconciliation under PRG08. |
| WI-17 | Partial. Parser inventory and trigger checks implemented, full writer call paths and real operations unverified. |

| V | CP097 disposition |
| --- | --- |
| V-1 | Partial, engineered typed and audit constraints tested, D1 open. |
| V-2 | Partial, full lifecycle acceptance still required. |
| V-3 | Partial, real membership/account lifecycle integration remains required. |
| V-4 | Partial, staged publication and complete accounting passed in bounded tests. |
| V-5 | Partial, exact component rollback covered, broader concurrency open. |
| V-6 | Deferred production dependency, PRG08. |
| V-7 | Partial, prior retention evidence preserved. No selection. |
| V-8 | Unmeasured for engineered durable boundary, historical 10,000-worker durable failure retained. |
| V-9 | Partial, verified staged service and scoped clock, D1/P1/PRG08 dependencies. |
| V-10 | Unmeasured, no human trials. |
| V-11 | Partial, full real-writer coverage remains required. |

## M–N. Blockers and release dependencies

This checkpoint establishes an isolated engineering slice with unresolved acceptance work. Before progressing, complete real writer coverage and trusted activation design, representative scope and lawful candidate policy, independent engineered-service contention and interruption, and the durable regression on suitable scratch. Earlier fixture evidence and this report are not a deployment approval.

D1, D2, P1, PRG08, O4, E19 and V-10 remain open. B2 and 10,000-worker optimization remain deferred. The programme register retains V3-1, V3-2, H-1 and L-1.
