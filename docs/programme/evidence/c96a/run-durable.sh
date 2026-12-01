#!/usr/bin/env bash
set -u
cd "$(dirname "$0")"; A=/home/claude/node2222/node_modules/.bin/node; B=/opt/node22/bin/node
one(){ n=$1; root=$2; key=$3; [ -e $key.exit ] && exit 3; echo "$(date -u +%FT%TZ) start $key load=$(cut -d' ' -f1-3 /proc/loadavg) free=$(df -B1 --output=avail /tmp|tail -1)" >> $(dirname $key)/order.txt
  "$n" --disable-warning=ExperimentalWarning adapter.mjs 200 $root 10 NORMAL > $key.jsonl 2> $key.stderr; echo $? > $key.exit
  echo "$(date -u +%FT%TZ) end $key exit=$(cat $key.exit)" >> $(dirname $key)/order.txt; }
mkdir -p validation runs
one $B /dev/shm validation/22235-200-10-NORMAL-tmpfs
for r in 1 2 3; do one $A /tmp runs/22220-200-10-NORMAL-r$r; one $B /tmp runs/22235-200-10-NORMAL-r$r; done
date -u +%FT%TZ > runs/done
