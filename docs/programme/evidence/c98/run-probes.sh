#!/usr/bin/env bash
# CP098: independent probes against the actual service, both runtimes (after verification, before the gate).
set -u
cd "$(dirname "$0")"
for pair in "22220:/home/claude/node2222/node_modules/.bin/node" "22235:/opt/node22/bin/node"; do
  l=${pair%%:*}; n=${pair#*:}
  C98_ROOT=/tmp C98_RESULTS=probes/results-$l.json "$n" --test --test-concurrency=1 --test-reporter=tap independent.test.mjs > probes/independent-$l.tap 2>&1; echo $? > probes/independent-$l.exit
done
