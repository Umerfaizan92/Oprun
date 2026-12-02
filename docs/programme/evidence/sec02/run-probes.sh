#!/usr/bin/env bash
# SEC-02 narrow independent probes after full verification, both runtimes, in the review tree (runtime-identical to d154e08).
set -u
S=/home/claude/sec02; E=$S/docs/programme/evidence/sec02
while ! grep -qx 'done' $E/verify/order.txt 2>/dev/null; do sleep 30; done
[ "$(git -C $S rev-parse HEAD:src)" = "$(git -C $S rev-parse d154e08b34a7d00ab9ed9147f6e0ffb017960bb6:src)" ] || exit 8
for pair in "22220:/home/claude/node2222/node_modules/.bin/node" "22235:/opt/node22/bin/node"; do
  l=${pair%%:*}; n=${pair#*:}
  echo "$(date -u +%FT%TZ) start probes-$l" >> $E/probes/order.txt
  (cd $S && env -u NODE_ENV PATH=$(dirname $n):/usr/bin:/bin TMPDIR=/tmp SUPERPRO_SKIP_DOTENV=1 SEC02_RESULTS=$E/probes/sec02-probes-$l.json $n --test --test-concurrency=1 --test-reporter=tap docs/programme/evidence/sec02/sec02-probes.test.mjs) > $E/probes/sec02-probes-$l.tap 2>&1; echo $? > $E/probes/sec02-probes-$l.exit
  echo "$(date -u +%FT%TZ) end probes-$l exit=$(cat $E/probes/sec02-probes-$l.exit)" >> $E/probes/order.txt
done
echo done >> $E/probes/order.txt
