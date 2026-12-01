#!/usr/bin/env bash
set -u
cd "$(dirname "$0")"
node_bin=$1
root=$2
label=$3
"$node_bin" --disable-warning=ExperimentalWarning --test authority.test.mjs lifecycle.test.mjs mutation.test.mjs >"functional-$label.tap" 2>&1
echo "$?" >"functional-$label.exit"
"$node_bin" --disable-warning=ExperimentalWarning races.mjs "$root" >"races-launcher-$label.jsonl" 2>"races-launcher-$label.stderr"
echo "$?" >"races-launcher-$label.exit"
