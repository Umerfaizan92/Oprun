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
run registry --test qa/programme/c03-registry-d2.test.mjs qa/programme/c03-registry-isolation-d2-successor.test.mjs
OPRUN_RECEIPT="$prefix-contracts.json" run contracts scripts/engineering-check.mjs contracts
OPRUN_RECEIPT="$prefix-harness.json" run harness scripts/engineering-check.mjs harness
run manifest scripts/verify-manifest.mjs
run secrets scripts/secret-scan.mjs
