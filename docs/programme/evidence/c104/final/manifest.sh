#!/usr/bin/env bash
set -u
version="$1"
if [[ "$version" == 22.22.0 ]]; then b=/tmp/oprun-node22220/node_modules/node/bin; else b=/tmp/oprun-node22/node_modules/node/bin; fi
export PATH="$b:$PATH" TMPDIR=/dev/shm SUPERPRO_SKIP_DOTENV=1 LITESTREAM_BIN=/tmp/oprun-restore-tool/litestream
unset OPRUN_TEST_STRIPE_COMPAT
dir=/dev/shm/c104-final-logs
cd "/dev/shm/c104-manifest-$version" || exit 2
node scripts/verify-all.mjs --manifest > "$dir/$version-manifest-isolated-build.txt" 2>&1
printf '%s build-manifest-isolated exit=%s\n' "$version" "$?" >> "$dir/$version-manifest-isolated.receipt"
