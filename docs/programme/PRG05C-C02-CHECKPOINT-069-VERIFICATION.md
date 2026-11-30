# CP069 verification receipt

The tested executable and test harness are at `93b52c490c828955c865bf35af024ea31a06a466`. The publication commit containing this receipt adds publication evidence and regenerated checksums. The implementation branch is `codex/prg05c-c02-ordinary-business-workflows-20261129`.

## Environments and commands

Node 22.22.0 and 22.23.5. npm 11.19.1. Parent `NODE_ENV` and `OPRUN_TEST_STRIPE_COMPAT` were unset. Isolated matrix and builds used `env -i`, Node-specific path prefixes (`/tmp/oprun-node22220/node_modules/.bin` and `/tmp/oprun-node22/node_modules/.bin`), `HOME=/tmp/c69`, `SUPERPRO_SKIP_DOTENV=1` and `LITESTREAM_BIN=/tmp/oprun-restore-tool/litestream`. Browser checks used `PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright`. Build launchers were written before invocation and used separate logs and worktrees. SQLite and Litestream restores used disposable local databases and replicas.

```bash
npm test
npm test -- --manifest
npm run verify:modules
npm audit --omit=dev
node scripts/build-design-catalogue.mjs --check
node --test --test-concurrency=1 qa/programme/c02-bounded-independent.test.mjs
node --test qa/programme/c02-bounded-characterisation.test.mjs
node qa/programme/c02-bounded-browser.mjs
node --test --test-concurrency=1 --test-name-pattern=Successor\ route\ assertion\|Authenticated\ owner\ operations\|Application\ security\|Inventory:\|Purchase-cost\ evidence qa/programme/c02-bounded-independent.test.mjs
env OPRUN_C01_ACCEPTED_TREE=/workspace/Oprun-c57-manifest OPRUN_C02_V3_TREE=/workspace/Oprun-c65-v3 OPRUN_C01_DEFECTIVE_TREE=/workspace/Oprun-c55-manifest OPRUN_C01_INDEPENDENT_BASELINE_TREE=/workspace/Oprun-c55-review-base OPRUN_C01_BASELINE_TREE=/workspace/Oprun-c55-c01-base OPRUN_NO_RENDERER_TREE=/workspace/Oprun-c66-no-renderer OPRUN_PRG05B_FOUNDATION_TREE=/workspace/Oprun-c42-manifest OPRUN_MAIN_TREE=/workspace/Oprun-c38-main OPRUN_PRG05A_ORIGINAL_TREE=/workspace/Oprun-c38-manifest-final node --test --test-concurrency=1 qa/programme/c02-v5-migration.test.mjs qa/programme/c02-cp068-operational.test.mjs scripts/c02-foundation.test.mjs qa/programme/c02-durability-acceptance.test.mjs qa/programme/c02-v4-acceptance.test.mjs qa/programme/c02-operational-invoice.test.mjs qa/programme/c02-route-preservation.test.mjs scripts/workspace-pack-identity.test.mjs scripts/workspace-c01-refinements.test.mjs scripts/workspace-activity-context.test.mjs scripts/workspace-broader-activation.test.mjs scripts/workspace-activation.test.mjs scripts/workspace-adaptive-corrections.test.mjs scripts/workspace-adaptive.test.mjs scripts/onboarding-questions.test.mjs scripts/onboarding-interview.test.mjs scripts/onboarding-proposal.test.mjs scripts/localization.test.mjs scripts/localization-live.test.mjs qa/programme/prg05a-independent.test.mjs qa/programme/prg05a-reacceptance-independent.test.mjs qa/programme/prg05b-independent.test.mjs qa/programme/prg05b-broader-independent.test.mjs qa/programme/prg05c-c01-independent.test.mjs qa/programme/prg05c-c01-corrections-independent.test.mjs qa/programme/prg05c-c01-pack-identity-independent.test.mjs
node --test --test-concurrency=1 scripts/tenant-isolation.test.mjs scripts/integration-tenant.test.mjs scripts/release-security.test.mjs scripts/db-schema.test.mjs scripts/country-rules.test.mjs scripts/module-rules.test.mjs scripts/onboarding-interview.test.mjs scripts/onboarding-proposal.test.mjs
node qa/programme/c02-cp068-browser.mjs
node --test --test-concurrency=1 scripts/customer-links.test.mjs scripts/c02-foundation.test.mjs qa/programme/c02-v5-migration.test.mjs qa/programme/c02-cp068-operational.test.mjs qa/programme/c02-v4-acceptance.test.mjs qa/programme/c02-route-preservation.test.mjs qa/programme/c02-durability-acceptance.test.mjs qa/programme/c02-operational-invoice.test.mjs
node --test --test-concurrency=1 qa/programme/prg03-final-acceptance-independent.test.mjs qa/programme/prg03-closure-acceptance.test.mjs qa/programme/prg03-closure-independent.test.mjs scripts/finance.test.mjs scripts/programme-payment-currency.test.mjs
env PRG04_ORIGINAL_TREE=/workspace/Oprun-c36-original node --test --test-concurrency=1 qa/programme/prg04-final-acceptance-independent.test.mjs scripts/workspace-configuration.test.mjs scripts/workspace-configuration-operability.test.mjs
node qa/programme/c02-bounded-browser.mjs
node --test qa/programme/c02-bounded-characterisation.test.mjs
node qa/programme/prg05c-c01-browser-n5.mjs
node qa/programme/prg05c-c01-pack-identity-browser.mjs
node --test --test-concurrency=1 qa/programme/queue-independent-review.test.mjs scripts/programme-queue-isolation.test.mjs
env OPRUN_MAIN_TREE=/workspace/Oprun-c38-main node --test --test-concurrency=1 scripts/restore-drill.test.mjs qa/programme/combined-backend-restore.test.mjs qa/programme/combined-acceptance-independent.test.mjs
bash -c node\ --version\ \&\&\ npm\ --version
```

## Final candidate evidence

| Check | Exit | Evidence |
| --- | ---: | --- |
| `adaptive-oprun-node22220` | 1 | 84 tests, 83 pass, 1 fail, 0 skipped, 0 todo |
| `queue-oprun-node22220` | 0 | 22 tests, 22 pass, 0 fail, 0 skipped, 0 todo |
| `finance-oprun-node22220` | 0 | 53 tests, 53 pass, 0 fail, 0 skipped, 0 todo |
| `foundation-oprun-node22220` | 0 | 15 tests, 15 pass, 0 fail, 0 skipped, 0 todo |
| `backend-oprun-node22220` | 0 | 59 tests, 59 pass, 0 fail, 0 skipped, 0 todo |
| `restore-oprun-node22220` | 0 | 4 tests, 4 pass, 0 fail, 0 skipped, 0 todo |
| `adaptive-oprun-node22` | 1 | 84 tests, 83 pass, 1 fail, 0 skipped, 0 todo |
| `queue-oprun-node22` | 0 | 22 tests, 22 pass, 0 fail, 0 skipped, 0 todo |
| `finance-oprun-node22` | 0 | 53 tests, 53 pass, 0 fail, 0 skipped, 0 todo |
| `foundation-oprun-node22` | 0 | 15 tests, 15 pass, 0 fail, 0 skipped, 0 todo |
| `backend-oprun-node22` | 0 | 59 tests, 59 pass, 0 fail, 0 skipped, 0 todo |
| `restore-oprun-node22` | 0 | 4 tests, 4 pass, 0 fail, 0 skipped, 0 todo |

Matrix totals for Node 22.22.0 are 237 tests, 236 pass, 1 fail, 0 skipped, 0 todo. Totals for Node 22.23.5 are 237 tests, 236 pass, 1 fail, 0 skipped, 0 todo. Passing suites overlap with targeted runs. The retained historical O1 route assertion is reported separately from its mandatory successor. The exact approved six-route exception is unchanged.

| Check | Exit | Evidence |
| --- | ---: | --- |
| `c02-active-oprun-node22220` | 0 | 26 tests, 26 pass, 0 fail, 0 skipped, 0 todo |
| `reviewer-applicable-oprun-node22220` | 0 | 4 tests, 4 pass, 0 fail, 0 skipped, 0 todo |
| `browser-oprun-node22220` | 0 | 5 browser checks |
| `n5-oprun-node22220` | 0 | PRG-05C-C01 N5 SUCCESSOR BROWSER CHECKS PASSED: 6 |
| `o1-ui-oprun-node22220` | 0 | PRG-05C-C01 O1 GUIDANCE BROWSER CHECKS PASSED: 6 |
| `c02-active-oprun-node22` | 0 | 26 tests, 26 pass, 0 fail, 0 skipped, 0 todo |
| `reviewer-applicable-oprun-node22` | 0 | 4 tests, 4 pass, 0 fail, 0 skipped, 0 todo |
| `browser-oprun-node22` | 0 | 5 browser checks |
| `n5-oprun-node22` | 0 | PRG-05C-C01 N5 SUCCESSOR BROWSER CHECKS PASSED: 6 |
| `o1-ui-oprun-node22` | 0 | PRG-05C-C01 O1 GUIDANCE BROWSER CHECKS PASSED: 6 |

| Check | Exit | Evidence |
| --- | ---: | --- |
| `build-plain-final` | 0 | ALL CHECKS PASSED: 73/73 checks passed. |
| `build-manifest-final` | 0 | ALL CHECKS PASSED: 74/74 checks passed. |
| `modules` | 0 | 66 modules checked, 0 with problems. Details: qa/reports/modules.json |
| `manifest` | 0 | MANIFEST VERIFY PASSED: 1077 files. |
| `secrets` | 0 | SECRET SCAN PASSED: 1058 tracked files checked for 13 kinds of credential. |
| `memory` | 0 | PROJECT MEMORY VALID: all files present, handover complete, task statuses consistent, no secrets. |
| `preservation` | 0 | Command completed. See exit. |
| `site` | 0 | Public pages up to date (23). |
| `smoke` | 0 | Command completed. See exit. |
| `design` | 0 | Design catalogue up to date. |
| `audit` | 0 | found 0 vulnerabilities |

## Pinned historical evidence

The exact unchanged reviewer suite ran on CP068 executable `130e7ecdbdb755cbfc4c4e82f7f8c0470587b1da`. Historical B1/B2 and browser checks ran on `e49572af8d727f6047d148c14209e3a247934bc6` with byte-identical reviewer files. Reviewer files remain byte-identical on the implementation branch.

| Check | Exit | Evidence |
| --- | ---: | --- |
| `pinned-oprun-node22220` | 0 | 7 tests, 7 pass, 0 fail, 0 skipped, 0 todo |
| `historical-characterisation-oprun-node22220` | 0 | 1 tests, 1 pass, 0 fail, 0 skipped, 0 todo |
| `historical-browser-oprun-node22220` | 0 | PRG-05C-C02 INDEPENDENT BROWSER CHECKS PASSED: 7 |
| `pinned-oprun-node22` | 0 | 7 tests, 7 pass, 0 fail, 0 skipped, 0 todo |
| `historical-characterisation-oprun-node22` | 0 | 1 tests, 1 pass, 0 fail, 0 skipped, 0 todo |
| `historical-browser-oprun-node22` | 0 | PRG-05C-C02 INDEPENDENT BROWSER CHECKS PASSED: 7 |

## Verification corrections and limitations

Initial work exposed a duplicate test variable and the test-server helper's absence of response headers. Both test issues were corrected without widening runtime authority. The initial operational invoice restore assertion still expected schema 4. It now verifies schema 5 with the same integrity and replay checks. An exploratory unchanged reviewer selection on the new executable failed because its authenticated operation hard-codes schema 4. The complete reviewer suite still ran on exact CP068. The version-neutral independent checks and separately owned v5 end-to-end successors ran on the final candidate.

The initial plain build reported 72/73 after a voice mock assertion (exit 1). The initial manifest build reported 73/74 after one onboarding test opened a database without its schema (exit 1). The affected suites both passed standalone. The cause of the intermittent full-build failures remains unproven. The final manifest retry used an isolated `TMPDIR` and ran after the plain retry.

| Check | Exit | Evidence |
| --- | ---: | --- |
| `build-plain` | 1 | VERIFICATION FAILED: 72/73 checks passed. |
| `build-manifest` | 1 | VERIFICATION FAILED: 73/74 checks passed. |
| `comms-rerun` | 0 | 13 tests, 13 pass, 0 fail, 0 skipped, 0 todo |
| `onboarding-rerun` | 0 | 4 tests, 4 pass, 0 fail, 0 skipped, 0 todo |

The v5 tests cover earlier text unavailable, migration rollback, restored receipt replay, owner command concurrency, stale revision and fingerprint conflicts, foreign tenant refusal, denied and expired sessions, immutable row guards, redacted receipts and exports, and the startup fence. Further independent review is required for the source inventory and activation readiness. C2 and C3 are proposals pending approvals. D1, D2, P1 and O4 remain open.

## Changed files since CP068

```text
M	SHA256SUMS.txt
A	docs/programme/PRG05C-C02-CHECKPOINT-069-SERVICE-INVENTORY.md
A	docs/programme/PRG05C-C02-CHECKPOINT-069.md
M	qa/programme/c02-cp068-browser.mjs
M	qa/programme/c02-cp068-operational.test.mjs
M	qa/programme/c02-operational-invoice.test.mjs
M	qa/programme/c02-v4-acceptance.test.mjs
A	qa/programme/c02-v5-migration.test.mjs
M	saas/locale-core.js
M	saas/locale/ar.js
M	saas/locale/hi.js
M	saas/locale/ur.js
M	saas/workspace-finance-platform.js
M	scripts/c02-foundation.test.mjs
M	src/c02-owner-routes.js
A	src/c02-remedy-v5.sql
M	src/c02-remedy.js
M	src/c02-schema.js
M	src/comms/service.js
M	src/finance/routes.js
A	docs/programme/PRG05C-C02-CHECKPOINT-069-VERIFICATION.md
M	.claude/project-memory/CHECKPOINTS.md
M	.claude/project-memory/PROGRESS.md
M	docs/programme/PRG05C-C02-CHECKPOINT-069.md (publication adds proposed C3 DDL)
```
