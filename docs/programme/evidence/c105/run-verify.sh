#!/usr/bin/env bash
# CP105: established verification of the exact CP104 publication tree 1040fa7 (clean detached worktree c105v; runtime tree-identical to 668d749), both runtimes, durable /tmp.
set -u
V=/home/claude/c105v; E=/home/claude/c105/docs/programme/evidence/c105/verify
cd $V; [ "$(git rev-parse HEAD)" = 1040fa7fe002fc6579e0460ddf304157775ed9e7 ] || exit 9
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
