#!/bin/bash
# probe.sh: CP080 regression investigation, first pass. Adaptive and restore groups on the CP079 executable and the CP078
# executable, both runtimes, sequential, same environment. Captures disk and TMPDIR before each run.
E=/home/claude/evidence/c80; O=$E/probe; . $E/env.sh
N22=/home/claude/node2222/node_modules/.bin; N35=/opt/node22/bin
AD="qa/programme/c02-cp068-operational.test.mjs qa/programme/c02-v6-migration-v7-successor.test.mjs qa/programme/c02-v4-acceptance-v7-successor.test.mjs qa/programme/c02-operational-invoice-v7-successor.test.mjs scripts/c02-foundation.test.mjs qa/programme/c02-durability-acceptance.test.mjs scripts/workspace-pack-identity.test.mjs scripts/workspace-c01-refinements.test.mjs scripts/workspace-activity-context.test.mjs scripts/workspace-broader-activation.test.mjs scripts/workspace-activation.test.mjs scripts/workspace-adaptive-corrections.test.mjs scripts/workspace-adaptive.test.mjs scripts/onboarding-questions.test.mjs scripts/onboarding-interview.test.mjs scripts/onboarding-proposal.test.mjs scripts/localization.test.mjs scripts/localization-live.test.mjs qa/programme/prg05a-independent.test.mjs qa/programme/prg05a-reacceptance-independent.test.mjs qa/programme/prg05b-independent.test.mjs qa/programme/prg05b-broader-independent.test.mjs qa/programme/prg05c-c01-independent.test.mjs qa/programme/prg05c-c01-corrections-independent.test.mjs qa/programme/prg05c-c01-pack-identity-independent.test.mjs"
RS="scripts/restore-drill.test.mjs qa/programme/combined-backend-restore.test.mjs qa/programme/combined-acceptance-independent.test.mjs"
for T in cand526 cand42f; do for L in n2222 n2235; do N=$([ $L = n2222 ] && echo $N22 || echo $N35)
  cd /home/claude/$T
  for g in adaptive restore; do F=$O/$T-$L-$g.tap
    { echo "# df: $(df -k /tmp | tail -1)"; echo "# TMPDIR=${TMPDIR:-unset} ulimit-n=$(ulimit -n) date=$(date -u +%FT%TZ)"; } > $F
    if [ $g = adaptive ]; then FILES=$AD; P='--test-name-pattern=^(?!O1:)'; else FILES=$RS; P=''; fi
    ( PATH=$N:/usr/local/bin:/usr/bin:/bin node --test --test-concurrency=1 --test-reporter=tap $P $FILES; echo exit=$? ) >> $F 2>&1
    echo "$T $L $g $(grep -E '^exit=' $F) $(grep -E '^# (pass|fail) ' $F | tr '\n' ' ')" >> $E/probe.log
    git checkout -q -- qa/reports 2>/dev/null
  done
done; done
echo done > $E/probe-done
