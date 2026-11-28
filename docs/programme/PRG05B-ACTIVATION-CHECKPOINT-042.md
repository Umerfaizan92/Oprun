# Checkpoint 042 — PRG-05B controlled workspace activation

## Ancestry and reservation

- Accepted PRG-05A executable `fe065b76465fae8fe5d2399ad3039d89bad40b7e`.
- PRG-05A correction publication `025d35e8112c5d632f4dcc2885875b9ec1c32bc6`.
- independent acceptance and baseline `89a369b250c8cbcd334ac2edeef6f338657dcc78`. See `CLAUDE-PRG05A-REACCEPTANCE.md`.
- Tested PRG-05B candidate `6e14a531094edd1a28f797eec3eed53ff04be574`.
- Publication branch `codex/prg05b-workspace-activation-20261129`.

Remote heads and the ancestry chain were verified. Independent evidence under `qa/programme`, the dependency lockfile and Render blueprint retain their accepted bytes. The original main, PRG-04 and PRG-05A upgrade fixtures ran from their pinned detached trees. The CP-261 appendix qualifies publication and test claims. S1 stays separate, N1 retains its manual attribution semantics, N2 stays with PRG-09, and infrastructure limits remain recorded separately.

## Operational capability and boundary

- The adaptive interview and descriptive plan retain their existing lifecycle. The owner starts a separate operational preview from an approved plan. Previewed settings show the current and proposed module switches and pipeline stages, the retained and changed capabilities, priority navigation, workflow choices, conflicts and separate approvals.
- Stock is the automatic module integration in this checkpoint. It can be enabled through the existing module switch when the approved composition recommends it, the subscription remains eligible, and its recommended-mode configuration permits an additive override. A manual Stock disable is preserved. Existing module switches stay in force. Other recommended modules are listed for separate configuration. Existing APIs still control feature access and creation entitlements.
- Repeated recommendations resolve to one Stock switch. Activation can prioritise the existing Stock link for staff and owners who can read Stock, with an eligible subscription and matching applied settings. Navigation retains the existing role, grant and module filters. Activation does not grant a new privilege.
- The existing work pipeline guidance can add standard stages from the selected service, product or hybrid workflow when the stored pipeline is in compatible standard order. Existing stages and order stay in place. Mixed workflows require an explicit selection for pipeline additions. Legacy all-stage setups already include the recommendations. Unknown or custom orderings require separate review. Operational records, assignments and transaction stages are outside this change. Automatic workflow scheduling, communications templates, regulated capabilities and provider connections require their established separate processes.
- Explicit owner consent and a token bind the approved plan and expected activation revision to the exact configuration, eligibility and preview. Application rechecks the active session, ownership and eligibility within an immediate SQLite transaction. An application writes the config, immutable receipt and attributable audit record atomically. A duplicate preview approval replays the committed receipt. Stale, blocked and failed attempts are reported to the caller and leave no applied revision. A successful receipt records both owner approval and exact application. Earlier applied configurations read as superseded after a later change. Startup validates the history schema and fails closed on missing audit-referenced receipts.
- Rollback is a new approval and audited receipt. It can undo the latest automatic Stock enable while live settings still match exactly and the tenant has no inventory or movement records. It can restore previous eligible navigation priority. Existing records keep Stock available. Added guidance stages stay in place pending separate review. Live drift requires a fresh manual review. The transaction only writes module settings, pipeline guidance and activation history. Financial, provider, permission and communication records remain under existing controls.
- The owner panel extends Guided setup with history and apply/rollback controls in English, Hindi, Urdu and Arabic with English fallback. An owner-only JSON/CSV export lists the new receipts with safe summaries, excluding tokens and internal settings snapshots. Tools for reassigning existing workflow records and enabling additional modules remain outside automated activation.

SQLite provides cross-process activation coordination for servers sharing one database. History restore evidence is an isolated synthetic SQLite backup and reopened server. Existing combined restore verification uses a checksum-verified local Litestream replica. Independent acceptance should confirm the allowlist, approval and rollback boundaries, manual setting preservation and safe restore in the final candidate. PRG-05C, PRG-07, PRG-08, PRG-09 and PRG-10–PRG-32 remain separately allocated, and T-274 is design-only.

## Verification environment

The isolated worktrees reused the previous checkpoint's installation from the unchanged lockfile. The primary runtime was Node 22.22.0, with Node 22.23.5 compatibility. Both used npm 11.19.1. Commands ran in an empty parent environment with the selected Node bin and bundled npm path, system bin paths, `HOME=/tmp/c42-results`, `SUPERPRO_SKIP_DOTENV=1` and `LITESTREAM_BIN=/tmp/oprun-restore-tool/litestream`, plus the command-specific overrides listed below. The parent `NODE_ENV` and `OPRUN_TEST_STRIPE_COMPAT` were unset for both builds and the acceptance suites. Browsers used installed Playwright Chromium. Provider stand-ins and backups were local. The amd64 Litestream v0.3.13 archive SHA-256 was `eb75a3de5cab03875cdae9f5f539e6aedadd66607003d9b1e7a9077948818ba0`.

The exact base path was `/tmp/<runtime>/node_modules/.bin:/opt/codex/runtimes/codex-primary-runtime/dependencies/node/bin:/usr/local/bin:/usr/bin:/bin`, with `<runtime>` equal to `oprun-node22220` or `oprun-node22` respectively. The pinned fixture trees were main `234f56d9818da0590d5dabf1a4fa7b7a8139a7dd`, PRG-04 `e8ee5228575d171c1667ec87c2b542df7e68864e`, and PRG-05A `2c206a39fff174d59c8db74280201cf2f9794aa4`.

## Results

| Gate | Node 22.22.0 | Node 22.23.5 | Exit |
|---|---:|---:|---:|
| Activation, PRG-05A reacceptance, onboarding and locale tests | 30/30 | 30/30 | 0 each |
| Independent queue and concurrency tests | 22/22 | 22/22 | 0 each |
| Strict finance acceptance, closure, finance and currency | 53/53 | 53/53 | 0 each |
| Foundation and operability, including original workspace adoption | 15/15 | 15/15 | 0 each |
| Backend security, tenant isolation, database and onboarding | 59/59 | 59/59 | 0 each |
| Synthetic restore and combined upgrade tests | 4/4 | 4/4 | 0 each |
| Final activation regression, including legacy all-stage pipelines | 2/2 | 2/2 | 0 each |
| Preserved PRG-05A browser checks | 6/6 | 6/6 | 0 each |
| Onboarding, activation and RTL browser checks | 15/15 | 15/15 | 0 each |
| Historical finance suites with explicit compatibility | 26/26 and 135/135 | — | 0 each |
| PRG-05A reacceptance browser and S1 historical characterisation | 5/5 and 1/1 | — | 0 each |
| Plain npm test | 73/73 checks; 137 contract files | — | 0 |
| npm test with manifest | 74/74 checks; 137 contract files | — | 0 |
| Module sweep | 66 modules, zero problems | — | 0 |
| Smoke, site, and main-baseline preservation | All passed | — | 0 each |
| Manifest, secrets and project memory | All passed | — | 0 each |
| Production dependency audit | Zero reported vulnerabilities | — | 0 |

Mandatory focused TAP tests had zero failures, skips, cancellations or TODOs. Both full builds exercised the synthetic tenant sweep. The first local `node --test --test-concurrency=1 scripts/workspace-activation.test.mjs` run exited 1 because the fixture referenced the wrong delivery table name. The corrected fixture checks the existing communications delivery table, and both final builds use that correction. Review also aligned legacy empty pipeline arrays with the guide's effective all-stage presentation. The earlier full builds were stopped on the superseded candidate (exit 143). The final full builds and activation reruns used `6e14a53`. The original focused and independent checks were at `4c07986`, before that narrow compatibility change. The S1 run remains historical evidence and is excluded from mandatory results.

## Exact commands

- Builds — `npm test` and `npm test -- --manifest` in separate worktrees at the tested SHA.
- Production dependencies — `npm audit --omit=dev --json --fetch-retries=0 --cache /tmp/c42-results/npm-cache` on Node 22.22.0 with the existing registry environment.
- activation-final-oprun-node22 — `node --test --test-concurrency=1 scripts/workspace-activation.test.mjs`
- activation-final-oprun-node22220 — `node --test --test-concurrency=1 scripts/workspace-activation.test.mjs`
- adaptive-oprun-node22 — `env OPRUN_PRG05A_ORIGINAL_TREE=/workspace/Oprun-c38-manifest-final node --test --test-concurrency=1 scripts/workspace-activation.test.mjs scripts/workspace-adaptive-corrections.test.mjs scripts/workspace-adaptive.test.mjs scripts/onboarding-questions.test.mjs scripts/onboarding-interview.test.mjs scripts/onboarding-proposal.test.mjs scripts/localization.test.mjs scripts/localization-live.test.mjs qa/programme/prg05a-independent.test.mjs qa/programme/prg05a-reacceptance-independent.test.mjs`
- adaptive-oprun-node22220 — `env OPRUN_PRG05A_ORIGINAL_TREE=/workspace/Oprun-c38-manifest-final node --test --test-concurrency=1 scripts/workspace-activation.test.mjs scripts/workspace-adaptive-corrections.test.mjs scripts/workspace-adaptive.test.mjs scripts/onboarding-questions.test.mjs scripts/onboarding-interview.test.mjs scripts/onboarding-proposal.test.mjs scripts/localization.test.mjs scripts/localization-live.test.mjs qa/programme/prg05a-independent.test.mjs qa/programme/prg05a-reacceptance-independent.test.mjs`
- backend-oprun-node22 — `node --test --test-concurrency=1 scripts/tenant-isolation.test.mjs scripts/integration-tenant.test.mjs scripts/release-security.test.mjs scripts/db-schema.test.mjs scripts/country-rules.test.mjs scripts/module-rules.test.mjs scripts/onboarding-interview.test.mjs scripts/onboarding-proposal.test.mjs`
- backend-oprun-node22220 — `node --test --test-concurrency=1 scripts/tenant-isolation.test.mjs scripts/integration-tenant.test.mjs scripts/release-security.test.mjs scripts/db-schema.test.mjs scripts/country-rules.test.mjs scripts/module-rules.test.mjs scripts/onboarding-interview.test.mjs scripts/onboarding-proposal.test.mjs`
- finance-oprun-node22 — `node --test --test-concurrency=1 qa/programme/prg03-final-acceptance-independent.test.mjs qa/programme/prg03-closure-acceptance.test.mjs qa/programme/prg03-closure-independent.test.mjs scripts/finance.test.mjs scripts/programme-payment-currency.test.mjs`
- finance-oprun-node22220 — `node --test --test-concurrency=1 qa/programme/prg03-final-acceptance-independent.test.mjs qa/programme/prg03-closure-acceptance.test.mjs qa/programme/prg03-closure-independent.test.mjs scripts/finance.test.mjs scripts/programme-payment-currency.test.mjs`
- foundation-oprun-node22 — `env PRG04_ORIGINAL_TREE=/workspace/Oprun-c36-original node --test --test-concurrency=1 qa/programme/prg04-final-acceptance-independent.test.mjs scripts/workspace-configuration.test.mjs scripts/workspace-configuration-operability.test.mjs`
- foundation-oprun-node22220 — `env PRG04_ORIGINAL_TREE=/workspace/Oprun-c36-original node --test --test-concurrency=1 qa/programme/prg04-final-acceptance-independent.test.mjs scripts/workspace-configuration.test.mjs scripts/workspace-configuration-operability.test.mjs`
- historical135 — `env NODE_ENV=test OPRUN_TEST_STRIPE_COMPAT=1 node --test --test-concurrency=1 qa/programme/prg03-g1-g3-acceptance.test.mjs qa/programme/prg03-financial-corrections-acceptance.test.mjs qa/programme/queue-independent-review.test.mjs scripts/programme-queue-isolation.test.mjs scripts/finance.test.mjs scripts/programme-payment-currency.test.mjs scripts/country-rules.test.mjs scripts/db-schema.test.mjs scripts/release-security.test.mjs scripts/tenant-isolation.test.mjs`
- historical26 — `env NODE_ENV=test OPRUN_TEST_STRIPE_COMPAT=1 node --test --test-concurrency=1 qa/programme/prg03-reacceptance-independent.test.mjs`
- independent-ui-oprun-node22 — `env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright node qa/programme/prg05a-browser-independent.mjs`
- independent-ui-oprun-node22220 — `env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright node qa/programme/prg05a-browser-independent.mjs`
- manifest — `npm run verify:manifest`
- memory — `npm run memory:validate`
- modules — `env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright npm run verify:modules`
- onboarding-ui-oprun-node22 — `env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright npm run test:onboarding-ui`
- onboarding-ui-oprun-node22220 — `env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright npm run test:onboarding-ui`
- preservation — `node scripts/release-audit.mjs --base 234f56d9818da0590d5dabf1a4fa7b7a8139a7dd --json /tmp/c42-results/preservation.json`
- queue-oprun-node22 — `node --test --test-concurrency=1 qa/programme/queue-independent-review.test.mjs scripts/programme-queue-isolation.test.mjs`
- queue-oprun-node22220 — `node --test --test-concurrency=1 qa/programme/queue-independent-review.test.mjs scripts/programme-queue-isolation.test.mjs`
- reacceptance-ui-oprun-node22220 — `env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright node qa/programme/prg05a-reacceptance-browser.mjs`
- restore-oprun-node22 — `env OPRUN_MAIN_TREE=/workspace/Oprun-c38-main node --test --test-concurrency=1 scripts/restore-drill.test.mjs qa/programme/combined-backend-restore.test.mjs qa/programme/combined-acceptance-independent.test.mjs`
- restore-oprun-node22220 — `env OPRUN_MAIN_TREE=/workspace/Oprun-c38-main node --test --test-concurrency=1 scripts/restore-drill.test.mjs qa/programme/combined-backend-restore.test.mjs qa/programme/combined-acceptance-independent.test.mjs`
- s1-characterisation-oprun-node22220 — `node --test qa/programme/prg05a-reacceptance-characterisation.test.mjs`
- secrets — `npm run security:secrets`
- site — `npm run check:site`
- smoke — `npm run smoke:test`
- versions-oprun-node22 — `bash -c node\ --version\ \&\&\ npm\ --version`
- versions-oprun-node22220 — `bash -c node\ --version\ \&\&\ npm\ --version`
- Generated manifest — `node scripts/update-manifest.mjs`.

## Changed files

Compared with independent acceptance `89a369b250c8cbcd334ac2edeef6f338657dcc78`. The publication adds this report and updates the verified manifest and handover.

```text
M	.claude/project-memory/CHECKPOINTS.md
M	SHA256SUMS.txt
M	saas/workspace-interview-copy.js
M	saas/workspace-interview.js
M	saas/workspace-nav.js
M	saas/workspace.html
M	scripts/test-onboarding-interview-ui.mjs
A	scripts/workspace-activation.test.mjs
M	src/module-rules.js
M	src/saas-platform.js
M	src/server.js
A	src/workspace-activation.js
M	.claude/project-memory/SESSION_HANDOVER.md
A	docs/programme/PRG05B-ACTIVATION-CHECKPOINT-042.md
```
