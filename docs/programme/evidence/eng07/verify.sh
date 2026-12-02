#!/usr/bin/env bash
set -u
node=$1
prefix=$2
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
run foundation --test qa/programme/c05-communications-foundation.test.mjs qa/programme/c03-registry-isolation-d2-successor.test.mjs
for profile in security harness; do
  OPRUN_RECEIPT="$prefix-$profile.json" run "$profile" scripts/engineering-check.mjs "$profile"
done
run manifest scripts/verify-manifest.mjs
run secrets scripts/secret-scan.mjs
