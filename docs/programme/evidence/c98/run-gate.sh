#!/usr/bin/env bash
# CP098: engineered-service durable regression per gate-plan.md. Strictly sequential.
set -u
cd "$(dirname "$0")"; A=/home/claude/node2222/node_modules/.bin/node; B=/opt/node22/bin/node
one(){ n=$1; root=$2; key=$3; shift 3; [ -e $key.exit ] && exit 3; echo "$(date -u +%FT%TZ) start $key load=$(cut -d' ' -f1-3 /proc/loadavg) free=$(df -B1 --output=avail /tmp|tail -1)" >> gate/order.txt
  "$n" gate-adapter.mjs $root 10 "$@" > $key.jsonl 2> $key.stderr; echo $? > $key.exit
  echo "$(date -u +%FT%TZ) end $key exit=$(cat $key.exit)" >> gate/order.txt; }
one $B /dev/shm gate/validation/22235-tmpfs
for r in 1 2 3; do one $A /tmp gate/runs/22220-r$r; one $B /tmp gate/runs/22235-r$r; done
one $A /tmp gate/race/22220 RACE; one $B /tmp gate/race/22235 RACE
date -u +%FT%TZ > gate/done
