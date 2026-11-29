# Checkpoint 057 — PRG-05C-C01 historical pack identity

## Provenance

- Independent baseline: `47763406350fd203f3d97567afa41775df9d3488`.
- Reviewed executable: `0d22405892a9d2fc0be63c7486db5b0037b3e44d`.
- Prior implementation publication: `5b849450c32b3ba23dde2ca40230245c746e3e4f`.
- Tested executable: `aed7fcf2a2c6d99be1da849e550ec7a18e5af269`.
- Publication branch: `codex/prg05c-c01-pack-identity-closure-20261129`.

GitHub refs were fetched and the review branch was verified at the independent baseline. The review tree's runtime and application assets are identical to the reviewed executable. The original report, reviewer tests, characterisations and N5 successor browser suite are preserved. CP-265 has an append-only clarification.

## F1 and I9

The immutable revisions supply a tenant-local ledger of every issued pack. A retired key cannot reappear through an ordinary manual, adaptive or context approval. An owner can leave a still-current pack empty. A pack's first nonempty group of attached activity IDs establishes its continuity. Subsequent sharing may add associations while at least one member of that original group remains attached. Adding a new member does not make it an original member. Removing the last original member while retaining new members fails with HTTP 409 `activity_identity_review`. Existing multi-activity packs and renames or reordering retain their identities. A proposed transfer to an entirely new group cannot be distinguished from laundering by the existing history. It remains subject to a separate central design decision rather than an owner override.

Authorised rollback may restore an exact historical configuration whose keys have no observed ambiguity. It restores the snapshot without releasing any key or replacing the pack's first group. In particular, rollback to an empty snapshot from before the first binding does not reopen the pack for another activity. A historical pack that reappears without exact rollback provenance, or that loses all of its established members while remaining in use, is quarantined. An approval carrying an ambiguous pack fails even if the referenced revision predates the conflict. A clean revision excluding the ambiguous key can still be restored. These checks share the approval transaction and existing revision and owner checks. The negative tests compare configuration rows, audit counts and activation counts before and after rejection.

## O1 and remaining boundaries

The owner receives localised guidance plus a tenant-local activity or pack ID where the history establishes it. The guidance supplies the existing interview-removal and clean-rollback options and directs manually configured or unrecoverable entries to support. It omits activity and pack labels in the status and error payload. No identity override or general manual editor was added. When a manual identity is quarantined and no clean snapshot is available, the UI has no self-service removal path. O2 and O3 remain documented. The existing history scan remains proportional to tenant revision history. O4 is a PRG-11/PRG-16 scalability dependency. A semantic change recorded as a rename with the same explicit IDs remains indistinguishable from an ordinary rename (I10).

C01 still creates descriptive revisions only. N2–N5, I5–I8, activation receipt replay, ownership checks and the existing operational permission contracts are preserved. No schema changes were made. C02 remains blocked pending independent F1 acceptance. C02–C11 and other production release gates remain separately allocated.

## Baseline and environment

The unchanged `node --test qa/programme/prg05c-c01-final-characterisation.test.mjs` passed 1/1 on each Node version at the independent baseline, exit 0 with zero skips or TODOs. The one test demonstrates both historical manual pack reuse and reassignment in the approval that removes its original activity. Baseline and candidate builds left parent Stripe compatibility flags unset.

Verification used Node 22.22.0 and 22.23.5 with npm 11.19.1 and the byte-identical lockfile installation. The isolated command environment used `env -i`, `HOME=/tmp/c57/results`, `SUPERPRO_SKIP_DOTENV=1`, and `LITESTREAM_BIN=/tmp/oprun-restore-tool/litestream`. PATH used the runtime-specific `/tmp/oprun-node22220/node_modules/.bin` or `/tmp/oprun-node22/node_modules/.bin` followed by the standard npm/tool path and system bins. Browsers used `PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright`. Baseline characterisation used `HOME=/tmp/c57` and the runtime path plus `/usr/bin:/bin`. The dependency audit used the cloud network environment. All databases, backups and providers used synthetic local fixtures. Browser suites ran in sequence. The plain build started after both matrices finished, and the manifest build started after the module sweep, limiting build overlap.

Fixture checkouts were main `234f56d9818da0590d5dabf1a4fa7b7a8139a7dd`, PRG-05A `2c206a39fff174d59c8db74280201cf2f9794aa4`, PRG-04 `e8ee5228575d171c1667ec87c2b542df7e68864e`, PRG-05B foundation `6e14a531094edd1a28f797eec3eed53ff04be574`, C01 foundation `177eec482dde12a8f80d8cf2a5c07dac98dac601` and C01 independent baseline `b16ddc364e1fa468a4a80166402d066cb4d44589`. The renderer-unavailable tree is the exact candidate with the previously isolated `ffmpeg-static` stub. Litestream v0.3.13 executable SHA-256 is `bbd8b9baa5bd9ae35318bececace384247b71fed4269a3e3cb8a8ac3f6c957bb`.

## Verification results

The accepted matrix and all three new correction tests ran on the exact final executable on both Node versions. Both used npm 11.19.1. The counts are executions and retain the accepted overlap of six onboarding checks. All TAP groups had zero failures, cancellations, skips and TODOs.

| Mandatory suite | Node 22.22.0 | Node 22.23.5 |
|---|---:|---:|
| Adaptive | 62 passed, exit 0 | 62 passed, exit 0 |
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
| `prg05c-c01-browser-n5` | 6 passed, exit 0 | 6 passed, exit 0 |
| `onboarding-ui` | 24 passed, exit 0 | 24 passed, exit 0 |
| `ui` | 37 passed, exit 0 | 37 passed, exit 0 |
| `finance-ui` | 12 passed, exit 0 | 12 passed, exit 0 |
| `reel-maker-ui` | Passed, exit 0 | Passed, exit 0 |


Plain `npm test` passed 73/73 checks and `npm test -- --manifest` passed 74/74. Both exited 0 and ran 141 contract files on Node 22.22.0. The tenant sweeps covered 520 routes and 4555 synthetic requests in the plain build and 520 routes and 4555 synthetic requests in the manifest build with zero leaks, changed foreign rows or server errors. Module verification checked 66 entries with zero problems. Production dependency audit found zero vulnerabilities. Site, smoke, preservation, manifest, secret scan and memory validation passed with exit 0. The design catalogue was already current and required no regeneration.

A supplemental Node 22.22.0 probe (`node /tmp/c57/upgrade.mjs`, exit 0) created a clean snapshot, a removed and later reassigned manual pack, and a same-approval swap using the exact reviewed executable. It opened that database on the final candidate, verified the old revision unchanged, checked both 409 identity refusals, and restored the clean snapshot.

The permanent N5 successor initially exited 1 on `a091668776f677b661518275dc15f30655418e97` because the new affected ID and existing guidance were combined into one text element. The candidate now presents them separately. Remaining jobs on the superseded SHA were stopped, and the complete mandatory matrix and browser checks were run again on the exact final SHA. The permanent reviewer successor was left unchanged. The original pre-N5 browser file ran unchanged on its historical checkout at `b16ddc3`, with five passing checks and exit 0 per runtime. The original file activates the ninth click under its historical expectation. The final candidate uses the permanent successor's disabled control assertion.

### Commands

```sh
# Runtime oprun-node22220
bash -c node\ --version\ \&\&\ npm\ --version
env OPRUN_C01_INDEPENDENT_BASELINE_TREE=/workspace/Oprun-c55-review-base OPRUN_C01_BASELINE_TREE=/workspace/Oprun-c55-c01-base OPRUN_NO_RENDERER_TREE=/workspace/Oprun-c57-no-renderer OPRUN_PRG05B_FOUNDATION_TREE=/workspace/Oprun-c42-manifest OPRUN_MAIN_TREE=/workspace/Oprun-c38-main OPRUN_PRG05A_ORIGINAL_TREE=/workspace/Oprun-c38-manifest-final node --test --test-concurrency=1 scripts/workspace-pack-identity.test.mjs scripts/workspace-c01-refinements.test.mjs scripts/workspace-activity-context.test.mjs scripts/workspace-broader-activation.test.mjs scripts/workspace-activation.test.mjs scripts/workspace-adaptive-corrections.test.mjs scripts/workspace-adaptive.test.mjs scripts/onboarding-questions.test.mjs scripts/onboarding-interview.test.mjs scripts/onboarding-proposal.test.mjs scripts/localization.test.mjs scripts/localization-live.test.mjs qa/programme/prg05a-independent.test.mjs qa/programme/prg05a-reacceptance-independent.test.mjs qa/programme/prg05b-independent.test.mjs qa/programme/prg05b-broader-independent.test.mjs qa/programme/prg05c-c01-independent.test.mjs qa/programme/prg05c-c01-corrections-independent.test.mjs
node --test --test-concurrency=1 qa/programme/queue-independent-review.test.mjs scripts/programme-queue-isolation.test.mjs
node --test --test-concurrency=1 qa/programme/prg03-final-acceptance-independent.test.mjs qa/programme/prg03-closure-acceptance.test.mjs qa/programme/prg03-closure-independent.test.mjs scripts/finance.test.mjs scripts/programme-payment-currency.test.mjs
env PRG04_ORIGINAL_TREE=/workspace/Oprun-c36-original node --test --test-concurrency=1 qa/programme/prg04-final-acceptance-independent.test.mjs scripts/workspace-configuration.test.mjs scripts/workspace-configuration-operability.test.mjs
node --test --test-concurrency=1 scripts/tenant-isolation.test.mjs scripts/integration-tenant.test.mjs scripts/release-security.test.mjs scripts/db-schema.test.mjs scripts/country-rules.test.mjs scripts/module-rules.test.mjs scripts/onboarding-interview.test.mjs scripts/onboarding-proposal.test.mjs
env OPRUN_MAIN_TREE=/workspace/Oprun-c38-main node --test --test-concurrency=1 scripts/restore-drill.test.mjs qa/programme/combined-backend-restore.test.mjs qa/programme/combined-acceptance-independent.test.mjs
env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright node qa/programme/prg05a-browser-independent.mjs
env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright node qa/programme/prg05a-reacceptance-browser.mjs
env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright node qa/programme/prg05b-browser-independent.mjs
env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright node qa/programme/prg05b-broader-browser.mjs
env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright node qa/programme/prg05c-c01-browser-n5.mjs
env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright npm run test:onboarding-ui
env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright npm run test:ui
env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright npm run test:finance-ui
env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright npm run test:reel-maker-ui
env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright node qa/programme/prg05c-c01-browser.mjs
```

```sh
# Runtime oprun-node22
bash -c node\ --version\ \&\&\ npm\ --version
env OPRUN_C01_INDEPENDENT_BASELINE_TREE=/workspace/Oprun-c55-review-base OPRUN_C01_BASELINE_TREE=/workspace/Oprun-c55-c01-base OPRUN_NO_RENDERER_TREE=/workspace/Oprun-c57-no-renderer OPRUN_PRG05B_FOUNDATION_TREE=/workspace/Oprun-c42-manifest OPRUN_MAIN_TREE=/workspace/Oprun-c38-main OPRUN_PRG05A_ORIGINAL_TREE=/workspace/Oprun-c38-manifest-final node --test --test-concurrency=1 scripts/workspace-pack-identity.test.mjs scripts/workspace-c01-refinements.test.mjs scripts/workspace-activity-context.test.mjs scripts/workspace-broader-activation.test.mjs scripts/workspace-activation.test.mjs scripts/workspace-adaptive-corrections.test.mjs scripts/workspace-adaptive.test.mjs scripts/onboarding-questions.test.mjs scripts/onboarding-interview.test.mjs scripts/onboarding-proposal.test.mjs scripts/localization.test.mjs scripts/localization-live.test.mjs qa/programme/prg05a-independent.test.mjs qa/programme/prg05a-reacceptance-independent.test.mjs qa/programme/prg05b-independent.test.mjs qa/programme/prg05b-broader-independent.test.mjs qa/programme/prg05c-c01-independent.test.mjs qa/programme/prg05c-c01-corrections-independent.test.mjs
node --test --test-concurrency=1 qa/programme/queue-independent-review.test.mjs scripts/programme-queue-isolation.test.mjs
node --test --test-concurrency=1 qa/programme/prg03-final-acceptance-independent.test.mjs qa/programme/prg03-closure-acceptance.test.mjs qa/programme/prg03-closure-independent.test.mjs scripts/finance.test.mjs scripts/programme-payment-currency.test.mjs
env PRG04_ORIGINAL_TREE=/workspace/Oprun-c36-original node --test --test-concurrency=1 qa/programme/prg04-final-acceptance-independent.test.mjs scripts/workspace-configuration.test.mjs scripts/workspace-configuration-operability.test.mjs
node --test --test-concurrency=1 scripts/tenant-isolation.test.mjs scripts/integration-tenant.test.mjs scripts/release-security.test.mjs scripts/db-schema.test.mjs scripts/country-rules.test.mjs scripts/module-rules.test.mjs scripts/onboarding-interview.test.mjs scripts/onboarding-proposal.test.mjs
env OPRUN_MAIN_TREE=/workspace/Oprun-c38-main node --test --test-concurrency=1 scripts/restore-drill.test.mjs qa/programme/combined-backend-restore.test.mjs qa/programme/combined-acceptance-independent.test.mjs
env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright node qa/programme/prg05a-browser-independent.mjs
env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright node qa/programme/prg05a-reacceptance-browser.mjs
env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright node qa/programme/prg05b-browser-independent.mjs
env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright node qa/programme/prg05b-broader-browser.mjs
env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright node qa/programme/prg05c-c01-browser-n5.mjs
env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright npm run test:onboarding-ui
env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright npm run test:ui
env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright npm run test:finance-ui
env PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright npm run test:reel-maker-ui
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
node scripts/release-audit.mjs --base 234f56d9818da0590d5dabf1a4fa7b7a8139a7dd --json /tmp/c57/results/preservation.json
npm run verify:manifest
npm run security:secrets
npm run memory:validate
npm audit --omit=dev --json --fetch-retries=0 --cache /tmp/c57/npm-cache
```

## Changed files and acceptance

- M `.claude/project-memory/CHECKPOINTS.md`
- M `.claude/project-memory/SESSION_HANDOVER.md`
- M `SHA256SUMS.txt`
- A `docs/programme/PRG05C-C01-CHECKPOINT-057.md`
- M `saas/workspace-interview-copy.js`
- M `saas/workspace-interview.js`
- M `saas/workspace.html`
- M `scripts/test-onboarding-interview-ui.mjs`
- A `scripts/workspace-pack-identity.test.mjs`
- M `src/workspace-configuration.js`

The reported publication is the remotely verified feature branch head. Independent review should focus on historical pack exclusion, staged sharing, ambiguity quarantine, rollback provenance and localised O1 guidance. C02–C11 and production release gates remain separately allocated.
