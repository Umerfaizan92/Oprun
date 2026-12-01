#!/usr/bin/env bash
# CP094A functional reproduction (after all timing runs). Reads ../c93a read-only; writes repro/ here.
set -u
cd "$(dirname "$0")"; S=../c93a
for pair in "22220:/home/claude/node2222/node_modules/.bin/node" "22235:/opt/node22/bin/node"; do
  l=${pair%%:*}; n=${pair#*:}; N="$n --disable-warning=ExperimentalWarning"
  for t in authority-initial authority lifecycle-initial lifecycle candidates-initial candidates; do
    $N --test --test-reporter=tap $S/$t.test.mjs > repro/$t-$l.tap 2>&1; echo $? > repro/$t-$l.exit; done
  for root in /tmp /dev/shm; do tag=$([ $root = /tmp ] && echo ext4 || echo tmpfs)
    C93_ROOT=$root $N --test --test-reporter=tap $S/fence.test.mjs > repro/fence-$l-$tag.tap 2>&1; echo $? > repro/fence-$l-$tag.exit
    $N $S/overlap.mjs $root > repro/overlap-$l-$tag.jsonl 2> repro/overlap-$l-$tag.stderr; echo $? > repro/overlap-$l-$tag.exit
    $N $S/recovery.mjs $root > repro/recovery-$l-$tag.jsonl 2> repro/recovery-$l-$tag.stderr; echo $? > repro/recovery-$l-$tag.exit
    C94_ROOT=$root $N --test --test-reporter=tap integrity.test.mjs > repro/integrity-$l-$tag.tap 2>&1; echo $? > repro/integrity-$l-$tag.exit
  done
  $N $S/retention.mjs /tmp > repro/retention-$l-ext4.jsonl 2> repro/retention-$l-ext4.stderr; echo $? > repro/retention-$l-ext4.exit
done
