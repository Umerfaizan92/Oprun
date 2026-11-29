# Checkpoint 055 — PRG-05C-C01 refinements

## Provenance

- Independent acceptance baseline: `b16ddc364e1fa468a4a80166402d066cb4d44589`.
- Previously accepted executable: `5603ec1eff5f316ce13361b81661fa59f4696062`.
- Final tested executable: `0d22405892a9d2fc0be63c7486db5b0037b3e44d`.
- Isolated publication branch: `codex/prg05c-c01-refinements-20261129`.

The candidate descends directly from the independently accepted branch. The frozen implementation, original independent report, characterisation and acceptance suites were preserved. CP-264 has an append-only publication and test clarification.

## Findings and boundaries

| Finding | Correction |
|---|---|
| N1 | Configuration approval derives issued and ambiguous identifiers from the tenant's immutable revision history. Allocation excludes every historical activity and pack key. Manual entry can preserve existing active keys but cannot allocate the current generated namespace or reissue removed activity keys. A stable key retains identity on rename, reordering and an exact historical rollback. A historical gap without a recorded rollback or an unexplained pack reassignment requires review. A clean earlier snapshot remains available when a quarantined key is excluded. |
| N2 | Incoming location labels reject obvious phone numbers, contact punctuation, numbered street and post-office addresses, and credential indicators. The endpoints return a localised generic error code without reflecting the rejected value. Short Unicode names, warehouse numbers and branch identifiers remain valid. Historical reads and exports retain the existing parser. |
| N3 | The registered jurisdiction and its existing country reference status appear separately from operating jurisdictions in the proposal before first approval. |
| N4 | Interview recommendations and owner-declared role and model appear separately. The review displays descriptive readiness and independent regulatory authorisation as separate fields. Operating declarations leave recommendations unchanged. Copy was updated in English, Hindi, Urdu and Arabic with English fallback. |
| N5 | The Add location button remains disabled at eight entries after its shared trigger completes, and removing a row re-enables it. The server continues enforcing eight. |

I5–I8 remain in force. Regulatory authorisation is always unverified. Identity checks are tenant-local and run under the existing approval transaction. Existing revision checks still invalidate incompatible proposals and activation previews. Existing activation receipts replay without repeating operational changes. Historical revision rows and live role or provider stores retain their established contracts.

The identity scan uses work proportional to a tenant's revision history. A continuous history with the same key and pack preserves its explicit identity, so history alone cannot diagnose a semantic change that an earlier client entered as a rename. The privacy check is heuristic. Legacy labels are preserved, and owners may need to replace a rejected legacy label before submitting a new edit that includes it. No schema change, external review service or sensitive document collection is required.

## Environment and baseline

Both Node runtimes used the same locked dependencies and isolated synthetic databases. Runtime paths were `/tmp/oprun-node22220/node_modules/.bin` and `/tmp/oprun-node22/node_modules/.bin`. Commands used `env -i` with `HOME=/tmp/c55/final`, `SUPERPRO_SKIP_DOTENV=1`, `LITESTREAM_BIN=/tmp/oprun-restore-tool/litestream`, and the runtime path plus `/opt/codex/runtimes/codex-primary-runtime/dependencies/node/bin:/usr/local/bin:/usr/bin:/bin`. Browser commands set `PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright`. The dependency audit used the existing cloud network environment. Both full builds left `NODE_ENV` and `OPRUN_TEST_STRIPE_COMPAT` unset in the parent.

The original `node --test qa/programme/prg05c-c01-characterisation.test.mjs` passed once on each Node version on the independent baseline. It reproduced reissue of `activity-r3-0` after a manual claim and removal and acceptance of a synthetic phone number and street address. Both runs exited 0, and the characterisation remains outside corrected acceptance counts. The initial Node 22.22.0 run used the cloud shell with the two compatibility variables explicitly unset. The Node 22.23.5 run used the detached independent baseline, a cleared parent, `HOME=/tmp/c55`, and `SUPERPRO_SKIP_DOTENV=1`.

The historical fixture trees are main `234f56d9818da0590d5dabf1a4fa7b7a8139a7dd`, PRG-05A `2c206a39fff174d59c8db74280201cf2f9794aa4`, PRG-04 `e8ee5228575d171c1667ec87c2b542df7e68864e`, PRG-05B foundation `6e14a531094edd1a28f797eec3eed53ff04be574` and C01 foundation `177eec482dde12a8f80d8cf2a5c07dac98dac601`. The renderer-unavailable fixture uses the exact final candidate with a test-only `ffmpeg-static` stub. Litestream v0.3.13 executable SHA-256 was `bbd8b9baa5bd9ae35318bececace384247b71fed4269a3e3cb8a8ac3f6c957bb`.

## Verification results

The accepted matrix and all three new correction tests ran on the exact final executable on both Node versions. Both used npm 11.19.1. The counts are executions and retain the accepted overlap of six onboarding checks. All TAP groups had zero failures, cancellations, skips and TODOs.

| Mandatory suite | Node 22.22.0 | Node 22.23.5 |
|---|---:|---:|
| Adaptive | 55 passed, exit 0 | 55 passed, exit 0 |
| Queue | 22 passed, exit 0 | 22 passed, exit 0 |
| Finance | 53 passed, exit 0 | 53 passed, exit 0 |
| Foundation | 15 passed, exit 0 | 15 passed, exit 0 |
| Backend | 59 passed, exit 0 | 59 passed, exit 0 |
| Restore | 4 passed, exit 0 | 4 passed, exit 0 |

| Browser suite | Node 22.22.0 | Node 22.23.5 |
|---|---:|---:|
| `prg05a-browser-independent` | 6 passed, exit 0 | 6 passed, exit 0 |
| `prg05a-reacceptance-browser` | 5 passed, exit 0 | 5 passed, exit 0 |
| `prg05b-browser-independent` | 5 passed, exit 0 | 5 passed, exit 0 |
| `prg05b-broader-browser` | 4 passed, exit 0 | 4 passed, exit 0 |
| `c01-browser-n5` | 5 passed, exit 0 | 5 passed, exit 0 |
| `onboarding-ui` | 20 passed, exit 0 | 20 passed, exit 0 |
| `ui` | 37 passed, exit 0 | 37 passed, exit 0 |
| `finance-ui` | 12 passed, exit 0 | 12 passed, exit 0 |
| `reel-maker-ui` | Passed, exit 0 | Passed, exit 0 |


Plain `npm test` passed 73/73 checks and `npm test -- --manifest` passed 74/74. Both exited 0 and ran 140 contract files on Node 22.22.0. The tenant sweeps covered 520 routes and 4555 synthetic requests in the plain build and 520 routes and 4555 synthetic requests in the manifest build with zero leaks, changed foreign rows or server errors. Module verification checked 66 entries with zero problems. Production dependency audit found zero vulnerabilities. Site, smoke, preservation, manifest, secret scan and memory validation passed with exit 0. The design catalogue was already current and required no regeneration.

The first two full builds overlapped the browser and focused verification jobs. Both exited 1 with incomplete contract TAP at the runner time limit and no failing assertion in the captured excerpts. The same commands passed on the same SHA after reducing concurrency. The development browser run exited 1 on an old Arabic recommendation selector while the UI wording was being revised. The final assertions exercise the recommendation and declared role together, private-label feedback, and capacity controls. Historical reviewer tests were left unchanged. The original C01 browser suite passed all five checks on both baseline runtimes. On the corrected candidate it exited 1 on each runtime because the old test attempts a ninth click on the now-disabled button. A temporary C01 browser copy pointed at the candidate replaced that click with a disabled assertion and added an enabled assertion after removal. To reproduce the temporary copy, change the loop bound from nine to eight, assert `add.isDisabled()` before removal and `add.isEnabled()` afterward, then point its imports and locale catalogue URL at the exact candidate checkout. All five checks, including the original consent and rollback assertions, passed on both runtimes. The committed onboarding suite separately verifies the corrected capacity and N3–N4 UI.

### Commands

```sh
# Runtime oprun-node22220
bash -c node\ --version\ \&\&\ npm\ --version
env OPRUN_C01_BASELINE_TREE=/workspace/Oprun-c55-c01-base OPRUN_NO_RENDERER_TREE=/workspace/Oprun-c55-no-renderer OPRUN_PRG05B_FOUNDATION_TREE=/workspace/Oprun-c42-manifest OPRUN_MAIN_TREE=/workspace/Oprun-c38-main OPRUN_PRG05A_ORIGINAL_TREE=/workspace/Oprun-c38-manifest-final node --test --test-concurrency=1 scripts/workspace-c01-refinements.test.mjs scripts/workspace-activity-context.test.mjs scripts/workspace-broader-activation.test.mjs scripts/workspace-activation.test.mjs scripts/workspace-adaptive-corrections.test.mjs scripts/workspace-adaptive.test.mjs scripts/onboarding-questions.test.mjs scripts/onboarding-interview.test.mjs scripts/onboarding-proposal.test.mjs scripts/localization.test.mjs scripts/localization-live.test.mjs qa/programme/prg05a-independent.test.mjs qa/programme/prg05a-reacceptance-independent.test.mjs qa/programme/prg05b-independent.test.mjs qa/programme/prg05b-broader-independent.test.mjs qa/programme/prg05c-c01-independent.test.mjs
node --test --test-concurrency=1 qa/programme/queue-independent-review.test.mjs scripts/programme-queue-isolation.test.mjs
node --test --test-concurrency=1 qa/programme/prg03-final-acceptance-independent.test.mjs qa/programme/prg03-closure-acceptance.test.mjs qa/programme/prg03-closure-independent.test.mjs scripts/finance.test.mjs scripts/programme-payment-currency.test.mjs
env PRG04_ORIGINAL_TREE=/workspace/Oprun-c36-original node --test --test-concurrency=1 qa/programme/prg04-final-acceptance-independent.test.mjs scripts/workspace-configuration.test.mjs scripts/workspace-configuration-operability.test.mjs
node --test --test-concurrency=1 scripts/tenant-isolation.test.mjs scripts/integration-tenant.test.mjs scripts/release-security.test.mjs scripts/db-schema.test.mjs scripts/country-rules.test.mjs scripts/module-rules.test.mjs scripts/onboarding-interview.test.mjs scripts/onboarding-proposal.test.mjs
env OPRUN_MAIN_TREE=/workspace/Oprun-c38-main node --test --test-concurrency=1 scripts/restore-drill.test.mjs qa/programme/combined-backend-restore.test.mjs qa/programme/combined-acceptance-independent.test.mjs
env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright node qa/programme/prg05a-browser-independent.mjs
env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright node qa/programme/prg05a-reacceptance-browser.mjs
env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright node qa/programme/prg05b-browser-independent.mjs
env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright node qa/programme/prg05b-broader-browser.mjs
env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright node /tmp/c55/c01-browser-n5.mjs
env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright npm run test:onboarding-ui
env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright npm run test:ui
env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright npm run test:finance-ui
env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright npm run test:reel-maker-ui
env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright node qa/programme/prg05c-c01-browser.mjs
env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright node qa/programme/prg05c-c01-browser.mjs
```

```sh
# Runtime oprun-node22
bash -c node\ --version\ \&\&\ npm\ --version
env OPRUN_C01_BASELINE_TREE=/workspace/Oprun-c55-c01-base OPRUN_NO_RENDERER_TREE=/workspace/Oprun-c55-no-renderer OPRUN_PRG05B_FOUNDATION_TREE=/workspace/Oprun-c42-manifest OPRUN_MAIN_TREE=/workspace/Oprun-c38-main OPRUN_PRG05A_ORIGINAL_TREE=/workspace/Oprun-c38-manifest-final node --test --test-concurrency=1 scripts/workspace-c01-refinements.test.mjs scripts/workspace-activity-context.test.mjs scripts/workspace-broader-activation.test.mjs scripts/workspace-activation.test.mjs scripts/workspace-adaptive-corrections.test.mjs scripts/workspace-adaptive.test.mjs scripts/onboarding-questions.test.mjs scripts/onboarding-interview.test.mjs scripts/onboarding-proposal.test.mjs scripts/localization.test.mjs scripts/localization-live.test.mjs qa/programme/prg05a-independent.test.mjs qa/programme/prg05a-reacceptance-independent.test.mjs qa/programme/prg05b-independent.test.mjs qa/programme/prg05b-broader-independent.test.mjs qa/programme/prg05c-c01-independent.test.mjs
node --test --test-concurrency=1 qa/programme/queue-independent-review.test.mjs scripts/programme-queue-isolation.test.mjs
node --test --test-concurrency=1 qa/programme/prg03-final-acceptance-independent.test.mjs qa/programme/prg03-closure-acceptance.test.mjs qa/programme/prg03-closure-independent.test.mjs scripts/finance.test.mjs scripts/programme-payment-currency.test.mjs
env PRG04_ORIGINAL_TREE=/workspace/Oprun-c36-original node --test --test-concurrency=1 qa/programme/prg04-final-acceptance-independent.test.mjs scripts/workspace-configuration.test.mjs scripts/workspace-configuration-operability.test.mjs
node --test --test-concurrency=1 scripts/tenant-isolation.test.mjs scripts/integration-tenant.test.mjs scripts/release-security.test.mjs scripts/db-schema.test.mjs scripts/country-rules.test.mjs scripts/module-rules.test.mjs scripts/onboarding-interview.test.mjs scripts/onboarding-proposal.test.mjs
env OPRUN_MAIN_TREE=/workspace/Oprun-c38-main node --test --test-concurrency=1 scripts/restore-drill.test.mjs qa/programme/combined-backend-restore.test.mjs qa/programme/combined-acceptance-independent.test.mjs
env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright node qa/programme/prg05a-browser-independent.mjs
env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright node qa/programme/prg05a-reacceptance-browser.mjs
env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright node qa/programme/prg05b-browser-independent.mjs
env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright node qa/programme/prg05b-broader-browser.mjs
env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright node /tmp/c55/c01-browser-n5.mjs
env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright npm run test:onboarding-ui
env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright npm run test:ui
env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright npm run test:finance-ui
env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright npm run test:reel-maker-ui
env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright node qa/programme/prg05c-c01-browser.mjs
env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright node qa/programme/prg05c-c01-browser.mjs
```

```sh
# Node 22.22.0
node scripts/build-design-catalogue.mjs --check
npm test
npm test -- --manifest
env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright npm run verify:modules
npm run check:site
npm run smoke:test
node scripts/release-audit.mjs --base 234f56d9818da0590d5dabf1a4fa7b7a8139a7dd --json /tmp/c55/final/preservation.json
npm run verify:manifest
npm run security:secrets
npm run memory:validate
npm audit --omit=dev --json --fetch-retries=0 --cache /tmp/c55/npm-cache
```

## Changed files and acceptance

- M `.claude/project-memory/CHECKPOINTS.md`
- M `.claude/project-memory/SESSION_HANDOVER.md`
- M `SHA256SUMS.txt`
- A `docs/programme/PRG05C-C01-CHECKPOINT-055.md`
- M `saas/workspace-interview-copy.js`
- M `saas/workspace-interview.js`
- M `saas/workspace.html`
- M `scripts/test-onboarding-interview-ui.mjs`
- A `scripts/workspace-c01-refinements.test.mjs`
- M `src/workspace-activity-context.js`
- M `src/workspace-composition.js`
- M `src/workspace-configuration.js`

The reported publication is the remotely verified feature branch head. Independent review should focus on historical key exclusion, ambiguity handling, rollback provenance, label privacy and translated consent. C02–C11 and production release gates remain separately allocated.
