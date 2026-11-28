# Checkpoint 040 — PRG-05A bounded corrections

- Tested Checkpoint 038 implementation `2c206a39fff174d59c8db74280201cf2f9794aa4`.
- Published Checkpoint 038 implementation `dcb74f54057916d86a1a4aec048f42a863c0f66d`.
- Independent acceptance and direct correction baseline `bb201014e36014a60881fb2f30412f803da09812`.
- Tested correction `fe065b76465fae8fe5d2399ad3039d89bad40b7e`, descendant of the independent acceptance.
- Publication branch `codex/prg05a-corrections-20261128`.

Git verified the accepted review and implementation branch heads. The three independent test and browser artefacts have identical blobs to the review. CP-260 was clarified append-only, preserving the reviewer report, prior test record and original identifiers.

## Corrections

- **D1-A and D1-B.** The owner sees every activity proposed for preservation or addition and every activity proposed for removal, with change labels. The server uses the same plan to display, hash and save the revision. Adaptive provenance is stored in the revision metadata. Earlier snapshots are attributed from the tenant's immutable revision lineage only where an adaptive revision introduced a new key. Manual approval resets attribution and rollback inherits the target's attribution. The current adaptive plan releases space for replaced activities and retains manually authored activities, their packs and references. Explicitly skipping an already approved interview activity answer offers a consent-gated removal of its interview-managed activities. An unknown or conflicting answer still requires review. Owner recheck, transactional approval, stale-token refusal and immutable history remain in the existing approval path. Live modules, pipelines, staff grants, provider connections and operational records are preserved.
- **L2.** Sensitive category lists and jurisdiction lists accept ASCII and Arabic commas. Newline-delimited activity entries accept ordinary Unicode whitespace and leading comma delimiters after a valid prefix. Internal punctuation stays in the label. Code validation continues to reject malformed category lists and unknown prefixes. Unparseable jurisdiction text is shown as unknown.
- **AI-01 / O1.** Empty rankings fall back to workspace rules, alongside malformed, extra-field, duplicate and unknown-module output. No heading is shown for an empty list.
- **AI-02 / O2.** Ranking reserves one in-flight request per tenant across server processes using the same SQLite database. Limits are 12 admitted attempts per authenticated user and 20 per tenant in one-hour windows starting at first admission. A lease expires after 10 seconds. HTTP 429 responses include `Retry-After` and a localised wait message. The ranking provider deadline is 8 seconds across the request, with the existing provider's abort signal and the secondary-provider fallback disabled for this endpoint. The existing Gemini adapter may retry its compatibility request within that same deadline. Timing and quotas are fixed constants in `src/workspace-ranking-limit.js`. The existing production feature flag, configured provider, explicit owner consent and current proposal checks still apply. Failed calls consume a slot. Counters contain namespaced hashed scope keys and timing only. AI replies are not cached or shared.
- **SEC-01 / L1.** Credential detection covers common GitHub, Google, Slack, Stripe, webhook, AWS access key and PEM formats, and likely explicit credential assignments. The error and audit omit the submitted text. The interview warns users to omit passwords, credentials and sensitive personal records. Detection of arbitrary passwords and secret formats remains incomplete.
- **LOC-01 / L3.** Answer-state controls, proposal review, activity statuses, consent and validation, revision history, rollback and capability explanations use English, Hindi, Urdu and Arabic strings, with English fallback. Canonical input codes remain independent of labels. Bidirectional activity text uses automatic direction where displayed next to status. Desktop and mobile checks cover Arabic and Urdu layouts.

PRG-05B activation, PRG-05C industry capabilities, PRG-07, PRG-08 runtime work, PRG-09 and PRG-10–PRG-32 remain separately allocated. SQLite quota sharing requires a shared database. The local abort deadline governs the client's wait and cannot attest to a provider's internal billing. The correction is handed back for independent acceptance.

## Verification environment

Node 22.22.0 primary and 22.23.5 compatibility, npm 11.19.1 on each. Correction worktrees reused the previous checkpoint's locked install. Package manifest, lockfile and Render blueprint were unchanged. Both builds ran with `NODE_ENV` and `OPRUN_TEST_STRIPE_COMPAT` unset in the parent and `SUPERPRO_SKIP_DOTENV=1`. Only the local AI stand-in was used by ranking tests. The archived linux/amd64 Litestream v0.3.13 bundle matched SHA-256 `eb75a3de5cab03875cdae9f5f539e6aedadd66607003d9b1e7a9077948818ba0`. The detached original main and foundation upgrade fixtures were pinned at `234f56d9818da0590d5dabf1a4fa7b7a8139a7dd` and `e8ee5228575d171c1667ec87c2b542df7e68864e`.

Test processes used `env -i` with the chosen Node bin directory first on `PATH`, the supplied npm runtime bin and system bins, `HOME=/tmp/c40-results`, `SUPERPRO_SKIP_DOTENV=1` and `LITESTREAM_BIN=/tmp/oprun-restore-tool/litestream`. Browser tests added the local Playwright browser path. Historical reproductions used `HOME=/tmp`. The unchanged five reviewer characterisations passed on both runtimes before correction at the independent review checkout, whose executable tree is byte-identical to `2c206a3`. Their defective-behaviour assertions are historical and excluded from mandatory totals.

## Results

| Gate | Node 22.22.0 | Node 22.23.5 | Exit |
|---|---:|---:|---:|
| Correction, adaptive, independent, onboarding and locale tests | 21/21 | 21/21 | 0 each |
| Independent queue and concurrency tests | 22/22 | 22/22 | 0 each |
| Strict finance acceptance, closure, finance and currency | 53/53 | 53/53 | 0 each |
| Foundation and operability, including original workspace adoption | 15/15 | 15/15 | 0 each |
| Backend security, tenant isolation, database and onboarding | 59/59 | 59/59 | 0 each |
| Synthetic restore and combined upgrade tests | 4/4 | 4/4 | 0 each |
| Preserved independent browser checks | 6/6 | 6/6 | 0 each |
| Onboarding and RTL browser checks | 11/11 | 11/11 | 0 each |
| Plain npm test | 73/73 checks; 136 contract files | — | 0 |
| npm test with manifest | 74/74 checks; 136 contract files | — | 0 |
| Module sweep | 66 modules, zero problems | — | 0 |
| Manifest, secrets and project memory | All passed | — | 0 each |

Mandatory focused tests had zero failures, skips, cancellations or TODOs. Both full builds covered the synthetic tenant sweep. Initial correction tests failed an overly strict equality assertion that omitted the standard API envelope. The assertion now checks the established protocol fields and deterministic fallback explicitly. Earlier builds were stopped on the superseded test commit. Unchanged regression and browser commands ran on the identical executable and browser code at `b07c418`; the final builds and adaptive acceptance reruns used `fe065b7`. The five historical assertions passed 5/5 on each original-code run (exit 0) and, as expected, failed 5/5 on the corrected code (exit 1). These results do not contribute to the mandatory totals.

## Exact commands

- Initial dependencies were the existing lockfile install from Checkpoint 038. Runtime and dependency references were compared with the accepted checkout.
- Build: `npm test` and `npm test -- --manifest` from isolated worktrees at the same tested SHA.
- Original and corrected characterisations: `node --test qa/programme/prg05a-characterisation.test.mjs` with both historical flags unset. The corrected comparison used Node 22.22.0.
- adaptive-oprun-node22 — `node --test --test-concurrency=1 scripts/workspace-adaptive-corrections.test.mjs scripts/workspace-adaptive.test.mjs scripts/onboarding-questions.test.mjs scripts/onboarding-interview.test.mjs scripts/onboarding-proposal.test.mjs scripts/localization.test.mjs scripts/localization-live.test.mjs qa/programme/prg05a-independent.test.mjs`
- adaptive-oprun-node22220 — `node --test --test-concurrency=1 scripts/workspace-adaptive-corrections.test.mjs scripts/workspace-adaptive.test.mjs scripts/onboarding-questions.test.mjs scripts/onboarding-interview.test.mjs scripts/onboarding-proposal.test.mjs scripts/localization.test.mjs scripts/localization-live.test.mjs qa/programme/prg05a-independent.test.mjs`
- backend-oprun-node22 — `node --test --test-concurrency=1 scripts/tenant-isolation.test.mjs scripts/integration-tenant.test.mjs scripts/release-security.test.mjs scripts/db-schema.test.mjs scripts/country-rules.test.mjs scripts/module-rules.test.mjs scripts/onboarding-interview.test.mjs scripts/onboarding-proposal.test.mjs`
- backend-oprun-node22220 — `node --test --test-concurrency=1 scripts/tenant-isolation.test.mjs scripts/integration-tenant.test.mjs scripts/release-security.test.mjs scripts/db-schema.test.mjs scripts/country-rules.test.mjs scripts/module-rules.test.mjs scripts/onboarding-interview.test.mjs scripts/onboarding-proposal.test.mjs`
- finance-oprun-node22 — `node --test --test-concurrency=1 qa/programme/prg03-final-acceptance-independent.test.mjs qa/programme/prg03-closure-acceptance.test.mjs qa/programme/prg03-closure-independent.test.mjs scripts/finance.test.mjs scripts/programme-payment-currency.test.mjs`
- finance-oprun-node22220 — `node --test --test-concurrency=1 qa/programme/prg03-final-acceptance-independent.test.mjs qa/programme/prg03-closure-acceptance.test.mjs qa/programme/prg03-closure-independent.test.mjs scripts/finance.test.mjs scripts/programme-payment-currency.test.mjs`
- foundation-oprun-node22 — `env PRG04_ORIGINAL_TREE=/workspace/Oprun-c36-original node --test --test-concurrency=1 qa/programme/prg04-final-acceptance-independent.test.mjs scripts/workspace-configuration.test.mjs scripts/workspace-configuration-operability.test.mjs`
- foundation-oprun-node22220 — `env PRG04_ORIGINAL_TREE=/workspace/Oprun-c36-original node --test --test-concurrency=1 qa/programme/prg04-final-acceptance-independent.test.mjs scripts/workspace-configuration.test.mjs scripts/workspace-configuration-operability.test.mjs`
- independent-ui-oprun-node22 — `env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright node qa/programme/prg05a-browser-independent.mjs`
- independent-ui-oprun-node22220 — `env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright node qa/programme/prg05a-browser-independent.mjs`
- manifest — `npm run verify:manifest`
- memory — `npm run memory:validate`
- modules — `env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright npm run verify:modules`
- onboarding-ui-oprun-node22 — `env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright npm run test:onboarding-ui`
- onboarding-ui-oprun-node22220 — `env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright npm run test:onboarding-ui`
- queue-oprun-node22 — `node --test --test-concurrency=1 qa/programme/queue-independent-review.test.mjs scripts/programme-queue-isolation.test.mjs`
- queue-oprun-node22220 — `node --test --test-concurrency=1 qa/programme/queue-independent-review.test.mjs scripts/programme-queue-isolation.test.mjs`
- restore-oprun-node22 — `env OPRUN_MAIN_TREE=/workspace/Oprun-c38-main node --test --test-concurrency=1 scripts/restore-drill.test.mjs qa/programme/combined-backend-restore.test.mjs qa/programme/combined-acceptance-independent.test.mjs`
- restore-oprun-node22220 — `env OPRUN_MAIN_TREE=/workspace/Oprun-c38-main node --test --test-concurrency=1 scripts/restore-drill.test.mjs qa/programme/combined-backend-restore.test.mjs qa/programme/combined-acceptance-independent.test.mjs`
- secrets — `npm run security:secrets`
- versions-oprun-node22 — `bash -c node\ --version\ \&\&\ npm\ --version`
- versions-oprun-node22220 — `bash -c node\ --version\ \&\&\ npm\ --version`
- Generated manifest — `node scripts/update-manifest.mjs`.

## Changed files

Compared with `bb201014e36014a60881fb2f30412f803da09812`. The published checkpoint adds this report and updates the verified manifest and handover.

```text
M	.claude/project-memory/CHECKPOINTS.md
M	SHA256SUMS.txt
A	saas/workspace-interview-copy.js
M	saas/workspace-interview.js
M	saas/workspace.html
M	scripts/test-onboarding-interview-ui.mjs
A	scripts/workspace-adaptive-corrections.test.mjs
M	src/ai-provider-shim.js
M	src/onboarding-interview.js
M	src/server.js
M	src/workspace-composition.js
M	src/workspace-configuration.js
A	src/workspace-ranking-limit.js
M	.claude/project-memory/SESSION_HANDOVER.md
A	docs/programme/PRG05A-CORRECTIONS-CHECKPOINT-040.md
```
