#!/usr/bin/env bash
set -u
v=$1
if [[ "$v" == 22.22.0 ]]; then b=/tmp/oprun-node22220/node_modules/node/bin/node; else b=/tmp/oprun-node22/node_modules/node/bin/node; fi
export PATH="$(dirname "$b"):$PATH" TMPDIR=/dev/shm OPRUN_TEST_SCRATCH=/dev/shm SUPERPRO_SKIP_DOTENV=1
unset OPRUN_TEST_STRIPE_COMPAT
d=/dev/shm/eng02-logs
git rev-parse HEAD > "$d/$v.commit"
run(){
  local name="$1"
  shift
  "$b" "$@" > "$d/$v-$name.txt" 2>&1
  printf '%s exit=%s\n' "$name" "$?" >> "$d/$v.exit"
}
run focused --test --test-concurrency=2 scripts/{eng02-integration-boundaries,integration-security,s3-files,platform-pay,object-storage,connections-safe-base,comms,programme-payment-currency}.test.mjs
run refund --test qa/programme/prg03-closure-acceptance.test.mjs
OPRUN_RECEIPT="$d/$v-live.json" run live scripts/engineering-check.mjs live
OPRUN_RECEIPT="$d/$v-harness.json" run harness scripts/engineering-check.mjs harness
if [[ "$v" == 22.22.0 ]]; then
  OPRUN_RECEIPT="$d/$v-full.json" run full scripts/engineering-check.mjs full
fi
run manifest scripts/verify-manifest.mjs
run secrets scripts/secret-scan.mjs
