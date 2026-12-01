#!/usr/bin/env bash
set -u
export TMPDIR=/dev/shm SUPERPRO_SKIP_DOTENV=1 LITESTREAM_BIN=/tmp/oprun-restore-tool/litestream
unset OPRUN_TEST_STRIPE_COMPAT
dir=/dev/shm/c104-logs
cd /dev/shm/c104-frozen || exit 2
for entry in '22.22.0 /tmp/oprun-node22220' '22.23.5 /tmp/oprun-node22'; do
  read -r version root <<< "$entry"
  export PATH="$root/node_modules/node/bin:$PATH"
  for mode in plain manifest; do
    flags=()
    if [[ "$mode" == manifest ]]; then flags=(--manifest); fi
    node scripts/verify-all.mjs "${flags[@]}" > "$dir/$version-shm-$mode.log" 2>&1
    printf '%s shared-memory-%s exit=%s\n' "$version" "$mode" "$?" >> "$dir/full-shm.receipt"
  done
done
