# IND-06R qualification recovery and engineering continuity

| Checkpoint | Value |
|---|---|
| Accepted source and preflight commit | `5cc215b25daaafc118ff82a9a98939ece196ea0b` |
| Accepted tree | `2958765353b97345742cb22fdd0c402032ab256b` |
| Accepted runtime ancestor | `74b78ab6ce713476f0756228c0f0f8dac5e497ea` |
| Publication branch | `codex/ind06r-qualification-recovery-20261203` |
| Lockfile SHA-256 | `65432666bbea54a539f8a35af4da9da20356bc6980d640ed13bc0e67d130e721` |

## Recovery result

The unchanged engineering harness exited 2 before launching the full suite. The clean accepted checkout had 1,454,080 bytes free at durable `/tmp` against 536,870,912 required. The measured shortfall is 535,416,832 bytes **before** fetching omitted files. The repository tree contains 4,933 paths, with 4,910 marked sparse-excluded at inspection. Both commit parents and the root tree ID were checked. Complete blob materialisation and a full manifest verification remain outstanding. The published branch records evidence and planning only. No application runtime qualification or populated browser verification was executed.

The inspected `/workspace`, `/workspace/shared`, `/workspace/scratch`, `/tmp` and `/var/tmp` paths resolve to the same device. Inodes were available. No separate writable durable filesystem was observed. The reported free-space value is what the filesystem exposed to the process. Account quota, mount provisioning and host backing capacity could not be independently determined. `/dev/shm` reported free capacity but is tmpfs and does not qualify. The bounded investigation stopped after the harness failed preflight.

Linux x86_64 Debian 13 is the verified software environment. Node 22.22.0 and 22.23.5 both opened SQLite 3.50.4 through the installed better-sqlite3 12.4.1. Both checked Playwright and Playwright Core 1.62.1 against the accepted lockfile. This is component verification, with a full locked dependency comparison still due. Both cached Chromium revision 1234 directories exist. IND-06C already launched the default headless browser and verified 151.0.7922.34. Existing reusable assets include about 294 MiB of dependencies, 656 MiB of Playwright browser assets and 185 MiB per cached Node tree. No packages or browsers were reinstalled.

[Original harness receipt](evidence/ind06r/full-preflight.json) · [Environment and identity evidence](evidence/ind06r/environment.txt) · [IND-06C browser startup receipt](evidence/ind06c/preflight.txt)

## Reproducible recovery

Central needs an authorised Linux x86_64 host with a clean durable checkout location and durable `/tmp`. The full harness explicitly requires `/tmp` and rejects tmpfs. Grant write access to the isolated checkout, `/tmp` and the evidence destination, read access to existing tooling and GitHub read access to the private source. Allow loopback listeners, headless browser execution and outbound denial for the application process. Keep deployment configuration and secrets out of the test environment.

Provisioning is outside this assignment. The **initial planning target remains 5 GiB free before setup**. Copying the measured reusable assets would consume approximately 1,320 MiB, in addition to the checkout, Git objects and 512 MiB post-setup minimum. Checkout size was not measured. Browser profiles, screenshots, independent SQLite files, WAL, restore fixtures and long-running receipts also need headroom above the minimum. Re-measure after setup. A durable host allocation on the managed environment or an existing authorised workstation or VM with equivalent durable `/tmp` is a proposed option. Neither was verified available in this assignment.

Use an empty destination. The following commands preserve the existing checkout and verify provenance before running tests.

```sh
set -eu
: "${OPRUN_QUAL_ROOT:?absolute path on durable storage}"
: "${OPRUN_LOCAL_DEPS:?absolute path to verified reusable node_modules}"
: "${OPRUN_NODE_PRIMARY:?absolute path to Node 22.22.0}"
: "${OPRUN_NODE_SECONDARY:?absolute path to Node 22.23.5}"
: "${PLAYWRIGHT_BROWSERS_PATH:?absolute path to existing browser cache}"
free=$(df -PB1 /tmp | awk 'NR==2 {print $4}')
test "$free" -ge 536870912
case "$(stat -f -c %T /tmp)" in tmpfs|ramfs) exit 1;; esac
git clone https://github.com/Umerfaizan92/Oprun.git "$OPRUN_QUAL_ROOT/repo"
cd "$OPRUN_QUAL_ROOT/repo"
git switch --detach 5cc215b25daaafc118ff82a9a98939ece196ea0b
test "$(git rev-parse HEAD^{tree})" = 2958765353b97345742cb22fdd0c402032ab256b
git merge-base --is-ancestor 74b78ab6ce713476f0756228c0f0f8dac5e497ea HEAD
git merge-base --is-ancestor 9979217dbaf3d0418fce6f3d56a3b0124e128519 HEAD
git fsck --full
test -z "$(git status --porcelain)"
test -z "$(git ls-files -t | sed -n '/^S /p')"
printf '%s\n' '65432666bbea54a539f8a35af4da9da20356bc6980d640ed13bc0e67d130e721  package-lock.json' | sha256sum -c
test -f src/server.js && test -f saas/workspace.html
ln -s "$OPRUN_LOCAL_DEPS" node_modules
npm ls --all > "$OPRUN_QUAL_ROOT/dependency-tree.txt"
test -z "$(git status --porcelain)"
free=$(df -PB1 /tmp | awk 'NR==2 {print $4}')
test "$free" -ge 536870912
```

Before reusing dependencies, reconcile any differences against the lockfile and required native builds. Use `npm ci` on the qualifying host only when reuse cannot be validated. Retain the pinned browser cache and any already verified Litestream binary required by the existing runner.

On the qualifying host, run sequentially and retain individual exits and logs even on failure. Use loopback fixtures, exclude live provider credentials, and block external app egress. Preserve failures and continue independent profiles where their prerequisites still hold.

```sh
mkdir -p "$OPRUN_QUAL_ROOT/receipts"
receipts="$OPRUN_QUAL_ROOT/receipts"
for nodebin in "$OPRUN_NODE_PRIMARY" "$OPRUN_NODE_SECONDARY"; do
  version=$("$nodebin" --version)
  for profile in full harness security production-ai browser manifest; do
    code=0
    PLAYWRIGHT_BROWSERS_PATH="$PLAYWRIGHT_BROWSERS_PATH" \
      OPRUN_RECEIPT="$receipts/$version-$profile.json" \
      "$nodebin" scripts/engineering-check.mjs "$profile" \
      >"$receipts/$version-$profile.log" 2>&1 || code=$?
    printf '%s\n' "$code" >"$receipts/$version-$profile.exit"
  done
  "$nodebin" --test scripts/ind06a-pipeline-runtime.test.mjs \
    scripts/ind06b-stock-runtime.test.mjs scripts/ind06c-hybrid-runtime.test.mjs \
    >"$receipts/$version-ind06-route.log" 2>&1
done
# Historical application browser contracts supplement the profile above.
for check in scripts/ind02-booking-browser.mjs scripts/ind03-stock-browser.mjs qa/programme/eng09-connected-workflow-browser.mjs; do
  env -i PATH="$PATH" HOME="$OPRUN_QUAL_ROOT" TMPDIR=/tmp \
    PLAYWRIGHT_BROWSERS_PATH="$PLAYWRIGHT_BROWSERS_PATH" \
    "$OPRUN_NODE_PRIMARY" "$check" >"$receipts/$(basename "$check").log" 2>&1
done
```

The three IND-06 route tests use synthetic authentication. Full application startup and permission evidence come from live local fixture paths and the account browser flows. Historical browser checks cover earlier workflow slices. For F10, capture fresh desktop and mobile Playwright evidence with real local sessions for owner, manager and assigned worker. Record source commit, Chromium version, browser width, actor, route and fixture state for the site booking, inventory and combined draft scenarios. Store PNGs and any traces under `$OPRUN_QUAL_ROOT/receipts/browser/`. Keep missing coverage explicit. No historical receipt is substituted for a current populated journey.

## Dependency-ordered IND-06F implementation register

| Order and ID | Existing module | Policy decision and smallest implementation | Required acceptance |
|---|---|---|---|
| 1 · F01 | `src/saas-platform.js` and `src/pipeline.js` | Approve who can grant which ordinary action for a tenant site or physical pool. Add an owner-issued, explicit, tenant-bound grant and a shared server-side resolver. Keep current owner-only writes during first qualification. | Owner create, foreign resource refusal, no read or write without exact grant, no inherited finance or regulated authority. |
| 2 · F02 | Same authority boundary and workspace context | Approve expiry semantics and treatment of legacy unattributed records. Add immediate revocation and transaction-time checks. Preserve unassigned records for owner review. | Expiry, demotion, tenancy change, revoked replay, stale metadata and historical null-scope refusal. |
| 3 · F03 | `src/pipeline.js` and existing Booking calendar | Choose the authoritative IANA zone and approved hours per site, and the policy for DST gaps, folds and unknown duration. Validate a bounded interval before adding display filtering. | Overnight, adjacency, DST fold/gap, historical snapshots and conflicts during availability update. |
| 4 · F04 | Pipeline and work-order offer handlers | Approve commencement evidence and permitted cancellation/reassignment states. Persist commencement before adding pre-start offer invalidation and revision-checked reassignment. | Worker acceptance race, cancellation/commencement order, no silent overwrite, preserved history, refused post-start mutation. |
| 5 · F05 | `src/stock-sites.js` and C02 owner routes | Approve opening balance and reservation reconciliation authority. Design a reviewed mapping with no inferred location or invented movement, then qualify a synthetic migration. | Existing balances and lots preserved, attributable opening evidence, rollback under conflict, owner and foreign tenant cases. |
| 6 · F06 | `src/c02-stock.js` and stock transfer service | Decide who may resolve discrepancy, damage, reversal and differing cost, and how D2 valuation remains fenced. Start with a separately authorised reconciliation action. | Reservations held, no negative stock, reversal references preserved, no implicit posting or double movement. |
| 7 · F07 | `src/c02-commercial.js` and Finance readiness | Approve rules for substitutions and additional obligations. Add one explicit amendment command and immutable predecessor mapping before adding partial service or material charges. | Exact amounts, stale amendment refusal, original quotation retained, no duplicated stock or billable source. |
| 8 · F08 | C02 service link, booking and Finance readiness | Decide what can be cancelled and who resolves failed installation after delivery. Start with pre-commencement recovery and leave post-delivery reversals gated. | Failed installation after partial delivery, preserved movements, invoice blocked on missing evidence, no fees or automatic refunds. |
| In parallel after recovery · F09 | C02 commands, SQLite and booking receipts | Use independent connections with shared durable test DB and explicit barriers for hold/transfer, cancel/deliver, reschedule/accept and draft replay. | Exact committed rows and audit under both interleavings, no partial write or duplicate draft, clear single-host limit. |
| Baseline after recovery, then each slice · F10 | Existing Bookings, Jobs, Stock and Finance views | Verify only operational controls at representative desktop/mobile widths. Repeat after each permission change. | Real local sessions, scoped read/write and UI refusal, site-less booking, transfer/reconciliation and both draft completion orders. |

**Smallest next executable package.** F01 and F02 together, starting with an owner-managed grant registry and scoped read checks. Keep existing writes owner-only until scope and revocation are verified through F09 and F10. Proceed with F03 and F04 before hybrid policy work. Keep IND-06D paused.

## Publication inventory

This report, the two environment receipts, both programme register updates and checksum updates are the complete change set. The sparse checkout verified changed checksum entries. Complete manifest and source qualification remain gated by the unchanged harness. This branch is the durable continuation checkpoint for Central review.
