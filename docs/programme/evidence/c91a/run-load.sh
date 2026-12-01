#!/usr/bin/env bash
set -u
cd "$(dirname "$0")"
node_bin=$1
root=$2
out=$3
mkdir -p "$out"
{
  "$node_bin" --version
  uname -a
  df -hT "$root"
  nproc
  head -2 /proc/meminfo
  grep -m1 'model name' /proc/cpuinfo
} > "$out/environment.log"
shift 3
for cell in "$@"; do
  IFS=: read -r size rate sync <<< "$cell"
  name="$out/$size-$rate-$sync"
  "$node_bin" --disable-warning=ExperimentalWarning load.mjs "$size" "$root" "$rate" "$sync" >"$name.jsonl" 2>"$name.stderr"
  echo "$?" >"$name.exit"
done
