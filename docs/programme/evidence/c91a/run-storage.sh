#!/usr/bin/env bash
set -u
cd "$(dirname "$0")"
node_bin=$1
root=$2
label=$3
"$node_bin" --disable-warning=ExperimentalWarning storage.mjs "$root" >"storage-$label.jsonl" 2>"storage-$label.stderr"
echo "$?" >"storage-$label.exit"
