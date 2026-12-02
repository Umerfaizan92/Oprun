#!/usr/bin/env bash
set -u
node_bin=$1
prefix=$2
export TMPDIR=/tmp OPRUN_TEST_SCRATCH=/dev/shm SUPERPRO_SKIP_DOTENV=1
unset NODE_ENV OPRUN_TEST_STRIPE_COMPAT
run() {
  name=$1
  shift
  "$node_bin" "$@" > "$prefix-$name.txt" 2>&1
  printf '%s %s\n' "$name" "$?" >> "$prefix-exits.txt"
}
{
 git rev-parse HEAD HEAD^{tree}
 git status --porcelain
 "$node_bin" --version
 df -PT /tmp /dev/shm
 df -PB1 /tmp
 sha256sum package-lock.json
} > "$prefix-context.txt"
for profile in harness security production-ai contracts; do
  OPRUN_RECEIPT="$prefix-$profile.json" run "$profile" scripts/engineering-check.mjs "$profile"
done
run adaptive --test --test-concurrency=1 scripts/workspace-adaptive-corrections.test.mjs
run node-env docs/programme/evidence/sec01/node-env-probe.mjs "$PWD"
run manifest scripts/verify-manifest.mjs
run secrets scripts/secret-scan.mjs
if [[ "$3" == preflight ]]; then
  OPRUN_RECEIPT="$prefix-full.json" run full scripts/engineering-check.mjs full
fi
