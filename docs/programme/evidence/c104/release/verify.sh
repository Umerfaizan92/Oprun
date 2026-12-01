#!/usr/bin/env bash
set -u
unset OPRUN_TEST_STRIPE_COMPAT
export TMPDIR=/dev/shm SUPERPRO_SKIP_DOTENV=1
dir=/dev/shm/c104-layout-logs
version="$1"
if [[ "$version" == 22.22.0 ]]; then b=/tmp/oprun-node22220/node_modules/node/bin; else b=/tmp/oprun-node22/node_modules/node/bin; fi
export PATH="$b:$PATH"
cd /dev/shm/c104-layout-final || exit 2
run(){
  local label="$1"
  shift
  "$@" > "$dir/$version-$label.txt" 2>&1
  printf '%s %s exit=%s\n' "$version" "$label" "$?" >> "$dir/$version.receipt"
}
export CP104_SCREENSHOTS="$dir/$version-screens"
run focus node --test qa/programme/c03-slice-c1-route-successor.test.mjs qa/programme/c03-slice-c1.test.mjs scripts/breakpoints.test.mjs scripts/design-catalogue.test.mjs
run preview-shm node --test scripts/preview-diagnostics.test.mjs
run manifest node scripts/verify-manifest.mjs
run secrets node scripts/secret-scan.mjs
unset TMPDIR
run full-plain node scripts/verify-all.mjs
run full-manifest node scripts/verify-all.mjs --manifest
