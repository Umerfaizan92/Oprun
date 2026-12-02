#!/usr/bin/env bash
# CP107 diagnostic for the stale-revision step of the unchanged CP105 test (both trees, both runtimes), after selection.
set -u
E=/home/claude/c107/docs/programme/evidence/c107
while ! grep -qx '.* done' $E/selection/order.txt 2>/dev/null; do sleep 30; done
export TMPDIR=/tmp SUPERPRO_SKIP_DOTENV=1 PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers C107_CHROMIUM=/opt/pw-browsers/chromium-1243/chrome-linux64/chrome
unset NODE_ENV OPRUN_TEST_STRIPE_COMPAT
for pair in "22220:/home/claude/node2222/node_modules/.bin/node" "22235:/opt/node22/bin/node"; do
  l=${pair%%:*}; n=${pair#*:}
  for t in cp104:/home/claude/c105 cp106:/home/claude/c107; do
    k=${t%%:*}; d=${t#*:}
    echo "$(date -u +%FT%TZ) start stale-$k-$l ($(git -C $d rev-parse --short HEAD))" >> $E/probes/stale-order.txt
    (cd $d && C107_TREE=$d C107_RESULTS=$E/probes/stale-$k-$l.json $n --test --test-reporter=tap $E/c107-stale-reload.test.mjs) > $E/probes/stale-$k-$l.tap 2>&1; echo $? > $E/probes/stale-$k-$l.exit
    echo "$(date -u +%FT%TZ) end stale-$k-$l exit=$(cat $E/probes/stale-$k-$l.exit)" >> $E/probes/stale-order.txt
  done
done
echo done >> $E/probes/stale-order.txt
