#!/usr/bin/env bash
set -u
unset OPRUN_TEST_STRIPE_COMPAT
base=/dev/shm/oprun-cp079
P75=$base/cp075
source /dev/shm/cp083-final/fixtures.sh
export TMPDIR=/dev/shm SUPERPRO_SKIP_DOTENV=1 LITESTREAM_BIN=/tmp/oprun-restore-tool/litestream
version="$1"
if [[ "$version" == 22.22.0 ]]; then b=/tmp/oprun-node22220/node_modules/node/bin; else b=/tmp/oprun-node22/node_modules/node/bin; fi
export PATH="$b:$PATH"
cd /dev/shm/c104-frozen || exit 2
node --test --test-concurrency=2 qa/programme/prg05c-c01-pack-identity-independent.test.mjs qa/programme/c02-operational-invoice-v7-successor.test.mjs qa/programme/c02-v4-acceptance-v7-successor.test.mjs qa/programme/c02-v6-migration-v7-successor.test.mjs qa/programme/c02-v7-independent.test.mjs qa/programme/c03-slice-b-hardening.test.mjs qa/programme/worker-identity.test.mjs > "/dev/shm/c104-logs/$version-regression-rerun.log" 2>&1
printf '%s regression-rerun exit=%s\n' "$version" "$?" > "/dev/shm/c104-logs/$version-rerun.receipt"
node --test --test-name-pattern='initial lifecycle|exact schema|independent SQLite processes' qa/programme/c03-slice-a.test.mjs > "/dev/shm/c104-logs/$version-slice-a.log" 2>&1
printf '%s slice-a exit=%s\n' "$version" "$?" >> "/dev/shm/c104-logs/$version-rerun.receipt"
