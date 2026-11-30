# Checkpoint 068 verification receipt

Executable and tracked verification candidate: `130e7ecdbdb755cbfc4c4e82f7f8c0470587b1da`. Publication adds this evidence and its manifest. The remote ref is `refs/heads/codex/prg05c-c02-ordinary-business-workflows-20261129`. The publication SHA is the commit containing this receipt. Remote verification is recorded in the handover.

## Commands and environment

Node executables were selected using `/tmp/oprun-node22220/node_modules/.bin` and `/tmp/oprun-node22/node_modules/.bin`. Plain and manifest builds used Node 22.22.0. Application-test parent `NODE_ENV` and `OPRUN_TEST_STRIPE_COMPAT` were unset. The isolated matrix and build launchers used `env -i`, `HOME=/tmp/c68/resumed` for the matrix and `HOME=/tmp/c68` for the builds, `SUPERPRO_SKIP_DOTENV=1` and `LITESTREAM_BIN=/tmp/oprun-restore-tool/litestream`. Browser commands used `PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright`. Litestream v0.3.13 checksum validation and restore ran inside the independent test.

```bash
node --version
npm --version
node --test --test-concurrency=1 qa/programme/c02-cp068-operational.test.mjs qa/programme/c02-bounded-independent.test.mjs
node --test scripts/c02-foundation.test.mjs
node --test --test-concurrency=1 scripts/automation.test.mjs scripts/finance.test.mjs scripts/job-lifecycle.test.mjs scripts/pipeline.test.mjs
node qa/programme/c02-cp068-browser.mjs
node qa/programme/prg05c-c01-browser-n5.mjs
node qa/programme/prg05c-c01-pack-identity-browser.mjs
npm test
npm test -- --manifest
npm run verify:modules
npm run verify:manifest
npm run security:secrets
npm run memory:validate
npm run smoke:test
npm run check:site
npm audit --omit=dev
node scripts/build-design-catalogue.mjs --check
node scripts/release-audit.mjs --base 234f56d9818da0590d5dabf1a4fa7b7a8139a7dd --json /tmp/c68/preservation.json
```

Independent fixtures used `OPRUN_C01_DEFECTIVE_TREE=/workspace/Oprun-c55-manifest` (0d22405), `OPRUN_C01_ACCEPTED_TREE=/workspace/Oprun-c57-manifest` (aed7fcf) and `OPRUN_C02_V3_TREE=/workspace/Oprun-c65-v3` (be97ef7). The historical clone used the exact reviewed runtime e49572a and byte-for-byte copies of the characterisation and browser runners from 9439df7. The unchanged browser runner includes an assertion that the historic UI is absent.

The regression launcher executed these commands on both Node versions.

```bash
env OPRUN_C01_ACCEPTED_TREE=/workspace/Oprun-c57-manifest OPRUN_C02_V3_TREE=/workspace/Oprun-c65-v3 OPRUN_C01_DEFECTIVE_TREE=/workspace/Oprun-c55-manifest OPRUN_C01_INDEPENDENT_BASELINE_TREE=/workspace/Oprun-c55-review-base OPRUN_C01_BASELINE_TREE=/workspace/Oprun-c55-c01-base OPRUN_NO_RENDERER_TREE=/workspace/Oprun-c66-no-renderer OPRUN_PRG05B_FOUNDATION_TREE=/workspace/Oprun-c42-manifest OPRUN_MAIN_TREE=/workspace/Oprun-c38-main OPRUN_PRG05A_ORIGINAL_TREE=/workspace/Oprun-c38-manifest-final node --test --test-concurrency=1 qa/programme/c02-bounded-independent.test.mjs qa/programme/c02-cp068-operational.test.mjs scripts/c02-foundation.test.mjs qa/programme/c02-durability-acceptance.test.mjs qa/programme/c02-v4-acceptance.test.mjs qa/programme/c02-operational-invoice.test.mjs qa/programme/c02-route-preservation.test.mjs scripts/workspace-pack-identity.test.mjs scripts/workspace-c01-refinements.test.mjs scripts/workspace-activity-context.test.mjs scripts/workspace-broader-activation.test.mjs scripts/workspace-activation.test.mjs scripts/workspace-adaptive-corrections.test.mjs scripts/workspace-adaptive.test.mjs scripts/onboarding-questions.test.mjs scripts/onboarding-interview.test.mjs scripts/onboarding-proposal.test.mjs scripts/localization.test.mjs scripts/localization-live.test.mjs qa/programme/prg05a-independent.test.mjs qa/programme/prg05a-reacceptance-independent.test.mjs qa/programme/prg05b-independent.test.mjs qa/programme/prg05b-broader-independent.test.mjs qa/programme/prg05c-c01-independent.test.mjs qa/programme/prg05c-c01-corrections-independent.test.mjs qa/programme/prg05c-c01-pack-identity-independent.test.mjs
node --test --test-concurrency=1 scripts/tenant-isolation.test.mjs scripts/integration-tenant.test.mjs scripts/release-security.test.mjs scripts/db-schema.test.mjs scripts/country-rules.test.mjs scripts/module-rules.test.mjs scripts/onboarding-interview.test.mjs scripts/onboarding-proposal.test.mjs
node --test --test-concurrency=1 qa/programme/prg03-final-acceptance-independent.test.mjs qa/programme/prg03-closure-acceptance.test.mjs qa/programme/prg03-closure-independent.test.mjs scripts/finance.test.mjs scripts/programme-payment-currency.test.mjs
env PRG04_ORIGINAL_TREE=/workspace/Oprun-c36-original node --test --test-concurrency=1 qa/programme/prg04-final-acceptance-independent.test.mjs scripts/workspace-configuration.test.mjs scripts/workspace-configuration-operability.test.mjs
node --test --test-concurrency=1 qa/programme/queue-independent-review.test.mjs scripts/programme-queue-isolation.test.mjs
env OPRUN_MAIN_TREE=/workspace/Oprun-c38-main node --test --test-concurrency=1 scripts/restore-drill.test.mjs qa/programme/combined-backend-restore.test.mjs qa/programme/combined-acceptance-independent.test.mjs
```

## Results

| Command label | Exit | Observed result |
| --- | ---: | --- |
| `opRun-node22220` | 0 | 8 tests, 8 pass, 0 fail, 0 skipped, 0 todo |
| `opRun-node22` | 0 | 8 tests, 8 pass, 0 fail, 0 skipped, 0 todo |
| `adaptive-oprun-node22220` | 1 | 90 tests, 89 pass, 1 fail, 0 skipped, 0 todo |
| `adaptive-oprun-node22` | 1 | 90 tests, 89 pass, 1 fail, 0 skipped, 0 todo |
| `queue-oprun-node22220` | 0 | 22 tests, 22 pass, 0 fail, 0 skipped, 0 todo |
| `queue-oprun-node22` | 0 | 22 tests, 22 pass, 0 fail, 0 skipped, 0 todo |
| `finance-oprun-node22220` | 0 | 53 tests, 53 pass, 0 fail, 0 skipped, 0 todo |
| `finance-oprun-node22` | 0 | 53 tests, 53 pass, 0 fail, 0 skipped, 0 todo |
| `foundation-oprun-node22220` | 0 | 15 tests, 15 pass, 0 fail, 0 skipped, 0 todo |
| `foundation-oprun-node22` | 0 | 15 tests, 15 pass, 0 fail, 0 skipped, 0 todo |
| `backend-oprun-node22220` | 0 | 59 tests, 59 pass, 0 fail, 0 skipped, 0 todo |
| `backend-oprun-node22` | 0 | 59 tests, 59 pass, 0 fail, 0 skipped, 0 todo |
| `restore-oprun-node22220` | 0 | 4 tests, 4 pass, 0 fail, 0 skipped, 0 todo |
| `restore-oprun-node22` | 0 | 4 tests, 4 pass, 0 fail, 0 skipped, 0 todo |
| `build-plain` | 0 | ALL CHECKS PASSED: 73/73 checks passed. |
| `build-manifest` | 0 | ALL CHECKS PASSED: 74/74 checks passed. |
| `modules` | 0 | 66 modules checked, 0 with problems. Details: qa/reports/modules.json |
| `manifest` | 0 | see command output |
| `secrets` | 0 | see command output |
| `memory` | 0 | see command output |

Each runtime executed 243 regression tests across the six matrix groups, with 242 passes, one historical failure, zero skips and zero TODOs. Six onboarding cases run in two matrix groups. Focused, browser and build results are reported separately without adding overlapping counts. The historical O1 assertion failed with the approved exact route exception. Its successor passed within the focused independent set. Those two outcomes are separate.

| Browser suite on the final candidate | Exit | Observed result |
| --- | ---: | --- |
| `c02-cp068-browser-oprun-node22220` | 0 | 5 browser checks |
| `c02-cp068-browser-oprun-node22` | 0 | 5 browser checks |
| `prg05c-c01-browser-n5-oprun-node22220` | 0 | PRG-05C-C01 N5 SUCCESSOR BROWSER CHECKS PASSED: 6 |
| `prg05c-c01-browser-n5-oprun-node22` | 0 | PRG-05C-C01 N5 SUCCESSOR BROWSER CHECKS PASSED: 6 |
| `prg05c-c01-pack-identity-browser-oprun-node22220` | 0 | PRG-05C-C01 O1 GUIDANCE BROWSER CHECKS PASSED: 6 |
| `prg05c-c01-pack-identity-browser-oprun-node22` | 0 | PRG-05C-C01 O1 GUIDANCE BROWSER CHECKS PASSED: 6 |

Supplementary results from the same correction cycle are separate below. The targeted regressions in the first supplementary table were run before the final stale-link guidance correction, on `e1682c788b495fd5873a3ebb0247b91fe7ab1bd1` or its identical-runtime predecessor. They overlap the suites above and are not added to the total.

| Command label | Exit | Observed result |
| --- | ---: | --- |
| `c02-foundation-oprun-node22220` | 0 | 5 tests, 5 pass, 0 fail, 0 skipped, 0 todo |
| `c02-foundation-oprun-node22` | 0 | 5 tests, 5 pass, 0 fail, 0 skipped, 0 todo |
| `targeted-oprun-node22220` | 0 | 23 tests, 23 pass, 0 fail, 0 skipped, 0 todo |
| `targeted-oprun-node22` | 0 | 23 tests, 23 pass, 0 fail, 0 skipped, 0 todo |

| Command label | Exit | Observed result |
| --- | ---: | --- |
| `historical-node22` | 0 | 1 tests, 1 pass, 0 fail, 0 skipped, 0 todo |
| `historical-browser` | 0 | PRG-05C-C02 INDEPENDENT BROWSER CHECKS PASSED: 7 |
| `c02-cp068-browser-oprun-node22220` | 0 | 5 browser checks |
| `c02-cp068-browser-oprun-node22` | 0 | 5 browser checks |
| `prg05c-c01-browser-n5-oprun-node22220` | 0 | PRG-05C-C01 N5 SUCCESSOR BROWSER CHECKS PASSED: 6 |
| `prg05c-c01-browser-n5-oprun-node22` | 0 | PRG-05C-C01 N5 SUCCESSOR BROWSER CHECKS PASSED: 6 |
| `prg05c-c01-pack-identity-browser-oprun-node22220` | 0 | PRG-05C-C01 O1 GUIDANCE BROWSER CHECKS PASSED: 6 |
| `prg05c-c01-pack-identity-browser-oprun-node22` | 0 | PRG-05C-C01 O1 GUIDANCE BROWSER CHECKS PASSED: 6 |
| `modules` | 0 | 66 modules checked, 0 with problems. Details: qa/reports/modules.json |
| `audit` | 0 | found 0 vulnerabilities |
| `design` | 0 | Design catalogue up to date. |
| `smoke` | 0 | see command output |
| `site` | 0 | Public pages up to date (23). |
| `preservation` | 0 | see command output |

The first final-candidate plain rerun lost its log because its launcher was edited while Bash was still reading it. The launcher emitted exit 127 and the retained error. The next rerun used a separate immutable launcher. Manifest verification ran in a separate worktree at the final candidate.

The earlier build runs at `e1682c788b495fd5873a3ebb0247b91fe7ab1bd1` exited 1 (72/73 plain, 73/74 manifest) on the legacy stale-link error contract. The final change restored the changed-revision response without changing quote eligibility. The unchanged customer-links suite immediately passed 8/8 on Node 22.22.0, exit 0.

The historical characterisation also passed under Node 22.22.0 with one test, exit 0. Initial focused runs exposed missing frozen-tree and Litestream variables, then a missing stable line identifier in the application response. The full fixture configuration and stable line response corrected those runs. The earlier stock fixture initially prebound a row that was intended to test first-time binding refusal. The corrected fixture keeps that row unbound and independently checks protected-row immutability. Early browser attempts exposed a document opener selector, an ambiguous quantity locator and reused synthetic ABN. The positive successor scopes its selection and fixtures accordingly. The CP067 Arabic desktop timing-flake history remains open. The historical O1 route assertion is the approved exception. Both it and the passing six-route successor must be reported separately.

## Guard and release notes

The product-anchor path checks stock permissions within the revalidated owner command. Tenant and job identity are checked in stock fulfilment and Finance. Existing offer and response guards are in `src/server.js` near the job-offer and response handlers. Completion and booking reminders are covered in `src/pipeline.js` and `src/job-lifecycle.js`. Calendar, product support, selection and queue handling remain shared with the prior checkpoint. Current additions cover `src/business-ops.js`, `src/comms/receptionist-internal.js`, `src/comms/receptionist-knowledge.js`, `src/automation/routes.js` and the execution-time automated price handler in `src/automation/catalogue.js`. Dedicated Finance and payment relationships remain available. No activated candidate is claimed.

Retain the startup fence. E6 requires the proposed append-only schema decision. C3 retains Finance refusals for allocations lacking an approved financial contract. C2 durable replacement relations, C4, D1, D2, P1 and O4 remain separately gated. Full coverage claims require completed final-candidate verification and independent acceptance.

## Changed files since the previous publication

```text
M	.claude/project-memory/CHECKPOINTS.md
M	.claude/project-memory/PROGRESS.md
M	.claude/project-memory/SESSION_HANDOVER.md
M	SHA256SUMS.txt
A	docs/programme/CLAUDE-PRG05C-C02-BOUNDED-ACCEPTANCE.md
A	docs/programme/PRG05C-C02-CHECKPOINT-068.md
A	qa/programme/c02-bounded-browser.mjs
A	qa/programme/c02-bounded-characterisation.test.mjs
A	qa/programme/c02-bounded-independent.test.mjs
A	qa/programme/c02-cp068-browser.mjs
A	qa/programme/c02-cp068-operational.test.mjs
M	qa/programme/c02-durability-acceptance.test.mjs
M	saas/locale-core.js
M	saas/locale/ar.js
M	saas/locale/hi.js
M	saas/locale/ur.js
M	saas/workspace-finance-platform.js
M	saas/workspace-stock.js
M	scripts/c02-foundation.test.mjs
M	src/automation/catalogue.js
M	src/automation/routes.js
M	src/business-hub.js
M	src/business-ops.js
M	src/c02-billing-anchor.js
M	src/c02-commands.js
M	src/c02-commercial.js
M	src/c02-finance-readiness.js
M	src/c02-owner-routes.js
M	src/c02-stock.js
M	src/comms/receptionist-internal.js
M	src/comms/receptionist-knowledge.js
M	src/customer-links.js
M	src/finance/routes.js
M	src/finance/service.js
A	src/quote-acceptance.js
A	docs/programme/PRG05C-C02-CHECKPOINT-068-VERIFICATION.md
M	.claude/project-memory/CHECKPOINTS.md
M	.claude/project-memory/PROGRESS.md
```
