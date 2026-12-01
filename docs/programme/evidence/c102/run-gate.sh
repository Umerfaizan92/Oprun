#!/usr/bin/env bash
# CP102: final bounded durable regression per gate-plan.md. Strictly sequential, durable /tmp only.
set -u
cd "$(dirname "$0")"; A=/home/claude/node2222/node_modules/.bin/node; B=/opt/node22/bin/node; AD=../c98/gate-adapter.mjs
[ "$(git rev-parse HEAD)" = dc72d66d7de47457912f30437afdf8446128357b ] || exit 9
mkdir -p gate/runs gate/race10
one(){ n=$1; key=$2; shift 2; [ -e $key.exit ] && exit 3; echo "$(date -u +%FT%TZ) start $key load=$(cut -d' ' -f1-3 /proc/loadavg) free=$(df -B1 --output=avail /tmp|tail -1)" >> gate/order.txt
  "$n" $AD /tmp 10 "$@" > $key.jsonl 2> $key.stderr; echo $? > $key.exit
  echo "$(date -u +%FT%TZ) end $key exit=$(cat $key.exit)" >> gate/order.txt; }
one $A gate/runs/22220-r1; one $B gate/runs/22235-r1
one $A gate/race10/22220 RACE 100; one $B gate/race10/22235 RACE 100
date -u +%FT%TZ > gate/done
