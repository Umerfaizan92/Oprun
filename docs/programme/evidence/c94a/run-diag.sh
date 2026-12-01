#!/usr/bin/env bash
set -u
cd "$(dirname "$0")"; mkdir -p diag
for r in 1 2 3; do for pair in "22220:/home/claude/node2222/node_modules/.bin/node" "22235:/opt/node22/bin/node"; do
  rt=${pair%%:*}; n=${pair#*:}; key=diag/$rt-50-FULL-staged-r$r
  [ -e $key.exit ] && exit 3
  /opt/node22/bin/node medium.mjs /tmp > $key.medium.json 2>&1
  echo "$(date -u +%FT%TZ) start $key load=$(cut -d' ' -f1-3 /proc/loadavg)" >> diag/order.txt
  C93_VARIANT=staged "$n" --disable-warning=ExperimentalWarning ../c93a/load.mjs 10000 /tmp 50 FULL > $key.jsonl 2> $key.stderr; echo $? > $key.exit
  echo "$(date -u +%FT%TZ) end $key exit=$(cat $key.exit)" >> diag/order.txt
done; done
date -u +%FT%TZ > diag/done
