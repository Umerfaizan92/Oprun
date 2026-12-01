#!/usr/bin/env bash
# CP092A: reproduce CP091A functional, race, checkpoint and storage probes, read-only on ../c91a; outputs here.
set -u
cd "$(dirname "$0")"
S=../c91a
for pair in "22220:/home/claude/node2222/node_modules/.bin/node" "22235:/opt/node22/bin/node"; do
  l=${pair%%:*}; n=${pair#*:}
  "$n" --disable-warning=ExperimentalWarning --test --test-reporter=tap $S/authority.test.mjs $S/lifecycle.test.mjs $S/mutation.test.mjs >repro/functional-$l.tap 2>&1; echo $? >repro/functional-$l.exit
  "$n" --disable-warning=ExperimentalWarning --test --test-reporter=tap adversarial.test.mjs >repro/adversarial-$l.tap 2>&1; echo $? >repro/adversarial-$l.exit
  for root in /tmp /dev/shm; do t=$([ $root = /tmp ] && echo ext4 || echo tmpfs)
    "$n" --disable-warning=ExperimentalWarning $S/races.mjs $root >repro/races-$l-$t.jsonl 2>repro/races-$l-$t.stderr; echo $? >repro/races-$l-$t.exit
    "$n" --disable-warning=ExperimentalWarning $S/checkpoint.mjs $root >repro/checkpoint-$l-$t.jsonl 2>repro/checkpoint-$l-$t.stderr; echo $? >repro/checkpoint-$l-$t.exit
  done
  "$n" --disable-warning=ExperimentalWarning $S/storage.mjs /tmp >repro/storage-$l-ext4.jsonl 2>repro/storage-$l-ext4.stderr; echo $? >repro/storage-$l-ext4.exit
done
