#!/usr/bin/env bash
# CP100: corrected engineered-service durable gate per gate-plan.md. Strictly sequential, durable /tmp only.
set -u
cd "$(dirname "$0")"; A=/home/claude/node2222/node_modules/.bin/node; B=/opt/node22/bin/node; AD=../c98/gate-adapter.mjs
[ "$(git rev-parse HEAD)" = 94fc3ce388658e96fa349261ebed798aced491d2 ] || exit 9
mkdir -p gate/runs gate/race10
one(){ n=$1; key=$2; shift 2; [ -e $key.exit ] && exit 3; echo "$(date -u +%FT%TZ) start $key load=$(cut -d' ' -f1-3 /proc/loadavg) free=$(df -B1 --output=avail /tmp|tail -1)" >> gate/order.txt
  "$n" $AD /tmp 10 "$@" > $key.jsonl 2> $key.stderr; echo $? > $key.exit
  echo "$(date -u +%FT%TZ) end $key exit=$(cat $key.exit)" >> gate/order.txt; }
for r in 1 2 3; do one $A gate/runs/22220-r$r; one $B gate/runs/22235-r$r; done
one $A gate/race10/22220 RACE 100; one $B gate/race10/22235 RACE 100
date -u +%FT%TZ > gate/done
