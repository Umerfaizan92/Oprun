# PRG-05C C03 Slice B authority and conflict hardening (Checkpoint 081)

## Provenance and disposition

| Role | Exact revision |
| --- | --- |
| CP079 executable | `526df6fa4efe176fc251e219a7362e48fa4916b7` |
| CP079 publication and initial implementation remote head | `eb6418983c0f27c72411b951c1f20ef776706ee1` |
| CP080 independent acceptance and CP081 parent lineage | `5478d385f0d8b2637c3b2ad9c44e86e5edeb0882` |
| CP081 tested executable | `e170d396cf796ae555bf7880cbf9964f6accb501` |

The original CP080 report, assertion and evidence files are unchanged. The independent review branch resolved to the pinned CP080 commit. The implementation checkout fast-forwarded from CP079 to CP080 before work began. The 110-path independent changed-file inventory is reproduced by `git diff --name-status eb64189 5478d38`. The publication is the GitHub commit carrying this report. The handover records its exact SHA after remote readback. CP080 acceptance applies to the bounded foundation. CP081 changes await independent review.

| Finding | Disposition |
| --- | --- |
| SB-1 | V3 binds new grants at insertion. Relevant changes to reviewer role, status, membership incarnation or linked user account append a permanent invalidation in the same transaction. Changing back cannot revive the grant. |
| SB-2 | The same rule binds the granting owner's exact tenant membership and account. A different owner's grant remains valid unless that grant's own reviewer or grantor is affected. |
| SB-3 | Immutable recusals close the same tenant, reviewer and worker subject across evidence IDs, categories, jurisdictions and reassignments. |
| SB-4 | Recusal replay still requires the same live grant and submitted evidence revisions. A valid historical owner receipt returns its original payload and confers no reviewer authority. |
| SB-5 | Inspection adds only `scopeStatus`. Stored historical fields and the official-source refusal remain unchanged. |
| SB-6 | Immutable `revoked_conflict` revisions contribute to the same subject conflict rule. Ordinary revocation does not. |
| SB-7 | The manifest was regenerated before freezing the exact candidate. The checksum gate and full-build results are reported separately below. |

## Authority path coverage and transaction semantics

`src/c03-schema-v3.sql` adds one append-only event table, a current-authority view, a derived conflict view and mutation triggers. The v2 grant revision and recusal triggers are replaced with v3 definitions. One binding and at most one invalidation may exist per tenant-qualified grant. Owner and reviewer current account and membership eligibility are also required. The event is committed atomically with the actual parent mutation, without a scheduled task or application call site. Existing review commands, grant revisions and recusal retain their hash-chained audit associations. The new authority events point to the exact immutable audited grant and are derived facts. They create no invented historical membership information or conflict decision.

- `src/team-accounts.js:51,62,102` changes roles, removes members and inserts memberships after admission. SQLite triggers cover all three DML operations. Identity columns, role, status and inception timestamp changes trigger invalidation. Delete and insert cover readmission and same-value replacement with recursive triggers enabled. Updates to unrelated fields leave bindings alone.
- `src/server.js:2673,2792–2802` creates an owner membership on registration and conditionally removes an account after tenant deletion. `src/preview-seed.js:41–44` creates a synthetic account and membership. A user status or identity change, removal or replacement reaches all grants where that user is a party. Ordinary password, sign-in and MFA metadata updates do not invalidate grants.
- The only production writable constructor found is `src/db.js:createDb`, which enables foreign keys and recursive triggers. Other constructors in `src/reliability/backup.js` are read-only. External or older writers remain subject to D1, and P1 still governs retention, legal hold and authorised erasure.
- The private service requires v3 and reauthorizes before its immediate transactions read or modify grant-protected data. A current inspection can serialize before an authority change or be denied after it commits. V3 grants that lack authority cease blocking fresh non-conflicted grants in overlap checks. Historical owner replay and explicit revocation remain available under current owner authority. Invalidated authority disallows shortening, inspection and recusal replay.

## Conflict and scope rules

Both recusal reasons are broad under the current structured vocabulary. Representative interest follows the worker relationship, and `other_conflict` lacks evidence of a narrower scope. A grant revoked for conflict likewise carries no safe narrower classification. The conflict view projects the three immutable records to tenant, reviewer and worker subject. Changing administrative identifiers or the granting owner cannot hide that relationship. Nothing clears the record automatically. Undisclosed relationships still depend on declaration.

Inspection compares the stored revision and successive approved configurations through the current head, using C01's activity and shared-pack identity history. It matches the exact stored activity and location, then compares pack identity, role, model, payer, scope, location mode and jurisdiction. Unrelated edits, ordering and descriptive labels do not alter scope. Absence at the head gives `removed_scope`. An intervening removal, reuse, substantive change or later restoration is `historical_or_changed`, even if the head again matches. Invalid data, ambiguous C01 identity or an unresolved current or pinned declaration yields `unresolved_applicability`; uninterrupted substantively matching scope gives `current_scope`. Inspection still returns `source_applicability_required` and reveals no other activity or configuration data.

## Migration and isolation

The explicit private v3 installer accepts an exact recognised predecessor or creates v3 from an empty database. It verifies SQLite pragmas, parent schema, foreign keys, integrity and exact DDL. It preserves the install timestamp and does not assign authority to any predecessor grant. A new grant is required even if the current members look eligible. The recognised v1 and v2 schema definitions remain available for historical verification. Startup installs nothing and still refuses populated C03. C02 startup behaviour is unchanged. No runtime caller or production route imports the private review service.

The SQLite backup and pinned Litestream v0.3.13 probe preserved immutable rows and the audit chain and enforced populated startup refusal. The Litestream probe used a local synthetic file replica and checked the restored rows on both Node versions. No production operation is part of the checkpoint. D1, D2, P1, O4 and E19 remain open, along with the intermittent Urdu onboarding finding. Official source applicability, decisions, conflict clearance, a production reviewer route and slices beyond the bounded foundation remain deferred.

## Separate harness commit and source inventory

| Change | Path |
| --- | --- |
| Modify | `scripts/test-server.mjs` |
| Modify | `scripts/restore-drill.test.mjs` |
| Modify | `scripts/ai-video-projects.test.mjs` |
| Modify | `src/c03-review.js` |
| Modify | `src/c03-schema.js` |
| Add | `src/c03-schema-v3.sql` |
| Add | `qa/programme/c03-slice-b-hardening.test.mjs` |
| Modify | `SHA256SUMS.txt` |

The harness changes are isolated in `ca85654`. Both child launchers forward temporary storage. Test-server binds its probe using the same default address family as the actual listener and retries only a child-exit startup failure classified by the explicit `EADDRINUSE` log, at most twice and only for automatically selected ports. Explicit port outcomes and authenticated IPC readiness are preserved. Test helper calls close their loopback connection after each response to avoid stale reuse across event-loop stalls, without retrying requests. AI video waiting recognizes the joining state and keeps a bounded 90-second deadline. No historical assertion or production server route changed.

The only changed `src/` paths from CP080 are `c03-review.js`, `c03-schema.js` and `c03-schema-v3.sql`. CP079 and CP080's v2-specific expectations run on CP080, and the exact F6 inventory runs on the approved CP078 pin. F1–F6 remain unchanged. The explicit SB-9 historical inventory mismatches do not become passes or acquire a broader exception. The CP081 current source and route inventory are checked separately.

## Verification environment and completed checks

Node 22.22.0 and 22.23.5 used npm 11.19.1 and a clean test database. The parent `NODE_ENV` and `OPRUN_TEST_STRIPE_COMPAT` were unset. Immediately before both build runs, `df -h` showed zero available space under real `/tmp` and 4.1 GiB available in RAM-backed scratch. A private mount namespace could be created, but the isolated tmpfs mount itself failed with `permission denied`. Existing files and test evidence were preserved. The exact candidate's standalone manifest verified 1,307 files before and after checkout.

| Selection | Node 22.22.0 | Node 22.23.5 |
| --- | --- | --- |
| CP081 authority and conflict suite, exact candidate | 6/6, exit 0 | 6/6, exit 0 |
| CP079 v2 foundation, CP080 pin | 3/3, exit 0 | 3/3, exit 0 |
| CP080 independent v2 suite, CP080 pin | 10/10, exit 0 | 10/10, exit 0 |
| F6 exact inventory, approved CP078 pin | 1/1, exit 0 | 1/1, exit 0 |
| Historical C02 exact-route test, CP075 pin | 1/1, exit 0 | 1/1, exit 0 |
| Historical O1, CP075 pin | 0/1, exit 1, F1 | 0/1, exit 1, F1 |
| Slice A implementer and CP078 independent assertions on the candidate | 13/14, exit 1 | 13/14, exit 1 |
| Pinned v3 Litestream row comparison, audit and startup fence | Exit 0 | Exit 0 |

The one current-tree Slice A failure remains the exact CP078 JS-reader inventory, which expects two readers and sees the already accepted `c03-review.js` as its sole extra entry. It is the same SB-9 mismatch reported in CP080. Behaviour assertions are unchanged. An independent candidate comparison found the same 861 route declarations with the same multiplicity and no differences. A future separately approved inventory successor can assert that multiset and the exact three-file CP081 source delta. No historical assertions are altered.

The dependency audit reported zero vulnerabilities. Preservation audit, secret scan, project-memory validation, site and smoke checks passed, exit 0. Module verification initially had no installed Chromium path in its environment, exit 1. The configured-path rerun passed all 66 modules, exit 0. The onboarding suite passed 24 checks, exit 0 on Node 22.22.0. The CP080 pin, restore probe, and scoped review fixture use synthetic local data.

To repeat the new suite, make the CP080 pin available as a local checkout with the repository dependencies. Set `OPRUN_CP080_REVIEW_MODULE` to the file URL of that checkout's `src/c03-review.js`, then use `node --test qa/programme/c03-slice-b-hardening.test.mjs` on the frozen candidate.

### Preserved programme matrix

The six CP080 groups were executed on the exact candidate with `node --test --test-concurrency=1 --test-reporter=tap`. The initial foundation group ran without the original PRG-04 fixture, giving 14/15 and exit 1 on each runtime. Its separately logged 15/15 rerun pinned `e8ee522` with `PRG04_ORIGINAL_TREE`. The initial evidence is retained. Each group's respective final run is counted once.

| Group | Node 22.22.0 | Node 22.23.5 |
| --- | --- | --- |
| Adaptive | 86/87, exit 1 | 86/87, exit 1 |
| Backend | 59/59, exit 0 | 59/59, exit 0 |
| Finance | 53/53, exit 0 | 53/53, exit 0 |
| Foundation, with exact fixture | 15/15, exit 0 | 15/15, exit 0 |
| Queue | 22/22, exit 0 | 22/22, exit 0 |
| Restore | 4/4, exit 0 | 4/4, exit 0 |
| Total | 239/240, one historical assertion failure | 239/240, one historical assertion failure |

There were 234 distinct test titles with identical multiplicity on both runtimes. Six onboarding titles overlap between the adaptive and backend groups. O1 remains a counted failure under the existing F1/F6 scope. Focused results above are separate. The restored legacy test now passes with `TMPDIR` forwarded under the same full-overlay conditions that blocked CP079. The previously observed socket and address-collision failures did not recur in this matrix. That result does not establish their original causes or resolve the open Urdu onboarding observation.

Scope comparison describes continuity in the recorded snapshots. The available location fields cannot distinguish two physical premises substituted without any observable change in the recorded attributes or intervening history. The status still grants no regulatory applicability.

The CP079 focused Slice A/C02 selection passed 27/27 on both runtimes, exit 0. The separate C02 regression selection passed 14/14 on both, exit 0. Like CP080, these selections overlap the preserved matrix by 14 and nine identities respectively. The unchanged N5 and O1 browser suites each passed six checks on each runtime, exit 0. Historical pinned, focused, browser and diagnostic executions are kept outside the 240-execution totals.

### Full-build gate

The full plain build was `npm test` on the frozen executable. Both runtimes finished at 72/73 top-level checks, exit 1. Their contract-stage output named three preview assertions blocked by the existing physical `/tmp` safeguard: synthetic preview diagnostics, symlink escape, and safe real preview startup. Using RAM-backed scratch does not satisfy that existing safeguard. The preview source and assertions are unchanged. The two full manifest runs use the same frozen commit and the same measured storage environment.

| Exact candidate build | Node 22.22.0 | Node 22.23.5 |
| --- | --- | --- |
| `npm test` | 72/73, exit 1 | 72/73, exit 1 |
| `npm test -- --manifest` | 73/74, exit 1 | 73/74, exit 1 |
| Manifest assertion inside the full manifest build | Pass | Pass |

Both manifest runs reached the end, captured final receipts and reproduced the same three preview failures. This closes the stale-executable checksum defect. The mandatory all-builds-pass gate remains blocked by the verified temporary-storage constraint. The full stdout/stderr logs, launchers, storage measurements, initial failures and reruns are preserved in [CP081 evidence](evidence/c81/). The publication changes only this report, those evidence files and the publication manifest. The [complete path inventory](evidence/c81/change-inventory.txt) separates these from the tested executable and the integrated independent evidence.

Independent acceptance remains pending. Reviewers can use the exact frozen candidate, the local CP080 pin for migration, and the existing F1–F6 pins. Repeat the four complete build commands with enough writable storage physically under `/tmp`, verifying the frozen commit's manifest before running. Compare any publication diff separately. The startup fences remain in force and no official verification, workforce eligibility or review route is activated.
