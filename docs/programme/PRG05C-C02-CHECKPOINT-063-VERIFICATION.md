# Checkpoint 063 — Verification receipt

Exact tested executable `060573d2fee045273b80bb7b3c5515f792ee5741`. CP062 publication `57a87593db4c328e48b4342a325dba6871cf949f`. Independent baseline `581198f6641c0c710ee0a3c4cb49afa2825a664b`. The published checkpoint is a documentation-only child. [Schema proposal, implemented scope and remaining gates](PRG05C-C02-CHECKPOINT-063.md)

| Runtime | Focused regression | Disposable DDL probe |
|---|---|---|
| Node 22.22.0 | 48/48 passed, exit 0 | Passed, exit 0 |
| Node 22.23.5 | 48/48 passed, exit 0 | Passed, exit 0 |

Both suites used npm 11.19.1's existing locked installation, explicit Node binaries, an isolated HOME and SUPERPRO_SKIP_DOTENV=1. NODE_ENV and OPRUN_TEST_STRIPE_COMPAT were unset in the parent. LITESTREAM_BIN pointed to the checksum-verified local v0.3.13 binary. The test server uses its existing synthetic test environment.

The focused suite exercises stock and reservations in independent processes, unit and quantity precision, discrepancy receipts and replenishment, all-or-nothing multi-SKU confirmation, immutable snapshots, independent service evidence, cross-tenant receipt rejection, revoked grants, revoked membership, expired entitlements, stale sessions, and the unchanged synthetic restore and crash cases. These are intermediate tests. The CP062 224-execution matrix and six-test overlap remain preserved as historical evidence. The full matrix and browser builds were outside this intermediate run.

An initial run on `43d8549b57ce4294791d5097081d5ad334ecd7d6` failed the stock alert unit test on both runtimes because the legacy synthetic fixture omitted stock_moves.organisation_id. The corrected fixture contains the production column and a foreign-tenant movement sharing the same item key. The final reruns use the exact executable above. The initial C02 focused and DDL experiments passed.

The disposable DDL probe parsed the SQL blocks in the published proposal and ran the work-order rebuild in a temporary CP062-shaped database. It verified bidirectional equality of the saved service work-order columns, unchanged foreign-key definitions, valid integrity checks, rejection of unlinked or null-ID product jobs, mandatory start times for service jobs, successful reciprocal binding, and rejection of fabricated service completion. This probe did not install a version 3 runtime or exercise production backup, restore, or fencing.

The existing C02 executable DDL is unchanged. Version 2 SHA-256 is `99fbaf1371fb08374bbcedee64f80b38f66dc6a407912271a6b27cef05bbb86e`. Historical version 1 SHA-256 is `970c18c5503712c0b568ccc528e4d124f1b42c8c1a7405ac0fd21ee24d9b2194`.

## Commands

```bash
# Each, with the relevant Node runtime directory on PATH and its explicit Node binary
node --test --test-concurrency=1 scripts/c02-foundation.test.mjs qa/programme/c02-durability-acceptance.test.mjs scripts/automation.test.mjs scripts/finance.test.mjs scripts/job-lifecycle.test.mjs scripts/pipeline.test.mjs scripts/saas-platform.test.mjs scripts/tenant-isolation.test.mjs scripts/workorder-runtime-auth.test.mjs
node /tmp/c63/probe.mjs
npm run verify:manifest
npm run security:secrets
npm run memory:validate
```

Manifest verification, secret scan and project memory validation passed, exit 0.

## Changed files

- `.claude/project-memory/SESSION_HANDOVER.md`
- `SHA256SUMS.txt`
- `docs/programme/PRG05C-C02-CHECKPOINT-063-VERIFICATION.md`
- `docs/programme/PRG05C-C02-CHECKPOINT-063.md`
- `qa/programme/c02-durability-acceptance.test.mjs`
- `scripts/automation.test.mjs`
- `scripts/c02-foundation.test.mjs`
- `src/automation.js`
- `src/automation/catalogue.js`
- `src/c02-commercial.js`
- `src/c02-stock.js`
- `src/saas-platform.js`
- `src/server.js`
