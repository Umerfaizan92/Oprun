#!/usr/bin/env bash
# CP100: focused, current-regression, historical-pin, historical-probe and independent A1–A4 runs on both runtimes.
# Strictly sequential, after full verification; durable /tmp scratch. Candidate = this worktree at 94fc3ce.
set -u
C=/home/claude/c100; E=$C/docs/programme/evidence/c100
cd $C; [ "$(git rev-parse HEAD)" = 94fc3ce388658e96fa349261ebed798aced491d2 ] || exit 9
export LITESTREAM_BIN=$C/bin/litestream TMPDIR=/tmp SUPERPRO_SKIP_DOTENV=1
export OPRUN_C02_V3_TREE=/home/claude/v3be97 OPRUN_C02_V4_TREE=/home/claude/cand130 OPRUN_C02_V5_TREE=/home/claude/cand93b OPRUN_C02_V6_TREE=/home/claude/cand121
export OPRUN_C03_SLICE_A_TREE=/home/claude/cand42f OPRUN_CP080_TREE=/home/claude/c80
unset NODE_ENV OPRUN_TEST_STRIPE_COMPAT
FOCUSED="qa/programme/worker-identity.test.mjs qa/programme/c03-f7-identity-successor.test.mjs"
CURRENT="qa/programme/c02-v4-acceptance-v7-successor.test.mjs qa/programme/c02-v6-migration-v7-successor.test.mjs qa/programme/c02-operational-invoice-v7-successor.test.mjs qa/programme/c02-v7-independent.test.mjs qa/programme/c03-slice-a.test.mjs"
log(){ echo "$(date -u +%FT%TZ) $*" >> $E/selection/order.txt; }
run(){ dir=$1; out=$2; shift 2; log "start $out ($dir)"; (cd $dir && "$@") > $E/$out.tap 2>&1; echo $? > $E/$out.exit; log "end $out exit=$(cat $E/$out.exit)"; }
for pair in "22220:/home/claude/node2222/node_modules/.bin/node" "22235:/opt/node22/bin/node"; do
  l=${pair%%:*}; n=${pair#*:}
  run $C repro/focused-$l $n --test --test-concurrency=1 --test-reporter=tap $FOCUSED
  run $C selection/current-$l $n --test --test-concurrency=1 --test-reporter=tap $CURRENT
  run /home/claude/c78 historical/pin-f6-cp078-$l $n --test --test-reporter=tap qa/programme/c03-route-f6-successor.test.mjs
  run /home/claude/c82 historical/pin-f7-baseline-$l $n --test --test-reporter=tap --test-name-pattern='Current inventory successor' qa/programme/c03-v3-hardening-independent.test.mjs
  run /home/claude/cand526 historical/pin-cp079-526df6f-$l $n --test --test-concurrency=1 --test-reporter=tap qa/programme/c03-slice-b-foundation.test.mjs
  run $C/docs/programme/evidence/c98 historical/c98-independent-unchanged-$l env C98_ROOT=/tmp C98_RESULTS=$E/historical/c98-independent-unchanged-$l.json $n --test --test-concurrency=1 --test-reporter=tap independent.test.mjs
  log "start historical/c98-disposition-linkage-unchanged-$l"; (cd $C/docs/programme/evidence/c98 && $n disposition-linkage.mjs) > $E/historical/c98-disposition-linkage-unchanged-$l.txt 2>&1; echo $? > $E/historical/c98-disposition-linkage-unchanged-$l.exit
  run $E probes/independent-c98-successor-$l env C100_ROOT=/tmp C100_RESULTS=$E/probes/independent-c98-successor-$l.json $n --test --test-concurrency=1 --test-reporter=tap independent-c98-successor.test.mjs
  log "start probes/disposition-linkage-successor-$l"; (cd $E && $n disposition-linkage-successor.mjs) > $E/probes/disposition-linkage-successor-$l.txt 2>&1; echo $? > $E/probes/disposition-linkage-successor-$l.exit
  run $E probes/a2-a3-a4-$l env C100_RESULTS=$E/probes/a2-a3-a4-$l.json $n --test --test-concurrency=1 --test-reporter=tap a2-a3-a4.test.mjs
  run $E probes/a1-concurrency-$l env C100_ROOT=/tmp C100_RESULTS=$E/probes/a1-concurrency-$l.json $n --test --test-concurrency=1 --test-reporter=tap a1-concurrency.test.mjs
done
log done
