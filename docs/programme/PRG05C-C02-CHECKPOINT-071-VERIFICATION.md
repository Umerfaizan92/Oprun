# CP071 verification receipt

The tested candidate is `121979b1c90c277d9572202ae63ae6e2bc406844`. This publication adds evidence on `codex/prg05c-c02-ordinary-business-workflows-20261129`. Claude's exact review ancestor is `6de651cdb642c15f373650b8a6dd2d2d194eef95`. The preservation comparison covered all tracked CP070 reviewer files, report and evidence.

## Environment and commands

Node 22.22.0 and 22.23.5, npm 11.19.1, local synthetic SQLite databases and Litestream v0.3.13. Compatibility flags were unset in the parent. Build launchers used `env -i`, `SUPERPRO_SKIP_DOTENV=1`, `HOME=/tmp/c71`, separate RAM-backed temporary directories and separate worktrees for the initial reruns. Final full builds used fresh scratch directories under /tmp in the tested worktree. The build launcher additionally supplied `LITESTREAM_BIN=/tmp/oprun-restore-tool/litestream` and selected Node 22.22.0 using the explicit path `/tmp/oprun-node22220/node_modules/.bin`. The equivalent Node 22.23.5 suite used `/tmp/oprun-node22/node_modules/.bin`. Browser commands used `PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright`. A test-only IPC listener notification replaces HTTP-based readiness attestation. No process served a production database or used a live provider account.

```bash
npm test
npm test -- --manifest
npm run verify:modules
npm audit --omit=dev
node scripts/build-design-catalogue.mjs --check
node --test --test-concurrency=1 qa/programme/c02-v5-independent.test.mjs
env OPRUN_C01_ACCEPTED_TREE=/workspace/Oprun-c57-manifest OPRUN_C02_V5_TREE=/workspace/Oprun-c68-modules OPRUN_C02_V3_TREE=/workspace/Oprun-c65-v3 OPRUN_C01_DEFECTIVE_TREE=/workspace/Oprun-c55-manifest OPRUN_C01_INDEPENDENT_BASELINE_TREE=/workspace/Oprun-c55-review-base OPRUN_C01_BASELINE_TREE=/workspace/Oprun-c55-c01-base OPRUN_NO_RENDERER_TREE=/workspace/Oprun-c66-no-renderer OPRUN_PRG05B_FOUNDATION_TREE=/workspace/Oprun-c42-manifest OPRUN_MAIN_TREE=/workspace/Oprun-c38-main OPRUN_PRG05A_ORIGINAL_TREE=/workspace/Oprun-c38-manifest-final node --test --test-concurrency=1 qa/programme/c02-v6-migration.test.mjs qa/programme/c02-cp068-operational.test.mjs scripts/c02-foundation.test.mjs qa/programme/c02-durability-acceptance.test.mjs qa/programme/c02-v4-acceptance.test.mjs qa/programme/c02-operational-invoice.test.mjs qa/programme/c02-route-preservation.test.mjs scripts/workspace-pack-identity.test.mjs scripts/workspace-c01-refinements.test.mjs scripts/workspace-activity-context.test.mjs scripts/workspace-broader-activation.test.mjs scripts/workspace-activation.test.mjs scripts/workspace-adaptive-corrections.test.mjs scripts/workspace-adaptive.test.mjs scripts/onboarding-questions.test.mjs scripts/onboarding-interview.test.mjs scripts/onboarding-proposal.test.mjs scripts/localization.test.mjs scripts/localization-live.test.mjs qa/programme/prg05a-independent.test.mjs qa/programme/prg05a-reacceptance-independent.test.mjs qa/programme/prg05b-independent.test.mjs qa/programme/prg05b-broader-independent.test.mjs qa/programme/prg05c-c01-independent.test.mjs qa/programme/prg05c-c01-corrections-independent.test.mjs qa/programme/prg05c-c01-pack-identity-independent.test.mjs
node --test --test-concurrency=1 scripts/tenant-isolation.test.mjs scripts/integration-tenant.test.mjs scripts/release-security.test.mjs scripts/db-schema.test.mjs scripts/country-rules.test.mjs scripts/module-rules.test.mjs scripts/onboarding-interview.test.mjs scripts/onboarding-proposal.test.mjs
node qa/programme/c02-v6-browser.mjs
node --test --test-concurrency=1 qa/programme/prg03-final-acceptance-independent.test.mjs qa/programme/prg03-closure-acceptance.test.mjs qa/programme/prg03-closure-independent.test.mjs scripts/finance.test.mjs scripts/programme-payment-currency.test.mjs
node --test --test-concurrency=1 scripts/customer-links.test.mjs scripts/c02-foundation.test.mjs qa/programme/c02-v6-migration.test.mjs qa/programme/c02-cp068-operational.test.mjs qa/programme/c02-v4-acceptance.test.mjs qa/programme/c02-route-preservation.test.mjs qa/programme/c02-durability-acceptance.test.mjs qa/programme/c02-operational-invoice.test.mjs
env PRG04_ORIGINAL_TREE=/workspace/Oprun-c36-original node --test --test-concurrency=1 qa/programme/prg04-final-acceptance-independent.test.mjs scripts/workspace-configuration.test.mjs scripts/workspace-configuration-operability.test.mjs
node qa/programme/prg05c-c01-browser-n5.mjs
node qa/programme/prg05c-c01-pack-identity-browser.mjs
node --test --test-concurrency=1 qa/programme/c02-c2c3-design-review.test.mjs
node qa/programme/c02-v5-browser.mjs
node --test --test-concurrency=1 qa/programme/c02-bounded-v5-successor.test.mjs
node --test --test-concurrency=1 qa/programme/queue-independent-review.test.mjs scripts/programme-queue-isolation.test.mjs
env OPRUN_MAIN_TREE=/workspace/Oprun-c38-main node --test --test-concurrency=1 scripts/restore-drill.test.mjs qa/programme/combined-backend-restore.test.mjs qa/programme/combined-acceptance-independent.test.mjs
node qa/programme/c02-operational-browser.mjs
bash -c node\ --version\ \&\&\ npm\ --version
npm run verify:manifest
npm run memory:validate
node scripts/release-audit.mjs --base 234f56d9818da0590d5dabf1a4fa7b7a8139a7dd --json /tmp/c68/preservation.json
npm run security:secrets
npm run check:site
npm run smoke:test
```

The v5 reviewer fixture ran at `6de651cdb642c15f373650b8a6dd2d2d194eef95`, with the exact CP068 executable source archived into the isolated v4 fixture and the existing v3 tree at `be97ef7`. The full original v4 suite remains historical. The original v5 workflow reproduced B3 before the separately owned v6 browser corrected the behaviour. No further version exception is assumed.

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

**Node 22.22.0.** 241 tests, 240 pass, 1 fail, 0 skipped, 0 todo. 235 distinct TAP titles. Repeated titles: `answers are saved one by one, corrected, resumed and finished; nothing in the workspace changes` (2), `every question has text in English, Hindi, Urdu and Arabic, and the page loads the interview` (2), `proposal helpers` (2), `nothing changes until the owner approves with consent; the consent is recorded` (2), `declining changes nothing` (2), `five industries get a fitting proposal from plain answers` (2).

**Node 22.23.5.** 241 tests, 240 pass, 1 fail, 0 skipped, 0 todo. 235 distinct TAP titles. Repeated titles: `answers are saved one by one, corrected, resumed and finished; nothing in the workspace changes` (2), `every question has text in English, Hindi, Urdu and Arabic, and the page loads the interview` (2), `proposal helpers` (2), `nothing changes until the owner approves with consent; the consent is recorded` (2), `declining changes nothing` (2), `five industries get a fitting proposal from plain answers` (2).

Repeated titles are traceable to the named matrix files. Targeted and historical runs below overlap the matrix and are kept separate. The unchanged historical O1 broad assertion and the mandatory route successor are distinct results.

| Check | Exit | Evidence |
| --- | ---: | --- |
| `focused-current-oprun-node22220` | 0 | 30 tests, 30 pass, 0 fail, 0 skipped, 0 todo |
| `browser-v6-oprun-node22220` | 0 | PRG-05C-C02 V6 CORRECTED BROWSER CHECKS PASSED: 7 |
| `stock-browser-oprun-node22220` | 0 | 4 browser checks |
| `n5-oprun-node22220` | 0 | PRG-05C-C01 N5 SUCCESSOR BROWSER CHECKS PASSED: 6 |
| `o1-ui-oprun-node22220` | 0 | PRG-05C-C01 O1 GUIDANCE BROWSER CHECKS PASSED: 6 |
| `customer-browser-oprun-node22220` | 0 | 1 browser checks |
| `supplemental-oprun-node22220` | 0 | 2 tests, 2 pass, 0 fail, 0 skipped, 0 todo |
| `focused-current-oprun-node22` | 0 | 30 tests, 30 pass, 0 fail, 0 skipped, 0 todo |
| `browser-v6-oprun-node22` | 0 | PRG-05C-C02 V6 CORRECTED BROWSER CHECKS PASSED: 7 |
| `stock-browser-oprun-node22` | 0 | 4 browser checks |
| `n5-oprun-node22` | 0 | PRG-05C-C01 N5 SUCCESSOR BROWSER CHECKS PASSED: 6 |
| `o1-ui-oprun-node22` | 0 | PRG-05C-C01 O1 GUIDANCE BROWSER CHECKS PASSED: 6 |
| `customer-browser-oprun-node22` | 0 | 1 browser checks |
| `supplemental-oprun-node22` | 0 | 2 tests, 2 pass, 0 fail, 0 skipped, 0 todo |

| Check | Exit | Evidence |
| --- | ---: | --- |
| `pinned-design-oprun-node22220` | 0 | 2 tests, 2 pass, 0 fail, 0 skipped, 0 todo |
| `pinned-v5-browser-oprun-node22220` | 0 | PRG-05C-C02 V5 INDEPENDENT BROWSER CHECKS PASSED: 7 |
| `pinned-v5-successor-oprun-node22220` | 0 | 7 tests, 7 pass, 0 fail, 0 skipped, 0 todo |
| `pinned-v5-independent-oprun-node22220` | 0 | 6 tests, 6 pass, 0 fail, 0 skipped, 0 todo |
| `pinned-design-oprun-node22` | 0 | 2 tests, 2 pass, 0 fail, 0 skipped, 0 todo |
| `pinned-v5-browser-oprun-node22` | 0 | PRG-05C-C02 V5 INDEPENDENT BROWSER CHECKS PASSED: 7 |
| `pinned-v5-successor-oprun-node22` | 0 | 7 tests, 7 pass, 0 fail, 0 skipped, 0 todo |
| `pinned-v5-independent-oprun-node22` | 0 | 6 tests, 6 pass, 0 fail, 0 skipped, 0 todo |

| Check | Exit | Evidence |
| --- | ---: | --- |
| `build-plain-enospc` | 1 | VERIFICATION FAILED: 72/73 checks passed. |
| `build-plain-tmpfs` | 1 | VERIFICATION FAILED: 72/73 checks passed. |
| `build-manifest-tmpfs` | 1 | VERIFICATION FAILED: 73/74 checks passed. |
| `build-plain-clean` | 0 | ALL CHECKS PASSED: 73/73 checks passed. |
| `build-manifest-clean` | 0 | ALL CHECKS PASSED: 73/73 checks passed. |
| `build-manifest-forwarded-clean` | 0 | ALL CHECKS PASSED: 74/74 checks passed. |
| `modules` | 0 | 66 modules checked, 0 with problems. Details: qa/reports/modules.json |
| `modules-tmpfs` | 0 | 66 modules checked, 0 with problems. Details: qa/reports/modules.json |
| `manifest` | 0 | MANIFEST VERIFY PASSED: 1095 files. |
| `secrets` | 0 | SECRET SCAN PASSED: 1076 tracked files checked for 13 kinds of credential. |
| `memory` | 0 | PROJECT MEMORY VALID: all files present, handover complete, task statuses consistent, no secrets. |
| `preservation` | 0 | See command exit |
| `site` | 0 | Public pages up to date (23). |
| `smoke` | 0 | See command exit |
| `design` | 0 | Design catalogue up to date. |
| `audit` | 0 | found 0 vulnerabilities |

## Initial failures and reruns

The first schema attempt omitted the automatically dropped v5 receipt-table immutability triggers. The migration now restores them before verifying the exact schema. The initial fixed-discount INSERT had one fewer placeholder than the reconciliation header. The corrected route suite verified draft creation, historical abandonment, new draft creation, approval, issuance and rejection of further allocation. The initial readiness design exposed a test-mode HTTP marker and caused isolated production-mode tests to time out. It was replaced by private IPC attestation. That candidate's full runs were stopped and their provisional results are unavailable as final-candidate evidence. The focused IPC rerun passed both the occupied-port scenario and the production-mode suite. The mechanism's relationship to earlier voice and onboarding failures remains unconfirmed.

The first full plain check reached 72/73 and exited 1 when two unrelated contract tests hit ENOSPC in the overlay temp directory. The matching overlay manifest run was stopped before its final status. The first reruns moved scratch to RAM-backed storage, which is outside the intentional /tmp boundary enforced by the preview contract. The final reruns used separate freshly allocated directories under /tmp and ran sequentially. The first clean manifest invocation omitted npm’s argument separator, so npm ran the ordinary 73-check build and warned that it did not recognise the option. The final manifest invocation used npm test -- --manifest. All runs used the same executable.

The supplemental test harness exercises correction and abandonment contention on two independent SQLite connections and replay after an online SQLite backup. The first supplemental attempt assumed one conflict could only be expressed as HTTP-style 409 and omitted the route envelope's data field. The losing approval may instead fail visibility after a concurrent abandonment, and the corrected assertions verify that behaviour. Core Litestream restore results remain separate. The supplemental browser check exercises both product and service entries in the customer directory. Supplemental files are included in the publication as regression evidence against the exact tested executable.

Previous billing remains a conservative Finance refusal. The B3 browser retries and runtime preservation checks do not establish independent reacceptance. The populated startup fence remains active.

## Changed files since the independent ancestor

```text
M	SHA256SUMS.txt
A	docs/programme/PRG05C-C02-CHECKPOINT-071.md
M	qa/programme/c02-cp068-operational.test.mjs
M	qa/programme/c02-operational-browser.mjs
M	qa/programme/c02-operational-invoice.test.mjs
M	qa/programme/c02-v4-acceptance.test.mjs
A	qa/programme/c02-v6-browser.mjs
A	qa/programme/c02-v6-migration.test.mjs
M	saas/locale-core.js
M	saas/locale/ar.js
M	saas/locale/hi.js
M	saas/locale/ur.js
M	saas/workspace-customers.js
M	saas/workspace-finance-platform.js
M	scripts/c02-foundation.test.mjs
M	scripts/test-server.mjs
M	src/business-hub.js
M	src/c02-commands.js
A	src/c02-commercial-v6.sql
M	src/c02-commercial.js
M	src/c02-finance-readiness.js
M	src/c02-owner-routes.js
M	src/c02-schema.js
M	src/customer-links.js
M	src/finance/routes.js
M	src/finance/service.js
M	src/quote-acceptance.js
M	src/saas-platform.js
M	src/server.js
A	docs/programme/PRG05C-C02-CHECKPOINT-071-VERIFICATION.md
M	qa/programme/c02-operational-invoice.test.mjs (supplemental contention and backup)
M	qa/programme/c02-cp068-browser.mjs (supplemental customer history)
M	.claude/project-memory/CHECKPOINTS.md
M	.claude/project-memory/PROGRESS.md
```
