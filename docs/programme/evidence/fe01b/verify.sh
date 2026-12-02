#!/usr/bin/env bash
set -u
export TMPDIR=/dev/shm SUPERPRO_SKIP_DOTENV=1 UI_CHROMIUM_PATH=/usr/bin/chromium
unset NODE_ENV OPRUN_TEST_STRIPE_COMPAT
node=/tmp/oprun-node22220/node_modules/node/bin/node
output=$1
mkdir -p "$output"
run(){
  name=$1
  shift
  "$node" "$@" > "$output/$name.txt" 2>&1
  printf '%s %s\n' "$name" "$?" >> "$output/exits.txt"
}
{
  git rev-parse HEAD HEAD^{tree}
  git status --short
  "$node" --version
  "$UI_CHROMIUM_PATH" --version
  "$node" -p 'require("playwright/package.json").version'
} > "$output/context.txt"
run browser docs/programme/evidence/fe01b/check.mjs "$output/screens"
run connected-browser qa/programme/eng09-connected-workflow-browser.mjs
run workflow --test --test-concurrency=1 qa/programme/eng09-connected-workflow.test.mjs scripts/branding-update-logo.test.mjs
run manifest scripts/verify-manifest.mjs
run secrets scripts/secret-scan.mjs
