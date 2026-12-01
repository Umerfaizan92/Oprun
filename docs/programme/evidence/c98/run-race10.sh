#!/usr/bin/env bash
set -u
cd "$(dirname "$0")"
for pair in "22220:/home/claude/node2222/node_modules/.bin/node" "22235:/opt/node22/bin/node"; do l=${pair%%:*}; n=${pair#*:}; key=gate/race10/$l
  [ -e $key.exit ] && exit 3
  echo "$(date -u +%FT%TZ) start $key load=$(cut -d' ' -f1-3 /proc/loadavg)" >> gate/order.txt
  "$n" gate-adapter.mjs /tmp 10 RACE 100 > $key.jsonl 2> $key.stderr; echo $? > $key.exit
  echo "$(date -u +%FT%TZ) end $key exit=$(cat $key.exit)" >> gate/order.txt
done
