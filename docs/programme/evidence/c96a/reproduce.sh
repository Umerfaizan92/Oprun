#!/usr/bin/env bash
# CP096A functional reproduction (after all timing runs). Reads ../c95a read-only; outputs to repro/.
set -u
cd "$(dirname "$0")"; S=../c95a
for pair in "22220:/home/claude/node2222/node_modules/.bin/node" "22235:/opt/node22/bin/node"; do
  l=${pair%%:*}; n=${pair#*:}; N="$n --disable-warning=ExperimentalWarning --test --test-reporter=tap"
  $N $S/publication.test.mjs $S/authority.test.mjs $S/accounting.test.mjs $S/lifecycle.test.mjs $S/overlap.test.mjs $S/instrumentation.test.mjs > repro/release-$l.tap 2>&1; echo $? > repro/release-$l.exit
  $N $S/publication-initial.test.mjs > repro/publication-initial-$l.tap 2>&1; echo $? > repro/publication-initial-$l.exit
  $N $S/authority-initial.test.mjs > repro/authority-initial-$l.tap 2>&1; echo $? > repro/authority-initial-$l.exit
  $N adversarial.test.mjs > repro/adversarial-$l.tap 2>&1; echo $? > repro/adversarial-$l.exit
done
