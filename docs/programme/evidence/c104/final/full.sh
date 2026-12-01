#!/usr/bin/env bash
set -u
version="$1"
if [[ "$version" == 22.22.0 ]]; then b=/tmp/oprun-node22220/node_modules/node/bin; else b=/tmp/oprun-node22/node_modules/node/bin; fi
export PATH="$b:$PATH" TMPDIR=/dev/shm SUPERPRO_SKIP_DOTENV=1 LITESTREAM_BIN=/tmp/oprun-restore-tool/litestream
unset OPRUN_TEST_STRIPE_COMPAT
dir=/dev/shm/c104-final-logs
cd "/dev/shm/c104-build-$version" || exit 2
for mode in plain manifest; do
  flags=()
  if [[ "$mode" == manifest ]]; then flags=(--manifest); fi
  node scripts/verify-all.mjs "${flags[@]}" > "$dir/$version-build-$mode.txt" 2>&1
  printf '%s build-%s exit=%s\n' "$version" "$mode" "$?" >> "$dir/$version-build.receipt"
done
