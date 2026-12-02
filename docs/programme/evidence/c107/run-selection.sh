#!/usr/bin/env bash
# CP107: targeted selection on both runtimes, strictly sequential, after full verification; durable /tmp.
# Candidate = /home/claude/c107 (runtime tree identical to 1ae8799). Historical runtime = /home/claude/c105 at 0ac618a (CP104 runtime).
set -u
C=/home/claude/c107; H=/home/claude/c105; E=$C/docs/programme/evidence/c107
[ "$(git -C $H rev-parse HEAD)" = 0ac618a7d05fb86f246b10c1ef4e584272b7d5a0 ] || exit 9
[ "$(git -C $C rev-parse HEAD:saas)" = "$(git -C $C rev-parse 1ae879935bdd45432bcc534d4700bec89afd9fcf:saas)" ] || exit 8
while ! grep -qx 'repeat done' $E/verify/order.txt 2>/dev/null; do sleep 30; done
export LITESTREAM_BIN=$C/bin/litestream TMPDIR=/tmp SUPERPRO_SKIP_DOTENV=1 PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers
CH=/opt/pw-browsers/chromium-1243/chrome-linux64/chrome
export CP104_CHROMIUM=$CH C105_CHROMIUM=$CH C106_CHROMIUM=$CH C107_CHROMIUM=$CH
unset NODE_ENV OPRUN_TEST_STRIPE_COMPAT
CP105_APPLICABLE='^H locale x viewport|^H keyboard navigation|^E/F authority loss|^D normal deployment'
log(){ echo "$(date -u +%FT%TZ) $*" >> $E/selection/order.txt; }
run(){ dir=$1; out=$2; shift 2; log "start $out ($dir $(git -C $dir rev-parse --short HEAD 2>/dev/null))"; (cd $dir && "$@") > $E/$out.tap 2>&1; echo $? > $E/$out.exit; log "end $out exit=$(cat $E/$out.exit)"; }
for pair in "22220:/home/claude/node2222/node_modules/.bin/node" "22235:/opt/node22/bin/node"; do
  l=${pair%%:*}; n=${pair#*:}
  S=; [ $l = 22235 ] && S=1 && mkdir -p $E/screens/c107-$l
  # Original C1-UI-01 reproduction, unchanged CP105 test, on its historical runtime (expected to pass, i.e. to show the defect).
  run $H historical/c105-states-on-cp104-runtime-$l env C105_RESULTS=$E/historical/c105-states-on-cp104-runtime-$l.json $n --test --test-concurrency=1 --test-reporter=tap --test-name-pattern='^H states and recovery' docs/programme/evidence/c105/c105-browser.test.mjs
  # The same unchanged test on the corrected runtime (expected to fail: its CP104 assertions are superseded by CP106).
  run $C historical/c105-states-on-cp106-runtime-$l env C105_RESULTS=$E/historical/c105-states-on-cp106-runtime-$l.json $n --test --test-concurrency=1 --test-reporter=tap --test-name-pattern='^H states and recovery' docs/programme/evidence/c105/c105-browser.test.mjs
  run $C selection/cp106-pagination-$l $n --test --test-concurrency=1 --test-reporter=tap docs/programme/evidence/c106/pagination.test.mjs
  run $C selection/cp104-focused-$l $n --test --test-concurrency=1 --test-reporter=tap qa/programme/c03-slice-c1-route-successor.test.mjs qa/programme/c03-slice-c1.test.mjs scripts/breakpoints.test.mjs scripts/design-catalogue.test.mjs
  run $C selection/cp105-applicable-$l env C105_RESULTS=$E/selection/cp105-applicable-$l.json $n --test --test-concurrency=1 --test-reporter=tap --test-name-pattern="$CP105_APPLICABLE" docs/programme/evidence/c105/c105-browser.test.mjs
  run $C probes/c107-recovery-$l env ${S:+C107_SCREENS=$E/screens/c107-$l} C107_RESULTS=$E/probes/c107-recovery-$l.json $n --test --test-concurrency=1 --test-reporter=tap docs/programme/evidence/c107/c107-recovery.test.mjs
  git -C $C checkout -q -- qa/reports 2>/dev/null; git -C $H checkout -q -- qa/reports 2>/dev/null
done
log done
