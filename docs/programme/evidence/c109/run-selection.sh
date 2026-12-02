#!/usr/bin/env bash
# CP109: reproduce CP108's selections exactly (commands and filters from evidence/c108/run.sh) on durable /tmp rather
# than /dev/shm, then the Claude-owned negative selection and sandbox probe; both runtimes; after full verification.
set -u
C=/home/claude/c109; E=$C/docs/programme/evidence/c109
while ! grep -qx 'done' $E/verify/order.txt 2>/dev/null; do sleep 30; done
cd $C; [ "$(git rev-parse HEAD:src)" = "$(git rev-parse eb65a467524eae3b3e5ec6225b5d46cd8d0b0db6:src)" ] || exit 8
export TMPDIR=/tmp SUPERPRO_SKIP_DOTENV=1 PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers
unset NODE_ENV OPRUN_TEST_STRIPE_COMPAT
log(){ echo "$(date -u +%FT%TZ) $*" >> $E/selection/order.txt; }
run(){ out=$1; shift; log "start $out"; "$@" > $E/$out.tap 2>&1; echo $? > $E/$out.exit; log "end $out exit=$(cat $E/$out.exit)"; }
for pair in "22220:/home/claude/node2222/node_modules/.bin/node" "22235:/opt/node22/bin/node"; do
  l=${pair%%:*}; n=${pair#*:}; export PATH=$(dirname $n):/usr/bin:/bin
  run selection/cp108-registry-$l $n --test --test-reporter=tap docs/programme/evidence/c108/registry.test.mjs
  run selection/c01-$l $n --test --test-reporter=tap --test-name-pattern='^(F1:|I9:)' qa/programme/prg05c-c01-pack-identity-independent.test.mjs
  run selection/c02-$l $n --test --test-reporter=tap --test-name-pattern='^(hybrid billing|authenticated Finance|owner inventory|v6 fixed discount|v6 links)' qa/programme/c02-operational-invoice-v7-successor.test.mjs
  run selection/c03-slice-a-$l $n --test --test-reporter=tap --test-name-pattern='^CP077-A' qa/programme/c03-slice-a.test.mjs
  run selection/c1-route-successor-$l $n --test --test-reporter=tap qa/programme/c03-slice-c1-route-successor.test.mjs
  run probes/c109-registry-$l env C109_RESULTS=$E/probes/c109-registry-$l.json $n --test --test-reporter=tap docs/programme/evidence/c109/c109-registry.test.mjs
  run probes/sandbox-$l $n --permission --allow-fs-read=$C --allow-fs-read=/home/claude/c107/node_modules --allow-fs-read=/home/claude/oprun/node_modules --allow-addons docs/programme/evidence/c109/c109-sandbox-probe.mjs $C
  git -C $C checkout -q -- qa/reports 2>/dev/null
done
log done
