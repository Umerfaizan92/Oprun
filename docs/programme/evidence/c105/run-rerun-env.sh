#!/usr/bin/env bash
# CP105: repeat of the wider regression and module sweep after two environment corrections (initial outputs kept in
# selection/env-initial/): (1) OPRUN_CP080_REVIEW_MODULE, required by qa/programme/c03-slice-b-hardening.test.mjs,
# was unset; (2) the repository's Playwright 1.62.1 expects Chromium revision 1234 (151.0.7922.34) and only revision
# 1243 (153.0.8010.12) is installed, so /tmp/c105-pw maps 1234 -> 1243 for scripts that use the default launcher.
set -u
C=/home/claude/c105; E=$C/docs/programme/evidence/c105
cd $C; [ "$(git rev-parse HEAD)" = 1040fa7fe002fc6579e0460ddf304157775ed9e7 ] || exit 9
export LITESTREAM_BIN=$C/bin/litestream TMPDIR=/tmp SUPERPRO_SKIP_DOTENV=1 PLAYWRIGHT_BROWSERS_PATH=/tmp/c105-pw
export OPRUN_C01_DEFECTIVE_TREE=/home/claude/cand0d2 OPRUN_C02_V3_TREE=/home/claude/v3be97 OPRUN_C02_V4_TREE=/home/claude/cand130 OPRUN_C02_V5_TREE=/home/claude/cand93b OPRUN_C02_V6_TREE=/home/claude/cand121
export OPRUN_C03_SLICE_A_TREE=/home/claude/cand42f OPRUN_CP080_TREE=/home/claude/c80 OPRUN_CP080_REVIEW_MODULE=file:///home/claude/c80/src/c03-review.js
unset NODE_ENV OPRUN_TEST_STRIPE_COMPAT
WIDER="qa/programme/prg05c-c01-pack-identity-independent.test.mjs qa/programme/c02-operational-invoice-v7-successor.test.mjs qa/programme/c02-v4-acceptance-v7-successor.test.mjs qa/programme/c02-v6-migration-v7-successor.test.mjs qa/programme/c02-v7-independent.test.mjs qa/programme/c03-slice-b-hardening.test.mjs qa/programme/worker-identity.test.mjs"
log(){ echo "$(date -u +%FT%TZ) $*" >> $E/selection/order.txt; }
run(){ dir=$1; out=$2; shift 2; log "start $out ($dir)"; (cd $dir && "$@") > $E/$out.tap 2>&1; echo $? > $E/$out.exit; log "end $out exit=$(cat $E/$out.exit)"; }
for pair in "22220:/home/claude/node2222/node_modules/.bin/node" "22235:/opt/node22/bin/node"; do
  l=${pair%%:*}; n=${pair#*:}
  run $C selection/wider-$l $n --test --test-concurrency=1 --test-reporter=tap $WIDER
  run $C selection/modules-$l env PATH=$(dirname $n):$PATH $n scripts/verify-modules.mjs
  cp $C/qa/reports/modules.json $E/selection/modules-$l.json 2>/dev/null; git -C $C checkout -q -- qa/reports 2>/dev/null
done
log rerun-done
