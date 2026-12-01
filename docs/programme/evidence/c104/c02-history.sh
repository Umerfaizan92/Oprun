#!/usr/bin/env bash
set -u
base=/dev/shm/oprun-cp079
P75=$base/cp075
source /dev/shm/cp083-final/fixtures.sh
export TMPDIR=/dev/shm SUPERPRO_SKIP_DOTENV=1
for entry in '22.22.0 /tmp/oprun-node22220' '22.23.5 /tmp/oprun-node22'; do
  read -r version root <<< "$entry"
  export PATH="$root/node_modules/node/bin:$PATH"
  (
    cd "$P75" || exit 2
    git rev-parse HEAD
    node --test --test-name-pattern='^O1:' qa/programme/prg05c-c01-pack-identity-independent.test.mjs &&
      node --test qa/programme/c02-route-preservation.test.mjs
  ) > "/dev/shm/c104-logs/$version-c02-history.log" 2>&1
  printf '%s c02-history exit=%s\n' "$version" "$?" >> /dev/shm/c104-logs/c02-history.receipt
done
