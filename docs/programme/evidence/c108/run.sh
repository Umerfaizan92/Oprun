#!/usr/bin/env bash
set -u
unset OPRUN_TEST_STRIPE_COMPAT
export TMPDIR=/dev/shm SUPERPRO_SKIP_DOTENV=1
v="$1"
if [[ "$v" == 22.22.0 ]]; then b=/tmp/oprun-node22220/node_modules/node/bin/node; else b=/tmp/oprun-node22/node_modules/node/bin/node; fi
export PATH="$(dirname "$b"):$PATH"
run(){
 label="$1"; shift
 node "$@" > "/dev/shm/c108-logs/$v-$label.txt" 2>&1
 printf '%s exit=%s\n' "$label" "$?" >> "/dev/shm/c108-logs/$v.receipt"
}
run registry --test docs/programme/evidence/c108/registry.test.mjs
run c01 --test --test-name-pattern='^(F1:|I9:)' qa/programme/prg05c-c01-pack-identity-independent.test.mjs
run c02 --test --test-name-pattern='^(hybrid billing|authenticated Finance|owner inventory|v6 fixed discount|v6 links)' qa/programme/c02-operational-invoice-v7-successor.test.mjs
run c03 --test --test-name-pattern='^CP077-A' qa/programme/c03-slice-a.test.mjs
run c1-inventory --test qa/programme/c03-slice-c1-route-successor.test.mjs
run manifest scripts/verify-manifest.mjs
run secrets scripts/secret-scan.mjs
