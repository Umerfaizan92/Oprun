#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")"
tag=$1
shift
for rt in 22220 22235; do
 n=/tmp/oprun-node22/node_modules/node/bin/node
 if [[ $rt == 22220 ]]; then n=/tmp/oprun-node22220/node_modules/node/bin/node; fi
 key="$tag-$rt"
 [[ ! -e $key.exit ]] || exit 3
 { "$n" --version; "$n" --disable-warning=ExperimentalWarning -e "console.log(new (require('node:sqlite').DatabaseSync)(':memory:').prepare('select sqlite_version() v').get().v)"; df -hT /tmp /dev/shm; } > "$key.env"
 rc=0
 "$n" --disable-warning=ExperimentalWarning --test "$@" > "$key.tap" 2>&1 || rc=$?
 echo "$rc" > "$key.exit"
done
