#!/usr/bin/env bash
# CP107: Claude-owned probes after the harness correction (service workers blocked so page.route sees every request;
# stale probe opens its own connection with the C03 pragmas). Initial outputs preserved in probes/initial-harness/.
set -u
C=/home/claude/c107; E=$C/docs/programme/evidence/c107
export TMPDIR=/tmp SUPERPRO_SKIP_DOTENV=1 PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers C107_CHROMIUM=/opt/pw-browsers/chromium-1243/chrome-linux64/chrome
unset NODE_ENV OPRUN_TEST_STRIPE_COMPAT
log(){ echo "$(date -u +%FT%TZ) $*" >> $E/probes/order.txt; }
for pair in "22220:/home/claude/node2222/node_modules/.bin/node" "22235:/opt/node22/bin/node"; do
  l=${pair%%:*}; n=${pair#*:}
  S=; [ $l = 22235 ] && S=1 && mkdir -p $E/screens/c107-$l
  log "start c107-recovery-$l"; (cd $C && env ${S:+C107_SCREENS=$E/screens/c107-$l} C107_RESULTS=$E/probes/c107-recovery-$l.json $n --test --test-concurrency=1 --test-reporter=tap $E/c107-recovery.test.mjs) > $E/probes/c107-recovery-$l.tap 2>&1; echo $? > $E/probes/c107-recovery-$l.exit; log "end c107-recovery-$l exit=$(cat $E/probes/c107-recovery-$l.exit)"
  for t in cp104:/home/claude/c105 cp106:/home/claude/c107; do
    k=${t%%:*}; d=${t#*:}
    log "start stale-$k-$l ($(git -C $d rev-parse --short HEAD))"
    (cd $d && C107_TREE=$d C107_RESULTS=$E/probes/stale-$k-$l.json $n --test --test-reporter=tap $E/c107-stale-reload.test.mjs) > $E/probes/stale-$k-$l.tap 2>&1; echo $? > $E/probes/stale-$k-$l.exit
    log "end stale-$k-$l exit=$(cat $E/probes/stale-$k-$l.exit)"
  done
done
log done
