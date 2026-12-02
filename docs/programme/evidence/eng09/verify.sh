#!/usr/bin/env bash
set -u
node=$1
prefix=$2
export TMPDIR=/dev/shm SUPERPRO_SKIP_DOTENV=1 UI_CHROMIUM_PATH=/usr/bin/chromium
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
  "$UI_CHROMIUM_PATH" --version
  "$node" -p 'require("playwright/package.json").version'
  df -PB1 /tmp
  sha256sum package-lock.json
} > "$prefix-context.txt"
run journey --test --test-concurrency=1 qa/programme/eng09-connected-workflow.test.mjs qa/programme/c02-cp068-operational.test.mjs scripts/onboarding-proposal.test.mjs scripts/workspace-c01-refinements.test.mjs scripts/finance.test.mjs
run browser qa/programme/eng09-connected-workflow-browser.mjs
run manifest scripts/verify-manifest.mjs
run secrets scripts/secret-scan.mjs
