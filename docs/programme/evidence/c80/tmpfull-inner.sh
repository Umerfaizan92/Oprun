#!/bin/bash
# Runs inside a private mount namespace: /tmp is a small tmpfs (MODE=full: filled to capacity; MODE=control: empty, 4 GiB).
# TMPDIR points to a fresh directory on the real disk, as in CP079. Nothing outside the namespace is mounted or changed.
MODE=$1; L=$2; N=$3; T=$4; O=$5
if [ $MODE = full ]; then mount -t tmpfs -o size=2m tmpfs /tmp; dd if=/dev/zero of=/tmp/filler bs=4k 2>/dev/null; else mount -t tmpfs -o size=4g tmpfs /tmp; fi
SCR=/home/claude/evidence/c80/scratch-$MODE-$L; rm -rf $SCR; mkdir -p $SCR; export TMPDIR=$SCR
. /home/claude/evidence/c80/env.sh; export TMPDIR=$SCR
cd /home/claude/$T
AD="qa/programme/c02-cp068-operational.test.mjs qa/programme/c02-v6-migration-v7-successor.test.mjs qa/programme/c02-v4-acceptance-v7-successor.test.mjs qa/programme/c02-operational-invoice-v7-successor.test.mjs scripts/c02-foundation.test.mjs qa/programme/c02-durability-acceptance.test.mjs scripts/workspace-pack-identity.test.mjs scripts/workspace-c01-refinements.test.mjs scripts/workspace-activity-context.test.mjs scripts/workspace-broader-activation.test.mjs scripts/workspace-activation.test.mjs scripts/workspace-adaptive-corrections.test.mjs scripts/workspace-adaptive.test.mjs scripts/onboarding-questions.test.mjs scripts/onboarding-interview.test.mjs scripts/onboarding-proposal.test.mjs scripts/localization.test.mjs scripts/localization-live.test.mjs qa/programme/prg05a-independent.test.mjs qa/programme/prg05a-reacceptance-independent.test.mjs qa/programme/prg05b-independent.test.mjs qa/programme/prg05b-broader-independent.test.mjs qa/programme/prg05c-c01-independent.test.mjs qa/programme/prg05c-c01-corrections-independent.test.mjs qa/programme/prg05c-c01-pack-identity-independent.test.mjs"
for g in restore aivideo adaptive; do F=$O/$MODE-$T-$L-$g.tap
  { echo "# mode=$MODE df /tmp: $(df -k /tmp | tail -1)"; echo "# TMPDIR=$TMPDIR"; } > $F
  case $g in restore) FILES="scripts/restore-drill.test.mjs qa/programme/combined-backend-restore.test.mjs qa/programme/combined-acceptance-independent.test.mjs"; P='';;
    aivideo) FILES="scripts/ai-video-projects.test.mjs"; P='';; adaptive) FILES=$AD; P='--test-name-pattern=^(?!O1:)';; esac
  ( PATH=$N:/usr/local/bin:/usr/bin:/bin node --test --test-concurrency=1 --test-reporter=tap $P $FILES; echo exit=$? ) >> $F 2>&1
  echo "$MODE $T $L $g $(grep -E '^exit=' $F) $(grep -E '^# (pass|fail) ' $F | tr '\n' ' ') sp-restore-in-tmp=$(ls -d /tmp/sp-* 2>/dev/null | wc -l) in-TMPDIR=$(ls -d $SCR/sp-* 2>/dev/null | wc -l)" >> /home/claude/evidence/c80/tmpfull.log
  git checkout -q -- qa/reports 2>/dev/null
done
