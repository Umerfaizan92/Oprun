# Checkpoint 062 — Verification receipt

Exact executable `247888bc3142614c2e77f6e65a45575761c41e96`. Published foundation `86ea508d6880e190196322814e4c104a31a26363`. Independent baseline `581198f6641c0c710ee0a3c4cb49afa2825a664b`. The checkpoint is a documentation-only child of the exact executable. [Scope and operational dependencies](PRG05C-C02-CHECKPOINT-062.md)

## Environment

Node 22.22.0 and 22.23.5, npm 11.19.1 and the existing lockfile installation. Lockfile, production configuration and payment code were unchanged. Focus, browser and build launchers used isolated shell environments with NODE_ENV and OPRUN_TEST_STRIPE_COMPAT unset in the parent. The existing build runner independently sets NODE_ENV=test in test subprocesses. Synthetic fixtures used HOME=/tmp/c62, SUPERPRO_SKIP_DOTENV=1, an explicit versioned Node path or a runtime-specific PATH, and LITESTREAM_BIN=/tmp/oprun-restore-tool/litestream where needed. The browser path was /tmp/oprun-playwright. The normal renderer and renderer-unavailable test trees were separate and used the same source commit. [Historical fixture tree provenance and CP061 initial-run failures](PRG05C-C02-CHECKPOINT-061-VERIFICATION.md)

## Results

| Check | Exit | Result |
|---|---:|---|
| adaptive-oprun-node22 | 0 | tests 71, pass 71, fail 0, cancelled 0, skipped 0, todo 0 |
| adaptive-oprun-node22220 | 0 | tests 71, pass 71, fail 0, cancelled 0, skipped 0, todo 0 |
| audit | 0 | Zero production advisories |
| backend-oprun-node22 | 0 | tests 59, pass 59, fail 0, cancelled 0, skipped 0, todo 0 |
| backend-oprun-node22220 | 0 | tests 59, pass 59, fail 0, cancelled 0, skipped 0, todo 0 |
| build-manifest | 0 | PASS 142 contract test files pass (713.0s) / ALL CHECKS PASSED: 74/74 checks passed. |
| build-plain | 0 | PASS 142 contract test files pass (720.1s) / ALL CHECKS PASSED: 73/73 checks passed. |
| candidate-oprun-node22 | 0 | tests 26, pass 26, fail 0, cancelled 0, skipped 0, todo 0 |
| candidate-oprun-node22220 | 0 | tests 26, pass 26, fail 0, cancelled 0, skipped 0, todo 0 |
| design | 0 | Design catalogue up to date. |
| finance-oprun-node22 | 0 | tests 53, pass 53, fail 0, cancelled 0, skipped 0, todo 0 |
| finance-oprun-node22220 | 0 | tests 53, pass 53, fail 0, cancelled 0, skipped 0, todo 0 |
| foundation-oprun-node22 | 0 | tests 15, pass 15, fail 0, cancelled 0, skipped 0, todo 0 |
| foundation-oprun-node22220 | 0 | tests 15, pass 15, fail 0, cancelled 0, skipped 0, todo 0 |
| manifest | 0 | > node scripts/verify-manifest.mjs / MANIFEST VERIFY PASSED: 1044 files. |
| memory | 0 | > node scripts/memory/validate.mjs / PROJECT MEMORY VALID: all files present, handover complete, task statuses consistent, no secrets. |
| modules | 0 | WORKS, PROVIDER NEEDED FOR LIVE USE  Reliability and backups / 66 modules checked, 0 with problems. Details: qa/reports/modules.json |
| preservation | 0 |   element ids: 927 → 927 / PRESERVATION AUDIT PASSED: no unexpected routes, controls or identifiers removed. |
| prg05b-broader-browser-oprun-node22 | 0 | PASS ja 1280px: broader controls fall back to English / PRG-05B BROADER BROWSER CHECKS PASSED: 4 |
| prg05b-broader-browser-oprun-node22220 | 0 | PASS ja 1280px: broader controls fall back to English / PRG-05B BROADER BROWSER CHECKS PASSED: 4 |
| prg05c-c01-browser-n5-oprun-node22 | 0 | PASS ja 1280px: corrected controls fall back to English / PRG-05C-C01 N5 SUCCESSOR BROWSER CHECKS PASSED: 6 |
| prg05c-c01-browser-n5-oprun-node22220 | 0 | PASS ja 1280px: corrected controls fall back to English / PRG-05C-C01 N5 SUCCESSOR BROWSER CHECKS PASSED: 6 |
| prg05c-c01-pack-identity-browser-oprun-node22 | 0 | PASS ar 390px: ambiguous activity guidance names the activity identifier only / PRG-05C-C01 O1 GUIDANCE BROWSER CHECKS PASSED: 6 |
| prg05c-c01-pack-identity-browser-oprun-node22220 | 0 | PASS ar 390px: ambiguous activity guidance names the activity identifier only / PRG-05C-C01 O1 GUIDANCE BROWSER CHECKS PASSED: 6 |
| queue-oprun-node22 | 0 | tests 22, pass 22, fail 0, cancelled 0, skipped 0, todo 0 |
| queue-oprun-node22220 | 0 | tests 22, pass 22, fail 0, cancelled 0, skipped 0, todo 0 |
| reel-maker-ui-oprun-node22 | 0 | Reel Maker UI: upload, suggest words, make reel, play, post draft, layouts and accessibility passed. |
| reel-maker-ui-oprun-node22220 | 0 | Reel Maker UI: upload, suggest words, make reel, play, post draft, layouts and accessibility passed. |
| restore-oprun-node22 | 0 | tests 4, pass 4, fail 0, cancelled 0, skipped 0, todo 0 |
| restore-oprun-node22220 | 0 | tests 4, pass 4, fail 0, cancelled 0, skipped 0, todo 0 |
| secrets | 0 | > node scripts/secret-scan.mjs / SECRET SCAN PASSED: 1025 tracked files checked for 13 kinds of credential. |
| site | 0 | > node scripts/build-site.mjs --check / Public pages up to date (23). |
| smoke | 0 | > node scripts/smoke-test.mjs / RUNTIME SMOKE TEST PASSED: server booted and core public/protected routes returned expected status codes. |
| versions-oprun-node22 | 0 | v22.23.5 / 11.19.1 |
| versions-oprun-node22220 | 0 | v22.22.0 / 11.19.1 |

## Tenant sweeps

- plain: 520 routes, 4555 requests, 0 leaks, 0 changed foreign rows, 0 server errors.
- manifest: 520 routes, 4555 requests, 0 leaks, 0 changed foreign rows, 0 server errors.

## Commands

The matrix uses the historical groups and includes one additional durability execution. The existing six-test onboarding overlap remains. The focused 26-test groups overlap the matrix and are reported separately. CP060 case 07 (command replay), case 17 (durability) and case 18 (startup) are covered only for the isolated foundation. Product classification and service reminder suppression cover part of the additional CP061 billing requirements. The end-to-end cases for service, product and hybrid workflows, live stock writers, Finance billing and exports have no acceptance claim.

```bash
# adaptive-oprun-node22
env OPRUN_C01_DEFECTIVE_TREE=/workspace/Oprun-c55-manifest OPRUN_C01_INDEPENDENT_BASELINE_TREE=/workspace/Oprun-c55-review-base OPRUN_C01_BASELINE_TREE=/workspace/Oprun-c55-c01-base OPRUN_NO_RENDERER_TREE=/workspace/Oprun-c62-no-renderer OPRUN_PRG05B_FOUNDATION_TREE=/workspace/Oprun-c42-manifest OPRUN_MAIN_TREE=/workspace/Oprun-c38-main OPRUN_PRG05A_ORIGINAL_TREE=/workspace/Oprun-c38-manifest-final node --test --test-concurrency=1 scripts/c02-foundation.test.mjs qa/programme/c02-durability-acceptance.test.mjs scripts/workspace-pack-identity.test.mjs scripts/workspace-c01-refinements.test.mjs scripts/workspace-activity-context.test.mjs scripts/workspace-broader-activation.test.mjs scripts/workspace-activation.test.mjs scripts/workspace-adaptive-corrections.test.mjs scripts/workspace-adaptive.test.mjs scripts/onboarding-questions.test.mjs scripts/onboarding-interview.test.mjs scripts/onboarding-proposal.test.mjs scripts/localization.test.mjs scripts/localization-live.test.mjs qa/programme/prg05a-independent.test.mjs qa/programme/prg05a-reacceptance-independent.test.mjs qa/programme/prg05b-independent.test.mjs qa/programme/prg05b-broader-independent.test.mjs qa/programme/prg05c-c01-independent.test.mjs qa/programme/prg05c-c01-corrections-independent.test.mjs qa/programme/prg05c-c01-pack-identity-independent.test.mjs
# adaptive-oprun-node22220
env OPRUN_C01_DEFECTIVE_TREE=/workspace/Oprun-c55-manifest OPRUN_C01_INDEPENDENT_BASELINE_TREE=/workspace/Oprun-c55-review-base OPRUN_C01_BASELINE_TREE=/workspace/Oprun-c55-c01-base OPRUN_NO_RENDERER_TREE=/workspace/Oprun-c62-no-renderer OPRUN_PRG05B_FOUNDATION_TREE=/workspace/Oprun-c42-manifest OPRUN_MAIN_TREE=/workspace/Oprun-c38-main OPRUN_PRG05A_ORIGINAL_TREE=/workspace/Oprun-c38-manifest-final node --test --test-concurrency=1 scripts/c02-foundation.test.mjs qa/programme/c02-durability-acceptance.test.mjs scripts/workspace-pack-identity.test.mjs scripts/workspace-c01-refinements.test.mjs scripts/workspace-activity-context.test.mjs scripts/workspace-broader-activation.test.mjs scripts/workspace-activation.test.mjs scripts/workspace-adaptive-corrections.test.mjs scripts/workspace-adaptive.test.mjs scripts/onboarding-questions.test.mjs scripts/onboarding-interview.test.mjs scripts/onboarding-proposal.test.mjs scripts/localization.test.mjs scripts/localization-live.test.mjs qa/programme/prg05a-independent.test.mjs qa/programme/prg05a-reacceptance-independent.test.mjs qa/programme/prg05b-independent.test.mjs qa/programme/prg05b-broader-independent.test.mjs qa/programme/prg05c-c01-independent.test.mjs qa/programme/prg05c-c01-corrections-independent.test.mjs qa/programme/prg05c-c01-pack-identity-independent.test.mjs
# backend-oprun-node22
node --test --test-concurrency=1 scripts/tenant-isolation.test.mjs scripts/integration-tenant.test.mjs scripts/release-security.test.mjs scripts/db-schema.test.mjs scripts/country-rules.test.mjs scripts/module-rules.test.mjs scripts/onboarding-interview.test.mjs scripts/onboarding-proposal.test.mjs
# backend-oprun-node22220
node --test --test-concurrency=1 scripts/tenant-isolation.test.mjs scripts/integration-tenant.test.mjs scripts/release-security.test.mjs scripts/db-schema.test.mjs scripts/country-rules.test.mjs scripts/module-rules.test.mjs scripts/onboarding-interview.test.mjs scripts/onboarding-proposal.test.mjs
# finance-oprun-node22
node --test --test-concurrency=1 qa/programme/prg03-final-acceptance-independent.test.mjs qa/programme/prg03-closure-acceptance.test.mjs qa/programme/prg03-closure-independent.test.mjs scripts/finance.test.mjs scripts/programme-payment-currency.test.mjs
# finance-oprun-node22220
node --test --test-concurrency=1 qa/programme/prg03-final-acceptance-independent.test.mjs qa/programme/prg03-closure-acceptance.test.mjs qa/programme/prg03-closure-independent.test.mjs scripts/finance.test.mjs scripts/programme-payment-currency.test.mjs
# foundation-oprun-node22
env PRG04_ORIGINAL_TREE=/workspace/Oprun-c36-original node --test --test-concurrency=1 qa/programme/prg04-final-acceptance-independent.test.mjs scripts/workspace-configuration.test.mjs scripts/workspace-configuration-operability.test.mjs
# foundation-oprun-node22220
env PRG04_ORIGINAL_TREE=/workspace/Oprun-c36-original node --test --test-concurrency=1 qa/programme/prg04-final-acceptance-independent.test.mjs scripts/workspace-configuration.test.mjs scripts/workspace-configuration-operability.test.mjs
# manifest
npm run verify:manifest
# memory
npm run memory:validate
# preservation
node scripts/release-audit.mjs --base 234f56d9818da0590d5dabf1a4fa7b7a8139a7dd --json /tmp/c62/preservation.json
# queue-oprun-node22
node --test --test-concurrency=1 qa/programme/queue-independent-review.test.mjs scripts/programme-queue-isolation.test.mjs
# queue-oprun-node22220
node --test --test-concurrency=1 qa/programme/queue-independent-review.test.mjs scripts/programme-queue-isolation.test.mjs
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
# versions-oprun-node22
bash -c node\ --version\ \&\&\ npm\ --version
# versions-oprun-node22220
bash -c node\ --version\ \&\&\ npm\ --version
# Focused candidate groups on both runtimes
node --test --test-concurrency=1 scripts/c02-foundation.test.mjs qa/programme/c02-durability-acceptance.test.mjs scripts/job-lifecycle.test.mjs scripts/pipeline.test.mjs scripts/finance.test.mjs scripts/workorder-runtime-auth.test.mjs
# Normal renderer browser runs on both runtimes
node qa/programme/prg05b-broader-browser.mjs
node qa/programme/prg05c-c01-browser-n5.mjs
node qa/programme/prg05c-c01-pack-identity-browser.mjs
node scripts/test-reel-maker-ui.mjs
npm run verify:modules
npm test
npm test -- --manifest
node scripts/build-design-catalogue.mjs --check
npm audit --omit=dev --json --fetch-retries=0 --cache /tmp/c61/npm-cache
```

## Changed files

- `.claude/project-memory/SESSION_HANDOVER.md`
- `SHA256SUMS.txt`
- `docs/programme/PRG05C-C02-CHECKPOINT-062-VERIFICATION.md`
- `docs/programme/PRG05C-C02-CHECKPOINT-062.md`
- `qa/programme/c02-durability-acceptance.test.mjs`
- `scripts/c02-foundation.test.mjs`
- `scripts/job-lifecycle.test.mjs`
- `src/c02-billing-anchor.js`
- `src/c02-schema.js`
- `src/c02-schema.sql`
- `src/finance/service.js`
- `src/job-lifecycle.js`
- `src/pipeline.js`
- `src/server.js`
