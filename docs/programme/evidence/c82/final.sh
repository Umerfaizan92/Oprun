#!/bin/bash
# final.sh: counted verification for Checkpoint 082, strictly sequential, after builds.sh, real /tmp (TMPDIR unset).
# Exact executable: /home/claude/cande17 (e170d39). Review tree: /home/claude/c82 (from bf41793; runtime identical).
# Pins: /home/claude/c80 (CP080 5478d38), /home/claude/c78 (CP078 08eff83), /home/claude/c75 (CP075 0901169).
E=/home/claude/evidence/c82; O=$E/final; mkdir -p $O; LOG=$E/final.log
. $E/env.sh; unset TMPDIR
N22=/home/claude/node2222/node_modules/.bin; N35=/opt/node22/bin
C=/home/claude/cande17; R=/home/claude/c82; P80=/home/claude/c80; P78=/home/claude/c78; P75=/home/claude/c75
sum(){ echo "$1 $(grep -E '^exit=' $2) $(grep -hE '^# (pass|fail) |PASSED|checks passed|modules checked|vulnerabilities|FAIL' $2 | tail -3 | tr '\n' ' ' | cut -c1-200) [$(df -k /tmp | tail -1 | awk '{print $4"k free"}')]" >> $LOG; }
one(){ L=$1; N=$2; T=$3; name=$4; shift 4; cd $T; ( time PATH=$N:/usr/local/bin:/usr/bin:/bin "$@"; echo exit=$? ) > $O/$L-$name.txt 2>&1; sum "$L $name" $O/$L-$name.txt; git -C $T checkout -q -- qa/reports 2>/dev/null; }
tap(){ L=$1; N=$2; T=$3; name=$4; shift 4; cd $T; ( PATH=$N:/usr/local/bin:/usr/bin:/bin node --test --test-concurrency=1 --test-reporter=tap "$@"; echo exit=$? ) > $O/$L-$name.tap 2>&1; sum "$L $name" $O/$L-$name.tap; git -C $T checkout -q -- qa/reports 2>/dev/null; }
for L in n2222 n2235; do N=$([ $L = n2222 ] && echo $N22 || echo $N35)
  tap $L $N $C adaptive '--test-name-pattern=^(?!O1:)' qa/programme/c02-cp068-operational.test.mjs qa/programme/c02-v6-migration-v7-successor.test.mjs qa/programme/c02-v4-acceptance-v7-successor.test.mjs qa/programme/c02-operational-invoice-v7-successor.test.mjs scripts/c02-foundation.test.mjs qa/programme/c02-durability-acceptance.test.mjs scripts/workspace-pack-identity.test.mjs scripts/workspace-c01-refinements.test.mjs scripts/workspace-activity-context.test.mjs scripts/workspace-broader-activation.test.mjs scripts/workspace-activation.test.mjs scripts/workspace-adaptive-corrections.test.mjs scripts/workspace-adaptive.test.mjs scripts/onboarding-questions.test.mjs scripts/onboarding-interview.test.mjs scripts/onboarding-proposal.test.mjs scripts/localization.test.mjs scripts/localization-live.test.mjs qa/programme/prg05a-independent.test.mjs qa/programme/prg05a-reacceptance-independent.test.mjs qa/programme/prg05b-independent.test.mjs qa/programme/prg05b-broader-independent.test.mjs qa/programme/prg05c-c01-independent.test.mjs qa/programme/prg05c-c01-corrections-independent.test.mjs qa/programme/prg05c-c01-pack-identity-independent.test.mjs
  tap $L $N $C backend scripts/tenant-isolation.test.mjs scripts/integration-tenant.test.mjs scripts/release-security.test.mjs scripts/db-schema.test.mjs scripts/country-rules.test.mjs scripts/module-rules.test.mjs scripts/onboarding-interview.test.mjs scripts/onboarding-proposal.test.mjs
  tap $L $N $C finance qa/programme/prg03-final-acceptance-independent.test.mjs qa/programme/prg03-closure-acceptance.test.mjs qa/programme/prg03-closure-independent.test.mjs scripts/finance.test.mjs scripts/programme-payment-currency.test.mjs
  tap $L $N $C foundation qa/programme/prg04-final-acceptance-independent.test.mjs scripts/workspace-configuration.test.mjs scripts/workspace-configuration-operability.test.mjs
  tap $L $N $C queue qa/programme/queue-independent-review.test.mjs scripts/programme-queue-isolation.test.mjs
  tap $L $N $C restore scripts/restore-drill.test.mjs qa/programme/combined-backend-restore.test.mjs qa/programme/combined-acceptance-independent.test.mjs
  tap $L $N $C o1-skip-scoped '--test-skip-pattern=^O1:' qa/programme/prg05c-c01-pack-identity-independent.test.mjs
  tap $L $N $C cp081-suite qa/programme/c03-slice-b-hardening.test.mjs
  tap $L $N $P80 cp079-v2-on-cp080-pin qa/programme/c03-slice-b-foundation.test.mjs
  tap $L $N $P80 cp080-v2-on-cp080-pin qa/programme/c03-slice-b-independent.test.mjs
  tap $L $N $C cp079-v2-on-current qa/programme/c03-slice-b-foundation.test.mjs
  tap $L $N $C cp080-v2-on-current qa/programme/c03-slice-b-independent.test.mjs
  tap $L $N $C cp079-focus qa/programme/c03-slice-a.test.mjs qa/programme/c02-v7-independent.test.mjs qa/programme/c02-v6-migration-v7-successor.test.mjs qa/programme/c02-v4-acceptance-v7-successor.test.mjs qa/programme/c02-operational-invoice-v7-successor.test.mjs
  tap $L $N $C c02-regression qa/programme/c02-cp074.test.mjs scripts/workspace-activity-context.test.mjs qa/programme/c02-cp068-operational.test.mjs scripts/c02-foundation.test.mjs qa/programme/c02-durability-acceptance.test.mjs
  tap $L $N $C slice-a-current qa/programme/c03-slice-a.test.mjs qa/programme/c03-slice-a-independent.test.mjs
  tap $L $N $C cp078-design-on-current qa/programme/c03-slice-b-grant-design-review.test.mjs
  tap $L $N $P78 f6-cp078-pin qa/programme/c03-route-f6-successor.test.mjs
  tap $L $N $C f6-on-current qa/programme/c03-route-f6-successor.test.mjs
  tap $L $N $P75 hist-route-cp075 qa/programme/c02-route-preservation.test.mjs
  tap $L $N $P75 hist-o1-cp075 '--test-name-pattern=^O1:' qa/programme/prg05c-c01-pack-identity-independent.test.mjs
  tap $L $N $C hist-route-on-current qa/programme/c02-route-preservation.test.mjs
  tap $L $N $C hist-o1-on-current '--test-name-pattern=^O1:' qa/programme/prg05c-c01-pack-identity-independent.test.mjs
  tap $L $N $R claude-v3-independent qa/programme/c03-v3-hardening-independent.test.mjs
  tap $L $N $C ai-video scripts/ai-video-projects.test.mjs
  one $L $N $C n5-browser node qa/programme/prg05c-c01-browser-n5.mjs
  one $L $N $C o1-browser node qa/programme/prg05c-c01-pack-identity-browser.mjs
  one $L $N $C onboarding-ui npm run -s test:onboarding-ui
  one $L $N $C test-ui npm run -s test:ui
  one $L $N $C harness-diag node $E/diag/harness.mjs
done
for s in verify:modules check:site smoke:test verify:manifest security:secrets memory:validate test:finance-ui; do one n2222 $N22 $C ${s//:/-} npm run -s $s; done
one n2222 $N22 $C preservation node scripts/release-audit.mjs --base 234f56d9818da0590d5dabf1a4fa7b7a8139a7dd --json $O/preservation.json
one n2222 $N22 $C tenant-sweep node --test scripts/tenant-sweep.test.mjs
one n2222 $N22 $C design-check node scripts/build-design-catalogue.mjs --check
one n2222 $N22 $C npm-audit npm audit --omit=dev
for f in prg05a-browser-independent prg05a-reacceptance-browser prg05b-browser-independent prg05b-broader-browser; do one n2222 $N22 $C $f node qa/programme/$f.mjs; done
echo done > $E/final-done
