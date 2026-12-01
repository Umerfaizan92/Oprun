#!/usr/bin/env bash
# CP102 pre-declared diagnostic per gate-plan-addendum.md. Strictly sequential, durable /tmp.
set -u
cd "$(dirname "$0")"; A=/home/claude/node2222/node_modules/.bin/node; B=/opt/node22/bin/node
mkdir -p gate/diagnostic/cp101 gate/diagnostic/cp100
one(){ n=$1; ad=$2; key=$3; [ -e $key.exit ] && exit 3; echo "$(date -u +%FT%TZ) start $key load=$(cut -d' ' -f1-3 /proc/loadavg)" >> gate/diagnostic/order.txt
  "$n" --trace-gc $ad /tmp 10 RACE 100 > $key.out 2> $key.stderr; echo $? > $key.exit
  echo "$(date -u +%FT%TZ) end $key exit=$(cat $key.exit)" >> gate/diagnostic/order.txt; }
for r in 1 2 3; do
  one $A /home/claude/c102/docs/programme/evidence/c98/gate-adapter.mjs gate/diagnostic/cp101/22220-d$r
  one $A /home/claude/c100/docs/programme/evidence/c98/gate-adapter.mjs gate/diagnostic/cp100/22220-d$r
  one $B /home/claude/c102/docs/programme/evidence/c98/gate-adapter.mjs gate/diagnostic/cp101/22235-d$r
  one $B /home/claude/c100/docs/programme/evidence/c98/gate-adapter.mjs gate/diagnostic/cp100/22235-d$r
done
date -u +%FT%TZ > gate/diagnostic/done
