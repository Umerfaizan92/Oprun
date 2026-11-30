#!/bin/bash
# diag.sh: CP080 diagnostics, run after the counted matrix so they cannot disturb it. Results are diagnostic only.
E=/home/claude/evidence/c80; O=$E/diag; . $E/env.sh; unset TMPDIR
N22=/home/claude/node2222/node_modules/.bin; N35=/opt/node22/bin
cd /home/claude/cand526
PATH=$N22:/usr/bin:/bin node $O/eaddrinuse.mjs > $O/eaddrinuse.txt 2>&1
for L in n2222 n2235; do N=$([ $L = n2222 ] && echo $N22 || echo $N35); PATH=$N:/usr/bin:/bin node $O/port-race.mjs 300 300 > $O/port-race-$L.txt 2>&1; done
# AI video under CPU contention: one CPU, with and without a competing busy loop. Three trials each, both runtimes.
for L in n2222 n2235; do N=$([ $L = n2222 ] && echo $N22 || echo $N35)
  for cond in control contended; do for i in 1 2 3; do F=$O/aivideo-$L-$cond-$i.tap
    if [ $cond = contended ]; then taskset -c 0 sh -c 'while :; do :; done' & HOG=$!; taskset -c 0 sh -c 'while :; do :; done' & HOG2=$!; fi
    ( PATH=$N:/usr/bin:/bin taskset -c 0 node --test --test-reporter=tap scripts/ai-video-projects.test.mjs; echo exit=$? ) > $F 2>&1
    [ $cond = contended ] && kill $HOG $HOG2 2>/dev/null
    echo "aivideo $L $cond $i $(grep -E '^exit=' $F) $(grep -E '^# (pass|fail) ' $F | tr '\n' ' ') joining=$(grep -c '"status":"joining"' $F)" >> $E/diag.log
    git checkout -q -- qa/reports 2>/dev/null
  done; done
done
# The CP078 executable under the same full-/tmp condition (adaptive group only), for comparison with CP079.
unshare -rm bash $E/tmpfull-inner.sh full n2222 $N22 cand42f $E/tmpfull
echo done > $E/diag-done
