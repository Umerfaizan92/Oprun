#!/usr/bin/env bash
set -u
v="$1"
if [[ "$v" == 22.22.0 ]]; then b=/tmp/oprun-node22220/node_modules/node/bin/node; else b=/tmp/oprun-node22/node_modules/node/bin/node; fi
export OPRUN_TEST_SCRATCH=/dev/shm
export PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright
export OPRUN_C02_V3_TREE=/workspace/Oprun-c65-v3
for profile in "$@"; do
  [[ "$profile" == "$v" ]] && continue
  OPRUN_RECEIPT="/dev/shm/eng01-final/$v-$profile.json" "$b" scripts/engineering-check.mjs "$profile" > "/dev/shm/eng01-final/$v-$profile.txt" 2>&1
  printf '%s exit=%s\n' "$profile" "$?" >> "/dev/shm/eng01-final/$v.exit"
done
