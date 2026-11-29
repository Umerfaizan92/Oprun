# Checkpoint 064 — Verification receipt

Exact executable `be97ef7f7571632f95c662f25c3398bdeb6dfb87`. Published foundation `cf2e217289eb7c1b8f66e1eaef367e128371ad07`. Independent baseline `581198f6641c0c710ee0a3c4cb49afa2825a664b`. The checkpoint is a documentation-only child of the exact executable. [Scope and operational dependencies](PRG05C-C02-CHECKPOINT-064.md)

## Environment

Node 22.22.0 and 22.23.5, npm 11.19.1 and the existing lockfile installation. Lockfile, production configuration and payment code were unchanged. Focus, browser and build launchers used isolated shell environments with NODE_ENV and OPRUN_TEST_STRIPE_COMPAT unset in the parent. The existing build runner independently sets NODE_ENV=test in test subprocesses. Synthetic fixtures used HOME=/tmp/c64, SUPERPRO_SKIP_DOTENV=1, an explicit versioned Node path or a runtime-specific PATH, and LITESTREAM_BIN=/tmp/oprun-restore-tool/litestream where needed. The browser path was /tmp/oprun-playwright. The normal renderer and renderer-unavailable test trees were separate and used the same source commit. [Historical fixture tree provenance and CP061 initial-run failures](PRG05C-C02-CHECKPOINT-061-VERIFICATION.md)

The initial focused run exited 1 because the version 2 test expected a CHECK refusal while the newly approved binding trigger refused the same invalid operation earlier. The rerun accepted the two valid constraint refusal routes and passed. The same-ID replacement behaviour is a deliberately reproduced defect, rolled back in the synthetic fixture and excluded from any identity-closure claim. [Material identity issue and exact proposed amendment](PRG05C-C02-CHECKPOINT-064.md)

## Results

| Check | Exit | Result |
|---|---:|---|
| adaptive-oprun-node22 | 0 | tests 76, pass 76, fail 0, cancelled 0, skipped 0, todo 0 |
| adaptive-oprun-node22220 | 0 | tests 76, pass 76, fail 0, cancelled 0, skipped 0, todo 0 |
| audit | 0 | Zero production advisories |
| backend-oprun-node22 | 0 | tests 59, pass 59, fail 0, cancelled 0, skipped 0, todo 0 |
| backend-oprun-node22220 | 0 | tests 59, pass 59, fail 0, cancelled 0, skipped 0, todo 0 |
| build-manifest | 0 | PASS 142 contract test files pass (724.0s) / ALL CHECKS PASSED: 74/74 checks passed. |
| build-plain | 0 | PASS 142 contract test files pass (719.8s) / ALL CHECKS PASSED: 73/73 checks passed. |
| design | 0 | Design catalogue up to date. |
| finance-oprun-node22 | 0 | tests 53, pass 53, fail 0, cancelled 0, skipped 0, todo 0 |
| finance-oprun-node22220 | 0 | tests 53, pass 53, fail 0, cancelled 0, skipped 0, todo 0 |
| foundation-oprun-node22 | 0 | tests 15, pass 15, fail 0, cancelled 0, skipped 0, todo 0 |
| foundation-oprun-node22220 | 0 | tests 15, pass 15, fail 0, cancelled 0, skipped 0, todo 0 |
| legacy-binding-oprun-node22 | 0 | tests 1, pass 1, fail 0, cancelled 0, skipped 0, todo 0 |
| legacy-binding-oprun-node22220 | 0 | tests 1, pass 1, fail 0, cancelled 0, skipped 0, todo 0 |
| manifest | 0 | > node scripts/verify-manifest.mjs / MANIFEST VERIFY PASSED: 1053 files. |
| memory | 0 | > node scripts/memory/validate.mjs / PROJECT MEMORY VALID: all files present, handover complete, task statuses consistent, no secrets. |
| modules | 0 | WORKS, PROVIDER NEEDED FOR LIVE USE  Reliability and backups / 66 modules checked, 0 with problems. Details: qa/reports/modules.json |
| oprun-node22 | 0 | tests 52, pass 52, fail 0, cancelled 0, skipped 0, todo 0 |
| oprun-node22220 | 0 | tests 52, pass 52, fail 0, cancelled 0, skipped 0, todo 0 |
| preservation | 0 |   element ids: 927 → 927 / PRESERVATION AUDIT PASSED: no unexpected routes, controls or identifiers removed. |
| prg05b-broader-browser-oprun-node22 | 0 | PASS ja 1280px: broader controls fall back to English / PRG-05B BROADER BROWSER CHECKS PASSED: 4 |
| prg05b-broader-browser-oprun-node22220 | 0 | PASS ja 1280px: broader controls fall back to English / PRG-05B BROADER BROWSER CHECKS PASSED: 4 |
| prg05c-c01-browser-n5-oprun-node22 | 0 | PASS ja 1280px: corrected controls fall back to English / PRG-05C-C01 N5 SUCCESSOR BROWSER CHECKS PASSED: 6 |
| prg05c-c01-browser-n5-oprun-node22220 | 0 | PASS ja 1280px: corrected controls fall back to English / PRG-05C-C01 N5 SUCCESSOR BROWSER CHECKS PASSED: 6 |
| prg05c-c01-pack-identity-browser-oprun-node22 | 0 | PASS ar 390px: ambiguous activity guidance names the activity identifier only / PRG-05C-C01 O1 GUIDANCE BROWSER CHECKS PASSED: 6 |
| prg05c-c01-pack-identity-browser-oprun-node22220 | 0 | PASS ar 390px: ambiguous activity guidance names the activity identifier only / PRG-05C-C01 O1 GUIDANCE BROWSER CHECKS PASSED: 6 |
| proposed-trigger-oprun-node22 | 0 | tests 1, pass 1, fail 0, cancelled 0, skipped 0, todo 0 |
| proposed-trigger-oprun-node22220 | 0 | tests 1, pass 1, fail 0, cancelled 0, skipped 0, todo 0 |
| queue-oprun-node22 | 0 | tests 22, pass 22, fail 0, cancelled 0, skipped 0, todo 0 |
| queue-oprun-node22220 | 0 | tests 22, pass 22, fail 0, cancelled 0, skipped 0, todo 0 |
| reel-maker-ui-oprun-node22 | 0 | Reel Maker UI: upload, suggest words, make reel, play, post draft, layouts and accessibility passed. |
| reel-maker-ui-oprun-node22220 | 0 | Reel Maker UI: upload, suggest words, make reel, play, post draft, layouts and accessibility passed. |
| restore-oprun-node22 | 0 | tests 4, pass 4, fail 0, cancelled 0, skipped 0, todo 0 |
| restore-oprun-node22220 | 0 | tests 4, pass 4, fail 0, cancelled 0, skipped 0, todo 0 |
| secrets | 0 | > node scripts/secret-scan.mjs / SECRET SCAN PASSED: 1034 tracked files checked for 13 kinds of credential. |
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
| CP060 01–03 | Product-only primitive, distinct service evidence and quote draft ingress | End-to-end service and hybrid fulfilment, invoice draft and billing |
| CP060 04–11 | Exact quantity, tenant stock alerts, process contention, receipt replay, partial delivery and cancellation, historical attribution regression | Complete operational discrepancy and costing paths, writer fence on release |
| CP060 12–14 | C02 legacy entry-point denials and existing Finance regressions | Atomic consolidated Finance drafts, invoice mappings, issuance and settlement integration |
| CP060 15–20 | Tenant and owner checks, crash, restore, schema drift and redacted exports | Complete application authority, remedy screens, explicit release-level no-side-effect checks |
| CP061–CP063 inventory | Existing receipts, adjustments, use/waste, costing, metadata, unit and archive guards retained. Enrolled availability and reorder reporting use separate reservation evidence. | Owner-driven discrepancy and affected-order resolution workflow, external writer fence |
| CP061–CP064 service guard | Offer, worker response, job completion, reminders, prior capacity and queued-task guards, manual customer and Finance mutation refusals, import refusal | Full direct mutation, calendar, allocation, export classification, AI and productivity inventory |
| CP064 reciprocal migration and anchors | Failure injection, old-row equality, dependent keys, exact validation, concurrent creation and replay | Continuous identity protection against replacement and linked service-customer update |
| CP064 billing and export | Durable product cost evidence, draft ingress, redacted owner export | Posting and draft idempotency, live-product/hybrid or populated startup acceptance |

A disposable probe of the proposed delete trigger passed on both runtimes. It prevents replacement and ordinary deletion when recursive triggers are enabled. The proposed trigger was never installed in the executable.

## Adjacent association finding

A separate disposable probe classified a product-only order as service and bound it to a normal scheduled job. The exact v3 binding trigger and structural verifier accepted it because the service branch verifies the job discriminator and customer but does not require any service lines. The probe rolled the write back. This remains an operational blocker alongside replacement protection.

The proposed additional guard is to extend the service branch of c02_product_work_order_binding, after j.product_order_id IS NULL, with the following predicate. Before enabling this amended definition, treat existing same-shape service associations as records requiring explicit review during migration. The checkpoint leaves the approved v3 executable untouched.

```sql
AND EXISTS (SELECT 1 FROM c02_lines l WHERE l.organisation_id=NEW.organisation_id
  AND l.order_id=NEW.id AND l.kind='service' AND l.frozen_at IS NOT NULL)
```

## Commands

The six-group matrix preserves the CP062 runs and their six-test onboarding overlap. The CP063 stock-adapter test and four new version-3 cases extend migration, rollback, isolated creation, identity characterisation, cost evidence and export coverage. Focused regressions overlap this matrix and are reported separately. CP060 cases 07, 17 and 18 have isolated foundation evidence. End-to-end billing, valuation posting, authorisation, product and hybrid operations and populated operational startup remain incomplete.

```bash
# adaptive-oprun-node22
env OPRUN_C01_DEFECTIVE_TREE=/workspace/Oprun-c55-manifest OPRUN_C01_INDEPENDENT_BASELINE_TREE=/workspace/Oprun-c55-review-base OPRUN_C01_BASELINE_TREE=/workspace/Oprun-c55-c01-base OPRUN_NO_RENDERER_TREE=/workspace/Oprun-c64-no-renderer OPRUN_PRG05B_FOUNDATION_TREE=/workspace/Oprun-c42-manifest OPRUN_MAIN_TREE=/workspace/Oprun-c38-main OPRUN_PRG05A_ORIGINAL_TREE=/workspace/Oprun-c38-manifest-final node --test --test-concurrency=1 scripts/c02-foundation.test.mjs qa/programme/c02-durability-acceptance.test.mjs qa/programme/c02-v3-acceptance.test.mjs scripts/workspace-pack-identity.test.mjs scripts/workspace-c01-refinements.test.mjs scripts/workspace-activity-context.test.mjs scripts/workspace-broader-activation.test.mjs scripts/workspace-activation.test.mjs scripts/workspace-adaptive-corrections.test.mjs scripts/workspace-adaptive.test.mjs scripts/onboarding-questions.test.mjs scripts/onboarding-interview.test.mjs scripts/onboarding-proposal.test.mjs scripts/localization.test.mjs scripts/localization-live.test.mjs qa/programme/prg05a-independent.test.mjs qa/programme/prg05a-reacceptance-independent.test.mjs qa/programme/prg05b-independent.test.mjs qa/programme/prg05b-broader-independent.test.mjs qa/programme/prg05c-c01-independent.test.mjs qa/programme/prg05c-c01-corrections-independent.test.mjs qa/programme/prg05c-c01-pack-identity-independent.test.mjs
# adaptive-oprun-node22220
env OPRUN_C01_DEFECTIVE_TREE=/workspace/Oprun-c55-manifest OPRUN_C01_INDEPENDENT_BASELINE_TREE=/workspace/Oprun-c55-review-base OPRUN_C01_BASELINE_TREE=/workspace/Oprun-c55-c01-base OPRUN_NO_RENDERER_TREE=/workspace/Oprun-c64-no-renderer OPRUN_PRG05B_FOUNDATION_TREE=/workspace/Oprun-c42-manifest OPRUN_MAIN_TREE=/workspace/Oprun-c38-main OPRUN_PRG05A_ORIGINAL_TREE=/workspace/Oprun-c38-manifest-final node --test --test-concurrency=1 scripts/c02-foundation.test.mjs qa/programme/c02-durability-acceptance.test.mjs qa/programme/c02-v3-acceptance.test.mjs scripts/workspace-pack-identity.test.mjs scripts/workspace-c01-refinements.test.mjs scripts/workspace-activity-context.test.mjs scripts/workspace-broader-activation.test.mjs scripts/workspace-activation.test.mjs scripts/workspace-adaptive-corrections.test.mjs scripts/workspace-adaptive.test.mjs scripts/onboarding-questions.test.mjs scripts/onboarding-interview.test.mjs scripts/onboarding-proposal.test.mjs scripts/localization.test.mjs scripts/localization-live.test.mjs qa/programme/prg05a-independent.test.mjs qa/programme/prg05a-reacceptance-independent.test.mjs qa/programme/prg05b-independent.test.mjs qa/programme/prg05b-broader-independent.test.mjs qa/programme/prg05c-c01-independent.test.mjs qa/programme/prg05c-c01-corrections-independent.test.mjs qa/programme/prg05c-c01-pack-identity-independent.test.mjs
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
# legacy-binding-oprun-node22
node --test /tmp/c64/legacy-binding.test.mjs
# legacy-binding-oprun-node22220
node --test /tmp/c64/legacy-binding.test.mjs
# manifest
npm run verify:manifest
# memory
npm run memory:validate
# modules
env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright npm run verify:modules
# preservation
node scripts/release-audit.mjs --base 234f56d9818da0590d5dabf1a4fa7b7a8139a7dd --json /tmp/c64/preservation.json
# proposed-trigger-oprun-node22
node --test /tmp/c64/proposed-trigger.test.mjs
# proposed-trigger-oprun-node22220
node --test /tmp/c64/proposed-trigger.test.mjs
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
node --test --test-concurrency=1 scripts/c02-foundation.test.mjs qa/programme/c02-durability-acceptance.test.mjs qa/programme/c02-v3-acceptance.test.mjs scripts/automation.test.mjs scripts/finance.test.mjs scripts/job-lifecycle.test.mjs scripts/pipeline.test.mjs scripts/saas-platform.test.mjs scripts/tenant-isolation.test.mjs scripts/workorder-runtime-auth.test.mjs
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
- `docs/programme/PRG05C-C02-CHECKPOINT-064-VERIFICATION.md`
- `docs/programme/PRG05C-C02-CHECKPOINT-064.md`
- `qa/programme/c02-v3-acceptance.test.mjs`
- `scripts/c02-foundation.test.mjs`
- `src/c02-billing-anchor.js`
- `src/c02-commercial.js`
- `src/c02-finance-readiness.js`
- `src/c02-schema.js`
- `src/c02-stock.js`
- `src/c02-work-orders-v2.sql`
- `src/c02-work-orders-v3.sql`
- `src/finance/service.js`
- `src/pipeline.js`
- `src/saas-platform.js`
- `src/server.js`
