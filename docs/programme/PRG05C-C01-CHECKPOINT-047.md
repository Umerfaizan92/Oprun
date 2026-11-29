# Checkpoint 047 — PRG-05C-C01 activity and jurisdiction foundation

## Provenance and scope

- Accepted PRG-05B executable: `096ad0d455cc1a03ad96be141299f6c9a6b8d1bd`
- Independent acceptance and runtime baseline: `177eec482dde12a8f80d8cf2a5c07dac98dac601`
- Research documentation: `c441f7ad1a5c78dcac50a499c2ae393039547210`
- Tested candidate: `5603ec1eff5f316ce13361b81661fa59f4696062`
- Branch: `codex/prg05c-c01-activity-foundation-20261129`

The runtime branch starts directly at the independent acceptance commit. The [research register](PRG06-PRG05C-CHECKPOINT-046.md) was copied byte-for-byte, Git blob `0bd81e6d6c2a4eca54cf697a069de4d491fe5754`. No research branch was merged. CP-263 retains its historical entry and has a separate clarification qualifying local task identifiers and recording I1 and I3 under PRG-08. I2 and I4 controls remain in place.

## Architecture and behaviour

| Existing source | Reused boundary or gap |
|---|---|
| `src/onboarding-interview.js`, `src/onboarding-questions.js` | Resumable interview and existing answer states. C01 reuses its credential indicator check for short location labels. |
| `src/onboarding-proposal.js`, `src/country-profile.js`, `src/country-rules.js`, `src/industry-registry.js` | Existing business profile, registered jurisdiction reference, country metadata and industry sources. An operating location carries its own explicit declaration. |
| `src/workspace-composition.js` | Existing activity packs and model recommendations. New interview-managed activity IDs use the next revision namespace. A keyed line such as `hybrid [activity-r2-0]: Updated name` retains the approved activity ID and context. Explicit keys are checked against the tenant's current plan. The review still shows additions, changes and removals. |
| `src/workspace-configuration.js`, `src/workspace-configuration-schema.js` | Operating context is an optional version-1 object on an existing activity record. Preview and approval bind the tenant, revision, current context and exact normalized configuration. The existing owner recheck, immediate transaction, immutability, audit event, exports and rollback apply. No DDL, migration or profile backfill is required. |
| `src/workspace-activation.js`, `src/workspace-activation-capabilities.js`, `src/staff-access.js` | Existing activation and access layers continue to control operational access. Descriptive context approval writes a revision and audit event. |
| `src/saas-platform.js`, `src/pipeline.js`, `src/finance/routes.js`, `src/payments.js` | Customer, job, invoice and payment records remain in the existing stores. Activity or location assignments to operational records belong to later allocations. |

Owners can optionally annotate approved activities, including manually configured activities, in Guided setup. The editor appears after the first approved activity plan. Interview-managed renames use the displayed stable ID, and manually configured names continue to use their existing configuration path. Activity context includes primary or secondary priority, service, product or hybrid model, payer category and up to eight labelled premises-based, mobile or online locations per activity. Reported operating jurisdictions, unknowns and conflicts are entered per location. The registered business jurisdiction is displayed separately. The structured operating model records owner context. Owners still use the interview activity type to change the model that drives workspace recommendations. Old revisions keep their original bytes, and existing subscribers can leave context unset. Removing an interview activity only changes the proposed configuration.

Readiness is descriptive. The server derives ordinary configuration, research required, evidence required, regulatory verification required, provider approval required or unsupported capability from the owner declaration and existing jurisdiction metadata. Authorisation is always unverified. The editor accepts short location labels and structured fields. It provides no document upload, approval verification, regulated operation, clinical or claims processing, trust accounting or provider dispatch. Rollback copies descriptive data into a new revision. Live staff privileges and provider approvals remain governed by their own controls.

The final change labels mixed payers explicitly and tells owners when approval will record their review. The interface uses English, Hindi, Urdu and Arabic with English fallback. The independent review should inspect keyed renames, the owner preview token, regional input, RTL consent, and replay of existing activation receipts after a descriptive revision. C02–C11, PRG-06, other separately allocated programmes and production release approval remain open. T-274 remains design-only.

## Verification environment

The worktrees reused the existing lockfile installation after a byte comparison of `package-lock.json`. Verification used Node 22.22.0 and 22.23.5, npm 11.19.1, local synthetic databases and checksum-verified Litestream v0.3.13. The parent environment was cleared with `env -i`, then set to `HOME=/tmp/c47-results`, `SUPERPRO_SKIP_DOTENV=1`, `LITESTREAM_BIN=/tmp/oprun-restore-tool/litestream` and `PATH=/tmp/<runtime>/node_modules/.bin:/opt/codex/runtimes/codex-primary-runtime/dependencies/node/bin:/usr/local/bin:/usr/bin:/bin`. Runtime directories were `oprun-node22220` and `oprun-node22`. Browser checks also used `PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright`. Both full builds left `NODE_ENV` and `OPRUN_TEST_STRIPE_COMPAT` unset in the parent environment. Verification subprocesses use their isolation settings as defined by the test harnesses.

The accepted 197-test matrix and two new C01 tests ran on each Node version on `e2b0aea072e8fd4c42678cf1f6ff011e21febd6a`. The browser and targeted C01 checks ran on `81fc6b6ecb2a9f65f34d2dfbbba78b2bfbef753e`, which changes the operating context copy, its rendering, browser assertions and manifest. The final SHA adds only the regenerated catalogue and manifest. Full builds ran on the final candidate. Those builds and targeted checks used `HOME=/tmp/c47-final`. There were zero failures, cancellations, skips or TODOs in the final TAP runs. The totals follow the accepted grouping, which runs onboarding contracts in both the adaptive and backend groups.

| Mandatory suite | Node 22.22.0 | Node 22.23.5 |
|---|---:|---:|
| Adaptive, C01 and broader independent | 46/46, exit 0 | 46/46, exit 0 |
| Queue | 22/22, exit 0 | 22/22, exit 0 |
| Strict financial and closure | 53/53, exit 0 | 53/53, exit 0 |
| Foundation and original adoption | 15/15, exit 0 | 15/15, exit 0 |
| Security, tenants and onboarding | 59/59, exit 0 | 59/59, exit 0 |
| Restore and combined upgrade | 4/4, exit 0 | 4/4, exit 0 |


On Node 22.22.0, plain `npm test` completed 73/73 checks and `npm test -- --manifest` completed 74/74. Both exited 0 and ran 139 contract files. Each tenant sweep reported zero leaks, changed foreign-tenant rows or server errors. Plain build covered 520 routes and 4555 synthetic requests and the manifest build covered 520 routes and 4555 synthetic requests. The separate module sweep checked 66 modules with zero problems on the matrix candidate. Site, smoke, preservation, production dependency audit, manifest, secret scan and project memory all exited 0. The dependency audit reported zero vulnerabilities.

On the matrix candidate, the independent PRG-05A, PRG-05B and broader activation browser suites passed 6, 5 and 4 checks respectively on each runtime. Onboarding browser verification passed 20 checks per runtime, including English desktop, Hindi tablet and Urdu and Arabic phone coverage for C01. The earlier PRG-05A reacceptance browser suite passed five checks on Node 22.22.0. The locale catalogue assertion also ran on both runtimes against the final copy using a targeted selector. The S1 historical characterisation reproduced separately and is outside the acceptance totals. A supplemental Node 22.22.0 replay probe approved a product plan and its Stock activation, approved a descriptive operating context, then replayed the original activation token. The original receipt was unchanged, its state remained applied and history contained exactly one activation record. The probe exited 0.

The initial full builds stopped with exit 143 when the UI copy was refined. Both subsequent builds exited 1 because the generated design catalogue still referenced the previous stylesheet version. Regenerating the catalogue resolved the failing contract. The two direct catalogue tests passed on both Node versions with exit 0. The first adaptive runs exited 1 because the renderer-unavailable and prior-foundation fixture paths were absent. Both complete adaptive reruns passed with the fixtures set and the original tests unchanged. The first npm audit request exited 1 against the registry with the cleared runtime environment. The audit passed when retried using the cloud network environment. Restore fixtures were local only.

Original-tree test references include main `234f56d9818da0590d5dabf1a4fa7b7a8139a7dd`, foundation `e8ee5228575d171c1667ec87c2b542df7e68864e`, PRG-05A `2c206a39fff174d59c8db74280201cf2f9794aa4` and PRG-05B `6e14a531094edd1a28f797eec3eed53ff04be574`. The renderer-unavailable fixture uses the C01 matrix candidate with a temporary local `ffmpeg-static` stub returning null. The Litestream executable hash is `bbd8b9baa5bd9ae35318bececace384247b71fed4269a3e3cb8a8ac3f6c957bb`.

### Commands

```sh
# Runtime path oprun-node22220
bash -c node\ --version\ \&\&\ npm\ --version
env OPRUN_NO_RENDERER_TREE=/workspace/Oprun-c47-no-renderer OPRUN_PRG05B_FOUNDATION_TREE=/workspace/Oprun-c42-manifest OPRUN_MAIN_TREE=/workspace/Oprun-c38-main OPRUN_PRG05A_ORIGINAL_TREE=/workspace/Oprun-c38-manifest-final node --test --test-concurrency=1 scripts/workspace-activity-context.test.mjs scripts/workspace-broader-activation.test.mjs scripts/workspace-activation.test.mjs scripts/workspace-adaptive-corrections.test.mjs scripts/workspace-adaptive.test.mjs scripts/onboarding-questions.test.mjs scripts/onboarding-interview.test.mjs scripts/onboarding-proposal.test.mjs scripts/localization.test.mjs scripts/localization-live.test.mjs qa/programme/prg05a-independent.test.mjs qa/programme/prg05a-reacceptance-independent.test.mjs qa/programme/prg05b-independent.test.mjs qa/programme/prg05b-broader-independent.test.mjs
node --test --test-concurrency=1 qa/programme/queue-independent-review.test.mjs scripts/programme-queue-isolation.test.mjs
node --test --test-concurrency=1 qa/programme/prg03-final-acceptance-independent.test.mjs qa/programme/prg03-closure-acceptance.test.mjs qa/programme/prg03-closure-independent.test.mjs scripts/finance.test.mjs scripts/programme-payment-currency.test.mjs
env PRG04_ORIGINAL_TREE=/workspace/Oprun-c36-original node --test --test-concurrency=1 qa/programme/prg04-final-acceptance-independent.test.mjs scripts/workspace-configuration.test.mjs scripts/workspace-configuration-operability.test.mjs
node --test --test-concurrency=1 scripts/tenant-isolation.test.mjs scripts/integration-tenant.test.mjs scripts/release-security.test.mjs scripts/db-schema.test.mjs scripts/country-rules.test.mjs scripts/module-rules.test.mjs scripts/onboarding-interview.test.mjs scripts/onboarding-proposal.test.mjs
env OPRUN_MAIN_TREE=/workspace/Oprun-c38-main node --test --test-concurrency=1 scripts/restore-drill.test.mjs qa/programme/combined-backend-restore.test.mjs qa/programme/combined-acceptance-independent.test.mjs
env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright node qa/programme/prg05a-browser-independent.mjs
env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright node qa/programme/prg05b-browser-independent.mjs
env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright npm run test:onboarding-ui
env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright node qa/programme/prg05b-broader-browser.mjs
node --test --test-name-pattern=LOC-01 qa/programme/prg05a-reacceptance-independent.test.mjs
node --test --test-concurrency=1 scripts/workspace-activity-context.test.mjs
```

```sh
# Runtime path oprun-node22
bash -c node\ --version\ \&\&\ npm\ --version
env OPRUN_NO_RENDERER_TREE=/workspace/Oprun-c47-no-renderer OPRUN_PRG05B_FOUNDATION_TREE=/workspace/Oprun-c42-manifest OPRUN_MAIN_TREE=/workspace/Oprun-c38-main OPRUN_PRG05A_ORIGINAL_TREE=/workspace/Oprun-c38-manifest-final node --test --test-concurrency=1 scripts/workspace-activity-context.test.mjs scripts/workspace-broader-activation.test.mjs scripts/workspace-activation.test.mjs scripts/workspace-adaptive-corrections.test.mjs scripts/workspace-adaptive.test.mjs scripts/onboarding-questions.test.mjs scripts/onboarding-interview.test.mjs scripts/onboarding-proposal.test.mjs scripts/localization.test.mjs scripts/localization-live.test.mjs qa/programme/prg05a-independent.test.mjs qa/programme/prg05a-reacceptance-independent.test.mjs qa/programme/prg05b-independent.test.mjs qa/programme/prg05b-broader-independent.test.mjs
node --test --test-concurrency=1 qa/programme/queue-independent-review.test.mjs scripts/programme-queue-isolation.test.mjs
node --test --test-concurrency=1 qa/programme/prg03-final-acceptance-independent.test.mjs qa/programme/prg03-closure-acceptance.test.mjs qa/programme/prg03-closure-independent.test.mjs scripts/finance.test.mjs scripts/programme-payment-currency.test.mjs
env PRG04_ORIGINAL_TREE=/workspace/Oprun-c36-original node --test --test-concurrency=1 qa/programme/prg04-final-acceptance-independent.test.mjs scripts/workspace-configuration.test.mjs scripts/workspace-configuration-operability.test.mjs
node --test --test-concurrency=1 scripts/tenant-isolation.test.mjs scripts/integration-tenant.test.mjs scripts/release-security.test.mjs scripts/db-schema.test.mjs scripts/country-rules.test.mjs scripts/module-rules.test.mjs scripts/onboarding-interview.test.mjs scripts/onboarding-proposal.test.mjs
env OPRUN_MAIN_TREE=/workspace/Oprun-c38-main node --test --test-concurrency=1 scripts/restore-drill.test.mjs qa/programme/combined-backend-restore.test.mjs qa/programme/combined-acceptance-independent.test.mjs
env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright node qa/programme/prg05a-browser-independent.mjs
env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright node qa/programme/prg05b-browser-independent.mjs
env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright npm run test:onboarding-ui
env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright node qa/programme/prg05b-broader-browser.mjs
node --test --test-name-pattern=LOC-01 qa/programme/prg05a-reacceptance-independent.test.mjs
node --test --test-concurrency=1 scripts/workspace-activity-context.test.mjs
```

```sh
# Node 22.22.0
node scripts/build-design-catalogue.mjs
node --test scripts/design-catalogue.test.mjs
npm test
npm test -- --manifest
env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright npm run verify:modules
npm run check:site
npm run smoke:test
node scripts/release-audit.mjs --base 234f56d9818da0590d5dabf1a4fa7b7a8139a7dd --json /tmp/c47-results/preservation.json
npm run verify:manifest
npm run security:secrets
npm run memory:validate
env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright node qa/programme/prg05a-reacceptance-browser.mjs
node --test qa/programme/prg05a-reacceptance-characterisation.test.mjs
node /tmp/c47-replay.mjs
npm audit --omit=dev --json --fetch-retries=0 --cache /tmp/c47-results/npm-cache
```

## Changed files

- M `.claude/project-memory/CHECKPOINTS.md`
- M `.claude/project-memory/SESSION_HANDOVER.md`
- M `SHA256SUMS.txt`
- A `docs/programme/PRG05C-C01-CHECKPOINT-047.md`
- A `docs/programme/PRG06-PRG05C-CHECKPOINT-046.md`
- M `saas/design-system.html`
- M `saas/workspace-interview-copy.js`
- M `saas/workspace-interview.js`
- M `saas/workspace-redesign.css`
- M `saas/workspace.html`
- M `scripts/test-onboarding-interview-ui.mjs`
- A `scripts/workspace-activity-context.test.mjs`
- M `src/onboarding-interview.js`
- A `src/workspace-activity-context.js`
- M `src/workspace-composition.js`
- M `src/workspace-configuration.js`

The documentation publication commit adds this receipt and the handover and updates the manifest. The published SHA is the exact remotely verified branch head.
