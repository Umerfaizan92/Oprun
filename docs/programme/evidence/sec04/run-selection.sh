#!/usr/bin/env bash
# SEC-04 selection after full qualification, clean tested commit 81e1a30 (sec01v), both runtimes.
# Browser limitation: Playwright 1.62.1 pins Chromium revision 1234; only revision 1243 is installed, aliased as 1234
# through /tmp/c105-pw (same substitution as CP105 onward). The receipt records the actual browser version.
set -u
S=/home/claude/sec04; V=/home/claude/sec01v; E=$S/docs/programme/evidence/sec04
while ! grep -qx 'done' $E/verify/order.txt 2>/dev/null; do sleep 30; done
[ "$(git -C $V rev-parse HEAD)" = 81e1a3095bec6099f4a5c695291d3753e81b4700 ] || exit 9
log(){ echo "$(date -u +%FT%TZ) $*" >> $E/selection/order.txt; }
run(){ out=$1; dir=$2; shift 2; log "start $out ($(git -C $dir rev-parse --short HEAD))"; (cd $dir && "$@") > $E/$out.tap 2>&1; echo $? > $E/$out.exit; log "end $out exit=$(cat $E/$out.exit)"; }
CH=/opt/pw-browsers/chromium-1243/chrome-linux64/chrome
for pair in "22220:/home/claude/node2222/node_modules/.bin/node" "22235:/opt/node22/bin/node"; do
  l=${pair%%:*}; n=${pair#*:}
  export PATH=$(dirname $n):/usr/bin:/bin TMPDIR=/tmp SUPERPRO_SKIP_DOTENV=1 LITESTREAM_BIN=$V/bin/litestream; unset NODE_ENV OPRUN_TEST_STRIPE_COMPAT
  git -C $V checkout -q -- qa/reports 2>/dev/null
  run selection/browser-profile-$l $V env PLAYWRIGHT_BROWSERS_PATH=/tmp/c105-pw OPRUN_RECEIPT=$E/selection/receipt-browser-$l.json $n scripts/engineering-check.mjs browser
  git -C $V checkout -q -- qa/reports 2>/dev/null
  run selection/foundations-$l $V $n --test --test-concurrency=1 --test-reporter=tap scripts/c04-foundation.test.mjs scripts/finance.test.mjs scripts/programme-payment-currency.test.mjs qa/programme/c03-registry-d2.test.mjs qa/programme/c03-registry-isolation-d2-successor.test.mjs qa/programme/c05-communications-foundation.test.mjs qa/programme/eng09-connected-workflow.test.mjs
  run selection/eng09-browser-$l $V env UI_CHROMIUM_PATH=$CH $n qa/programme/eng09-connected-workflow-browser.mjs
  run probes/sec04-probes-$l $S env SEC04_CHROMIUM=$CH SEC04_RESULTS=$E/probes/sec04-probes-$l.json $n --test --test-concurrency=1 --test-reporter=tap docs/programme/evidence/sec04/sec04-probes.test.mjs
  if [ $l = 22235 ]; then for t in $S /home/claude/c107; do for env in "" production; do $n $E/leak-probe.mjs $t $env >> $E/probes/leak-probe-22235.txt 2>&1; done; done; fi
  git -C $V checkout -q -- qa/reports 2>/dev/null
done
log done
