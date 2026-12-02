#!/usr/bin/env bash
set -u
node=/tmp/oprun-node22220/node_modules/node/bin/node
prefix=$1
export TMPDIR=/tmp OPRUN_TEST_SCRATCH=/dev/shm SUPERPRO_SKIP_DOTENV=1
unset NODE_ENV OPRUN_TEST_STRIPE_COMPAT
run(){
  local name=$1
  shift
  "$node" "$@" > "$prefix-$name.txt" 2>&1
  printf '%s %s\n' "$name" "$?" >> "$prefix-exits.txt"
}
{
  git rev-parse HEAD HEAD^{tree}
  git status --porcelain
  "$node" --version
  df -PT /tmp
  df -PB1 /tmp
  sha256sum package-lock.json
} > "$prefix-context.txt"
for profile in security production-ai harness contracts; do
  OPRUN_RECEIPT="$prefix-$profile.json" run "$profile" scripts/engineering-check.mjs "$profile"
done
run adaptive --test --test-concurrency=1 scripts/workspace-adaptive-corrections.test.mjs
run foundations --test --test-concurrency=1 scripts/c04-foundation.test.mjs scripts/finance.test.mjs scripts/programme-payment-currency.test.mjs qa/programme/c03-registry-d2.test.mjs qa/programme/c03-registry-isolation-d2-successor.test.mjs
run manifest scripts/verify-manifest.mjs
run secrets scripts/secret-scan.mjs
