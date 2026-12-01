#!/usr/bin/env bash
# CP105: focused, regression, historical-pin, module sweep and independent probes on both runtimes.
# Strictly sequential, after full verification; durable /tmp. Candidate = /home/claude/c105 at 1040fa7 (runtime 668d749).
set -u
C=/home/claude/c105; E=$C/docs/programme/evidence/c105
cd $C; [ "$(git rev-parse HEAD)" = 1040fa7fe002fc6579e0460ddf304157775ed9e7 ] || exit 9
export LITESTREAM_BIN=$C/bin/litestream TMPDIR=/tmp SUPERPRO_SKIP_DOTENV=1 PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers
export CP104_CHROMIUM=/opt/pw-browsers/chromium-1243/chrome-linux64/chrome C105_CHROMIUM=/opt/pw-browsers/chromium-1243/chrome-linux64/chrome
export OPRUN_C01_DEFECTIVE_TREE=/home/claude/cand0d2 OPRUN_C02_V3_TREE=/home/claude/v3be97 OPRUN_C02_V4_TREE=/home/claude/cand130 OPRUN_C02_V5_TREE=/home/claude/cand93b OPRUN_C02_V6_TREE=/home/claude/cand121
export OPRUN_C03_SLICE_A_TREE=/home/claude/cand42f OPRUN_CP080_TREE=/home/claude/c80
unset NODE_ENV OPRUN_TEST_STRIPE_COMPAT
WIDER="qa/programme/prg05c-c01-pack-identity-independent.test.mjs qa/programme/c02-operational-invoice-v7-successor.test.mjs qa/programme/c02-v4-acceptance-v7-successor.test.mjs qa/programme/c02-v6-migration-v7-successor.test.mjs qa/programme/c02-v7-independent.test.mjs qa/programme/c03-slice-b-hardening.test.mjs qa/programme/worker-identity.test.mjs"
log(){ echo "$(date -u +%FT%TZ) $*" >> $E/selection/order.txt; }
run(){ dir=$1; out=$2; shift 2; log "start $out ($dir $(git -C $dir rev-parse --short HEAD 2>/dev/null))"; (cd $dir && "$@") > $E/$out.tap 2>&1; echo $? > $E/$out.exit; log "end $out exit=$(cat $E/$out.exit)"; }
for pair in "22220:/home/claude/node2222/node_modules/.bin/node" "22235:/opt/node22/bin/node"; do
  l=${pair%%:*}; n=${pair#*:}
  S=; [ $l = 22235 ] && S=1 && mkdir -p $E/screens/cp104-$l
  run $C selection/cp104-focused-$l env ${S:+CP104_SCREENSHOTS=$E/screens/cp104-$l} $n --test --test-concurrency=1 --test-reporter=tap qa/programme/c03-slice-c1-route-successor.test.mjs qa/programme/c03-slice-c1.test.mjs scripts/breakpoints.test.mjs scripts/design-catalogue.test.mjs
  run $C selection/slice-a-$l $n --test --test-concurrency=1 --test-reporter=tap --test-name-pattern='initial lifecycle|exact schema|independent SQLite processes' qa/programme/c03-slice-a.test.mjs
  run $C selection/wider-$l $n --test --test-concurrency=1 --test-reporter=tap $WIDER
  run /home/claude/c75 historical/o1-cp075-pin-$l $n --test --test-reporter=tap --test-name-pattern='^O1:' qa/programme/prg05c-c01-pack-identity-independent.test.mjs
  run /home/claude/c75 historical/c02-six-route-successor-cp075-pin-$l $n --test --test-reporter=tap qa/programme/c02-route-preservation.test.mjs
  run /home/claude/c103 historical/o1-cp103-baseline-$l $n --test --test-reporter=tap --test-name-pattern='^O1:' qa/programme/prg05c-c01-pack-identity-independent.test.mjs
  run /home/claude/c78 historical/f6-cp078-pin-$l $n --test --test-reporter=tap qa/programme/c03-route-f6-successor.test.mjs
  run /home/claude/c82 historical/f7-baseline-pin-$l $n --test --test-reporter=tap --test-name-pattern='Current inventory successor' qa/programme/c03-v3-hardening-independent.test.mjs
  run /home/claude/c103 historical/f7-identity-successor-cp103-pin-$l $n --test --test-reporter=tap qa/programme/c03-f7-identity-successor.test.mjs
  run $C historical/f7-identity-successor-on-candidate-$l $n --test --test-reporter=tap qa/programme/c03-f7-identity-successor.test.mjs
  run $C historical/c02-six-route-on-candidate-$l $n --test --test-reporter=tap qa/programme/c02-route-preservation.test.mjs
  run $E probes/api-$l env C105_RESULTS=$E/probes/api-$l.json $n --test --test-concurrency=1 --test-reporter=tap c105-api.test.mjs
  run $E probes/isolation-$l env C105_RESULTS=$E/probes/isolation-$l.json $n --test --test-concurrency=1 --test-reporter=tap c105-isolation.test.mjs
  run $E probes/browser-$l env ${S:+C105_SCREENS=$E/screens/c105-$l} C105_RESULTS=$E/probes/browser-$l.json $n --test --test-concurrency=1 --test-reporter=tap c105-browser.test.mjs
  run $C selection/modules-$l env PATH=$(dirname $n):$PATH $n scripts/verify-modules.mjs
  cp $C/qa/reports/modules.json $E/selection/modules-$l.json 2>/dev/null; git -C $C checkout -q -- qa/reports 2>/dev/null
done
log done
