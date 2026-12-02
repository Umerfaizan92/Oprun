#!/usr/bin/env bash
# SEC-01 targeted selection after full verification: ENG-01 harness profile (commit-bound receipts) on the candidate,
# the ENG-02 boundary test, the SEC-01 negative selection, and the NODE_ENV regression evidence on both runtimes.
set -u
S=/home/claude/sec01; V=/home/claude/sec01v; E=$S/docs/programme/evidence/sec01
while ! grep -qx 'done' $E/verify/order.txt 2>/dev/null; do sleep 30; done
log(){ echo "$(date -u +%FT%TZ) $*" >> $E/selection/order.txt; }
run(){ out=$1; dir=$2; shift 2; log "start $out ($(git -C $dir rev-parse --short HEAD))"; (cd $dir && "$@") > $E/$out.tap 2>&1; echo $? > $E/$out.exit; log "end $out exit=$(cat $E/$out.exit)"; }
for pair in "22220:/home/claude/node2222/node_modules/.bin/node" "22235:/opt/node22/bin/node"; do
  l=${pair%%:*}; n=${pair#*:}
  export PATH=$(dirname $n):/usr/bin:/bin TMPDIR=/tmp SUPERPRO_SKIP_DOTENV=1; unset NODE_ENV OPRUN_TEST_STRIPE_COMPAT
  git -C $V checkout -q -- qa/reports 2>/dev/null
  run selection/harness-$l $V env OPRUN_RECEIPT=$E/selection/receipt-harness-$l.json $n scripts/engineering-check.mjs harness
  run selection/eng02-boundaries-$l $V $n --test --test-reporter=tap scripts/eng02-integration-boundaries.test.mjs
  run probes/sec01-negative-$l $S env SEC01_RESULTS=$E/probes/sec01-negative-$l.json $n --test --test-concurrency=1 --test-reporter=tap docs/programme/evidence/sec01/sec01-negative.test.mjs
  if [ $l = 22235 ]; then
    for t in /tmp/sec01-cand /home/claude/c107; do h=$(git -C $t rev-parse --short HEAD)
      run probes/adaptive-corrections-$h-$l $t $n --test --test-concurrency=1 --test-reporter=tap scripts/workspace-adaptive-corrections.test.mjs
      run probes/prg05a-ai-$h-$l $t $n --test --test-concurrency=1 --test-reporter=tap --test-name-pattern='^PRG-05A AI ranking|^AI-01/AI-02' qa/programme/prg05a-independent.test.mjs qa/programme/prg05a-reacceptance-independent.test.mjs
    done
    for t in /tmp/sec01-cand /home/claude/c107; do log "node-env probe $t"; $n $S/docs/programme/evidence/sec01/node-env-probe.mjs $t >> $E/probes/node-env-probe-$l.txt 2>&1; done
    for t in /tmp/sec01-baseline /home/claude/sec01v; do $n $S/docs/programme/evidence/sec01/f07-probe.mjs $t >> $E/probes/f07-probe-$l.txt 2>&1; done
    for p in 22220; do :; done
    (cd /tmp/sec01-baseline && $n --test --test-reporter=tap scripts/eng02-integration-boundaries.test.mjs > $E/probes/baseline-eng01-a8fd643-$l.tap.rerun 2>&1; true)
  fi
  git -C $V checkout -q -- qa/reports 2>/dev/null
done
log done
