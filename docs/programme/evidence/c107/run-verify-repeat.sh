#!/usr/bin/env bash
# CP107: repeat of plain 22.22.0 after the documented environmental EADDRINUSE (random port inside the ephemeral range).
# The initial output is preserved as verify/plain-22220-initial-eaddrinuse.*; nothing is deleted.
set -u
V=/home/claude/c107v; E=/home/claude/c107/docs/programme/evidence/c107/verify
while ! grep -qx 'done' $E/order.txt; do sleep 30; done
cd $V; [ "$(git rev-parse HEAD)" = 1ae879935bdd45432bcc534d4700bec89afd9fcf ] || exit 9
git status --short > $E/status-before-repeat.txt; git checkout -q -- qa/reports 2>/dev/null
export LITESTREAM_BIN=$V/bin/litestream TMPDIR=/tmp SUPERPRO_SKIP_DOTENV=1 PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers
unset NODE_ENV OPRUN_TEST_STRIPE_COMPAT
n=/home/claude/node2222/node_modules/.bin/node
echo "$(date -u +%FT%TZ) start 22220 plain (repeat) free=$(df -B1 --output=avail /tmp|tail -1)" >> $E/order.txt
PATH=$(dirname $n):$PATH $n scripts/verify-all.mjs > $E/plain-22220.txt 2>&1; echo $? > $E/plain-22220.exit
echo "$(date -u +%FT%TZ) end 22220 plain (repeat) exit=$(cat $E/plain-22220.exit) status=$(git status --short | wc -l)" >> $E/order.txt
git status --short > $E/status-after.txt; git checkout -q -- qa/reports 2>/dev/null
echo "repeat done" >> $E/order.txt
