# CP074 verification receipt

Executable `e525cb8e4f9f59994247ba6eaf5220aae179f274` on `codex/prg05c-c02-ordinary-business-workflows-20261129`. Publication adds this receipt, the regenerated manifest and programme memory. The implementation report records the exact trigger, migration contract and remaining release dependencies. CP072 evidence and v6 DDL were compared byte-for-byte with `e749efb9e99ca9b710fa3b901bea17971080578f`.

## Exact verification environment

Node 22.22.0 and 22.23.5, npm 11.19.1, locked installed dependencies and isolated scratch. Parent `NODE_ENV` and `OPRUN_TEST_STRIPE_COMPAT` were unset. The full builds use separate temporary directories physically under `/tmp` to satisfy preview constraints. Targeted and matrix commands use isolated RAM-backed scratch. Browser verification uses `PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright`. Restore verifies the pinned Litestream v0.3.13 binary at `LITESTREAM_BIN=/tmp/oprun-restore-tool/litestream`. `SUPERPRO_SKIP_DOTENV=1` isolates the runs from repository environment files.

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
node scripts/release-audit.mjs --base 234f56d9818da0590d5dabf1a4fa7b7a8139a7dd --json /tmp/c74/verified/preservation.json
node qa/programme/prg05c-c01-browser-n5.mjs
node qa/programme/prg05c-c01-pack-identity-browser.mjs
node --test --test-concurrency=1 qa/programme/c02-cp073.test.mjs
OPRUN_C02_DEFECTIVE_V6_TREE=/workspace/Oprun-c71-manifest node --test --test-concurrency=1 qa/programme/c02-cp074.test.mjs
OPRUN_C01_ACCEPTED_TREE=/workspace/Oprun-c57-manifest OPRUN_C01_DEFECTIVE_TREE=/workspace/Oprun-c55-manifest OPRUN_C02_V3_TREE=/workspace/Oprun-c65-v3 OPRUN_C02_V4_TREE=/tmp/c71/v4-tree OPRUN_C02_V5_TREE=/workspace/Oprun-c68-modules node --test --test-concurrency=1 qa/programme/c02-v6-independent.test.mjs qa/programme/c02-bounded-v6-successor.test.mjs qa/programme/c02-v5-independent-v6-successor.test.mjs qa/programme/c02-v6-previous-billing-refusal.test.mjs
env OPRUN_C01_ACCEPTED_TREE=/workspace/Oprun-c57-manifest OPRUN_C02_V5_TREE=/workspace/Oprun-c68-modules OPRUN_C02_V3_TREE=/workspace/Oprun-c65-v3 OPRUN_C01_DEFECTIVE_TREE=/workspace/Oprun-c55-manifest OPRUN_C01_INDEPENDENT_BASELINE_TREE=/workspace/Oprun-c55-review-base OPRUN_C01_BASELINE_TREE=/workspace/Oprun-c55-c01-base OPRUN_NO_RENDERER_TREE=/workspace/Oprun-c66-no-renderer OPRUN_PRG05B_FOUNDATION_TREE=/workspace/Oprun-c42-manifest OPRUN_MAIN_TREE=/workspace/Oprun-c38-main OPRUN_PRG05A_ORIGINAL_TREE=/workspace/Oprun-c38-manifest-final node --test --test-concurrency=1 qa/programme/c02-cp068-operational.test.mjs scripts/c02-foundation.test.mjs qa/programme/c02-durability-acceptance.test.mjs qa/programme/c02-route-preservation.test.mjs scripts/workspace-pack-identity.test.mjs scripts/workspace-c01-refinements.test.mjs scripts/workspace-activity-context.test.mjs scripts/workspace-broader-activation.test.mjs scripts/workspace-activation.test.mjs scripts/workspace-adaptive-corrections.test.mjs scripts/workspace-adaptive.test.mjs scripts/onboarding-questions.test.mjs scripts/onboarding-interview.test.mjs scripts/onboarding-proposal.test.mjs scripts/localization.test.mjs scripts/localization-live.test.mjs qa/programme/prg05a-independent.test.mjs qa/programme/prg05a-reacceptance-independent.test.mjs qa/programme/prg05b-independent.test.mjs qa/programme/prg05b-broader-independent.test.mjs qa/programme/prg05c-c01-independent.test.mjs qa/programme/prg05c-c01-corrections-independent.test.mjs qa/programme/prg05c-c01-pack-identity-independent.test.mjs
node --test --test-concurrency=1 scripts/tenant-isolation.test.mjs scripts/integration-tenant.test.mjs scripts/release-security.test.mjs scripts/db-schema.test.mjs scripts/country-rules.test.mjs scripts/module-rules.test.mjs scripts/onboarding-interview.test.mjs scripts/onboarding-proposal.test.mjs
node --test --test-concurrency=1 qa/programme/prg03-final-acceptance-independent.test.mjs qa/programme/prg03-closure-acceptance.test.mjs qa/programme/prg03-closure-independent.test.mjs scripts/finance.test.mjs scripts/programme-payment-currency.test.mjs
node --test --test-concurrency=1 qa/programme/c02-cp074.test.mjs qa/programme/c02-cp068-operational.test.mjs scripts/c02-foundation.test.mjs qa/programme/c02-durability-acceptance.test.mjs qa/programme/c02-route-preservation.test.mjs
env PRG04_ORIGINAL_TREE=/workspace/Oprun-c36-original node --test --test-concurrency=1 qa/programme/prg04-final-acceptance-independent.test.mjs scripts/workspace-configuration.test.mjs scripts/workspace-configuration-operability.test.mjs
node qa/programme/c02-cp073-localisation-browser.mjs
node --test --test-concurrency=1 qa/programme/queue-independent-review.test.mjs scripts/programme-queue-isolation.test.mjs
env OPRUN_MAIN_TREE=/workspace/Oprun-c38-main node --test --test-concurrency=1 scripts/restore-drill.test.mjs qa/programme/combined-backend-restore.test.mjs qa/programme/combined-acceptance-independent.test.mjs
node qa/programme/c02-cp073-stock-browser.mjs
bash -c node\ --version\ \&\&\ npm\ --version
```

The archived CP073 executable ran `node --test --test-concurrency=1 qa/programme/c02-v4-acceptance.test.mjs qa/programme/c02-v6-migration.test.mjs qa/programme/c02-operational-invoice.test.mjs`. The CP072 browser reviewer ran on pinned v6 using `node qa/programme/c02-v6-browser-independent.mjs`.

The four-file reviewer command ran from the pinned v6 executable `121979b1c90c277d9572202ae63ae6e2bc406844` with reviewer evidence taken verbatim from CP072. The v7 test uses that same historical server to construct the stale state, then migrates a quiesced copy. CP073's E15 pinned browser reproduction remains historical evidence. The active stock browser exercises both key retirement and lost-response replay.

## Results by execution group

| Command group | Exit | Evidence |
| --- | ---: | --- |
| `adaptive-oprun-node22220` | 1 | 74 tests, 71 pass, 3 fail, 0 skipped, 0 todo |
| `queue-oprun-node22220` | 0 | 22 tests, 22 pass, 0 fail, 0 skipped, 0 todo |
| `finance-oprun-node22220` | 0 | 53 tests, 53 pass, 0 fail, 0 skipped, 0 todo |
| `foundation-oprun-node22220` | 0 | 15 tests, 15 pass, 0 fail, 0 skipped, 0 todo |
| `backend-oprun-node22220` | 0 | 59 tests, 59 pass, 0 fail, 0 skipped, 0 todo |
| `restore-oprun-node22220` | 0 | 4 tests, 4 pass, 0 fail, 0 skipped, 0 todo |
| `adaptive-oprun-node22` | 1 | 74 tests, 73 pass, 1 fail, 0 skipped, 0 todo |
| `queue-oprun-node22` | 0 | 22 tests, 22 pass, 0 fail, 0 skipped, 0 todo |
| `finance-oprun-node22` | 0 | 53 tests, 53 pass, 0 fail, 0 skipped, 0 todo |
| `foundation-oprun-node22` | 0 | 15 tests, 15 pass, 0 fail, 0 skipped, 0 todo |
| `backend-oprun-node22` | 0 | 59 tests, 59 pass, 0 fail, 0 skipped, 0 todo |
| `restore-oprun-node22` | 0 | 4 tests, 4 pass, 0 fail, 0 skipped, 0 todo |

- Node 22.22.0. 227 tests, 224 pass, 3 fail, 0 skipped, 0 todo. 221 distinct TAP titles.
- Node 22.23.5. 227 tests, 226 pass, 1 fail, 0 skipped, 0 todo. 221 distinct TAP titles.

On Node 22.22.0 the first matrix also recorded two transport failures in C01 regulatory default denial and baseline upgrade. Both exact test titles passed the targeted rerun. The adaptive matrix still executes the one approved F1 historical route assertion. The separately owned mandatory route successor runs in the active focused group. Three version-specific files in the old adaptive selection explicitly assert a marker of 6: `c02-v6-migration.test.mjs`, `c02-v4-acceptance.test.mjs` and `c02-operational-invoice.test.mjs`. Their expected v6 results remain historical. CP074 adds version 7 startup, migration, restore, withdrawal and guarded-write acceptance with its own test. The current active build foundation target is version 7. F4 remains limited to the exact old reviewer literal differences and does not extend to v7. Matrix, focused, pinned historical and browser counts overlap and must be read separately.

| Command group | Exit | Evidence |
| --- | ---: | --- |
| `focus-oprun-node22220` | 0 | 13 tests, 13 pass, 0 fail, 0 skipped, 0 todo |
| `locale-oprun-node22220` | 0 | 5 browser checks |
| `stock-oprun-node22220` | 0 | 1 browser checks |
| `cp073-oprun-node22220` | 0 | 2 tests, 2 pass, 0 fail, 0 skipped, 0 todo |
| `focus-oprun-node22` | 0 | 13 tests, 13 pass, 0 fail, 0 skipped, 0 todo |
| `locale-oprun-node22` | 0 | 5 browser checks |
| `stock-oprun-node22` | 0 | 1 browser checks |
| `cp073-oprun-node22` | 0 | 2 tests, 2 pass, 0 fail, 0 skipped, 0 todo |
| `historical-oprun-node22220` | 0 | 21 tests, 21 pass, 0 fail, 0 skipped, 0 todo |
| `older-oprun-node22220` | 0 | 14 tests, 14 pass, 0 fail, 0 skipped, 0 todo |
| `historical-ui-oprun-node22220` | 0 | PRG-05C-C02 V6 INDEPENDENT BROWSER CHECKS PASSED: 15 |
| `historical-oprun-node22` | 0 | 21 tests, 21 pass, 0 fail, 0 skipped, 0 todo |
| `older-oprun-node22` | 0 | 14 tests, 14 pass, 0 fail, 0 skipped, 0 todo |
| `historical-ui-oprun-node22` | 0 | PRG-05C-C02 V6 INDEPENDENT BROWSER CHECKS PASSED: 15 |

| Command group | Exit | Evidence |
| --- | ---: | --- |
| `build-plain` | 1 | VERIFICATION FAILED: 72/73 checks passed. |
| `build-manifest` | 0 | ALL CHECKS PASSED: 74/74 checks passed. |
| `build-plain-rerun` | 0 | ALL CHECKS PASSED: 73/73 checks passed. |
| `adaptive-rerun-oprun-node22220` | 0 | 2 tests, 2 pass, 0 fail, 0 skipped, 0 todo |
| `modules` | 0 | 66 modules checked, 0 with problems. Details: qa/reports/modules.json |
| `smoke` | 0 | See exit status |
| `n5` | 0 | PRG-05C-C01 N5 SUCCESSOR BROWSER CHECKS PASSED: 6 |
| `o1` | 0 | PRG-05C-C01 O1 GUIDANCE BROWSER CHECKS PASSED: 6 |
| `manifest` | 0 | MANIFEST VERIFY PASSED: 1122 files. |
| `secrets` | 0 | SECRET SCAN PASSED: 1103 tracked files checked for 13 kinds of credential. |
| `memory` | 0 | PROJECT MEMORY VALID: all files present, handover complete, task statuses consistent, no secrets. |
| `site` | 0 | Public pages up to date (23). |
| `design` | 0 | Design catalogue up to date. |
| `audit` | 0 | found 0 vulnerabilities |
| `preservation` | 0 | See exit status |

## Recovery and failed attempts

The immutable historical tests reproduced correction link 201 followed by issue 409 `C02_FINANCE_RECONCILIATION_REQUIRED`, abandon 409 `C02_DRAFT_ABANDONMENT_REVIEW` and redraft 409 `existing_consolidated_invoice`. CP074 migrates that state, preserves its original reconciliation revision and audit evidence, withdraws the approval, refuses reapproval on stale evidence, abandons the draft and issues a replacement from current evidence. Pinned Litestream restore preserves the cancelled and issued associations and the withdrawal receipt can replay without another audit write. The populated startup fence still refuses that restored database.

The initial historical test used CP073's reviewed-total error reason on the older executable. The executable correctly returned its historical `fixed_discount` reason. The fixture now distinguishes both contracts. The first restore helper shadowed the Node process global and the first revoked-access fixture used an invalid membership state. Those were repaired with an unambiguous process variable and the legitimate suspended state. Earlier full builds were stopped before candidate changes and excluded from final-candidate results. The first full plain build on the final candidate failed its contract group with an AI-video assertion observing `joining` instead of `succeeded` and a voice assertion observing zero answer actions. The independent full manifest build then passed. The isolated plain build rerun used the same executable and ran after the other verification processes were finished. CP073's real EADDRINUSE collision remains historical evidence. The IPC mechanism attests readiness identity and does not eliminate port collisions.

The discipline for independent acceptance, external writer fencing, purchase-tax valuation, retention and scalability remains in force. No production migration, payment, deployment or activation was performed.

The targeted C01 rerun used `node --test --test-concurrency=1 --test-name-pattern='Regulatory default denial|Upgrade from the accepted baseline' qa/programme/prg05c-c01-independent.test.mjs` with the same historical trees and Litestream binary as the matrix. It is reported separately rather than added to the distinct test count.

## Changed-file inventory

```text
M	SHA256SUMS.txt
A	docs/programme/PRG05C-C02-CHECKPOINT-074.md
M	qa/programme/c02-cp073-localisation-browser.mjs
A	qa/programme/c02-cp074.test.mjs
M	saas/locale-core.js
M	saas/locale/ar.js
M	saas/locale/hi.js
M	saas/locale/ur.js
M	saas/workspace-finance-platform.js
M	scripts/c02-foundation.test.mjs
A	src/c02-invoice-withdrawal-v7.sql
M	src/c02-owner-routes.js
M	src/c02-schema.js
M	src/finance/routes.js
M	src/finance/service.js
A	docs/programme/PRG05C-C02-CHECKPOINT-074-VERIFICATION.md
M	.claude/project-memory/CHECKPOINTS.md
M	.claude/project-memory/PROGRESS.md
```
