#!/usr/bin/env bash
# CP102: established verification of the exact CP101 publication tree dc72d66 (clean detached worktree c102v), both runtimes, durable /tmp.
set -u
V=/home/claude/c102v; E=/home/claude/c102/docs/programme/evidence/c102/verify
cd $V; [ "$(git rev-parse HEAD)" = dc72d66d7de47457912f30437afdf8446128357b ] || exit 9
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
