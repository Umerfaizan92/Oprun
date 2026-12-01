#!/usr/bin/env bash
set -u
export TMPDIR=/dev/shm SUPERPRO_SKIP_DOTENV=1
export PATH="/tmp/oprun-node22220/node_modules/node/bin:$PATH"
dir=/dev/shm/c104-logs
cd /dev/shm/c104-frozen || exit 2
for script in verify-modules build-site secret-scan; do
  extra=()
  [[ "$script" == build-site ]] && extra=(--check)
  node "scripts/$script.mjs" "${extra[@]}" > "$dir/extra-$script.log" 2>&1
  printf '%s exit=%s\n' "$script" "$?" >> "$dir/extra.receipt"
done
git diff --exit-code 0dee7f81c1bd7b2043d23acc4a03e1ce35e374e4 HEAD -- src/c03-schema.js 'src/*schema*.sql' 'src/worker-identity*' render.yaml > "$dir/preservation.log" 2>&1
printf 'schema-identity-deployment-preservation exit=%s\n' "$?" >> "$dir/extra.receipt"
