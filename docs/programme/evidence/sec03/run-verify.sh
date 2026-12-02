#!/usr/bin/env bash
# SEC-03: engineering-check profiles on the ENG-06 tested candidate 80a3894
# (clean detached worktree sec01v), Node 22.22.0 then 22.23.5, durable /tmp, fresh absolute commit-bound receipts.
set -u
V=/home/claude/sec01v; E=/home/claude/sec03/docs/programme/evidence/sec03/verify
cd $V; [ "$(git rev-parse HEAD)" = 80a3894eef168ec1c2d182be2768f48e7515349d ] || exit 9
export LITESTREAM_BIN=$V/bin/litestream
for pair in "22220:/home/claude/node2222/node_modules/.bin/node" "22235:/opt/node22/bin/node"; do
  l=${pair%%:*}; n=${pair#*:}
  for p in full manifest security production-ai harness contracts; do
    echo "$(date -u +%FT%TZ) start $l $p free=$(df -B1 --output=avail /tmp|tail -1)" >> $E/order.txt
    PATH=$(dirname $n):/usr/bin:/bin OPRUN_RECEIPT=$E/receipt-$p-$l.json $n scripts/engineering-check.mjs $p > $E/$p-$l.txt 2>&1; echo $? > $E/$p-$l.exit
    echo "$(date -u +%FT%TZ) end $l $p exit=$(cat $E/$p-$l.exit) status=$(git status --porcelain | wc -l)" >> $E/order.txt
    git status --porcelain > $E/status-$p-$l.txt; git checkout -q -- qa/reports 2>/dev/null
  done
done
echo done >> $E/order.txt
