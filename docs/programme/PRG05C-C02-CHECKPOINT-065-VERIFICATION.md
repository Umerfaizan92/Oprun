# Checkpoint 065 — Verification receipt

Exact executable `80cfda284a76e3a9d3a0c81f1313c5115ebb7838`. Published foundation `2039db6ed43a24f2a39cfb5a606d2ad4a2234b61`. Independent baseline `581198f6641c0c710ee0a3c4cb49afa2825a664b`. The checkpoint is a documentation-only child of the exact executable. [Scope and operational dependencies](PRG05C-C02-CHECKPOINT-065.md)

## Environment

Node 22.22.0 and 22.23.5, npm 11.19.1 and the existing lockfile installation. Lockfile, production configuration and payment code were unchanged. Focus, browser and build launchers used isolated shell environments with NODE_ENV and OPRUN_TEST_STRIPE_COMPAT unset in the parent. The existing build runner independently sets NODE_ENV=test in test subprocesses. Synthetic fixtures used HOME=/tmp/c65, SUPERPRO_SKIP_DOTENV=1, an explicit versioned Node path or a runtime-specific PATH, and LITESTREAM_BIN=/tmp/oprun-restore-tool/litestream where needed. The browser path was /tmp/oprun-playwright. The normal renderer and renderer-unavailable test trees were separate and used the same source commit. [Historical fixture tree provenance and CP061 initial-run failures](PRG05C-C02-CHECKPOINT-061-VERIFICATION.md)

The first development run failed three cases because a new fixture passed five parameters to its three-placeholder order INSERT. The rerun corrected its fixture. CP064’s distinct CHECK-versus-trigger failure and rerun remain preserved. Historical version 3 tests ran in their original detached checkout. New current tests distinguish historical reproduction, anomaly refusal, corrected negative acceptance and positive operational evidence.

## Results

| Check | Exit | Result |
|---|---:|---|
| adaptive-oprun-node22 | 0 | tests 77, pass 77, fail 0, cancelled 0, skipped 0, todo 0 |
| adaptive-oprun-node22220 | 0 | tests 77, pass 77, fail 0, cancelled 0, skipped 0, todo 0 |
| audit | 0 | Zero production advisories |
| backend-oprun-node22 | 0 | tests 59, pass 59, fail 0, cancelled 0, skipped 0, todo 0 |
| backend-oprun-node22220 | 0 | tests 59, pass 59, fail 0, cancelled 0, skipped 0, todo 0 |
| build-manifest | 0 | PASS 142 contract test files pass (732.6s) / ALL CHECKS PASSED: 74/74 checks passed. |
| build-plain | 0 | PASS 142 contract test files pass (723.2s) / ALL CHECKS PASSED: 73/73 checks passed. |
| design | 0 | Design catalogue up to date. |
| finance-oprun-node22 | 0 | tests 53, pass 53, fail 0, cancelled 0, skipped 0, todo 0 |
| finance-oprun-node22220 | 0 | tests 53, pass 53, fail 0, cancelled 0, skipped 0, todo 0 |
| foundation-oprun-node22 | 0 | tests 15, pass 15, fail 0, cancelled 0, skipped 0, todo 0 |
| foundation-oprun-node22220 | 0 | tests 15, pass 15, fail 0, cancelled 0, skipped 0, todo 0 |
| historical-oprun-node22 | 0 | tests 4, pass 4, fail 0, cancelled 0, skipped 0, todo 0 |
| historical-oprun-node22220 | 0 | tests 4, pass 4, fail 0, cancelled 0, skipped 0, todo 0 |
| hybrid-invoice-oprun-node22 | 0 | tests 1, pass 1, fail 0, cancelled 0, skipped 0, todo 0 |
| hybrid-invoice-oprun-node22220 | 0 | tests 1, pass 1, fail 0, cancelled 0, skipped 0, todo 0 |
| invoice-race-restore-oprun-node22 | 0 | tests 1, pass 1, fail 0, cancelled 0, skipped 0, todo 0 |
| invoice-race-restore-oprun-node22220 | 0 | tests 1, pass 1, fail 0, cancelled 0, skipped 0, todo 0 |
| manifest | 0 | > node scripts/verify-manifest.mjs / MANIFEST VERIFY PASSED: 1057 files. |
| memory | 0 | > node scripts/memory/validate.mjs / PROJECT MEMORY VALID: all files present, handover complete, task statuses consistent, no secrets. |
| modules | 0 | WORKS, PROVIDER NEEDED FOR LIVE USE  Reliability and backups / 66 modules checked, 0 with problems. Details: qa/reports/modules.json |
| oprun-node22 | 0 | tests 53, pass 53, fail 0, cancelled 0, skipped 0, todo 0 |
| oprun-node22220 | 0 | tests 53, pass 53, fail 0, cancelled 0, skipped 0, todo 0 |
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
| secrets | 0 | > node scripts/secret-scan.mjs / SECRET SCAN PASSED: 1038 tracked files checked for 13 kinds of credential. |
| site | 0 | > node scripts/build-site.mjs --check / Public pages up to date (23). |
| smoke | 0 | > node scripts/smoke-test.mjs / RUNTIME SMOKE TEST PASSED: server booted and core public/protected routes returned expected status codes. |
| versions-oprun-node22 | 0 | v22.23.5 / 11.19.1 |
| versions-oprun-node22220 | 0 | v22.22.0 / 11.19.1 |

## Tenant sweeps

- plain: 520 routes, 4555 requests, 0 leaks, 0 changed foreign rows, 0 server errors.
- manifest: 520 routes, 4555 requests, 0 leaks, 0 changed foreign rows, 0 server errors.

## Operational acceptance map

| Scope | Exercised | Still open |
|---|---|---|
| CP060 01–03 | Independent service/product evidence and synthetic consolidated product draft | Full service, product and hybrid application flows and invoice issue |
| CP060 04–11 | Exact-grid enrolment, quantity and writer races, partial fulfilment, receipt and historical attribution regression | Owner discrepancy/recount interface, writer fence for external tools |
| CP060 12–14 | Existing Finance regressions, atomic partial-product draft and mappings, duplicate claim refusal | Product expenditure posting, hybrid billing, settlement and invoice issuance adapters |
| CP060 15–20 | Tenant and owner checks, crash, restore, schema drift and redacted exports | Full application authority and remedy screens |
| CP064–CP065 identity | Reproduction against original v3 executable, migration refusal and rollback, product/service/hybrid classification and linked row immutability | Independent acceptance and rollout fencing |
| CP064–CP065 operational | Internal approval boundaries, preserved startup fence, synthetic invoice and stock replay | Complete service guard inventory, costing tax contract, UI/localisation and populated operational startup |

The separate invoice contention and Litestream probe races two real Node processes for one draft. The restored database returned the same durable receipt and retained one invoice, one 800,000-atom mapping and exactly two use movements. The expense ledger remained unchanged because cost posting is gated. A separate disposable hybrid probe refused the invoice until both service completion and product delivery were recorded, then drafted 200 cents with two immutable mappings and no duplicate service stock-cost link. Both probes ran on each Node version.

## Regression and focused overlap

- oprun-node22220: 21 focused top-level test names also occur in the six-group matrix. The focus totals and matrix totals are never added together.
- oprun-node22: 21 focused top-level test names also occur in the six-group matrix. The focus totals and matrix totals are never added together.

## Commands

The current six-group matrix has 230 executions and 224 unique tests after removing the six identical onboarding tests exercised in two groups. It carries forward the previous runtime groups and replaces the four historical v3 cases with five v4 cases. The four original v3 cases ran separately on the exact historical executable. The 53-test focused runs overlap the current matrix, and their results are listed separately. Focused regressions overlap this matrix and are reported separately. CP060 cases 07, 17 and 18 have isolated foundation evidence. End-to-end billing, valuation posting, authorisation, product and hybrid operations and populated operational startup remain incomplete.

```bash
# adaptive-oprun-node22
env OPRUN_C02_V3_TREE=/workspace/Oprun-c65-v3 OPRUN_C01_DEFECTIVE_TREE=/workspace/Oprun-c55-manifest OPRUN_C01_INDEPENDENT_BASELINE_TREE=/workspace/Oprun-c55-review-base OPRUN_C01_BASELINE_TREE=/workspace/Oprun-c55-c01-base OPRUN_NO_RENDERER_TREE=/workspace/Oprun-c65-no-renderer OPRUN_PRG05B_FOUNDATION_TREE=/workspace/Oprun-c42-manifest OPRUN_MAIN_TREE=/workspace/Oprun-c38-main OPRUN_PRG05A_ORIGINAL_TREE=/workspace/Oprun-c38-manifest-final node --test --test-concurrency=1 scripts/c02-foundation.test.mjs qa/programme/c02-durability-acceptance.test.mjs qa/programme/c02-v4-acceptance.test.mjs scripts/workspace-pack-identity.test.mjs scripts/workspace-c01-refinements.test.mjs scripts/workspace-activity-context.test.mjs scripts/workspace-broader-activation.test.mjs scripts/workspace-activation.test.mjs scripts/workspace-adaptive-corrections.test.mjs scripts/workspace-adaptive.test.mjs scripts/onboarding-questions.test.mjs scripts/onboarding-interview.test.mjs scripts/onboarding-proposal.test.mjs scripts/localization.test.mjs scripts/localization-live.test.mjs qa/programme/prg05a-independent.test.mjs qa/programme/prg05a-reacceptance-independent.test.mjs qa/programme/prg05b-independent.test.mjs qa/programme/prg05b-broader-independent.test.mjs qa/programme/prg05c-c01-independent.test.mjs qa/programme/prg05c-c01-corrections-independent.test.mjs qa/programme/prg05c-c01-pack-identity-independent.test.mjs
# adaptive-oprun-node22220
env OPRUN_C02_V3_TREE=/workspace/Oprun-c65-v3 OPRUN_C01_DEFECTIVE_TREE=/workspace/Oprun-c55-manifest OPRUN_C01_INDEPENDENT_BASELINE_TREE=/workspace/Oprun-c55-review-base OPRUN_C01_BASELINE_TREE=/workspace/Oprun-c55-c01-base OPRUN_NO_RENDERER_TREE=/workspace/Oprun-c65-no-renderer OPRUN_PRG05B_FOUNDATION_TREE=/workspace/Oprun-c42-manifest OPRUN_MAIN_TREE=/workspace/Oprun-c38-main OPRUN_PRG05A_ORIGINAL_TREE=/workspace/Oprun-c38-manifest-final node --test --test-concurrency=1 scripts/c02-foundation.test.mjs qa/programme/c02-durability-acceptance.test.mjs qa/programme/c02-v4-acceptance.test.mjs scripts/workspace-pack-identity.test.mjs scripts/workspace-c01-refinements.test.mjs scripts/workspace-activity-context.test.mjs scripts/workspace-broader-activation.test.mjs scripts/workspace-activation.test.mjs scripts/workspace-adaptive-corrections.test.mjs scripts/workspace-adaptive.test.mjs scripts/onboarding-questions.test.mjs scripts/onboarding-interview.test.mjs scripts/onboarding-proposal.test.mjs scripts/localization.test.mjs scripts/localization-live.test.mjs qa/programme/prg05a-independent.test.mjs qa/programme/prg05a-reacceptance-independent.test.mjs qa/programme/prg05b-independent.test.mjs qa/programme/prg05b-broader-independent.test.mjs qa/programme/prg05c-c01-independent.test.mjs qa/programme/prg05c-c01-corrections-independent.test.mjs qa/programme/prg05c-c01-pack-identity-independent.test.mjs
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
# hybrid-invoice-oprun-node22
node --test /tmp/c65/hybrid-invoice.test.mjs
# hybrid-invoice-oprun-node22220
node --test /tmp/c65/hybrid-invoice.test.mjs
# invoice-race-restore-oprun-node22
node --test /tmp/c65/invoice-race-restore.test.mjs
# invoice-race-restore-oprun-node22220
node --test /tmp/c65/invoice-race-restore.test.mjs
# manifest
npm run verify:manifest
# memory
npm run memory:validate
# modules
env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright npm run verify:modules
# preservation
node scripts/release-audit.mjs --base 234f56d9818da0590d5dabf1a4fa7b7a8139a7dd --json /tmp/c65/preservation.json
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
node --test --test-concurrency=1 scripts/c02-foundation.test.mjs qa/programme/c02-durability-acceptance.test.mjs qa/programme/c02-v4-acceptance.test.mjs scripts/automation.test.mjs scripts/finance.test.mjs scripts/job-lifecycle.test.mjs scripts/pipeline.test.mjs scripts/saas-platform.test.mjs scripts/tenant-isolation.test.mjs scripts/workorder-runtime-auth.test.mjs
# Historical checkout, on each runtime
node --test --test-concurrency=1 qa/programme/c02-v3-acceptance.test.mjs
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
- `docs/programme/PRG05C-C02-CHECKPOINT-065-VERIFICATION.md`
- `docs/programme/PRG05C-C02-CHECKPOINT-065.md`
- `qa/programme/c02-v4-acceptance.test.mjs`
- `scripts/c02-foundation.test.mjs`
- `scripts/receptionist-copy.mjs`
- `scripts/restore-database.mjs`
- `scripts/restore-drill.mjs`
- `src/c02-commands.js`
- `src/c02-schema.js`
- `src/c02-stock.js`
- `src/c02-work-orders-v4.sql`
- `src/db.js`
- `src/finance/service.js`
