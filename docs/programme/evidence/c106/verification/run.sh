#!/usr/bin/env bash
set -u
unset OPRUN_TEST_STRIPE_COMPAT
export TMPDIR=/dev/shm SUPERPRO_SKIP_DOTENV=1 C105_CHROMIUM=/usr/bin/chromium
v="$1"
if [[ "$v" == 22.22.0 ]]; then b=/tmp/oprun-node22220/node_modules/node/bin/node; else b=/tmp/oprun-node22/node_modules/node/bin/node; fi
run(){
 label="$1"; shift
 "$b" "$@" > "/dev/shm/c106-verified/$v-$label.txt" 2>&1
 printf '%s exit=%s\n' "$label" "$?" >> "/dev/shm/c106-verified/$v.receipt"
}
run pagination --test docs/programme/evidence/c106/pagination.test.mjs
run focused --test qa/programme/c03-slice-c1-route-successor.test.mjs qa/programme/c03-slice-c1.test.mjs scripts/breakpoints.test.mjs scripts/design-catalogue.test.mjs
run independent --test --test-name-pattern='^(H locale|H keyboard|E/F authority|D normal)' docs/programme/evidence/c105/c105-browser.test.mjs
