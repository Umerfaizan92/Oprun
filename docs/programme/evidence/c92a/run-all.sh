#!/usr/bin/env bash
# CP092A: every group in plan.md order, strictly sequential.
set -u
cd "$(dirname "$0")"
A=/home/claude/node2222/node_modules/.bin/node; B=/opt/node22/bin/node
GATE=../c91a/load.mjs; INST=./load-instrumented.mjs
for r in 1 2 3; do
  bash run-cells.sh "$A" "$GATE" /tmp runs/gate-22220-r$r 200:10:NORMAL
  bash run-cells.sh "$B" "$GATE" /tmp runs/gate-22235-r$r 200:10:NORMAL
done
bash run-cells.sh "$A" "$GATE" /dev/shm runs/tmpfs-22220 200:10:NORMAL
bash run-cells.sh "$B" "$GATE" /dev/shm runs/tmpfs-22235 200:10:NORMAL
bash run-cells.sh "$A" "$INST" /tmp runs/trace-ext4-22220 200:10:NORMAL
bash run-cells.sh "$B" "$INST" /tmp runs/trace-ext4-22235 200:10:NORMAL
for root in /dev/shm /tmp; do tag=$([ $root = /tmp ] && echo ext4 || echo tmpfs)
  bash run-cells.sh "$A" "$INST" $root runs/contention-$tag-22220 10000:10:FULL 10000:50:NORMAL
  bash run-cells.sh "$B" "$INST" $root runs/contention-$tag-22235 10000:10:FULL 10000:50:NORMAL
done
date -u +%FT%TZ > runs/done
