#!/usr/bin/env bash
set -u
dir=/dev/shm/c104-logs
unset OPRUN_TEST_STRIPE_COMPAT
export TMPDIR=/dev/shm SUPERPRO_SKIP_DOTENV=1
export LITESTREAM_BIN=/tmp/oprun-restore-tool/litestream
version="$1"
if [[ "$version" == 22.22.0 ]]; then b=/tmp/oprun-node22220/node_modules/node/bin; else b=/tmp/oprun-node22/node_modules/node/bin; fi
export PATH="$b:$PATH"
run(){
  local label="$1"
  shift
  "$@" > "$dir/$version-$label.log" 2>&1
  printf '%s %s exit=%s\n' "$version" "$label" "$?" >> "$dir/$version.receipt"
}
export CP104_SCREENSHOTS="$dir/$version-screens"
run focus node --test qa/programme/c03-slice-c1-route-successor.test.mjs qa/programme/c03-slice-c1.test.mjs
run regression node --test --test-concurrency=2 qa/programme/prg05c-c01-pack-identity-independent.test.mjs qa/programme/c02-operational-invoice-v7-successor.test.mjs qa/programme/c02-v4-acceptance-v7-successor.test.mjs qa/programme/c02-v6-migration-v7-successor.test.mjs qa/programme/c02-v7-independent.test.mjs qa/programme/c03-slice-b-hardening.test.mjs qa/programme/worker-identity.test.mjs
run manifest node scripts/verify-manifest.mjs
run secrets node scripts/secret-scan.mjs
unset TMPDIR
run plain node scripts/verify-all.mjs
run full-manifest node scripts/verify-all.mjs --manifest
