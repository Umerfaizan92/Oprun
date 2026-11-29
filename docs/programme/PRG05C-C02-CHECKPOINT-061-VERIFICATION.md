# Checkpoint 061 — Verification receipt

Branch `codex/prg05c-c02-ordinary-business-workflows-20261129`. This receipt is a documentation-only child of the exact executable candidate. Exact executable candidate `d650654f1c74fcbd909a8d3ec072784009c52845`. Design parent `9cee667e8443675a77046365c5f5bd3c9ea698c5`. Independent baseline `581198f6641c0c710ee0a3c4cb49afa2825a664b`. Prior accepted executable `aed7fcf2a2c6d99be1da849e550ec7a18e5af269`. See the [implementation and guard review](PRG05C-C02-CHECKPOINT-061.md).

## Scope

The evidence covers the isolated persistence and command foundation. It does not establish the full C02 operational acceptance matrix. Specifically, existing inventory writers are not cut over and operational C02 commands cannot be reached through the application. Service and hybrid transitions, invoice integration, operational exports and the workspace UI remain outstanding. The billing-anchor discriminator and rollout design require central approval. Production release is outside this checkpoint.

## Environment

Verification used the existing isolated locked-dependency trees. The test launcher cleared the environment and set PATH to the selected runtime and standard tool paths, HOME to the isolated results directory, SUPERPRO_SKIP_DOTENV=1 and LITESTREAM_BIN=/tmp/oprun-restore-tool/litestream. The historical financial groups alone explicitly opt in with NODE_ENV=test and OPRUN_TEST_STRIPE_COMPAT=1. Browser checks use the isolated Chromium installation. Initial invocations used the no-renderer fixture (ffmpeg-static returns null); renderer-dependent suites were rerun with the locked renderer installed. The initial 403 for Media Studio and the Reel Maker null renderer process error remain recorded separately. Both regular build invocations use Node 22.22.0 and leave NODE_ENV and OPRUN_TEST_STRIPE_COMPAT unset in the parent environment. The dependency audit uses npm registry access for advisory metadata only.

The Litestream executable was v0.3.13 with SHA-256 `bbd8b9baa5bd9ae35318bececace384247b71fed4269a3e3cb8a8ac3f6c957bb`. A separate synthetic probe reused the committed stock/command fixture, replicated to a local file target, restored to a new SQLite file, compared affected C02 tables with stock and audit rows, and verified that a restored fulfilment command replay returned its receipt without running the mutation. Populated restored databases still fail closed at web startup. A second disposable probe used two real Node processes and independent connections on a copied fixture. One of two competing 1.5-unit holds against 2 units committed. One of two competing deliveries against the winning line committed. The fixture retained one physical decrement, one fulfilment row, the expected 0.5-unit remaining hold, two success receipts and two business-refusal receipts. A third probe killed a Node process from inside an uncommitted hold and then killed another after commit before any acknowledgement. Independent reopening verified that the first left no hold, audit or receipt and that the second left exactly one of each. Replay returned the committed result. The probe scripts add no executable file to the checkpoint.

Locked package-lock.json SHA-256 `65432666bbea54a539f8a35af4da9da20356bc6980d640ed13bc0e67d130e721` matches the design parent. Historical fixture trees used exact commits: main `234f56d9818da0590d5dabf1a4fa7b7a8139a7dd`, PRG-04 `e8ee5228575d171c1667ec87c2b542df7e68864e`, PRG-05A `2c206a39fff174d59c8db74280201cf2f9794aa4`, PRG-05B `6e14a531094edd1a28f797eec3eed53ff04be574`, C01 foundation `177eec482dde12a8f80d8cf2a5c07dac98dac601`, C01 independent baseline `b16ddc364e1fa468a4a80166402d066cb4d44589` and defective C01 executable `0d22405892a9d2fc0be63c7486db5b0037b3e44d`.

An edit to the temporary launcher while it was active caused the shell to fall through after the final focus group and invoke a Finance UI process with the default Node 24 binary, which failed on the installed Node 22 SQLite ABI. The launcher then stopped with a shell syntax error. The logged Node 22 focus groups had already finished. The clean history and plain-build commands were launched separately. The versioned browser entries below are from independent isolated invocations.

## Actual results

Each runtime completed 223 mandatory regression executions (70 adaptive, 22 queue, 53 Finance, 15 foundation, 59 backend and 4 restore), including the four new committed C02 tests. This retains the accepted six-test onboarding overlap. No focus test failed, was cancelled, skipped or marked TODO. The 26 and 135 historical compatibility tests are separate from the production-path Finance runs.

| Group | Exit | Result |
|---|---:|---|
| adaptive-oprun-node22 | 0 | tests 70, pass 70, fail 0, cancelled 0, skipped 0, todo 0 |
| adaptive-oprun-node22220 | 0 | tests 70, pass 70, fail 0, cancelled 0, skipped 0, todo 0 |
| audit | 0 | 0 production advisories |
| backend-oprun-node22 | 0 | tests 59, pass 59, fail 0, cancelled 0, skipped 0, todo 0 |
| backend-oprun-node22220 | 0 | tests 59, pass 59, fail 0, cancelled 0, skipped 0, todo 0 |
| build-manifest | 0 | PASS 142 contract test files pass (694.3s); ALL CHECKS PASSED: 74/74 checks passed. |
| build-plain | 0 | PASS 142 contract test files pass (688.7s); ALL CHECKS PASSED: 73/73 checks passed. |
| c02-contention-oprun-node22 | 0 | tests 1, pass 1, fail 0, cancelled 0, skipped 0, todo 0 |
| c02-contention-oprun-node22220 | 0 | tests 1, pass 1, fail 0, cancelled 0, skipped 0, todo 0 |
| c02-crash-oprun-node22 | 0 | tests 1, pass 1, fail 0, cancelled 0, skipped 0, todo 0 |
| c02-crash-oprun-node22220 | 0 | tests 1, pass 1, fail 0, cancelled 0, skipped 0, todo 0 |
| c02-populated-litestream-oprun-node22 | 0 | tests 1, pass 1, fail 0, cancelled 0, skipped 0, todo 0 |
| c02-populated-litestream | 0 | tests 1, pass 1, fail 0, cancelled 0, skipped 0, todo 0 |
| design | 0 | Design catalogue up to date. |
| finance-oprun-node22 | 0 | tests 53, pass 53, fail 0, cancelled 0, skipped 0, todo 0 |
| finance-oprun-node22220 | 0 | tests 53, pass 53, fail 0, cancelled 0, skipped 0, todo 0 |
| finance-ui-oprun-node22 | 0 | PASS Founder Console: plan prices need approval; renewals, payment problems and revenue shown; 12 checks passed |
| finance-ui-oprun-node22220 | 0 | PASS Founder Console: plan prices need approval; renewals, payment problems and revenue shown; 12 checks passed |
| foundation-oprun-node22 | 0 | tests 15, pass 15, fail 0, cancelled 0, skipped 0, todo 0 |
| foundation-oprun-node22220 | 0 | tests 15, pass 15, fail 0, cancelled 0, skipped 0, todo 0 |
| historical135 | 0 | tests 135, pass 135, fail 0, cancelled 0, skipped 0, todo 0 |
| historical26 | 0 | tests 26, pass 26, fail 0, cancelled 0, skipped 0, todo 0 |
| manifest | 0 | > node scripts/verify-manifest.mjs; MANIFEST VERIFY PASSED: 1040 files. |
| memory | 0 | > node scripts/memory/validate.mjs; PROJECT MEMORY VALID: all files present, handover complete, task statuses consistent, no secrets. |
| modules | 0 | WORKS, PROVIDER NEEDED FOR LIVE USE  Reliability and backups; 66 modules checked, 0 with problems. Details: qa/reports/modules.json |
| onboarding-ui-oprun-node22 | 0 | PASS O1: owner recovery guidance in ar at 390px; ONBOARDING INTERVIEW UI PASSED: 24 |
| onboarding-ui-oprun-node22220 | 0 | PASS O1: owner recovery guidance in ar at 390px; ONBOARDING INTERVIEW UI PASSED: 24 |
| preservation | 0 | element ids: 927 → 927; PRESERVATION AUDIT PASSED: no unexpected routes, controls or identifiers removed. |
| prg05a-browser-independent-oprun-node22 | 0 | PASS en at 1280px: desktop proposal, consent, approval, history; corrected activities shown vs approved (D1-A observed); PRG-05A BROWSER CHECKS PASSED: 6 |
| prg05a-browser-independent-oprun-node22220 | 0 | PASS en at 1280px: desktop proposal, consent, approval, history; corrected activities shown vs approved (D1-A observed); PRG-05A BROWSER CHECKS PASSED: 6 |
| prg05a-reacceptance-browser-oprun-node22 | 0 | PASS ja 1280px: proposal controls fall back to English; PRG-05A REACCEPTANCE BROWSER CHECKS PASSED: 5 |
| prg05a-reacceptance-browser-oprun-node22220 | 0 | PASS ja 1280px: proposal controls fall back to English; PRG-05A REACCEPTANCE BROWSER CHECKS PASSED: 5 |
| prg05b-broader-browser-oprun-node22-normal-renderer | 0 | PASS ja 1280px: broader controls fall back to English; PRG-05B BROADER BROWSER CHECKS PASSED: 4 |
| prg05b-broader-browser-oprun-node22 | 1 | diff: 'simple'; } |
| prg05b-broader-browser-oprun-node22220-normal-renderer | 0 | PASS ja 1280px: broader controls fall back to English; PRG-05B BROADER BROWSER CHECKS PASSED: 4 |
| prg05b-broader-browser-oprun-node22220 | 1 | diff: 'simple'; } |
| prg05b-browser-independent-oprun-node22 | 0 | PASS ja 1280px: activation controls fall back to English; PRG-05B BROWSER CHECKS PASSED: 5 |
| prg05b-browser-independent-oprun-node22220 | 0 | PASS ja 1280px: activation controls fall back to English; PRG-05B BROWSER CHECKS PASSED: 5 |
| prg05c-c01-browser-n5-oprun-node22 | 0 | PASS ja 1280px: corrected controls fall back to English; PRG-05C-C01 N5 SUCCESSOR BROWSER CHECKS PASSED: 6 |
| prg05c-c01-browser-n5-oprun-node22220 | 0 | PASS ja 1280px: corrected controls fall back to English; PRG-05C-C01 N5 SUCCESSOR BROWSER CHECKS PASSED: 6 |
| prg05c-c01-pack-identity-browser-oprun-node22 | 0 | PASS ar 390px: ambiguous activity guidance names the activity identifier only; PRG-05C-C01 O1 GUIDANCE BROWSER CHECKS PASSED: 6 |
| prg05c-c01-pack-identity-browser-oprun-node22220 | 0 | PASS ar 390px: ambiguous activity guidance names the activity identifier only; PRG-05C-C01 O1 GUIDANCE BROWSER CHECKS PASSED: 6 |
| queue-oprun-node22 | 0 | tests 22, pass 22, fail 0, cancelled 0, skipped 0, todo 0 |
| queue-oprun-node22220 | 0 | tests 22, pass 22, fail 0, cancelled 0, skipped 0, todo 0 |
| reel-maker-ui-oprun-node22-normal-renderer | 0 | > node scripts/test-reel-maker-ui.mjs; Reel Maker UI: upload, suggest words, make reel, play, post draft, layouts and accessibility passed. |
| reel-maker-ui-oprun-node22 | 1 | }; Node.js v22.23.5 |
| reel-maker-ui-oprun-node22220-normal-renderer | 0 | > node scripts/test-reel-maker-ui.mjs; Reel Maker UI: upload, suggest words, make reel, play, post draft, layouts and accessibility passed. |
| reel-maker-ui-oprun-node22220 | 1 | }; Node.js v22.22.0 |
| restore-oprun-node22 | 0 | tests 4, pass 4, fail 0, cancelled 0, skipped 0, todo 0 |
| restore-oprun-node22220 | 0 | tests 4, pass 4, fail 0, cancelled 0, skipped 0, todo 0 |
| secrets | 0 | > node scripts/secret-scan.mjs; SECRET SCAN PASSED: 1021 tracked files checked for 13 kinds of credential. |
| site | 0 | > node scripts/build-site.mjs --check; Public pages up to date (23). |
| smoke | 0 | > node scripts/smoke-test.mjs; RUNTIME SMOKE TEST PASSED: server booted and core public/protected routes returned expected status codes. |
| ui-oprun-node22 | 0 | PASS no browser JavaScript exceptions; UI CHECKS PASSED: 37 |
| ui-oprun-node22220 | 0 | PASS no browser JavaScript exceptions; UI CHECKS PASSED: 37 |
| versions-oprun-node22 | 0 | v22.23.5; 11.19.1 |
| versions-oprun-node22220 | 0 | v22.22.0; 11.19.1 |

## Tenant sweeps

- plain: 520 routes, 4555 requests, 0 leaks, 0 changed foreign rows, 0 server errors.
- manifest: 520 routes, 4555 requests, 0 leaks, 0 changed foreign rows, 0 server errors.

## Commands

Launchers selected the runtime identified by the group suffix. Each focus group used a single test worker.

```bash
# adaptive-oprun-node22
env OPRUN_C01_DEFECTIVE_TREE=/workspace/Oprun-c55-manifest OPRUN_C01_INDEPENDENT_BASELINE_TREE=/workspace/Oprun-c55-review-base OPRUN_C01_BASELINE_TREE=/workspace/Oprun-c55-c01-base OPRUN_NO_RENDERER_TREE=/workspace/Oprun-c61-no-renderer OPRUN_PRG05B_FOUNDATION_TREE=/workspace/Oprun-c42-manifest OPRUN_MAIN_TREE=/workspace/Oprun-c38-main OPRUN_PRG05A_ORIGINAL_TREE=/workspace/Oprun-c38-manifest-final node --test --test-concurrency=1 scripts/c02-foundation.test.mjs scripts/workspace-pack-identity.test.mjs scripts/workspace-c01-refinements.test.mjs scripts/workspace-activity-context.test.mjs scripts/workspace-broader-activation.test.mjs scripts/workspace-activation.test.mjs scripts/workspace-adaptive-corrections.test.mjs scripts/workspace-adaptive.test.mjs scripts/onboarding-questions.test.mjs scripts/onboarding-interview.test.mjs scripts/onboarding-proposal.test.mjs scripts/localization.test.mjs scripts/localization-live.test.mjs qa/programme/prg05a-independent.test.mjs qa/programme/prg05a-reacceptance-independent.test.mjs qa/programme/prg05b-independent.test.mjs qa/programme/prg05b-broader-independent.test.mjs qa/programme/prg05c-c01-independent.test.mjs qa/programme/prg05c-c01-corrections-independent.test.mjs qa/programme/prg05c-c01-pack-identity-independent.test.mjs

# adaptive-oprun-node22220
env OPRUN_C01_DEFECTIVE_TREE=/workspace/Oprun-c55-manifest OPRUN_C01_INDEPENDENT_BASELINE_TREE=/workspace/Oprun-c55-review-base OPRUN_C01_BASELINE_TREE=/workspace/Oprun-c55-c01-base OPRUN_NO_RENDERER_TREE=/workspace/Oprun-c61-no-renderer OPRUN_PRG05B_FOUNDATION_TREE=/workspace/Oprun-c42-manifest OPRUN_MAIN_TREE=/workspace/Oprun-c38-main OPRUN_PRG05A_ORIGINAL_TREE=/workspace/Oprun-c38-manifest-final node --test --test-concurrency=1 scripts/c02-foundation.test.mjs scripts/workspace-pack-identity.test.mjs scripts/workspace-c01-refinements.test.mjs scripts/workspace-activity-context.test.mjs scripts/workspace-broader-activation.test.mjs scripts/workspace-activation.test.mjs scripts/workspace-adaptive-corrections.test.mjs scripts/workspace-adaptive.test.mjs scripts/onboarding-questions.test.mjs scripts/onboarding-interview.test.mjs scripts/onboarding-proposal.test.mjs scripts/localization.test.mjs scripts/localization-live.test.mjs qa/programme/prg05a-independent.test.mjs qa/programme/prg05a-reacceptance-independent.test.mjs qa/programme/prg05b-independent.test.mjs qa/programme/prg05b-broader-independent.test.mjs qa/programme/prg05c-c01-independent.test.mjs qa/programme/prg05c-c01-corrections-independent.test.mjs qa/programme/prg05c-c01-pack-identity-independent.test.mjs

# backend-oprun-node22
node --test --test-concurrency=1 scripts/tenant-isolation.test.mjs scripts/integration-tenant.test.mjs scripts/release-security.test.mjs scripts/db-schema.test.mjs scripts/country-rules.test.mjs scripts/module-rules.test.mjs scripts/onboarding-interview.test.mjs scripts/onboarding-proposal.test.mjs

# backend-oprun-node22220
node --test --test-concurrency=1 scripts/tenant-isolation.test.mjs scripts/integration-tenant.test.mjs scripts/release-security.test.mjs scripts/db-schema.test.mjs scripts/country-rules.test.mjs scripts/module-rules.test.mjs scripts/onboarding-interview.test.mjs scripts/onboarding-proposal.test.mjs

# c02-contention-oprun-node22
node --test --test-name-pattern="C02 guarded commands" /tmp/c61/race.test.mjs

# c02-contention-oprun-node22220
node --test --test-name-pattern="C02 guarded commands" /tmp/c61/race.test.mjs

# c02-crash-oprun-node22
node --test --test-name-pattern="C02 guarded commands" /tmp/c61/crash.test.mjs

# c02-crash-oprun-node22220
node --test --test-name-pattern="C02 guarded commands" /tmp/c61/crash.test.mjs

# c02-populated-litestream-oprun-node22
node --test --test-name-pattern="C02 guarded commands" /tmp/c61/populated.test.mjs

# c02-populated-litestream
node --test --test-name-pattern="C02 guarded commands" /tmp/c61/populated.test.mjs

# finance-oprun-node22
node --test --test-concurrency=1 qa/programme/prg03-final-acceptance-independent.test.mjs qa/programme/prg03-closure-acceptance.test.mjs qa/programme/prg03-closure-independent.test.mjs scripts/finance.test.mjs scripts/programme-payment-currency.test.mjs

# finance-oprun-node22220
node --test --test-concurrency=1 qa/programme/prg03-final-acceptance-independent.test.mjs qa/programme/prg03-closure-acceptance.test.mjs qa/programme/prg03-closure-independent.test.mjs scripts/finance.test.mjs scripts/programme-payment-currency.test.mjs

# finance-ui-oprun-node22
env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright npm run test:finance-ui

# finance-ui-oprun-node22220
env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright npm run test:finance-ui

# foundation-oprun-node22
env PRG04_ORIGINAL_TREE=/workspace/Oprun-c36-original node --test --test-concurrency=1 qa/programme/prg04-final-acceptance-independent.test.mjs scripts/workspace-configuration.test.mjs scripts/workspace-configuration-operability.test.mjs

# foundation-oprun-node22220
env PRG04_ORIGINAL_TREE=/workspace/Oprun-c36-original node --test --test-concurrency=1 qa/programme/prg04-final-acceptance-independent.test.mjs scripts/workspace-configuration.test.mjs scripts/workspace-configuration-operability.test.mjs

# historical135
env NODE_ENV=test OPRUN_TEST_STRIPE_COMPAT=1 node --test --test-concurrency=1 qa/programme/prg03-g1-g3-acceptance.test.mjs qa/programme/prg03-financial-corrections-acceptance.test.mjs qa/programme/queue-independent-review.test.mjs scripts/programme-queue-isolation.test.mjs scripts/finance.test.mjs scripts/programme-payment-currency.test.mjs scripts/country-rules.test.mjs scripts/db-schema.test.mjs scripts/release-security.test.mjs scripts/tenant-isolation.test.mjs

# historical26
env NODE_ENV=test OPRUN_TEST_STRIPE_COMPAT=1 node --test --test-concurrency=1 qa/programme/prg03-reacceptance-independent.test.mjs

# manifest
npm run verify:manifest

# memory
npm run memory:validate

# modules
env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright npm run verify:modules

# onboarding-ui-oprun-node22
env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright npm run test:onboarding-ui

# onboarding-ui-oprun-node22220
env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright npm run test:onboarding-ui

# preservation
node scripts/release-audit.mjs --base 234f56d9818da0590d5dabf1a4fa7b7a8139a7dd --json /tmp/c61/results/preservation.json

# prg05a-browser-independent-oprun-node22
env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright node qa/programme/prg05a-browser-independent.mjs

# prg05a-browser-independent-oprun-node22220
env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright node qa/programme/prg05a-browser-independent.mjs

# prg05a-reacceptance-browser-oprun-node22
env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright node qa/programme/prg05a-reacceptance-browser.mjs

# prg05a-reacceptance-browser-oprun-node22220
env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright node qa/programme/prg05a-reacceptance-browser.mjs

# prg05b-broader-browser-oprun-node22-normal-renderer
node qa/programme/prg05b-broader-browser.mjs

# prg05b-broader-browser-oprun-node22
env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright node qa/programme/prg05b-broader-browser.mjs

# prg05b-broader-browser-oprun-node22220-normal-renderer
node qa/programme/prg05b-broader-browser.mjs

# prg05b-broader-browser-oprun-node22220
env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright node qa/programme/prg05b-broader-browser.mjs

# prg05b-browser-independent-oprun-node22
env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright node qa/programme/prg05b-browser-independent.mjs

# prg05b-browser-independent-oprun-node22220
env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright node qa/programme/prg05b-browser-independent.mjs

# prg05c-c01-browser-n5-oprun-node22
env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright node qa/programme/prg05c-c01-browser-n5.mjs

# prg05c-c01-browser-n5-oprun-node22220
env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright node qa/programme/prg05c-c01-browser-n5.mjs

# prg05c-c01-pack-identity-browser-oprun-node22
env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright node qa/programme/prg05c-c01-pack-identity-browser.mjs

# prg05c-c01-pack-identity-browser-oprun-node22220
env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright node qa/programme/prg05c-c01-pack-identity-browser.mjs

# queue-oprun-node22
node --test --test-concurrency=1 qa/programme/queue-independent-review.test.mjs scripts/programme-queue-isolation.test.mjs

# queue-oprun-node22220
node --test --test-concurrency=1 qa/programme/queue-independent-review.test.mjs scripts/programme-queue-isolation.test.mjs

# reel-maker-ui-oprun-node22-normal-renderer
npm run test:reel-maker-ui

# reel-maker-ui-oprun-node22
env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright npm run test:reel-maker-ui

# reel-maker-ui-oprun-node22220-normal-renderer
npm run test:reel-maker-ui

# reel-maker-ui-oprun-node22220
env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright npm run test:reel-maker-ui

# restore-oprun-node22
env OPRUN_MAIN_TREE=/workspace/Oprun-c38-main node --test --test-concurrency=1 scripts/restore-drill.test.mjs qa/programme/combined-backend-restore.test.mjs qa/programme/combined-acceptance-independent.test.mjs

# restore-oprun-node22220
env OPRUN_MAIN_TREE=/workspace/Oprun-c38-main node --test --test-concurrency=1 scripts/restore-drill.test.mjs qa/programme/combined-backend-restore.test.mjs qa/programme/combined-acceptance-independent.test.mjs

# secrets
npm run security:secrets

# site
npm run check:site

# smoke
npm run smoke:test

# ui-oprun-node22
env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright npm run test:ui

# ui-oprun-node22220
env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright npm run test:ui

# versions-oprun-node22
bash -c node\ --version\ \&\&\ npm\ --version

# versions-oprun-node22220
bash -c node\ --version\ \&\&\ npm\ --version

# build-plain
npm test

# build-manifest
npm test -- --manifest

# design
node scripts/build-design-catalogue.mjs --check

# audit
npm audit --omit=dev --json --fetch-retries=0 --cache /tmp/c61/npm-cache
```

## CP060 acceptance coverage

The following rows use CP060's document-local case numbers. Regression results check previously accepted behaviour independently of C02 completeness.

| Cases | Evidence on this candidate | Outstanding |
|---|---|---|
| 01–03 | Product hold and delivery primitive runs at an already seeded confirmed order. | Complete service, product and hybrid lifecycles, confirmed quotation integration and billing. |
| 04 | Exact whole and fractional quantities, quantum rejection, legacy conversion and overflow. | Live enrolment and full existing movement cutover. |
| 05–06 | Competing independent SQLite connection produces retryable busy without a receipt. Two-process synthetic hold and delivery races produce exactly one winner each. | Multi-SKU rollback and competing live legacy consumption. |
| 07–09 | Canonical replay, conflicting fingerprint, visibility recheck, refusal rollback, partial delivery and cancellation, repeat observations, recount recovery. | Additional actor and cross-tenant replay cases, order-line billing and full mixed-writer observations. |
| 10–11 | Existing legacy regression and current approved attribution with stale and quarantine checks; existing identity history regression retained. | Unified legacy writer guard, costing and immutable commercial snapshot creation. |
| 12–14 | Existing PRG-03 regressions retained. | C02 draft rewrites, invoice deduplication, progress/deposit gates, discount and ruleset review. |
| 15–16 | Foreign attribution and mismatched local remedy source rejection, schema FKs and rechecked adapter visibility. | Complete endpoint and revoked-grant coverage, staff operation-level authorisation and owner export. |
| 17–18 | SQLite rollback on injected exception and real process interruption before and after commit, local Litestream restore and replay, schema upgrade, drift, partial install and startup fence. | Invoice replay and deployment writer fence. |
| 19–20 | Internal owner-only local remedy escalation, private audit/receipt exclusion and no linked external operation; C01 descriptive capability controls preserved. | Operational API, UI, export and complete cross-programme side-effect checks. |

## Changed files

- `.claude/project-memory/SESSION_HANDOVER.md`
- `SHA256SUMS.txt`
- `docs/programme/PRG05C-C02-CHECKPOINT-061.md`
- `scripts/c02-foundation.test.mjs`
- `src/c02-attribution.js`
- `src/c02-commands.js`
- `src/c02-quantity.js`
- `src/c02-remedy.js`
- `src/c02-schema.js`
- `src/c02-schema.sql`
- `src/c02-stock.js`
- `src/server.js`
- `src/workspace-configuration.js`
- `src/workspace-identity-history.js`
- `docs/programme/PRG05C-C02-CHECKPOINT-061-VERIFICATION.md`

No independent test or reviewer report changed. The checkpoint publication adds this receipt and refreshes the manifest.
