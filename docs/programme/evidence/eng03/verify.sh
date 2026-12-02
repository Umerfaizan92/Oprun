#!/usr/bin/env bash
set -u
node_bin=$1
prefix=$2
export TMPDIR=/dev/shm OPRUN_TEST_SCRATCH=/dev/shm SUPERPRO_SKIP_DOTENV=1
unset OPRUN_TEST_STRIPE_COMPAT
run() {
  name=$1
  shift
  "$node_bin" "$@" > "$prefix-$name.txt" 2>&1
  status=$?
  printf '%s %s\n' "$name" "$status" >> "$prefix-exits.txt"
}
{
 git rev-parse HEAD
 git status --porcelain
 "$node_bin" --version
} > "$prefix-context.txt"
run finance --test --test-concurrency=1 scripts/c04-foundation.test.mjs scripts/finance.test.mjs scripts/programme-payment-currency.test.mjs qa/programme/prg03-closure-acceptance.test.mjs
for target in contracts harness live; do
  OPRUN_RECEIPT="$prefix-$target.json" run "$target" scripts/engineering-check.mjs "$target"
done
run manifest scripts/verify-manifest.mjs
run secret scripts/secret-scan.mjs
if [[ "$3" == preflight ]]; then
  OPRUN_RECEIPT="$prefix-full.json" run full scripts/engineering-check.mjs full
fi
