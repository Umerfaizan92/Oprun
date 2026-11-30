# CP073 verification receipt

Tested executable `cba81a022c0696e6ba8689db7cf53ff57885a921`. Review ancestor `e749efb9e99ca9b710fa3b901bea17971080578f`. The publication commit adds the verification receipt, manifest and programme memory only.

## Historical reproduction

The unchanged independent C5 test ran on `121979b1c90c277d9572202ae63ae6e2bc406844`. It reproduced correction linking 201, issue 409 `C02_FINANCE_RECONCILIATION_REQUIRED`, abandon 409 `C02_DRAFT_ABANDONMENT_REVIEW`, and redraft 409 `existing_consolidated_invoice`. The exit was 0 on both Node 22.22.0 and 22.23.5 because the assertions reproduce the defect. The independent E15 source observation was reproduced in Chromium on the same executable. A replenishment succeeded, the unchanged same-dialog action reused the old key and the prior refusal repeated, with zero waste movements. The first E15 browser harness targeted the wrong workspace hash and timed out. The corrected harness used `#customers/stock`.

The historical command was `node --test --test-name-pattern=C5 qa/programme/c02-v6-independent.test.mjs` in the pinned fixture worktree with only the exact reviewer file copied in. The pinned E15 invocation was `node qa/programme/c02-cp073-stock-browser.mjs --historical` with the same renderer and runtime as the corrected checks.

## Commands and environment

Node 22.22.0 and 22.23.5 with npm 11.19.1, locked dependencies already installed. Node selected from `/tmp/oprun-node22220/node_modules/.bin` and `/tmp/oprun-node22/node_modules/.bin`. Parent `NODE_ENV` and `OPRUN_TEST_STRIPE_COMPAT` unset. Synthetic SQLite and local Chromium only. `SUPERPRO_SKIP_DOTENV=1`, `LITESTREAM_BIN=/tmp/oprun-restore-tool/litestream` for restore and `PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright` for browser. Full builds use fresh sequential scratch directories physically under `/tmp` to satisfy the preview contract. Other final commands run in isolated RAM-backed scratch.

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
node scripts/release-audit.mjs --base 234f56d9818da0590d5dabf1a4fa7b7a8139a7dd --json /tmp/c73/preservation.json
node qa/programme/prg05c-c01-browser-n5.mjs
node qa/programme/prg05c-c01-pack-identity-browser.mjs
OPRUN_C01_ACCEPTED_TREE=/workspace/Oprun-c57-manifest OPRUN_C01_DEFECTIVE_TREE=/workspace/Oprun-c55-manifest OPRUN_C02_V3_TREE=/workspace/Oprun-c65-v3 OPRUN_C02_V4_TREE=/tmp/c71/v4-tree node --test --test-concurrency=1 qa/programme/c02-bounded-v6-successor.test.mjs qa/programme/c02-v5-independent-v6-successor.test.mjs
env OPRUN_C01_ACCEPTED_TREE=/workspace/Oprun-c57-manifest OPRUN_C02_V5_TREE=/workspace/Oprun-c68-modules OPRUN_C02_V3_TREE=/workspace/Oprun-c65-v3 OPRUN_C01_DEFECTIVE_TREE=/workspace/Oprun-c55-manifest OPRUN_C01_INDEPENDENT_BASELINE_TREE=/workspace/Oprun-c55-review-base OPRUN_C01_BASELINE_TREE=/workspace/Oprun-c55-c01-base OPRUN_NO_RENDERER_TREE=/workspace/Oprun-c66-no-renderer OPRUN_PRG05B_FOUNDATION_TREE=/workspace/Oprun-c42-manifest OPRUN_MAIN_TREE=/workspace/Oprun-c38-main OPRUN_PRG05A_ORIGINAL_TREE=/workspace/Oprun-c38-manifest-final node --test --test-concurrency=1 qa/programme/c02-v6-migration.test.mjs qa/programme/c02-cp068-operational.test.mjs scripts/c02-foundation.test.mjs qa/programme/c02-durability-acceptance.test.mjs qa/programme/c02-v4-acceptance.test.mjs qa/programme/c02-operational-invoice.test.mjs qa/programme/c02-route-preservation.test.mjs scripts/workspace-pack-identity.test.mjs scripts/workspace-c01-refinements.test.mjs scripts/workspace-activity-context.test.mjs scripts/workspace-broader-activation.test.mjs scripts/workspace-activation.test.mjs scripts/workspace-adaptive-corrections.test.mjs scripts/workspace-adaptive.test.mjs scripts/onboarding-questions.test.mjs scripts/onboarding-interview.test.mjs scripts/onboarding-proposal.test.mjs scripts/localization.test.mjs scripts/localization-live.test.mjs qa/programme/prg05a-independent.test.mjs qa/programme/prg05a-reacceptance-independent.test.mjs qa/programme/prg05b-independent.test.mjs qa/programme/prg05b-broader-independent.test.mjs qa/programme/prg05c-c01-independent.test.mjs qa/programme/prg05c-c01-corrections-independent.test.mjs qa/programme/prg05c-c01-pack-identity-independent.test.mjs
node --test --test-concurrency=1 scripts/tenant-isolation.test.mjs scripts/integration-tenant.test.mjs scripts/release-security.test.mjs scripts/db-schema.test.mjs scripts/country-rules.test.mjs scripts/module-rules.test.mjs scripts/onboarding-interview.test.mjs scripts/onboarding-proposal.test.mjs
node --test --test-concurrency=1 qa/programme/prg03-final-acceptance-independent.test.mjs qa/programme/prg03-closure-acceptance.test.mjs qa/programme/prg03-closure-independent.test.mjs scripts/finance.test.mjs scripts/programme-payment-currency.test.mjs
node --test --test-concurrency=1 qa/programme/c02-cp073.test.mjs qa/programme/c02-cp068-operational.test.mjs qa/programme/c02-operational-invoice.test.mjs qa/programme/c02-v6-previous-billing-refusal.test.mjs
env PRG04_ORIGINAL_TREE=/workspace/Oprun-c36-original node --test --test-concurrency=1 qa/programme/prg04-final-acceptance-independent.test.mjs scripts/workspace-configuration.test.mjs scripts/workspace-configuration-operability.test.mjs
node qa/programme/c02-cp073-localisation-browser.mjs
node --test --test-concurrency=1 qa/programme/queue-independent-review.test.mjs scripts/programme-queue-isolation.test.mjs
env OPRUN_MAIN_TREE=/workspace/Oprun-c38-main node --test --test-concurrency=1 scripts/restore-drill.test.mjs qa/programme/combined-backend-restore.test.mjs qa/programme/combined-acceptance-independent.test.mjs
node qa/programme/c02-cp073-stock-browser.mjs
bash -c node\ --version\ \&\&\ npm\ --version
```

## Results

| Check | Exit | Evidence |
| --- | ---: | --- |
| `adaptive-oprun-node22220` | 1 | 88 tests, 87 pass, 1 fail, 0 skipped, 0 todo |
| `queue-oprun-node22220` | 0 | 22 tests, 22 pass, 0 fail, 0 skipped, 0 todo |
| `finance-oprun-node22220` | 0 | 53 tests, 53 pass, 0 fail, 0 skipped, 0 todo |
| `foundation-oprun-node22220` | 0 | 15 tests, 15 pass, 0 fail, 0 skipped, 0 todo |
| `backend-oprun-node22220` | 0 | 59 tests, 59 pass, 0 fail, 0 skipped, 0 todo |
| `restore-oprun-node22220` | 0 | 4 tests, 4 pass, 0 fail, 0 skipped, 0 todo |
| `adaptive-oprun-node22` | 1 | 88 tests, 87 pass, 1 fail, 0 skipped, 0 todo |
| `queue-oprun-node22` | 0 | 22 tests, 22 pass, 0 fail, 0 skipped, 0 todo |
| `finance-oprun-node22` | 0 | 53 tests, 53 pass, 0 fail, 0 skipped, 0 todo |
| `foundation-oprun-node22` | 0 | 15 tests, 15 pass, 0 fail, 0 skipped, 0 todo |
| `backend-oprun-node22` | 0 | 59 tests, 59 pass, 0 fail, 0 skipped, 0 todo |
| `restore-oprun-node22` | 0 | 4 tests, 4 pass, 0 fail, 0 skipped, 0 todo |

- Node 22.22.0. 241 tests, 240 pass, 1 fail, 0 skipped, 0 todo. 235 distinct TAP titles.
- Node 22.23.5. 241 tests, 240 pass, 1 fail, 0 skipped, 0 todo. 235 distinct TAP titles.

The six repeated TAP titles are onboarding assertions run in both the adaptive and backend selections. The unchanged historical route assertion is governed by F1 and is kept separate from active successor evidence. Focused, successor and browser checks overlap with matrix coverage and are reported separately.

| Check | Exit | Evidence |
| --- | ---: | --- |
| `focus-oprun-node22220` | 0 | 10 tests, 10 pass, 0 fail, 0 skipped, 0 todo |
| `successors-oprun-node22220` | 0 | 13 tests, 13 pass, 0 fail, 0 skipped, 0 todo |
| `l10n-oprun-node22220` | 0 | 5 checks |
| `stock-oprun-node22220` | 0 | 1 checks |
| `focus-oprun-node22` | 0 | 10 tests, 10 pass, 0 fail, 0 skipped, 0 todo |
| `successors-oprun-node22` | 0 | 13 tests, 13 pass, 0 fail, 0 skipped, 0 todo |
| `l10n-oprun-node22` | 0 | 5 checks |
| `stock-oprun-node22` | 0 | 1 checks |

| Check | Exit | Evidence |
| --- | ---: | --- |
| `build-plain` | 1 | VERIFICATION FAILED: 72/73 checks passed. |
| `build-manifest` | 0 | ALL CHECKS PASSED: 74/74 checks passed. |
| `trigger-probe` | 0 | 1 checks |
| `build-plain-rerun` | 0 | ALL CHECKS PASSED: 73/73 checks passed. |
| `modules` | 0 | 66 modules checked, 0 with problems. Details: qa/reports/modules.json |
| `smoke` | 0 | See exit status |
| `n5` | 0 | PRG-05C-C01 N5 SUCCESSOR BROWSER CHECKS PASSED: 6 |
| `o1` | 0 | PRG-05C-C01 O1 GUIDANCE BROWSER CHECKS PASSED: 6 |
| `manifest` | 0 | MANIFEST VERIFY PASSED: 1118 files. |
| `secrets` | 0 | SECRET SCAN PASSED: 1099 tracked files checked for 13 kinds of credential. |
| `memory` | 0 | PROJECT MEMORY VALID: all files present, handover complete, task statuses consistent, no secrets. |
| `site` | 0 | Public pages up to date (23). |
| `design` | 0 | Design catalogue up to date. |
| `audit` | 0 | found 0 vulnerabilities |
| `preservation` | 0 | See exit status |

## Failures and reruns

The first E13–E16-focused browser run on Node 22.23.5, its subsequent stock server startup, and the first focused successor selection on Node 22.22.0 hit `ENOSPC` in temporary synthetic storage. Earlier disposable build scratch was archived separately to free room and final tests used isolated scratch paths. An unchanged F4 successor also caught a wording regression for legacy accepted-but-unissued quotations. The implementation restored the original reissue instruction for that case while retaining distinct guidance for booked quotations. The earlier build and matrix launches were stopped before changing candidate, so their unfinished logs are excluded from the final results. The final candidate’s first plain build also recorded a random-port EADDRINUSE in scripts/workorder-runtime-auth.test.mjs. The plain build was rerun after the manifest build with other verification processes finished.

The proposed trigger was checked in a disposable SQLite database. It refused unaudited, foreign-evidence, unrelated-order, revision-gap and identity-change updates. It admitted an adjacent revision with matching evidence and a subsequent cancellation, and refused to restore the cancelled link. The existing production-path schema was neither changed nor used by this probe. The focused route test separately demonstrates the exact existing v6 trigger rejecting the linked-to-linked transition and rolling back the synthetic transaction.

Approval withdrawal, stale-invoice recovery, the withdrawal control and their acceptance, contention and restore matrix are pending approval of the exact schema amendment. Existing synthetic restore tests cover the accepted historical behaviours. No production operation was performed.

## Changed-file inventory

Relative to the independent review commit.

```text
M	SHA256SUMS.txt
M	docs/programme/PRG05C-C02-CHECKPOINT-071.md
A	docs/programme/PRG05C-C02-CHECKPOINT-073.md
A	qa/programme/c02-cp073-localisation-browser.mjs
A	qa/programme/c02-cp073-stock-browser.mjs
A	qa/programme/c02-cp073.test.mjs
M	saas/locale-core.js
M	saas/locale/ar.js
M	saas/locale/hi.js
M	saas/locale/ur.js
M	saas/workspace-finance-platform.js
M	saas/workspace-stock.js
M	src/c02-commercial.js
M	src/c02-owner-routes.js
M	src/finance/routes.js
M	src/finance/service.js
M	src/quote-acceptance.js
A	docs/programme/PRG05C-C02-CHECKPOINT-073-VERIFICATION.md
M	.claude/project-memory/CHECKPOINTS.md
M	.claude/project-memory/PROGRESS.md
```
