#!/usr/bin/env bash
# CP102: focused, CP100 regression, characterization-on-pin and independent SQL acceptance runs, both runtimes.
# Strictly sequential, after full verification, durable /tmp. Candidate = /home/claude/c102 at dc72d66.
set -u
C=/home/claude/c102; P=/home/claude/c100; E=$C/docs/programme/evidence/c102
cd $C; [ "$(git rev-parse HEAD)" = dc72d66d7de47457912f30437afdf8446128357b ] || exit 9
[ "$(git -C $P rev-parse HEAD)" = d83fde9c2ed61601c340b26da5a9f12cb577a8d5 ] || exit 8
export LITESTREAM_BIN=$C/bin/litestream TMPDIR=/tmp SUPERPRO_SKIP_DOTENV=1
export OPRUN_C02_V3_TREE=/home/claude/v3be97 OPRUN_C02_V4_TREE=/home/claude/cand130 OPRUN_C02_V5_TREE=/home/claude/cand93b OPRUN_C02_V6_TREE=/home/claude/cand121
export OPRUN_C03_SLICE_A_TREE=/home/claude/cand42f OPRUN_CP080_TREE=/home/claude/c80
unset NODE_ENV OPRUN_TEST_STRIPE_COMPAT
FOCUSED="qa/programme/worker-identity.test.mjs qa/programme/c03-f7-identity-successor.test.mjs docs/programme/evidence/c101/a4-sql-successor.test.mjs"
CURRENT="qa/programme/c02-v4-acceptance-v7-successor.test.mjs qa/programme/c02-v6-migration-v7-successor.test.mjs qa/programme/c02-operational-invoice-v7-successor.test.mjs qa/programme/c02-v7-independent.test.mjs qa/programme/c03-slice-a.test.mjs"
log(){ echo "$(date -u +%FT%TZ) $*" >> $E/selection/order.txt; }
run(){ dir=$1; out=$2; shift 2; log "start $out ($dir)"; (cd $dir && "$@") > $E/$out.tap 2>&1; echo $? > $E/$out.exit; log "end $out exit=$(cat $E/$out.exit)"; }
for pair in "22220:/home/claude/node2222/node_modules/.bin/node" "22235:/opt/node22/bin/node"; do
  l=${pair%%:*}; n=${pair#*:}
  run $C repro/cp101-focused-$l $n --test --test-concurrency=1 --test-reporter=tap $FOCUSED
  run $C/docs/programme/evidence/c100 selection/cp100-a2a3a4-candidate-$l env C100_RESULTS=$E/selection/cp100-a2a3a4-candidate-$l.json $n --test --test-concurrency=1 --test-reporter=tap a2-a3-a4.test.mjs
  run $P/docs/programme/evidence/c100 historical/cp100-a2a3a4-on-cp099-runtime-$l env C100_RESULTS=$E/historical/cp100-a2a3a4-on-cp099-runtime-$l.json $n --test --test-concurrency=1 --test-reporter=tap a2-a3-a4.test.mjs
  run $C/docs/programme/evidence/c100 selection/cp100-successor-candidate-$l env C100_ROOT=/tmp C100_RESULTS=$E/selection/cp100-successor-candidate-$l.json $n --test --test-concurrency=1 --test-reporter=tap independent-c98-successor.test.mjs
  run $C/docs/programme/evidence/c100 selection/cp100-a1-candidate-$l env C100_ROOT=/tmp C100_RESULTS=$E/selection/cp100-a1-candidate-$l.json $n --test --test-concurrency=1 --test-reporter=tap a1-concurrency.test.mjs
  run $C selection/current-$l $n --test --test-concurrency=1 --test-reporter=tap $CURRENT
  run $E probes/sql-acceptance-$l env C102_RESULTS=$E/probes/sql-acceptance-$l.json $n --test --test-concurrency=1 --test-reporter=tap sql-acceptance.test.mjs
done
log done
