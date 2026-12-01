#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")"
root=$1
mkdir -p runs
{ df -hT "$root" /workspace; uname -smr; nproc; grep -m1 'model name' /proc/cpuinfo; cat /sys/fs/cgroup/{cpu.max,memory.max}; } > runs/environment.txt
for rt in 22220 22235; do
 node_bin=/tmp/oprun-node22/node_modules/node/bin/node
 if [[ $rt == 22220 ]]; then node_bin=/tmp/oprun-node22220/node_modules/node/bin/node; fi
 for rate in 10 50; do for sync in NORMAL FULL; do for variant in baseline scoped staged; do
  key=runs/$rt-$rate-$sync-$variant
  [[ ! -e $key.exit ]] || exit 3
  printf '%s %s %s %s %s\n' "$(date -u +%FT%TZ)" "$rt" "$rate" "$sync" "$variant" >> runs/order.txt
  rc=0
  C93_VARIANT=$variant "$node_bin" --disable-warning=ExperimentalWarning load.mjs 10000 "$root" "$rate" "$sync" > "$key.jsonl" 2> "$key.stderr" || rc=$?
  echo "$rc" > "$key.exit"
 done; done; done
done
