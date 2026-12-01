#!/usr/bin/env bash
# Sequential CP092A launcher: run-cells.sh NODE PROBE ROOT OUTDIR SIZE:RATE:SYNC ...
set -u
node_bin=$1; probe=$2; root=$3; out=$4; shift 4
mkdir -p "$out"
{ date -u +%FT%TZ; "$node_bin" --version; uname -r; nproc; head -3 /proc/meminfo; grep -m1 'model name' /proc/cpuinfo
  df -B1 -T "$root" | tail -1; cat /proc/loadavg; sha256sum "$probe"; } > "$out/environment.log" 2>&1
for cell in "$@"; do
  IFS=: read -r size rate sync <<< "$cell"
  name="$out/$size-$rate-$sync"
  [ -e "$name.exit" ] && { echo "refusing to overwrite $name" >&2; exit 2; }
  start=$(date -u +%FT%TZ)
  "$node_bin" --disable-warning=ExperimentalWarning "$probe" "$size" "$root" "$rate" "$sync" >"$name.jsonl" 2>"$name.stderr"
  echo "$?" >"$name.exit"
  echo "$cell start=$start end=$(date -u +%FT%TZ) exit=$(cat "$name.exit") loadavg=$(cut -d' ' -f1-3 /proc/loadavg)" >> "$out/cells.log"
done
