#!/usr/bin/env bash
# CP098: reproduce CP097's 48-test programme selection on the candidate, both runtimes, sequentially.
set -u
cd "$(dirname "$0")/../../../.."
E=docs/programme/evidence/c98/selection
FILES="qa/programme/c02-v4-acceptance-v7-successor.test.mjs qa/programme/c02-v6-migration-v7-successor.test.mjs qa/programme/c02-operational-invoice-v7-successor.test.mjs qa/programme/c02-v7-independent.test.mjs qa/programme/c03-route-f6-successor.test.mjs qa/programme/c03-slice-a.test.mjs qa/programme/c03-slice-b-foundation.test.mjs qa/programme/c03-v3-hardening-independent.test.mjs qa/programme/worker-identity.test.mjs"
for pair in "22220:/home/claude/node2222/node_modules/.bin/node" "22235:/opt/node22/bin/node"; do
  l=${pair%%:*}; n=${pair#*:}
  echo "$(date -u +%FT%TZ) start $l" >> $E/order.txt
  LITESTREAM_BIN=$PWD/bin/litestream TMPDIR=/tmp SUPERPRO_SKIP_DOTENV=1 "$n" --test --test-concurrency=1 --test-reporter=tap $FILES > $E/candidate-$l.tap 2>&1; echo $? > $E/candidate-$l.exit
  echo "$(date -u +%FT%TZ) end $l exit=$(cat $E/candidate-$l.exit)" >> $E/order.txt
done
