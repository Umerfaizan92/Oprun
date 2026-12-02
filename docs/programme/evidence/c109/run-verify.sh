#!/usr/bin/env bash
# CP109: established verification of the exact CP108 publication tree eb65a46 (clean detached worktree c109v; runtime tree-identical to d32044c), both runtimes, durable /tmp.
set -u
V=/home/claude/c109v; E=/home/claude/c109/docs/programme/evidence/c109/verify
cd $V; [ "$(git rev-parse HEAD)" = eb65a467524eae3b3e5ec6225b5d46cd8d0b0db6 ] || exit 9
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
