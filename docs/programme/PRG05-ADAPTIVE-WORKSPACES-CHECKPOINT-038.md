# Checkpoint 038 — PRG-05 adaptive business workspaces

## Source and candidate

- Accepted combined executable `5afff00f6d9f1f3173f855ceb39af1e9c283a12e`.
- Combined publication `e648524ca6a62d6114049610ab77d5168054a900`.
- Independent combined acceptance `de807801ee1781a6db9fba0f57a099a5a4dd5154`, directly following the published checkpoint. See `CLAUDE-COMBINED-BACKEND-ACCEPTANCE.md`.
- Tested candidate `2c206a39fff174d59c8db74280201cf2f9794aa4`, a descendant of the independent acceptance on `codex/prg05-adaptive-workspaces-20261128`.
- Original foundation server `e8ee5228575d171c1667ec87c2b542df7e68864e` and original main server `234f56d9818da0590d5dabf1a4fa7b7a8139a7dd` ran in detached checkouts for the unchanged upgrade tests.

## Implemented

Guided setup retains the existing tenant-local session, cursor, corrected-answer history and voice/language support. It records answered, unknown, skipped and conflicting states and retains the existing four required questions and legacy setup proposal. Additional fields capture operating jurisdictions, business activities, organisational structure, funding, reporting, sensitive categories, and communication preferences. Existing business profile and interview fields cover the business description, service areas, customer categories, payments, staffing, software, goals and workflow. Only the categories allowed by the server are accepted for sensitive requirements. Common credential forms are rejected, and raw interview answers are excluded from adaptive revision metadata and audit logs. The original language support continues and the additional prompts have English, Hindi, Urdu and Arabic text.

The owner reviews an adaptive proposal in the existing Guided setup screen. Activities are entered one per line as `services:`, `products:` or `hybrid:`, with the primary activity first. The server composes multiple activity packs, deduplicates shared module recommendations, explains which activities support each recommendation, surfaces mixed needs, and proposes distinct workflow templates without forcing them into the active pipeline. It identifies missing and uncertain information, suggests role-review steps, and lists optional integrations with their capability status and separate verification requirement. Jurisdiction metadata remains descriptive. Unsupported regulated capabilities remain restricted.

Explicit owner consent creates an immutable workspace revision using the existing immediate transaction and active-membership recheck. The server rebuilds the draft and checks the proposal token, expected configuration revision and context held by the owner. The browser offers revision history, a detail view, confirmation before rollback, and approved shortcuts for modules that remain enabled. Rollback appends a revision with historical attribution. The new workflow preserves existing subscriber module settings, custom pipelines, grants and provider connections. The legacy guided-setup approval path remains available separately.

The optional AI ranking uses the existing AI provider shim and requires `OPRUN_ADAPTIVE_WORKSPACE_AI=1`, a configured provider, production mode and an explicit owner request. Only predefined business-model and module identifiers are sent. Malformed output, unknown or duplicate module codes, and extra fields fall back to deterministic recommendations. AI ranking is a transient suggestion and cannot grant permissions, connect a provider or change the approved snapshot. The provider path was disabled throughout verification.

## Scope and remaining limitations

The revision is a plan and an owner shortcut view. Production pipeline execution, live module toggles and staff authority remain in their existing controls. Labels and unresolved statuses are descriptive, with no inferred legal, subsidy, billing or licence decisions. PRG-06 research remains pending. New panel controls and explanations currently use English. Additional question translations await independent review. The credential checks cover common formats. Users should provide business categories and omit patient, client, staff, financial and credential records from interview text.

The append-only memory clarifications register PRG-08::X1, secure original integration-key recovery in D1, duplicate decision mapping M1, qualified queue task mapping M2, and CP-259 publication and test evidence. X1 and the other PRG-08 runtime and operational gates remain open. PRG-07 and PRG-09 remain reserved, PRG-10–PRG-32 are unchanged, and T-274 is design-only. This checkpoint is for independent PRG-05 acceptance.

## Verification environment

Node 22.22.0 primary and Node 22.23.5 compatibility, npm 11.19.1. Installation used `npm ci --cache /tmp/oprun-ci-0 --no-audit --no-fund --fetch-retries=0` with Node 22.22.0 (266 installed, exit 0). Test commands used an empty parent environment except for the following entries and the command-specific overrides listed below.

```text
PATH=/tmp/<runtime>/node_modules/.bin:/opt/codex/runtimes/codex-primary-runtime/dependencies/node/bin:/usr/local/bin:/usr/bin:/bin
HOME=/tmp/oprun-c38/home
SUPERPRO_SKIP_DOTENV=1
LITESTREAM_BIN=/tmp/oprun-restore-tool/litestream
```

Runtime paths were `oprun-node22220` and `oprun-node22`. `NODE_ENV` and `OPRUN_TEST_STRIPE_COMPAT` were unset in the build and production-path suite parents. The historical 26- and 135-test suites explicitly set both. The full build isolates contract subprocesses in test mode. The local browser uses Playwright's installed Chromium and the local synthetic servers use generated credentials. The Litestream linux/amd64 v0.3.13 archive matched the repository SHA-256 pin `eb75a3de5cab03875cdae9f5f539e6aedadd66607003d9b1e7a9077948818ba0`. Tests used local-only providers and filesystem replicas.

## Results and exact commands

All mandatory TAP suites below passed with zero failures, cancellations, skips and TODOs. Node's full build runner reports checks and contract files. The preserved historical defective-behaviour characterisations remain outside the acceptance matrix.

| Gate | Runtime | Result | Exit |
|---|---|---|---:|
| Adaptive workspace and onboarding | Both | 12/12, 12/12 | 0 each |
| Queue independent and concurrency | Both | 22/22, 22/22 | 0 each |
| Strict finance, closure, R1 finance and currency | Both | 53/53, 53/53 | 0 each |
| Foundation, operability and original workspace adoption | Both | 15/15, 15/15 | 0 each |
| Local restore and independent combined upgrades | Both | 4/4, 4/4 | 0 each |
| Localisation and new question catalogue | Both | 7/7 on each runtime | 0 each |
| Historical finance and queue regressions with explicit compatibility | 22.22.0 | 26/26 and 135/135 | 0 each |
| Backend, security, tenant, database and onboarding | 22.22.0 | 59/59 | 0 each |
| Onboarding, general workspace, and finance browser | 22.22.0 | 6, 37 and 12 checks respectively | 0 each |
| Reel Maker browser and module sweep | 22.22.0 | Reel Maker passed, 66 modules checked with zero problems | 0 each |
| Site, integration runtime, smoke, preservation and dependencies | 22.22.0 | All passed, zero unexpected functional removals, zero reported production vulnerabilities | 0 each |
| Plain npm test | 22.22.0 | 73/73 checks including 135 contract files; compat unset | 0 each |
| npm test with manifest | 22.22.0 | 74/74 checks including 135 contract files; compat unset | 0 each |
| Manifest, secret scan, project memory | 22.22.0 | Passed on candidate and rerun on checkpoint tree | 0 each |

Both full builds exercised the synthetic tenant sweep. Browser verification covered resumed interviews, corrected answers, translated prompts, preservation of the legacy proposal, and the complete new phone approval and rollback path. The initial locale-catalogue check detected missing entries for new prompts, fixed by adding the four-language entries. The initial browser run retained Hindi from an earlier test while the added case looked for English labels. The fixture now sets its intended locale before the new case. The initial full builds exited 1 with 72/73 and 73/74 top-level checks because the coverage test expected all dictionaries to contain every new key. The revised test preserves exact legacy-key coverage, asserts new-key coverage for the four translated languages, and verifies English fallback for each new prompt in the remaining dictionaries. The report records final build results. The runtime and the other focused suites are byte-identical between revisions fbbee89 and 2c206a3.

- adaptive-oprun-node22 — `node --test --test-concurrency=1 scripts/workspace-adaptive.test.mjs scripts/onboarding-questions.test.mjs scripts/onboarding-interview.test.mjs scripts/onboarding-proposal.test.mjs`
- adaptive-oprun-node22220 — `node --test --test-concurrency=1 scripts/workspace-adaptive.test.mjs scripts/onboarding-questions.test.mjs scripts/onboarding-interview.test.mjs scripts/onboarding-proposal.test.mjs`
- backend — `node --test --test-concurrency=1 scripts/tenant-isolation.test.mjs scripts/integration-tenant.test.mjs scripts/release-security.test.mjs scripts/db-schema.test.mjs scripts/country-rules.test.mjs scripts/module-rules.test.mjs scripts/onboarding-interview.test.mjs scripts/onboarding-proposal.test.mjs`
- build — `npm test`
- finance-oprun-node22 — `node --test --test-concurrency=1 qa/programme/prg03-final-acceptance-independent.test.mjs qa/programme/prg03-closure-acceptance.test.mjs qa/programme/prg03-closure-independent.test.mjs scripts/finance.test.mjs scripts/programme-payment-currency.test.mjs`
- finance-oprun-node22220 — `node --test --test-concurrency=1 qa/programme/prg03-final-acceptance-independent.test.mjs qa/programme/prg03-closure-acceptance.test.mjs qa/programme/prg03-closure-independent.test.mjs scripts/finance.test.mjs scripts/programme-payment-currency.test.mjs`
- foundation-oprun-node22 — `env PRG04_ORIGINAL_TREE=/workspace/Oprun-c36-original node --test --test-concurrency=1 qa/programme/prg04-final-acceptance-independent.test.mjs scripts/workspace-configuration.test.mjs scripts/workspace-configuration-operability.test.mjs`
- foundation-oprun-node22220 — `env PRG04_ORIGINAL_TREE=/workspace/Oprun-c36-original node --test --test-concurrency=1 qa/programme/prg04-final-acceptance-independent.test.mjs scripts/workspace-configuration.test.mjs scripts/workspace-configuration-operability.test.mjs`
- historical135 — `env NODE_ENV=test OPRUN_TEST_STRIPE_COMPAT=1 node --test --test-concurrency=1 qa/programme/prg03-g1-g3-acceptance.test.mjs qa/programme/prg03-financial-corrections-acceptance.test.mjs qa/programme/queue-independent-review.test.mjs scripts/programme-queue-isolation.test.mjs scripts/finance.test.mjs scripts/programme-payment-currency.test.mjs scripts/country-rules.test.mjs scripts/db-schema.test.mjs scripts/release-security.test.mjs scripts/tenant-isolation.test.mjs`
- historical26 — `env NODE_ENV=test OPRUN_TEST_STRIPE_COMPAT=1 node --test --test-concurrency=1 qa/programme/prg03-reacceptance-independent.test.mjs`
- integration — `npm run integration:test`
- locale-oprun-node22 — `node --test --test-concurrency=1 scripts/localization.test.mjs scripts/onboarding-questions.test.mjs`
- locale-oprun-node22220 — `node --test --test-concurrency=1 scripts/localization.test.mjs scripts/onboarding-questions.test.mjs`
- manifest-build — `npm test -- --manifest`
- manifest-final — `npm test -- --manifest`
- manifest — `npm run verify:manifest`
- memory — `npm run memory:validate`
- preservation — `node scripts/release-audit.mjs --base 234f56d9818da0590d5dabf1a4fa7b7a8139a7dd --json /tmp/oprun-c38/preservation.json`
- queue-oprun-node22 — `node --test --test-concurrency=1 qa/programme/queue-independent-review.test.mjs scripts/programme-queue-isolation.test.mjs`
- queue-oprun-node22220 — `node --test --test-concurrency=1 qa/programme/queue-independent-review.test.mjs scripts/programme-queue-isolation.test.mjs`
- restore-oprun-node22 — `env OPRUN_MAIN_TREE=/workspace/Oprun-c38-main node --test --test-concurrency=1 scripts/restore-drill.test.mjs qa/programme/combined-backend-restore.test.mjs qa/programme/combined-acceptance-independent.test.mjs`
- restore-oprun-node22220 — `env OPRUN_MAIN_TREE=/workspace/Oprun-c38-main node --test --test-concurrency=1 scripts/restore-drill.test.mjs qa/programme/combined-backend-restore.test.mjs qa/programme/combined-acceptance-independent.test.mjs`
- secrets — `npm run security:secrets`
- site — `npm run check:site`
- smoke — `npm run smoke:test`
- test-finance-ui — `env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright npm run test:finance-ui`
- test-onboarding-ui — `env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright npm run test:onboarding-ui`
- test-reel-maker-ui — `env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright npm run test:reel-maker-ui`
- test-ui — `env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright npm run test:ui`
- verify-modules — `env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright npm run verify:modules`
- version-oprun-node22 — `bash -c node\ --version\ \&\&\ npm\ --version`
- version-oprun-node22220 — `bash -c node\ --version\ \&\&\ npm\ --version`
- Production dependency audit — `npm audit --omit=dev --json --fetch-retries=0` with the Node 22.22.0 path and host registry environment.
- Manifest generation — `node scripts/update-manifest.mjs`.

## Changed files

Compared with independent accepted baseline `de807801ee1781a6db9fba0f57a099a5a4dd5154`. The checkpoint adds this report and updates the current handover and manifest.

```text
M	.claude/project-memory/CHECKPOINTS.md
M	.claude/project-memory/DECISIONS.md
M	SHA256SUMS.txt
M	saas/locale-core.js
M	saas/locale/ar.js
M	saas/locale/hi.js
M	saas/locale/ur.js
M	saas/workspace-interview.js
M	saas/workspace.html
M	scripts/localization.test.mjs
M	scripts/test-onboarding-interview-ui.mjs
A	scripts/workspace-adaptive.test.mjs
M	src/onboarding-interview.js
M	src/onboarding-questions.js
M	src/server.js
A	src/workspace-composition.js
M	src/workspace-configuration.js
M	.claude/project-memory/SESSION_HANDOVER.md
A	docs/programme/PRG05-ADAPTIVE-WORKSPACES-CHECKPOINT-038.md
```
