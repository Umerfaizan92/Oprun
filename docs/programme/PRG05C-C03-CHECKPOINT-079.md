# PRG-05C C03 Slice B bounded reviewer-grant foundation (Checkpoint 079)

## Provenance and preservation

| Item | Exact revision |
| --- | --- |
| Accepted Slice A executable | `42f2a75decbac7312ae50a4ed7e7cda85bc1d9eb` |
| CP077 initial remote head | `8fa22fcb9b9531d85d4e290eee87066e31a50d38` |
| CP078 independent evidence and implementation parent | `08eff83ca7e29cb9abde2622aac7f008167e41c0` |
| CP079 tested executable | `526df6fa4efe176fc251e219a7362e48fa4916b7` |

The branch was fast-forwarded from CP077 to its CP078 descendant before any Slice B edit. Both ancestor relationships were checked. The complete 49-path review inventory is reproducible with `git diff --name-status 8fa22fc 08eff83`. The CP078 report, tests, draft, TAP logs and reconciliation evidence remain in their original commit. CP079 modifies none of those paths. The CP078 design draft remains a disposable test input.

Central approval of F6 is recorded for precisely the historical assertions and successor in CP078 §J. F1–F5 retain their approved scopes. The F6 successor has a deliberately exact Slice A source-file assertion and is run unchanged against CP078. The application still declares the same two owner-only C03 routes and no new routes. The Slice B changed-source inventory is separate from F6. The accepted C01 and C02 sources, C02 version 7 and the C02 startup fence remain unchanged. PRG06 archive preservation is closed separately.

## Implemented scope and authority

The private service in `src/c03-review.js` receives the server-resolved tenant and actor and an existing live-session authorizer. It checks current active user and membership before executing a command or returning a receipt. The private service is exercised in synthetic fixtures. A production route or caller that exposes the service has been deferred. The existing Slice A owner routes continue to support a recognised version 1 or 2 database under the same authority and privacy contract.

- Only an active owner can grant, shorten or revoke. The target reviewer must have active owner-independent administrator or manager membership when granted. An owner, the grantor, the linked worker user and a reviewer with inactive or revoked authority cannot obtain review scope. Authority cannot be delegated by reviewers. New grants bind an existing tenant-qualified worker subject, one candidate category, exact country and optional subdivision, and the fixed `manual_official` method.
- Timestamps use canonical UTC milliseconds. The effective interval is half-open and spans at most 366 days. The overlap check uses actual interval intersection, including future grants. Shortening can change only expiry, with an adjacent revision. Revocation is terminal. Identity, revisions, recusal and receipts are immutable under authorised writer pragmas.
- Exact-target inspection requires the current grant and submitted evidence revisions, declared matching jurisdiction, the unchanged worker binding, an active reviewer role and an explicit no-conflict declaration. The response allowlists scope and revision and excludes names, owner text, issuer, masked reference and source reference. The service checks all evidence authors, the linked worker user, the grantor and historical recusal. A representative or other known conflict is declared using a structured recusal reason. Undisclosed representation cannot be inferred from current records.
- The recusal command binds the evidence and grant revisions, persists the conflict without creating a verification decision, and blocks that reviewer from further inspection of the evidence. It uses an action-tagged fingerprint and its own durable key namespace. Grant actions have a separate namespace. Receipt lookup follows current authority and target checks and returns the immutable result. All writes and hash-chained audit associations are in an immediate transaction. Audit metadata contains revision counters and generic actions, without private evidence or recusal details.

## Official source boundary and deferred work

CP078 identifies candidate categories and a possible method. It supplies no centrally approved matrix binding a specific jurisdiction and official source to the exact worker subject, evidence category and scope. Inspection returns `source_applicability_required`. There is no decision writer, decision table, arbitrary source URL field or verification outcome, including any outcome that would purport to determine applicability. A future source specification must name the issuing authority, official register and stable source identifier, use a versioned mapping for the exact jurisdiction, category and evidence scope, and define what constitutes a match and what the register cannot attest. Owner challenge, suspension of reliance and independent re-review remain a bounded design dependency. A challenge would require a different eligible reviewer, while changing a grant would preserve past decisions. No regulated eligibility, provider checks, AI ingestion, attachments, search, ordinary exports, or new notifications are enabled.

## Schema and migration

The exact amendment is `src/c03-schema-v2.sql`, applied alongside the unchanged version 1 definitions with only the schema marker's version constraint replaced. The amendment keeps the draft's grant and adjacent revisions, corrects overlap to compare real intervals at initial revision insertion, validates real canonical UTC timestamps, and uses rounded SQLite millisecond differences for the database bound alongside exact application millisecond arithmetic. It omits the draft's evidence-review decision objects. It adds grant command receipts and immutable recusal with exact composite revision references and restricted audit association.

The private `installC03ReviewSchema` supports fresh installation and exact predecessor upgrade. It checks the recognised Slice A objects and required parent schema, uses a single immediate transaction, preserves the installation timestamp and does no record backfill. It verifies literal table, trigger and index definitions, the marker, foreign keys and integrity. Startup never invokes the installer. A recognised empty schema can pass validation. Populated Slice A or Slice B objects still cause startup refusal. Older C03 code rejects the added objects as drift. Database constraints and audit linkage do not authenticate an unrestricted external writer. D1 and P1 remain open, including actor retention through membership removal and safe legal holds. D2 purchase-tax and valuation, O4 scalability and E19 legacy stock idempotency remain release dependencies outside this work. E5, E17, E18 and the initial-registration timezone follow-up are preserved.

## Changed-file inventory

| Change | Path |
| --- | --- |
| Modify | `src/c03-schema.js` |
| Add | `src/c03-schema-v2.sql` |
| Modify | `src/c03-evidence.js` |
| Add | `src/c03-review.js` |
| Add | `qa/programme/c03-slice-b-foundation.test.mjs` |
| Add | `docs/programme/PRG05C-C03-CHECKPOINT-079.md` |
| Modify | `.claude/project-memory/CHECKPOINTS.md` |
| Modify | `.claude/project-memory/PROGRESS.md` |
| Modify | `SHA256SUMS.txt` |

## Independent review

Review the exact tested commit and compare the publication to it for documentation-only changes. Run the CP079 suite and examine scoped reads, conflict and expiry, audit-chain verification, command replay, immediate contention, explicit v1 migration and rollback, and populated refusal after synthetic backup. Run historical and independent exact-inventory assertions on their original pins. Check any attempted official-source promotion fails closed and check that the C02 runtime remains identical. The publication commit is the GitHub commit containing this report. Its exact remote SHA is recorded in the publication handover after readback. No production activation or later slice is authorised.

## Verification and failures retained

Verification used exact Node 22.22.0 and 22.23.5 executables with isolated synthetic state, pinned Litestream v0.3.13 and no parent `NODE_ENV` or `OPRUN_TEST_STRIPE_COMPAT`. Separate scratch and build worktrees were necessary because the workspace overlay was full. The first shell background launchers stopped without final exit receipts. Their partial output was excluded from counted results and the suites were relaunched in managed sessions. No existing checkouts or evidence were removed.

The following commands and selections identify the focused runs. Counts refer to test identities within each row and are not summed across rows that overlap.

| Command or exact selection | Tested tree | Node 22.22.0 | Node 22.23.5 |
| --- | --- | --- | --- |
| `node --test qa/programme/c03-slice-b-foundation.test.mjs` | CP079 executable | 3/3, exit 0 | 3/3, exit 0 |
| `node --test qa/programme/c03-slice-a-independent.test.mjs` | CP078 pin | 10/10, exit 0 | 10/10, exit 0 |
| `node --test qa/programme/c03-route-f6-successor.test.mjs` | CP078 pin | 1/1, exit 0 | 1/1, exit 0 |
| `node --test qa/programme/c03-slice-b-grant-design-review.test.mjs` | CP079 executable with exact CP078 draft | 2/2, exit 0 | 2/2, exit 0 |
| `node --test qa/programme/c02-route-preservation.test.mjs` | CP075 pin | 1/1, exit 0 | 1/1, exit 0 |
| Local Litestream restore, physical row and audit-chain comparison plus old and current startup checks | CP079 synthetic v2 database | Exit 0 | Exit 0 |

The new permanent suite covers three distinct identities per runtime: private grant authority, scope, recusal and replay; installation, v1 migration interruption and rollback, drift and SQLite backup replay; and two independent writer processes contending for the same scope. Initial synthetic test setup lacked the C01 parent initializer and then its bootstrap prerequisites. After those corrections, the grant write test exposed a placeholder count and a diagnostic fixture import error. The fixture and write were corrected before the tested commit. No pre-fix run contributes a pass.

Litestream reported three early attempts with no matching backup while replication started. The next attempt restored the file replica. All C03 and audit rows matched, the audit chain verified, the v1 executable refused v2, and current startup refused the populated file. Durable replay is covered by the permanent SQLite backup test.

The broader test run reproduced a C01 test-server `EADDRINUSE` collision and several generic local fetch errors. The ordinary two-case fetch rerun was 0/2, exit 1. Diagnostic reruns reported socket closure and also periodic connection refusal. The same socket symptom reproduced on the CP078 pin. The candidate and pinned diagnostic selections each returned 1/3, exit 1. A separate diagnostic with loopback connection reuse disabled passed the three selected C01 cases and the I9 case, 4/4, exit 0. That diagnostic changed the harness environment only. It does not replace the ordinary matrix and does not establish a root cause. The independent CP078 files and all historical assertions remain unchanged. The earlier intermittent Urdu desktop finding remains open.

The exact executable passed 27/27 focused tests, exit 0 on each runtime, with `node --test --test-concurrency=1` over `c03-slice-a.test.mjs`, `c02-v7-independent.test.mjs`, `c02-v6-migration-v7-successor.test.mjs`, `c02-v4-acceptance-v7-successor.test.mjs`, and `c02-operational-invoice-v7-successor.test.mjs` under `qa/programme/`. This includes four Slice A and 23 preserved C02 executions per runtime. The F5 successor executions also overlap the wider programme matrix.

The Node 22.22.0 onboarding browser run passed 24 checks, exit 0. On both runtimes, the unchanged `prg05c-c01-browser-n5.mjs` and `prg05c-c01-pack-identity-browser.mjs` each passed six checks, exit 0. On Node 22.22.0, `verify:modules` passed all 66 modules, `check:site`, `smoke:test`, `security:secrets`, `memory:validate`, and `verify:manifest` exited 0. The executable build-worktree manifest verified 1,198 files. `npm audit --omit=dev` reported zero vulnerabilities, exit 0. The preservation audit against `234f56d9818da0590d5dabf1a4fa7b7a8139a7dd` passed. The CP078-to-CP079 runtime change inventory contains no C01 or C02 files, and no app router declarations changed.

The ordinary legacy `restore-drill.test.mjs` reported a missing `reliability_restore_tests` table. Direct re-execution of the underlying CLI on that synthetic fixture established why. The legacy test replaces the child environment without forwarding `TMPDIR`, so the child exits with `ENOSPC` when creating `/tmp/sp-restore-XXXXXX`, before it records its result. The unchanged CLI passed on both runtimes when run with the exact same local replica and a RAM-backed `TMPDIR`, exit 0, without a write to the comparison database. The failed ordinary test remains in the matrix. The separate Slice B Litestream probe used the pinned binary and is unaffected.

### Preserved programme matrix

The six command groups are the adaptive, backend, Finance, foundation, queue and restore selections in the immutable CP078 `docs/programme/evidence/c78/final.sh`. They were executed from the CP079 candidate via `node --test --test-concurrency=1 --test-reporter=tap` with the preserved historical fixture trees and the exact existing adaptive name pattern. The adaptive group includes O1 through its parent, as already documented in CP078.

| Group | Node 22.22.0 | Node 22.23.5 |
| --- | --- | --- |
| Adaptive | 82/87, exit 1 | 86/87, exit 1 |
| Backend | 59/59, exit 0 | 59/59, exit 0 |
| Finance | 53/53, exit 0 | 53/53, exit 0 |
| Foundation | 15/15, exit 0 | 15/15, exit 0 |
| Queue | 22/22, exit 0 | 22/22, exit 0 |
| Restore | 3/4, exit 1 | 3/4, exit 1 |
| Total | 234 passes, 6 failures, 240 executions | 238 passes, 2 failures, 240 executions |

There were 234 distinct titles with the same multiplicities across the two runtimes. Six onboarding interview and proposal titles repeat across groups. O1 is the historical F1 plus F6 assertion and is reported separately from the unexplained fetch failures, the test-server collision and the diagnosed restore environment failure. The focused, pinned, browser and diagnostic results above are separate and are not added to these totals.

### Build verification

The full plain build was `npm test` under npm 11.19.1 with parent compatibility flags unset. It finished at 72/73 checks, exit 1, under both Node versions. The contract suite includes preview checks that require real paths under `/tmp` and refused RAM-backed scratch outside it. The legacy restore child also drops the scratch environment. Node 22.23.5 additionally reported a synthetic AI video test still in the `joining` state when its assertion expected completion. The exact test rerun on Node 22.23.5 returned 1/1, exit 0. This does not establish the cause of the initial timing-sensitive failure. The build and regression results do not claim release readiness.

Both full `npm test -- --manifest` runs were launched and reached the contract suite. At publication they had no final exit receipt. The standalone manifest checksum check passed. The full build therefore remains unverified, alongside the recorded plain-build failures. This is an independent-review checkpoint for the bounded foundation, with release acceptance still open.
