#!/usr/bin/env bash
# SEC-02: engineering-check full, manifest, security, production-ai and harness profiles on the ENG-05 tested commit d154e08
# (clean detached worktree sec01v), Node 22.22.0 then 22.23.5, durable /tmp, fresh absolute commit-bound receipts.
set -u
V=/home/claude/sec01v; E=/home/claude/sec02/docs/programme/evidence/sec02/verify
cd $V; [ "$(git rev-parse HEAD)" = d154e08b34a7d00ab9ed9147f6e0ffb017960bb6 ] || exit 9
export LITESTREAM_BIN=$V/bin/litestream
for pair in "22220:/home/claude/node2222/node_modules/.bin/node" "22235:/opt/node22/bin/node"; do
  l=${pair%%:*}; n=${pair#*:}
  for p in full manifest security production-ai harness; do
    echo "$(date -u +%FT%TZ) start $l $p free=$(df -B1 --output=avail /tmp|tail -1)" >> $E/order.txt
    PATH=$(dirname $n):/usr/bin:/bin OPRUN_RECEIPT=$E/receipt-$p-$l.json $n scripts/engineering-check.mjs $p > $E/$p-$l.txt 2>&1; echo $? > $E/$p-$l.exit
    echo "$(date -u +%FT%TZ) end $l $p exit=$(cat $E/$p-$l.exit) status=$(git status --porcelain | wc -l)" >> $E/order.txt
    git status --porcelain > $E/status-$p-$l.txt; git checkout -q -- qa/reports 2>/dev/null
  done
done
echo done >> $E/order.txt
