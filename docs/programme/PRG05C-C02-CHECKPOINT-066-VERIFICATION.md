# Checkpoint 066 — Verification receipt

Exact executable `e49572af8d727f6047d148c14209e3a247934bc6`. Published foundation `acaf6ba43644f0313259d28dc0f646acf65d52ec`. Independent baseline `581198f6641c0c710ee0a3c4cb49afa2825a664b`. The checkpoint is a documentation-only child of the exact executable. [Scope and operational dependencies](PRG05C-C02-CHECKPOINT-066.md)

## Environment

Node 22.22.0 and 22.23.5, npm 11.19.1 and the existing lockfile installation. Lockfile, production configuration and payment code were unchanged. Focus, browser and build launchers used isolated shell environments with NODE_ENV and OPRUN_TEST_STRIPE_COMPAT unset in the parent. The existing build runner independently sets NODE_ENV=test in test subprocesses. Synthetic fixtures used HOME=/tmp/c66, SUPERPRO_SKIP_DOTENV=1, an explicit versioned Node path or a runtime-specific PATH, and LITESTREAM_BIN=/tmp/oprun-restore-tool/litestream where needed. The browser path was /tmp/oprun-playwright. The normal renderer and renderer-unavailable test trees were separate and used the same source commit. [Historical fixture tree provenance and CP061 initial-run failures](PRG05C-C02-CHECKPOINT-061-VERIFICATION.md)

CP065’s initial fixture failure and successful rerun remain recorded. CP066’s first full matrix on ecc94dd04ded8c521f0c8f124262a0df18e886a6 reported a localisation coverage error and the historical C01 exact-route assertion failure. The unfinished first build and other pending runs were stopped before retrying the final executable. The corrected locale test explicitly covers the approved four-language C02 translations and English fallback. The historical reviewer file remains unchanged. Development invoice, owner adapter and stock-browser probes passed. Version 4 identity characterisation imports the pinned historical executable. The current operational tests distinguish historical defect reproduction, corrected negative identity acceptance and positive operational behaviour.

## Results

| Check | Exit | Result |
|---|---:|---|
| adaptive-oprun-node22 | 1 | tests 82, pass 81, fail 1, cancelled 0, skipped 0, todo 0 |
| adaptive-oprun-node22220 | 1 | tests 82, pass 81, fail 1, cancelled 0, skipped 0, todo 0 |
| audit | 0 | Zero production advisories |
| backend-oprun-node22 | 0 | tests 59, pass 59, fail 0, cancelled 0, skipped 0, todo 0 |
| backend-oprun-node22220 | 0 | tests 59, pass 59, fail 0, cancelled 0, skipped 0, todo 0 |
| build-manifest | 0 | PASS 142 contract test files pass (721.4s) / ALL CHECKS PASSED: 74/74 checks passed. |
| build-plain | 0 | PASS 142 contract test files pass (713.4s) / ALL CHECKS PASSED: 73/73 checks passed. |
| design | 0 | Design catalogue up to date. |
| finance-oprun-node22 | 0 | tests 53, pass 53, fail 0, cancelled 0, skipped 0, todo 0 |
| finance-oprun-node22220 | 0 | tests 53, pass 53, fail 0, cancelled 0, skipped 0, todo 0 |
| foundation-oprun-node22 | 0 | tests 15, pass 15, fail 0, cancelled 0, skipped 0, todo 0 |
| foundation-oprun-node22220 | 0 | tests 15, pass 15, fail 0, cancelled 0, skipped 0, todo 0 |
| historical-o1-oprun-node22 | 0 | tests 1, pass 1, fail 0, cancelled 0, skipped 0, todo 0 |
| historical-o1-oprun-node22220 | 0 | tests 1, pass 1, fail 0, cancelled 0, skipped 0, todo 0 |
| manifest | 0 | > node scripts/verify-manifest.mjs / MANIFEST VERIFY PASSED: 1063 files. |
| memory | 0 | > node scripts/memory/validate.mjs / PROJECT MEMORY VALID: all files present, handover complete, task statuses consistent, no secrets. |
| modules | 0 | WORKS, PROVIDER NEEDED FOR LIVE USE  Reliability and backups / 66 modules checked, 0 with problems. Details: qa/reports/modules.json |
| operational-browser-oprun-node22 | 0 | PASS ur 390px stock operations dialog / PASS ar 390px stock operations dialog |
| operational-browser-oprun-node22220 | 0 | PASS ur 390px stock operations dialog / PASS ar 390px stock operations dialog |
| oprun-node22 | 0 | tests 58, pass 58, fail 0, cancelled 0, skipped 0, todo 0 |
| oprun-node22220 | 0 | tests 58, pass 58, fail 0, cancelled 0, skipped 0, todo 0 |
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
| secrets | 0 | > node scripts/secret-scan.mjs / SECRET SCAN PASSED: 1044 tracked files checked for 13 kinds of credential. |
| site | 0 | > node scripts/build-site.mjs --check / Public pages up to date (23). |
| smoke | 0 | > node scripts/smoke-test.mjs / RUNTIME SMOKE TEST PASSED: server booted and core public/protected routes returned expected status codes. |
| versions-oprun-node22 | 0 | v22.23.5 / 11.19.1 |
| versions-oprun-node22220 | 0 | v22.22.0 / 11.19.1 |

## Tenant sweeps

- plain: 526 routes, 4647 requests, 0 leaks, 0 changed foreign rows, 0 server errors.
- manifest: 526 routes, 4647 requests, 0 leaks, 0 changed foreign rows, 0 server errors.

## Operational acceptance map

| Scope | Exercised | Still open |
|---|---|---|
| CP060 01–03 | Invoice test covers service, product and hybrid evidence. Bounded authenticated owner route integration. | Full commercial authoring UI and service lifecycle cancellation. |
| CP060 04–11 | Exact quantity grid, receipt/authentication, partial delivery, reserve/release evidence and historical attribution regressions. | Full operational contention and owner correction drills. |
| CP060 12–14 | Approved sales-side rules, shared consolidated draft and issue, immutable mapping and competing commands. | Purchase valuation and expense posting are blocked, and legacy Finance remains unchanged. |
| CP060 15–20 | Tenant and owner authorisation, revoked membership, crash, restore, redacted exports and private remedy escalation. | Complete operational acceptance, remedy UI and certified populated startup. |
| CP064–CP065 identity | Preserved v4 implementation, historical v3 reproduction, rollback, product/service/hybrid classification and linked-row immutability. | Independent acceptance and production writer fence. |
| CP066 reporting | Unknown purchase-tax evidence withholds margins, sales flags leave purchasing unresolved, issue skips incorrect expense posting. | C04 verified evidence and PRG-08 P1 accountable deletion/retention design. |

This checkpoint makes the prior temporary hybrid and invoice-race/restore probes permanent. The mixed-cost stock movement stays as evidence, separate from the posted sales invoice. Historical CP065 results are preserved and excluded from these runtime counts.

## Service-path source inventory

| Source | Boundary or outstanding review |
|---|---|
| src/server.js work-order list, eligibility, offer, response and jobForUser | Product anchors excluded from the service work-order list and media/reason evidence. Existing eligibility, offer and response guards preserved. Finance job reads remain available. |
| src/pipeline.js bookQuote and service completion | Accepted-quote booking checks product-only frozen composition inside the immediate transaction. Service completion remains separately guarded. |
| src/job-lifecycle.js and src/automation/catalogue.js | Allocation notices, scheduled reminders, capacity, queued offer and reminder boundaries inherited. |
| src/automation/engine.js loadFacts | Job-booked/completed facts refuse product anchors both when a proposal is created and when a queued execution rehydrates the record. |
| src/appointments.js, src/comms/receptionist-booking.js | Scheduled lookups rely on dates. Product anchors have NULL start by schema. Additional direct calendar acceptance remains open. |
| src/business-ops.js, src/comms/receptionist-internal.js, src/comms/receptionist-knowledge.js, src/seo/service.js, src/automation/routes.js | General search, customer history, knowledge and manual task selection need a complete service/product inventory. These references were located and are not claimed as accepted. |
| src/customer-links.js, src/pipeline-notices.js, src/lead-sources.js | Customer links, pipeline notices and lead reporting need separate tests of the boundary between service and legitimate commercial history. |
| src/finance/routes.js, src/finance/service.js, src/payments.js | Dedicated Finance reads and local issuance retain the billing association. Consolidated dispatch is refused; PRG-03 provider contracts remain unchanged. |
| src/saas-platform.js business export | Explicit owner operations export lists preserve classification without remedy text or receipts. The general work-order export remains for legitimate records. |

## Regression and focused overlap

- oprun-node22220: 26 focused top-level test names also occur in the six-group matrix. The focus totals and matrix totals are never added together.
- oprun-node22: 26 focused top-level test names also occur in the six-group matrix. The focus totals and matrix totals are never added together.

## Commands

The six-group matrix adds four permanent operational tests and a route-delta assertion to CP065. The unchanged C01 O1 comparison against a historical complete route inventory fails on this candidate because of the six new authorised C02 routes. It ran separately and passed on the exact CP065 executable. The new C02 route assertion independently verifies all six expected additions and unchanged C01 identity code and guidance. The current run retains the historical assertion failure in its totals. A six-test overlap remains across the onboarding and backend groups. The focus runs overlap the matrix and are reported separately. Focused regressions overlap this matrix and are reported separately. CP060 cases 07, 17 and 18 have isolated foundation evidence. End-to-end billing, valuation posting, authorisation, product and hybrid operations and populated operational startup remain incomplete.

```bash
# adaptive-oprun-node22
env OPRUN_C02_V3_TREE=/workspace/Oprun-c65-v3 OPRUN_C01_DEFECTIVE_TREE=/workspace/Oprun-c55-manifest OPRUN_C01_INDEPENDENT_BASELINE_TREE=/workspace/Oprun-c55-review-base OPRUN_C01_BASELINE_TREE=/workspace/Oprun-c55-c01-base OPRUN_NO_RENDERER_TREE=/workspace/Oprun-c66-no-renderer OPRUN_PRG05B_FOUNDATION_TREE=/workspace/Oprun-c42-manifest OPRUN_MAIN_TREE=/workspace/Oprun-c38-main OPRUN_PRG05A_ORIGINAL_TREE=/workspace/Oprun-c38-manifest-final node --test --test-concurrency=1 scripts/c02-foundation.test.mjs qa/programme/c02-durability-acceptance.test.mjs qa/programme/c02-v4-acceptance.test.mjs qa/programme/c02-operational-invoice.test.mjs qa/programme/c02-route-preservation.test.mjs scripts/workspace-pack-identity.test.mjs scripts/workspace-c01-refinements.test.mjs scripts/workspace-activity-context.test.mjs scripts/workspace-broader-activation.test.mjs scripts/workspace-activation.test.mjs scripts/workspace-adaptive-corrections.test.mjs scripts/workspace-adaptive.test.mjs scripts/onboarding-questions.test.mjs scripts/onboarding-interview.test.mjs scripts/onboarding-proposal.test.mjs scripts/localization.test.mjs scripts/localization-live.test.mjs qa/programme/prg05a-independent.test.mjs qa/programme/prg05a-reacceptance-independent.test.mjs qa/programme/prg05b-independent.test.mjs qa/programme/prg05b-broader-independent.test.mjs qa/programme/prg05c-c01-independent.test.mjs qa/programme/prg05c-c01-corrections-independent.test.mjs qa/programme/prg05c-c01-pack-identity-independent.test.mjs
# adaptive-oprun-node22220
env OPRUN_C02_V3_TREE=/workspace/Oprun-c65-v3 OPRUN_C01_DEFECTIVE_TREE=/workspace/Oprun-c55-manifest OPRUN_C01_INDEPENDENT_BASELINE_TREE=/workspace/Oprun-c55-review-base OPRUN_C01_BASELINE_TREE=/workspace/Oprun-c55-c01-base OPRUN_NO_RENDERER_TREE=/workspace/Oprun-c66-no-renderer OPRUN_PRG05B_FOUNDATION_TREE=/workspace/Oprun-c42-manifest OPRUN_MAIN_TREE=/workspace/Oprun-c38-main OPRUN_PRG05A_ORIGINAL_TREE=/workspace/Oprun-c38-manifest-final node --test --test-concurrency=1 scripts/c02-foundation.test.mjs qa/programme/c02-durability-acceptance.test.mjs qa/programme/c02-v4-acceptance.test.mjs qa/programme/c02-operational-invoice.test.mjs qa/programme/c02-route-preservation.test.mjs scripts/workspace-pack-identity.test.mjs scripts/workspace-c01-refinements.test.mjs scripts/workspace-activity-context.test.mjs scripts/workspace-broader-activation.test.mjs scripts/workspace-activation.test.mjs scripts/workspace-adaptive-corrections.test.mjs scripts/workspace-adaptive.test.mjs scripts/onboarding-questions.test.mjs scripts/onboarding-interview.test.mjs scripts/onboarding-proposal.test.mjs scripts/localization.test.mjs scripts/localization-live.test.mjs qa/programme/prg05a-independent.test.mjs qa/programme/prg05a-reacceptance-independent.test.mjs qa/programme/prg05b-independent.test.mjs qa/programme/prg05b-broader-independent.test.mjs qa/programme/prg05c-c01-independent.test.mjs qa/programme/prg05c-c01-corrections-independent.test.mjs qa/programme/prg05c-c01-pack-identity-independent.test.mjs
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
# historical-o1-oprun-node22
node --test --test-name-pattern="O1: refusals" qa/programme/prg05c-c01-pack-identity-independent.test.mjs
# historical-o1-oprun-node22220
node --test --test-name-pattern="O1: refusals" qa/programme/prg05c-c01-pack-identity-independent.test.mjs
# manifest
npm run verify:manifest
# memory
npm run memory:validate
# modules
env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright npm run verify:modules
# operational-browser-oprun-node22
node qa/programme/c02-operational-browser.mjs
# operational-browser-oprun-node22220
node qa/programme/c02-operational-browser.mjs
# preservation
node scripts/release-audit.mjs --base 234f56d9818da0590d5dabf1a4fa7b7a8139a7dd --json /tmp/c66/preservation.json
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
node --test --test-concurrency=1 scripts/c02-foundation.test.mjs qa/programme/c02-durability-acceptance.test.mjs qa/programme/c02-v4-acceptance.test.mjs qa/programme/c02-operational-invoice.test.mjs qa/programme/c02-route-preservation.test.mjs scripts/automation.test.mjs scripts/finance.test.mjs scripts/job-lifecycle.test.mjs scripts/pipeline.test.mjs scripts/saas-platform.test.mjs scripts/tenant-isolation.test.mjs scripts/workorder-runtime-auth.test.mjs
# Normal renderer browser runs on both runtimes
node qa/programme/prg05b-broader-browser.mjs
node qa/programme/prg05c-c01-browser-n5.mjs
node qa/programme/prg05c-c01-pack-identity-browser.mjs
node scripts/test-reel-maker-ui.mjs
node qa/programme/c02-operational-browser.mjs
npm run verify:modules
npm test
npm test -- --manifest
node scripts/build-design-catalogue.mjs --check
npm audit --omit=dev --json --fetch-retries=0 --cache /tmp/c61/npm-cache
```

## Changed files

- `.claude/project-memory/SESSION_HANDOVER.md`
- `SHA256SUMS.txt`
- `docs/programme/PRG05C-C02-CHECKPOINT-066-VERIFICATION.md`
- `docs/programme/PRG05C-C02-CHECKPOINT-066.md`
- `qa/programme/c02-operational-browser.mjs`
- `qa/programme/c02-operational-invoice.test.mjs`
- `qa/programme/c02-route-preservation.test.mjs`
- `saas/locale-core.js`
- `saas/locale/ar.js`
- `saas/locale/hi.js`
- `saas/locale/ur.js`
- `saas/workspace-exports.js`
- `saas/workspace-finance-platform.js`
- `saas/workspace-finance.js`
- `saas/workspace-gadgets.js`
- `saas/workspace-stock.js`
- `scripts/localization.test.mjs`
- `src/automation/engine.js`
- `src/c02-commercial.js`
- `src/c02-finance-readiness.js`
- `src/c02-owner-routes.js`
- `src/c02-remedy.js`
- `src/finance/routes.js`
- `src/finance/service.js`
- `src/pipeline.js`
- `src/saas-platform.js`
- `src/server.js`
