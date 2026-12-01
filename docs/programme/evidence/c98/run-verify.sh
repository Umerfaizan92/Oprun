#!/usr/bin/env bash
# CP098: established verification of the exact publication tree 94a4ed3 (clean detached worktree c98v), both runtimes.
set -u
V=/home/claude/c98v; E=/home/claude/c98/docs/programme/evidence/c98/verify
cd $V; [ "$(git rev-parse HEAD)" = 94a4ed3dc15e83d06171cbd76d0d405a5fc1337d ] || exit 9
export LITESTREAM_BIN=$V/bin/litestream TMPDIR=/tmp SUPERPRO_SKIP_DOTENV=1 PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers
unset NODE_ENV OPRUN_TEST_STRIPE_COMPAT
for pair in "22220:/home/claude/node2222/node_modules/.bin/node" "22235:/opt/node22/bin/node"; do
  l=${pair%%:*}; n=${pair#*:}
  for mode in plain manifest; do
    arg=; [ $mode = manifest ] && arg=--manifest
    echo "$(date -u +%FT%TZ) start $l $mode free=$(df -B1 --output=avail /tmp|tail -1)" >> $E/order.txt
    PATH=$(dirname $n):$PATH $n scripts/verify-all.mjs $arg > $E/$mode-$l.txt 2>&1; echo $? > $E/$mode-$l.exit
    echo "$(date -u +%FT%TZ) end $l $mode exit=$(cat $E/$mode-$l.exit) status=$(git status --short | wc -l)" >> $E/order.txt
  done
done
echo done >> $E/order.txt
