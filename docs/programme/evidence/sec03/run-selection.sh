#!/usr/bin/env bash
# SEC-03 selection after full verification, on the clean tested candidate 80a3894 (sec01v) and both runtimes:
# foundations and Finance (ENG-06 command set), adaptive corrections, the original CP108 file alone (raw),
# Claude probes (review tree, runtime-identical) and the successor mutation check.
set -u
S=/home/claude/sec03; V=/home/claude/sec01v; E=$S/docs/programme/evidence/sec03
while ! grep -qx 'done' $E/verify/order.txt 2>/dev/null; do sleep 30; done
[ "$(git -C $V rev-parse HEAD)" = 80a3894eef168ec1c2d182be2768f48e7515349d ] || exit 9
log(){ echo "$(date -u +%FT%TZ) $*" >> $E/selection/order.txt; }
run(){ out=$1; dir=$2; shift 2; log "start $out ($(git -C $dir rev-parse --short HEAD))"; (cd $dir && "$@") > $E/$out.tap 2>&1; echo $? > $E/$out.exit; log "end $out exit=$(cat $E/$out.exit)"; }
for pair in "22220:/home/claude/node2222/node_modules/.bin/node" "22235:/opt/node22/bin/node"; do
  l=${pair%%:*}; n=${pair#*:}
  export PATH=$(dirname $n):/usr/bin:/bin TMPDIR=/tmp SUPERPRO_SKIP_DOTENV=1; unset NODE_ENV OPRUN_TEST_STRIPE_COMPAT
  run selection/foundations-$l $V $n --test --test-concurrency=1 --test-reporter=tap scripts/c04-foundation.test.mjs scripts/finance.test.mjs scripts/programme-payment-currency.test.mjs qa/programme/c03-registry-d2.test.mjs qa/programme/c03-registry-isolation-d2-successor.test.mjs
  run selection/adaptive-corrections-$l $V $n --test --test-concurrency=1 --test-reporter=tap scripts/workspace-adaptive-corrections.test.mjs
  run selection/cp108-original-raw-$l $V $n --test --test-reporter=tap docs/programme/evidence/c108/registry.test.mjs
  run probes/sec03-probes-$l $S env SEC03_RESULTS=$E/probes/sec03-probes-$l.json $n --test --test-concurrency=1 --test-reporter=tap docs/programme/evidence/sec03/sec03-d2-probes.test.mjs
  log "start successor-mutations-$l"; $E/successor-mutations.sh $n > $E/probes/successor-mutations-$l.txt 2>&1; log "end successor-mutations-$l"
  git -C $V checkout -q -- qa/reports 2>/dev/null
done
log done
