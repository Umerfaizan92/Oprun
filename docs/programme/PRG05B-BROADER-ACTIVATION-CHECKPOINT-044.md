# Checkpoint 044 — broader controlled workspace activation

## Provenance

- Accepted executable `6e14a531094edd1a28f797eec3eed53ff04be574`.
- Published foundation `38f11df02b929c5129cb218b100435075304b545`.
- Independent acceptance and baseline `f6ae09fbf9eb4893ba0e5f12e6346fa0594b0bb5`.
- Tested candidate `096ad0d455cc1a03ad96be141299f6c9a6b8d1bd`.
- Branch `codex/prg05b-broader-activation-20261129`.

Git ancestry and remote checks confirm the accepted review follows the publication and its executable. The independent evidence, dependency files and Render blueprint retain their baseline bytes. The CP-262 appendix records publication, completed verification, separate release gates and the PRG-05B qualification of the reused T-271 identifier.

## Capability decision

The [inventory](PRG05B-CAPABILITY-INVENTORY-044.md) reconciles 46 subscriber and 20 founder probe rows, their aliases, registered APIs, implementation surfaces and prerequisite boundaries. It also records Stock, product/service lists, meetings, hiring, role and entitlement enforcement, workflow dependencies and canonical activation views. Founder operations stay subject to their existing operator controls.

The owner can explicitly include broader changes in the existing activation preview. The deterministic registry supports these scope decisions:

| Capability | Current eligibility and effect | Reversal |
|---|---|---|
| Stock (`stock`) | Approved activity-pack recommendation, an eligible subscription, stock-item capacity and recommended module mode. Manual disable takes precedence. Applies the existing switch and may prioritise the Stock view subject to existing read permission. | Safe only with matching live settings and no inventory or movement records. |
| Media Studio (`media`, view `video`) | Approved recommendation, explicit broader selection, recommended module mode, local renderer availability and media capacity. Applies only the existing module switch. Local export and hosted AI operations still require their own requests and access. | Switch stays on during automatic rollback to protect projects and in-flight work. Review separately in Modules. |
| CRM, enquiries, quotes, bookings, jobs, invoices, ledger and financial reports | Navigation priority for existing routes. Quotes and bookings are prioritised for service and hybrid models. The registry uses existing role definitions and read grants. Quote priority checks customer and jobs access. Subscription restrictions suppress priority and revoked grants remove it immediately. | Matching history can restore the preceding eligible priority. Existing routes and records stay accessible under their own controls. |
| Pipeline guidance | Existing service, product and hybrid templates. A selected compatible template may add standard stages without altering existing stages or assignments. Mixed templates and customised order retain their established review boundary. | Removing added guidance, reassigning records and enabling automations require separate review. |

Products and services remain under existing activity, onboarding and inventory mechanisms. Other optional modules retain manual, provider, publication or regulatory prerequisites, with links to existing setup screens. Media dependency and capacity checks are local to preview and approval. The flow never calls provider capability probes during activation. No financial, publishing, workflow-dispatch or staff-policy write is introduced. It preserves manual module choices and leaves external actions under their existing approval paths.

B1 uses the same state logic for history and idempotent replay. A previously applied request returns its original immutable receipt, with the current applied or superseded status, to an active owner only. B2 maps stable errors and safe reason codes to English, Hindi, Urdu and Arabic guidance, including actionable refresh, subscription, storage, manual and unsupported rollback feedback. Existing authority, transaction, coexistence and data preservation controls cover B3–B5.

## Verification environment

The isolated worktrees reused the existing lockfile install. Node 22.22.0 and 22.23.5 both used npm 11.19.1. Full build parents left `NODE_ENV` and `OPRUN_TEST_STRIPE_COMPAT` unset. Commands ran with an empty parent environment except `HOME=/tmp/c44-results`, `SUPERPRO_SKIP_DOTENV=1`, `LITESTREAM_BIN=/tmp/oprun-restore-tool/litestream` and the Node plus system path. The path was `/tmp/<runtime>/node_modules/.bin:/opt/codex/runtimes/codex-primary-runtime/dependencies/node/bin:/usr/local/bin:/usr/bin:/bin`, with `oprun-node22220` or `oprun-node22` first. Browser commands used `PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright`.

The main, foundation and PRG-05A original-tree fixtures were pinned to `234f56d9818da0590d5dabf1a4fa7b7a8139a7dd`, `e8ee5228575d171c1667ec87c2b542df7e68864e` and `2c206a39fff174d59c8db74280201cf2f9794aa4`. The prior checksum-verified Litestream v0.3.13 local replica fixture was reused. Broader activation history was also tested through a synthetic SQLite online backup and restored server. Coordination across processes assumes a shared SQLite database.


Focused, browser and final static checks used `HOME=/tmp/c44-final-focus` with the same cleared environment and runtime-specific path. The table lists passing tests and process exit codes. TAP acceptance had zero failures, skips and TODOs.

| Mandatory suite | Node 22.22.0 | Node 22.23.5 |
|---|---:|---:|
| Adaptive | 38 / exit 0 | 38 / exit 0 |
| Queue | 22 / exit 0 | 22 / exit 0 |
| Finance | 53 / exit 0 | 53 / exit 0 |
| Foundation | 15 / exit 0 | 15 / exit 0 |
| Backend | 59 / exit 0 | 59 / exit 0 |
| Restore | 4 / exit 0 | 4 / exit 0 |
| Independent PRG-05A browser | 6 / exit 0 | 6 / exit 0 |
| Independent PRG-05B browser | 5 / exit 0 | 5 / exit 0 |
| Onboarding and broader activation browser | 16 / exit 0 | 16 / exit 0 |


Both Node versions passed the accepted 189-test matrix and the two new mandatory tests. The 189 count is the established sum across the existing invocations and includes suites that intentionally exercise onboarding contracts again in the backend group.

On Node 22.22.0, plain `npm test` passed 73 build steps and `npm test -- --manifest` passed 74, each exiting 0. The module sweep checked 66 rows with zero reported problems. Finance browser, Reel Maker browser, runtime smoke, generated site, preservation audit, manifest, secret scan and project memory all exited 0. The production dependency audit reported zero known vulnerabilities. The module sweep and supplemental site, smoke, preservation and product UI checks ran on the preceding checkpoint `7e24d29440edd30f4047229c64642a7f189924d9`. The final renderer eligibility refinement was covered by the broader acceptance suite and both full builds.

The first two full build attempts on the superseded checkpoint were stopped after the renderer refinement (exit 143). The first independent PRG-05A and PRG-05B browser runs on Node 22.22.0 timed out (exit 1) during concurrent verification. Sequential reruns passed on the exact same candidate. No independent test was edited.

The tenant sweeps reported zero leaks, changed foreign-tenant rows or server errors. plain: 520 routes, 4555 requests, manifest: 520 routes, 4555 requests.

### Commands

```sh
# Runtime path: oprun-node22220
bash -c node\ --version\ \&\&\ npm\ --version
env OPRUN_MAIN_TREE=/workspace/Oprun-c38-main OPRUN_PRG05A_ORIGINAL_TREE=/workspace/Oprun-c38-manifest-final node --test --test-concurrency=1 scripts/workspace-broader-activation.test.mjs scripts/workspace-activation.test.mjs scripts/workspace-adaptive-corrections.test.mjs scripts/workspace-adaptive.test.mjs scripts/onboarding-questions.test.mjs scripts/onboarding-interview.test.mjs scripts/onboarding-proposal.test.mjs scripts/localization.test.mjs scripts/localization-live.test.mjs qa/programme/prg05a-independent.test.mjs qa/programme/prg05a-reacceptance-independent.test.mjs qa/programme/prg05b-independent.test.mjs
node --test --test-concurrency=1 qa/programme/queue-independent-review.test.mjs scripts/programme-queue-isolation.test.mjs
node --test --test-concurrency=1 qa/programme/prg03-final-acceptance-independent.test.mjs qa/programme/prg03-closure-acceptance.test.mjs qa/programme/prg03-closure-independent.test.mjs scripts/finance.test.mjs scripts/programme-payment-currency.test.mjs
env PRG04_ORIGINAL_TREE=/workspace/Oprun-c36-original node --test --test-concurrency=1 qa/programme/prg04-final-acceptance-independent.test.mjs scripts/workspace-configuration.test.mjs scripts/workspace-configuration-operability.test.mjs
node --test --test-concurrency=1 scripts/tenant-isolation.test.mjs scripts/integration-tenant.test.mjs scripts/release-security.test.mjs scripts/db-schema.test.mjs scripts/country-rules.test.mjs scripts/module-rules.test.mjs scripts/onboarding-interview.test.mjs scripts/onboarding-proposal.test.mjs
env OPRUN_MAIN_TREE=/workspace/Oprun-c38-main node --test --test-concurrency=1 scripts/restore-drill.test.mjs qa/programme/combined-backend-restore.test.mjs qa/programme/combined-acceptance-independent.test.mjs
env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright node qa/programme/prg05a-browser-independent.mjs
env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright node qa/programme/prg05b-browser-independent.mjs
env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright npm run test:onboarding-ui
```

```sh
# Runtime path: oprun-node22
bash -c node\ --version\ \&\&\ npm\ --version
env OPRUN_MAIN_TREE=/workspace/Oprun-c38-main OPRUN_PRG05A_ORIGINAL_TREE=/workspace/Oprun-c38-manifest-final node --test --test-concurrency=1 scripts/workspace-broader-activation.test.mjs scripts/workspace-activation.test.mjs scripts/workspace-adaptive-corrections.test.mjs scripts/workspace-adaptive.test.mjs scripts/onboarding-questions.test.mjs scripts/onboarding-interview.test.mjs scripts/onboarding-proposal.test.mjs scripts/localization.test.mjs scripts/localization-live.test.mjs qa/programme/prg05a-independent.test.mjs qa/programme/prg05a-reacceptance-independent.test.mjs qa/programme/prg05b-independent.test.mjs
node --test --test-concurrency=1 qa/programme/queue-independent-review.test.mjs scripts/programme-queue-isolation.test.mjs
node --test --test-concurrency=1 qa/programme/prg03-final-acceptance-independent.test.mjs qa/programme/prg03-closure-acceptance.test.mjs qa/programme/prg03-closure-independent.test.mjs scripts/finance.test.mjs scripts/programme-payment-currency.test.mjs
env PRG04_ORIGINAL_TREE=/workspace/Oprun-c36-original node --test --test-concurrency=1 qa/programme/prg04-final-acceptance-independent.test.mjs scripts/workspace-configuration.test.mjs scripts/workspace-configuration-operability.test.mjs
node --test --test-concurrency=1 scripts/tenant-isolation.test.mjs scripts/integration-tenant.test.mjs scripts/release-security.test.mjs scripts/db-schema.test.mjs scripts/country-rules.test.mjs scripts/module-rules.test.mjs scripts/onboarding-interview.test.mjs scripts/onboarding-proposal.test.mjs
env OPRUN_MAIN_TREE=/workspace/Oprun-c38-main node --test --test-concurrency=1 scripts/restore-drill.test.mjs qa/programme/combined-backend-restore.test.mjs qa/programme/combined-acceptance-independent.test.mjs
env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright node qa/programme/prg05a-browser-independent.mjs
env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright node qa/programme/prg05b-browser-independent.mjs
env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright npm run test:onboarding-ui
```

```sh
# Node 22.22.0
npm test
npm test -- --manifest
env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright npm run verify:modules
npm run check:site
npm run smoke:test
node scripts/release-audit.mjs --base 234f56d9818da0590d5dabf1a4fa7b7a8139a7dd --json /tmp/c44-results/preservation.json
env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright npm run test:reel-maker-ui
env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright npm run test:finance-ui
npm run verify:manifest
npm run security:secrets
npm run memory:validate
npm audit --omit=dev --json --fetch-retries=0 --cache /tmp/c44-results/npm-cache
```

## Changed files and handover

- M `.claude/project-memory/CHECKPOINTS.md`
- M `SHA256SUMS.txt`
- A `docs/programme/PRG05B-CAPABILITY-INVENTORY-044.md`
- M `saas/workspace-interview-copy.js`
- M `saas/workspace-interview.js`
- M `saas/workspace.html`
- M `scripts/test-onboarding-interview-ui.mjs`
- A `scripts/workspace-broader-activation.test.mjs`
- M `src/module-rules.js`
- M `src/server.js`
- A `src/workspace-activation-capabilities.js`
- M `src/workspace-activation.js`
- M `.claude/project-memory/SESSION_HANDOVER.md`
- A `docs/programme/PRG05B-BROADER-ACTIVATION-CHECKPOINT-044.md`


The publication commit contains this report, the companion handover and the resulting manifest. Its exact SHA is the branch ref verified by GitHub after publication. Submit this branch for independent acceptance. Review especially the role and grant ceiling for navigation, renderer and capacity changes between preview and approval, and historical replay after supersession. PRG-05C, PRG-06, PRG-07, PRG-08, PRG-09 and PRG-10–PRG-32 retain their existing allocations. T-274 remains design-only and production release gates remain open.
