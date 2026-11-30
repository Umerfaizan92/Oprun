# Checkpoint 077 · C03 Slice A metadata and evidence identity

## Provenance and bounded scope

The implementation branch is `codex/prg05c-c03-licence-workforce-evidence-20261201`. Its exact starting publication was `5e991a92ed9e8af582b7d84df8c1f3968489c8ba`, verified against the remote. CP076 added one design document, regenerated `SHA256SUMS.txt` and appended `CHECKPOINTS.md` and `PROGRESS.md`. Its parent is accepted CP075 review `0901169648996c41f702e0b472a9c30bf316ea9f`. C02 executable `e525cb8e4f9f59994247ba6eaf5220aae179f274` remains engineering accepted within its bounded scope. C01, C02, v7 and F1–F5 artefacts are preserved. No C01/C02 module, schema, test or acceptance evidence changed. The shared server authentication excerpt was factored into a session check so C03 can reuse it under its separate owner gate, with C02's existing entitlement and workforce-independent feature checks preserved.

Slice A records initial metadata for subscriber organisations and existing tenant worker identities, including individual contractors already represented as workers. A declaration, attestation or submission is an unverified statement. No reviewer permissions, verified evidence, provider, file, registry, worker-facing write, allocation or notification path was installed. The accepted architecture is in [CP076](PRG05C-C03-CHECKPOINT-076.md). C03 remains open for bounded independent review.

## Exact implemented schema and lifecycle

[`src/c03-schema-v1.sql`](../../src/c03-schema-v1.sql) is the complete executed DDL. It creates five C03 tables, two tenant-qualified parent indexes, sequence and audit guards and four pairs of immutability triggers. `c03_subjects` binds the actual organisation ID or an internal `worker:<id>` key backed by the tenant-qualified worker record. This prefix avoids cross-kind aliasing. New identities exclude inactive/archived worker rows. Existing individual contractor records are supported through the same authorised worker path. External contractor businesses remain deferred.

`c03_evidence` pins the subject, category, tenant and current exact C01 revision. Optional activity key and location code must resolve in that revision. Location requires its activity. Conflicting context or an invalid identity is refused. A reported known country and reported location mode preserve the declared jurisdiction and optional subdivision verbatim, without asserting legal coverage. Unselected location, unknown location or unknown operating mode is unresolved. No registered-address or timezone default is used. A newer C01 revision, removal, rollback or reuse of a location code never rewrites earlier evidence. An owner can append a metadata correction to the original immutable scope. The owner must create a new identity to record a reassessed scope under a new current C01 revision.

Compared with CP076, only the Slice A subset is installed. This version removes the external-business kind, verification and future review statuses/methods, successor link and requirement-registry objects. It adds an explicit jurisdiction state, an internal worker subject binding, finite statement source codes, bounded reason codes, owner audit linkage and fingerprint version and result status on receipts. The installed schema contains no attachments, providers, allocation structure or authority-grant table. C02 remains at v7.

Initial statuses are `not_supplied`, `declared` and `submitted`. An initial `not_supplied` row uses `none` and no metadata. The owner can move it to declared or submitted. A declared row can be corrected or submitted. A submitted row can be corrected as submitted. A submission requires a permitted statement source; neither declaration method verifies it. There is no downgrade to not-supplied or undeclared verification. Revision numbers are adjacent and evidence identity stays immutable. Table checks and triggers provide independent guardrails for lifecycle, INSERT OR REPLACE and UPSERT, with the writer pragmas enabled. Future revocation, contradiction, supersession, review applicability and verified outcomes remain Slice B or later.

## Owner API and privacy

`POST /api/saas/c03/evidence` accepts a strict `create` or `revise` command and UUID `Idempotency-Key`. `GET /api/saas/c03/evidence/:id?revision=n` returns the exact selected revision or current head when omitted. Reads and command results use `Cache-Control: no-store`. Access requires the current active owner session, membership, user status, unlocked tenant and authoritative worker or tenant relation. A workstation tenant selector still requires membership. Staff, worker, manager, admin, contractor and operator access do not follow from generic workforce authority. Worker-facing writes are deferred to Slice C. There is no issuer lookup, document retrieval or bulk export API.

Strict schemas accept the eight approved categories, owner declaration or attestation, masked references with `****` plus two to four alphanumeric suffix characters, optional issuer with Unicode letters and bounded punctuation, sorted allowlisted conditions, enumerated statement source and exact ISO local calendar dates. Reject complete-looking numeric references, path/URL delimiters and obvious web/file tokens, detectable credentials, arbitrary notes, provider data and unknown fields. Issued, effective and expiry dates are separate, validate actual calendar days and reject impossible/contradictory ranges. This slice conservatively rejects an effective date before the issue date. No automatic expiry transition or eligibility evaluation is added. Heuristics cannot identify all sensitive strings hidden in a superficially valid issuer name. Collect only the public issuer name and short masked suffix. No rejection returns submitted private values.

The owner export allowlist excludes C03 tables. General audit export, live activity, team activity, governance overview, automation aggregate and reliability aggregate exclude C03 audit rows. General search, AI candidate tools, workforce lists and job allocation do not read the new dataset. Audit contains identity linkage and structured action, status and reason only, never raw evidence metadata. Dedicated subject access/export, subject correction and deletion governance remain open; ordinary export exclusion does not settle legal access.

## Receipt, audit and migration

Fingerprint v1 hashes canonical parsed action and payload, active tenant and actor, subject, evidence ID or null and expected revision (zero for create). The transaction acquires SQLite's writer lock and rechecks authority and target visibility before any receipt lookup. A different request/actor under the same tenant key returns a safe conflict. A matching receipt returns the original status and immutable revision. Current configuration freshness applies to new identities, while a legitimate replay retains the original scope. Receipt, subject/evidence creation, revision and existing hash-chained audit entry are one commit. Failure rolls everything back. The audit trigger checks tenant, actor, entity, action, module, documented role, hash shape and revision association. The authorised service generates the real chain entry. D1 remains required because a direct unrestricted database writer is outside this trust boundary.

`installC03Schema` is a private explicit installer and is never called from startup. It validates the recognised parent key shapes, runs in an immediate transaction, verifies exact C03 definitions, marker, foreign keys and database integrity, and is idempotent without backfill. It accepts empty isolated startup and refuses any populated C03 ledger, unknown version or drift. C02's existing fence remains in place. Synthetic writes in acceptance tests use an explicitly installed isolated database after server startup. Restored databases retain history and receipts but still hit the populated startup fence. Future release needs approved writer cutover before old binaries or maintenance can touch populated records. No DB migration is proposed for production in this checkpoint.

## CP077 amendments

| ID | Disposition |
|---|---|
| CP077-A11 | Initial state, method and structured source gate in the API and exact schema. Ownership and upload semantics confer no verified status. |
| CP077-A12 | Future reviewer-grant contract below. No permissions, tables or routes for grants. |
| CP077-A13 | Exact scoped C01 snapshot, immutable identity and explicit reassessment. Removal, rollback and location-code reuse are tested. |
| CP077-A14 | Structured privacy rules, no-store reads and safe errors. Audit and ordinary visibility exclusions remain scoped and independently reviewable. |
| CP077-A15 | Immutable references, explicit refusal and future resolution requirements below. |
| CP077-A16 | Scoped receipt with original revision, pre-replay authority, conflict/retry semantics and atomic rollback. |

Requirements C03-01 through C03-15 and CP076-A01–A10 keep their existing IDs. Future registry, effective eligibility, supervisory constraints, provider/AI outcomes, regulated operations and subject access require subsequent approved slices. This checkpoint tests metadata boundaries only.

### Slice B reviewer grant proposal for central review

Proposed immutable grant identity has tenant, grant UUID, active reviewer user ID, granting owner user ID, created audit event and a single explicit scope tuple. The scope tuple specifies subject kind and subject ID (an all-subject grant would need separate approval), evidence category, jurisdiction country and subdivision, and one method from manual official, manual insurer or separately approved provider. Each grant revision would contain revision, prior revision, effective-at, expires-at (exclusive), active/revoked disposition, redacted reason, recusal outcome, actor, recorded time and tenant-qualified audit-event ID. Use composite foreign keys for actor's tenant membership at granting time, subject scope and prior grant revision. Do not cascade deletion of grant history. The exact historical actor-retention FK policy needs P1 review. Grant revocation is an adjacent immutable revision and immediately denies future decisions and receipt replay. An expired grant is evaluated without rewriting it. Overlapping applicable grants with conflicting authority require review. A caller cannot grant to themselves, extend their own grant or use owner role as verification authority.

The future authorisation transaction must recheck current grant, current membership, exact evidence tenant/subject/category/jurisdiction and allowed method at decision time. Require conflict declaration and recusal. The evidence subject, its representative, the submitting or attesting actor and an actor whose own declaration is in scope cannot independently verify it. Escalate to a separately authorised reviewer. Record the exact grant revision, method, provenance outcome and reviewer/audit association alongside the future evidence decision. Independently review this grant contract, method/source allowlists, trusted authorisation and new lifecycle DDL before implementing Slice B. This proposal gives no licence to operate or general-purpose override.

### P1 retention and deletion contract

`src/server.js` scheduled account deletion would remove organisations and cascade related data. The new C03 references use SQLite's default no-action semantics. The existing start path refuses C03-bearing accounts before sending verification and completion also stops before session or tenant deletion. `src/saas-platform.js` worker erasure anonymises a worker rather than deleting its row, so a database FK alone would leave identifying C03 evidence in place. The erase transaction returns conflict with retention-review guidance before anonymising the row or deleting legacy documents, unless existing independent legal-hold handling has already retained the case. A narrower initial guard preserves the prior workflow for unreferenced subjects.

`src/db.js` already guards audit deletion during its retention window. An audit event referenced by C03 remains protected by the foreign key after that window. No active general audit pruning path was found in the inspected server source. A future prune or direct worker/organisation deletion must refuse while these dependencies remain. P1 must define the applicable law, purpose and record-specific durations; hold reason, authority, start/end and reassessment; safe and authorised redaction/deletion with protected audit continuity; subject access/correction; responsibility and expiry in backups/restores; and controlled disposition receipts and independent tests. Do not interpret a refusal as indefinite retention authority.

## Release dependencies

D1 external writer authentication/fencing, D2 purchase-tax/inventory valuation, P1 retention/deletion/legal holds, O4 scalability and E19 legacy-stock idempotency stay open. E5, E17, E18 and initial-registration timezone follow-ups remain. All earlier unsupported financial exclusions remain. The Urdu desktop onboarding finding remains intermittent with root cause unresolved. No runtime activation, third-party verification, regulated workflow, live operation or production migration is authorised. See the verification section appended after exact-candidate checks for the executable, inventory and test evidence.

## Verification and publication

Exact tested executable `42f2a75decbac7312ae50a4ed7e7cda85bc1d9eb`. The subsequent publication commit adds this receipt and the corresponding manifest and programme-memory entries. Its object ID is confirmed by remote branch readback and included in the handoff.

Node 22.22.0 and 22.23.5 with npm 11.19.1 and locked installed dependencies. Node selected from the corresponding explicit `/tmp/oprun-node22220/node_modules/.bin` and `/tmp/oprun-node22/node_modules/.bin` paths. The parent `NODE_ENV` and `OPRUN_TEST_STRIPE_COMPAT` were unset. `SUPERPRO_SKIP_DOTENV=1` was used for full builds and focused programmes. Normal builds use isolated directories physically under `/tmp`; other verification uses disposable RAM-backed temporary files. Browser checks use `PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright`. C02 restore uses the pinned `LITESTREAM_BIN=/tmp/oprun-restore-tool/litestream`. C03 uses a synthetic SQLite backup and reboot refusal test. No live provider or real records were used.

```bash
npm test
npm test -- --manifest
npm run verify:modules
npm run smoke:test
npm run check:site
npm run verify:manifest
npm run security:secrets
npm run memory:validate
npm audit --omit=dev
node scripts/build-design-catalogue.mjs --check
node scripts/release-audit.mjs --base 234f56d9818da0590d5dabf1a4fa7b7a8139a7dd --json /tmp/c77/verified/preservation.json
node qa/programme/prg05c-c01-browser-n5.mjs
node qa/programme/prg05c-c01-pack-identity-browser.mjs
OPRUN_C02_DEFECTIVE_V6_TREE=/workspace/Oprun-c71-manifest node --test --test-concurrency=1 qa/programme/c03-slice-a.test.mjs qa/programme/c02-cp074.test.mjs scripts/workspace-activity-context.test.mjs
node --test --test-skip-pattern='^O1:' qa/programme/prg05c-c01-pack-identity-independent.test.mjs
# The last two commands run in an isolated checkout of accepted CP075.
node --test qa/programme/c02-route-preservation.test.mjs
OPRUN_C01_DEFECTIVE_TREE=/workspace/Oprun-c55-manifest node --test --test-name-pattern='^O1:' qa/programme/prg05c-c01-pack-identity-independent.test.mjs
env OPRUN_C01_ACCEPTED_TREE=/workspace/Oprun-c57-manifest OPRUN_C02_V5_TREE=/workspace/Oprun-c68-modules OPRUN_C02_V3_TREE=/workspace/Oprun-c65-v3 OPRUN_C01_DEFECTIVE_TREE=/workspace/Oprun-c55-manifest OPRUN_C01_INDEPENDENT_BASELINE_TREE=/workspace/Oprun-c55-review-base OPRUN_C01_BASELINE_TREE=/workspace/Oprun-c55-c01-base OPRUN_NO_RENDERER_TREE=/workspace/Oprun-c66-no-renderer OPRUN_PRG05B_FOUNDATION_TREE=/workspace/Oprun-c42-manifest OPRUN_MAIN_TREE=/workspace/Oprun-c38-main OPRUN_PRG05A_ORIGINAL_TREE=/workspace/Oprun-c38-manifest-final node --test --test-concurrency=1 --test-name-pattern=\^\(\?\!O1:\) qa/programme/c02-cp068-operational.test.mjs qa/programme/c02-v6-migration-v7-successor.test.mjs qa/programme/c02-v4-acceptance-v7-successor.test.mjs qa/programme/c02-operational-invoice-v7-successor.test.mjs scripts/c02-foundation.test.mjs qa/programme/c02-durability-acceptance.test.mjs scripts/workspace-pack-identity.test.mjs scripts/workspace-c01-refinements.test.mjs scripts/workspace-activity-context.test.mjs scripts/workspace-broader-activation.test.mjs scripts/workspace-activation.test.mjs scripts/workspace-adaptive-corrections.test.mjs scripts/workspace-adaptive.test.mjs scripts/onboarding-questions.test.mjs scripts/onboarding-interview.test.mjs scripts/onboarding-proposal.test.mjs scripts/localization.test.mjs scripts/localization-live.test.mjs qa/programme/prg05a-independent.test.mjs qa/programme/prg05a-reacceptance-independent.test.mjs qa/programme/prg05b-independent.test.mjs qa/programme/prg05b-broader-independent.test.mjs qa/programme/prg05c-c01-independent.test.mjs qa/programme/prg05c-c01-corrections-independent.test.mjs qa/programme/prg05c-c01-pack-identity-independent.test.mjs
node --test --test-concurrency=1 scripts/tenant-isolation.test.mjs scripts/integration-tenant.test.mjs scripts/release-security.test.mjs scripts/db-schema.test.mjs scripts/country-rules.test.mjs scripts/module-rules.test.mjs scripts/onboarding-interview.test.mjs scripts/onboarding-proposal.test.mjs
node --test --test-concurrency=1 qa/programme/prg03-final-acceptance-independent.test.mjs qa/programme/prg03-closure-acceptance.test.mjs qa/programme/prg03-closure-independent.test.mjs scripts/finance.test.mjs scripts/programme-payment-currency.test.mjs
env PRG04_ORIGINAL_TREE=/workspace/Oprun-c36-original node --test --test-concurrency=1 qa/programme/prg04-final-acceptance-independent.test.mjs scripts/workspace-configuration.test.mjs scripts/workspace-configuration-operability.test.mjs
node --test --test-concurrency=1 qa/programme/queue-independent-review.test.mjs scripts/programme-queue-isolation.test.mjs
env OPRUN_MAIN_TREE=/workspace/Oprun-c38-main node --test --test-concurrency=1 scripts/restore-drill.test.mjs qa/programme/combined-backend-restore.test.mjs qa/programme/combined-acceptance-independent.test.mjs
bash -c node\ --version\ \&\&\ npm\ --version
```

| Check | Exit | Evidence |
| --- | ---: | --- |
| `adaptive-oprun-node22220` | 1 | 87 tests, 86 pass, 1 fail, 0 skipped, 0 todo |
| `queue-oprun-node22220` | 0 | 22 tests, 22 pass, 0 fail, 0 skipped, 0 todo |
| `finance-oprun-node22220` | 0 | 53 tests, 53 pass, 0 fail, 0 skipped, 0 todo |
| `foundation-oprun-node22220` | 0 | 15 tests, 15 pass, 0 fail, 0 skipped, 0 todo |
| `backend-oprun-node22220` | 0 | 59 tests, 59 pass, 0 fail, 0 skipped, 0 todo |
| `restore-oprun-node22220` | 0 | 4 tests, 4 pass, 0 fail, 0 skipped, 0 todo |
| `adaptive-oprun-node22` | 1 | 87 tests, 86 pass, 1 fail, 0 skipped, 0 todo |
| `queue-oprun-node22` | 0 | 22 tests, 22 pass, 0 fail, 0 skipped, 0 todo |
| `finance-oprun-node22` | 0 | 53 tests, 53 pass, 0 fail, 0 skipped, 0 todo |
| `foundation-oprun-node22` | 0 | 15 tests, 15 pass, 0 fail, 0 skipped, 0 todo |
| `backend-oprun-node22` | 0 | 59 tests, 59 pass, 0 fail, 0 skipped, 0 todo |
| `restore-oprun-node22` | 0 | 4 tests, 4 pass, 0 fail, 0 skipped, 0 todo |

- Node 22.22.0 initial matrix. 240 tests, 239 pass, 1 fail, 0 skipped, 0 todo. 234 distinct TAP titles.
- Node 22.23.5 initial matrix. 240 tests, 239 pass, 1 fail, 0 skipped, 0 todo. 234 distinct TAP titles.

The active adaptive matrix includes the exact three F5 v7 successors. Counts overlap the focused and historical selections and must be read separately. The old broad O1 title was incidentally selected by a Node name-pattern negation that also matched its parent. Its current-tree route assertion fails on the intentionally added C03 routes. A scoped re-execution used the explicit Node skip pattern and excludes that one historical title by selection, not an acceptance pass. The unmodified O1 test was also run on accepted CP075, where it reproduces the approved six-route F1 history. The prior C02 exact-route check is clean on that pin. The CP077 exact-route assertion verifies just the two approved C03 routes relative to CP076 and checks byte preservation of C01/C02 route source files. This records a version-specific incompatibility without broadening F1–F5 or editing their assertions.

| Check | Exit | Evidence |
| --- | ---: | --- |
| `focus-oprun-node22220` | 0 | 11 tests, 11 pass, 0 fail, 0 skipped, 0 todo |
| `scoped-c01-oprun-node22220` | 0 | 3 tests, 3 pass, 0 fail, 0 skipped, 0 todo |
| `pinned-c02-route-oprun-node22220` | 0 | 1 tests, 1 pass, 0 fail, 0 skipped, 0 todo |
| `pinned-o1-oprun-node22220` | 1 | 1 tests, 0 pass, 1 fail, 0 skipped, 0 todo |
| `focus-oprun-node22` | 0 | 11 tests, 11 pass, 0 fail, 0 skipped, 0 todo |
| `scoped-c01-oprun-node22` | 0 | 3 tests, 3 pass, 0 fail, 0 skipped, 0 todo |
| `pinned-c02-route-oprun-node22` | 0 | 1 tests, 1 pass, 0 fail, 0 skipped, 0 todo |
| `pinned-o1-oprun-node22` | 1 | 1 tests, 0 pass, 1 fail, 0 skipped, 0 todo |

| Check | Exit | Evidence |
| --- | ---: | --- |
| `build-plain` | 0 | ALL CHECKS PASSED: 73/73 checks passed. |
| `build-manifest` | 0 | ALL CHECKS PASSED: 74/74 checks passed. |
| `modules` | 0 | 66 modules checked, 0 with problems. Details: qa/reports/modules.json |
| `smoke` | 0 | See exit status |
| `n5` | 0 | PRG-05C-C01 N5 SUCCESSOR BROWSER CHECKS PASSED: 6 |
| `o1` | 0 | PRG-05C-C01 O1 GUIDANCE BROWSER CHECKS PASSED: 6 |
| `manifest` | 0 | MANIFEST VERIFY PASSED: 1150 files. |
| `secrets` | 0 | SECRET SCAN PASSED: 1131 tracked files checked for 13 kinds of credential. |
| `memory` | 0 | PROJECT MEMORY VALID: all files present, handover complete, task statuses consistent, no secrets. |
| `site` | 0 | Public pages up to date (23). |
| `design` | 0 | Design catalogue up to date. |
| `audit` | 0 | found 0 vulnerabilities |
| `preservation` | 0 | See exit status |

During development the initial staff audit exclusion used an incorrectly quoted SQL string. It was corrected before final verification. The first focused test harness also expected response headers in a helper that returns only a body, overwrote the race request with its result and seeded incomplete C01 export metadata. Those fixture errors were fixed. The early pre-inventory run intentionally exposed the old C02 route check's whole-tree mismatch and was stopped before the verification candidate changed. Its incomplete results are not used as final acceptance. CP075's intermittent Urdu desktop onboarding finding and evidence are preserved.

The C03 focused assertions cover exact tenant and worker identity, explicit unresolved scope, changed and reused locations, historical revision reads and replay, wrong methods and protected fields, owner and suspended-authority check, independent-process contention, schema drift, recorded audit linkage and full rollback at injected stages, SQLite restore and real startup refusal. They also exercise metadata exclusion from ordinary audit export, search, activity and the automation event summary, and the retention refusal before account and worker erasure. No provider, file or allocation contract was activated. Independent acceptance remains pending.

### Changed-file inventory

```text
M	SHA256SUMS.txt
A	docs/programme/PRG05C-C03-CHECKPOINT-077.md
A	qa/programme/c03-slice-a.test.mjs
M	src/automation/catalogue.js
A	src/c03-evidence.js
A	src/c03-schema-v1.sql
A	src/c03-schema.js
M	src/reliability/monitor.js
M	src/saas-platform.js
M	src/server.js
M	src/staff-access.js
M .claude/project-memory/CHECKPOINTS.md
M .claude/project-memory/PROGRESS.md
```
