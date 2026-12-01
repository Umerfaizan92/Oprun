#!/usr/bin/env bash
# CP094A: 8 sequential durable staged-B1 cells with the unchanged CP093A probe.
set -u
cd "$(dirname "$0")"
PROBE=../c93a/load.mjs; mkdir -p runs
for pair in "22220:/home/claude/node2222/node_modules/.bin/node" "22235:/opt/node22/bin/node"; do
  rt=${pair%%:*}; n=${pair#*:}
  for rate in 10 50; do for sync in NORMAL FULL; do
    key=runs/$rt-$rate-$sync-staged
    [ -e $key.exit ] && { echo "refuse overwrite $key" >&2; exit 3; }
    echo "$(date -u +%FT%TZ) start $rt $rate $sync staged free=$(df -B1 --output=avail /tmp | tail -1) load=$(cut -d' ' -f1-3 /proc/loadavg)" >> runs/order.txt
    C93_VARIANT=staged "$n" --disable-warning=ExperimentalWarning $PROBE 10000 /tmp $rate $sync > $key.jsonl 2> $key.stderr
    echo $? > $key.exit
    echo "$(date -u +%FT%TZ) end   $rt $rate $sync exit=$(cat $key.exit) load=$(cut -d' ' -f1-3 /proc/loadavg)" >> runs/order.txt
  done; done
done
date -u +%FT%TZ > runs/done
