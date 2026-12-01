#!/usr/bin/env bash
# CP098: pinned 48-test selection on the candidate, then the three failing groups on the accepted
# baseline (8703ca4) and on their historical executable pins. Sequential; both runtimes.
set -u
C=/home/claude/c98; E=$C/docs/programme/evidence/c98
export LITESTREAM_BIN=$C/bin/litestream TMPDIR=/tmp SUPERPRO_SKIP_DOTENV=1
export OPRUN_C02_V3_TREE=/home/claude/v3be97 OPRUN_C02_V4_TREE=/home/claude/cand130 OPRUN_C02_V5_TREE=/home/claude/cand93b OPRUN_C02_V6_TREE=/home/claude/cand121
export OPRUN_C03_SLICE_A_TREE=/home/claude/cand42f OPRUN_CP080_TREE=/home/claude/c80
unset NODE_ENV OPRUN_TEST_STRIPE_COMPAT
SEL="qa/programme/c02-v4-acceptance-v7-successor.test.mjs qa/programme/c02-v6-migration-v7-successor.test.mjs qa/programme/c02-operational-invoice-v7-successor.test.mjs qa/programme/c02-v7-independent.test.mjs qa/programme/c03-route-f6-successor.test.mjs qa/programme/c03-slice-a.test.mjs qa/programme/c03-slice-b-foundation.test.mjs qa/programme/c03-v3-hardening-independent.test.mjs qa/programme/worker-identity.test.mjs"
log(){ echo "$(date -u +%FT%TZ) $*" >> $E/selection/order.txt; }
run(){ dir=$1; out=$2; shift 2; log "start $out ($dir)"; (cd $dir && "$@") > $E/$out.tap 2>&1; echo $? > $E/$out.exit; log "end $out exit=$(cat $E/$out.exit)"; }
for pair in "22220:/home/claude/node2222/node_modules/.bin/node" "22235:/opt/node22/bin/node"; do
  l=${pair%%:*}; n=${pair#*:}
  run $C selection/candidate-$l $n --test --test-concurrency=1 --test-reporter=tap $SEL
  run /home/claude/c82 historical/baseline-f6-$l $n --test --test-reporter=tap qa/programme/c03-route-f6-successor.test.mjs
  run /home/claude/c82 historical/baseline-f7-$l $n --test --test-reporter=tap --test-name-pattern='Current inventory successor' qa/programme/c03-v3-hardening-independent.test.mjs
  run /home/claude/c82 historical/baseline-cp079-$l $n --test --test-concurrency=1 --test-reporter=tap qa/programme/c03-slice-b-foundation.test.mjs
  run /home/claude/c78 historical/pin-f6-cp078-$l $n --test --test-reporter=tap qa/programme/c03-route-f6-successor.test.mjs
  run /home/claude/cand526 historical/pin-cp079-526df6f-$l $n --test --test-concurrency=1 --test-reporter=tap qa/programme/c03-slice-b-foundation.test.mjs
done
log done
