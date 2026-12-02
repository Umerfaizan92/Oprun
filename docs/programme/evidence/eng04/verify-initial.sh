#!/usr/bin/env bash
set -u
node=$1
prefix=$2
export SUPERPRO_SKIP_DOTENV=1 TMPDIR=/tmp OPRUN_TEST_SCRATCH=/dev/shm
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
run registry --test qa/programme/c03-registry-d2.test.mjs
for profile in contracts harness; do
  OPRUN_RECEIPT="$prefix-$profile.json" run "$profile" scripts/engineering-check.mjs "$profile"
done
run manifest scripts/verify-manifest.mjs
run secrets scripts/secret-scan.mjs
if [[ "$3" == full ]]; then
  OPRUN_RECEIPT="$prefix-full.json" run full scripts/engineering-check.mjs full
fi
