#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")"
label=$1
shift
for rt in 22220 22235; do
 node_bin=/tmp/oprun-node22/node_modules/node/bin/node
 if [[ $rt == 22220 ]]; then node_bin=/tmp/oprun-node22220/node_modules/node/bin/node; fi
 key="$label-$rt"
 [[ ! -e $key.exit ]] || exit 3
 rc=0
 "$node_bin" --disable-warning=ExperimentalWarning --test "$@" > "$key.tap" 2>&1 || rc=$?
 echo "$rc" > "$key.exit"
done
