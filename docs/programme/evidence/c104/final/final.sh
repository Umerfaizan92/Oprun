#!/usr/bin/env bash
set -u
unset OPRUN_TEST_STRIPE_COMPAT
base=/dev/shm/oprun-cp079
P75=$base/cp075
source /dev/shm/cp083-final/fixtures.sh
export TMPDIR=/dev/shm SUPERPRO_SKIP_DOTENV=1 LITESTREAM_BIN=/tmp/oprun-restore-tool/litestream
export PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright
dir=/dev/shm/c104-final-logs
version="$1"
if [[ "$version" == 22.22.0 ]]; then b=/tmp/oprun-node22220/node_modules/node/bin; else b=/tmp/oprun-node22/node_modules/node/bin; fi
export PATH="$b:$PATH"
cd /dev/shm/c104-final || exit 2
run(){
  local label="$1"
  shift
  "$@" > "$dir/$version-$label.txt" 2>&1
  printf '%s %s exit=%s\n' "$version" "$label" "$?" >> "$dir/$version.receipt"
}
export CP104_SCREENSHOTS="$dir/$version-screens"
run focus node --test qa/programme/c03-slice-c1-route-successor.test.mjs qa/programme/c03-slice-c1.test.mjs
run regression node --test --test-concurrency=2 --test-name-pattern='^(?!O1:).*' qa/programme/prg05c-c01-pack-identity-independent.test.mjs qa/programme/c02-operational-invoice-v7-successor.test.mjs qa/programme/c02-v4-acceptance-v7-successor.test.mjs qa/programme/c02-v6-migration-v7-successor.test.mjs qa/programme/c02-v7-independent.test.mjs qa/programme/c03-slice-b-hardening.test.mjs qa/programme/worker-identity.test.mjs
run slice-a node --test --test-name-pattern='initial lifecycle|exact schema|independent SQLite processes' qa/programme/c03-slice-a.test.mjs
run manifest node scripts/verify-manifest.mjs
run secrets node scripts/secret-scan.mjs
if [[ "$version" == 22.22.0 ]]; then run modules node scripts/verify-modules.mjs; fi
