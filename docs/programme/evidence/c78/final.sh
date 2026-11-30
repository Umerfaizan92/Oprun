#!/bin/bash
# final.sh: counted verification for Checkpoint 078, strictly sequential.
# Tested executable: /home/claude/cand42f (42f2a75). Review tree: /home/claude/c78 (from 8fa22fc; runtime identical).
# Pins: /home/claude/c75 (CP075 0901169), /home/claude/cande52 (accepted C02 e525cb8).
E=/home/claude/evidence/c78; O=$E/final; mkdir -p $O; LOG=$E/final.log
. $E/env.sh
N22=/home/claude/node2222/node_modules/.bin; N35=/opt/node22/bin
C=/home/claude/cand42f; R=/home/claude/c78; P75=/home/claude/c75
sum(){ echo "$1 $(grep -E '^exit=' $2) $(grep -hE '^# (tests|pass|fail) |PASSED|checks passed|modules checked|vulnerabilities|FAIL' $2 | tail -4 | tr '\n' ' ' | cut -c1-220)" >> $LOG; }
one(){ L=$1; N=$2; T=$3; name=$4; shift 4; cd $T; ( time PATH=$N:/usr/local/bin:/usr/bin:/bin "$@"; echo exit=$? ) > $O/$L-$name.txt 2>&1; sum "$L $name" $O/$L-$name.txt; git -C $T checkout -q -- qa/reports 2>/dev/null; }
tap(){ L=$1; N=$2; T=$3; name=$4; shift 4; cd $T; ( PATH=$N:/usr/local/bin:/usr/bin:/bin node --test --test-concurrency=1 --test-reporter=tap "$@"; echo exit=$? ) > $O/$L-$name.tap 2>&1; sum "$L $name" $O/$L-$name.tap; git -C $T checkout -q -- qa/reports 2>/dev/null; }
for L in n2222 n2235; do N=$([ $L = n2222 ] && echo $N22 || echo $N35)
  # CP077 counted matrix, exact command selection, on the exact tested executable.
  tap $L $N $C adaptive '--test-name-pattern=^(?!O1:)' qa/programme/c02-cp068-operational.test.mjs qa/programme/c02-v6-migration-v7-successor.test.mjs qa/programme/c02-v4-acceptance-v7-successor.test.mjs qa/programme/c02-operational-invoice-v7-successor.test.mjs scripts/c02-foundation.test.mjs qa/programme/c02-durability-acceptance.test.mjs scripts/workspace-pack-identity.test.mjs scripts/workspace-c01-refinements.test.mjs scripts/workspace-activity-context.test.mjs scripts/workspace-broader-activation.test.mjs scripts/workspace-activation.test.mjs scripts/workspace-adaptive-corrections.test.mjs scripts/workspace-adaptive.test.mjs scripts/onboarding-questions.test.mjs scripts/onboarding-interview.test.mjs scripts/onboarding-proposal.test.mjs scripts/localization.test.mjs scripts/localization-live.test.mjs qa/programme/prg05a-independent.test.mjs qa/programme/prg05a-reacceptance-independent.test.mjs qa/programme/prg05b-independent.test.mjs qa/programme/prg05b-broader-independent.test.mjs qa/programme/prg05c-c01-independent.test.mjs qa/programme/prg05c-c01-corrections-independent.test.mjs qa/programme/prg05c-c01-pack-identity-independent.test.mjs
  tap $L $N $C backend scripts/tenant-isolation.test.mjs scripts/integration-tenant.test.mjs scripts/release-security.test.mjs scripts/db-schema.test.mjs scripts/country-rules.test.mjs scripts/module-rules.test.mjs scripts/onboarding-interview.test.mjs scripts/onboarding-proposal.test.mjs
  tap $L $N $C finance qa/programme/prg03-final-acceptance-independent.test.mjs qa/programme/prg03-closure-acceptance.test.mjs qa/programme/prg03-closure-independent.test.mjs scripts/finance.test.mjs scripts/programme-payment-currency.test.mjs
  tap $L $N $C foundation qa/programme/prg04-final-acceptance-independent.test.mjs scripts/workspace-configuration.test.mjs scripts/workspace-configuration-operability.test.mjs
  tap $L $N $C queue qa/programme/queue-independent-review.test.mjs scripts/programme-queue-isolation.test.mjs
  tap $L $N $C restore scripts/restore-drill.test.mjs qa/programme/combined-backend-restore.test.mjs qa/programme/combined-acceptance-independent.test.mjs
  # Scoped O1 exclusion by explicit skip pattern (selection, not acceptance).
  tap $L $N $C o1-skip-scoped '--test-skip-pattern=^O1:' qa/programme/prg05c-c01-pack-identity-independent.test.mjs
  # Codex focus on the exact executable.
  tap $L $N $C focus qa/programme/c03-slice-a.test.mjs qa/programme/c02-cp074.test.mjs scripts/workspace-activity-context.test.mjs
  tap $L $N $C c02-focus qa/programme/c02-cp068-operational.test.mjs scripts/c02-foundation.test.mjs qa/programme/c02-durability-acceptance.test.mjs
  # Historical C02 exact-route check on the current tree (expected: fails only on the two C03 routes; F6).
  tap $L $N $C hist-route-on-current qa/programme/c02-route-preservation.test.mjs
  # Historical checks on their pins.
  tap $L $N $P75 hist-route-cp075 qa/programme/c02-route-preservation.test.mjs
  tap $L $N $P75 hist-o1-cp075 '--test-name-pattern=^O1:' qa/programme/prg05c-c01-pack-identity-independent.test.mjs
  tap $L $N $C hist-o1-current '--test-name-pattern=^O1:' qa/programme/prg05c-c01-pack-identity-independent.test.mjs
  # Claude independent CP078 tests (review tree; runtime identical to the executable).
  tap $L $N $R claude-c03-independent qa/programme/c03-slice-a-independent.test.mjs
  tap $L $N $R claude-f6-successor qa/programme/c03-route-f6-successor.test.mjs
  tap $L $N $R claude-slice-b-design qa/programme/c03-slice-b-grant-design-review.test.mjs
  tap $L $N $R claude-v7-preserved qa/programme/c02-v7-independent.test.mjs qa/programme/c02-v6-migration-v7-successor.test.mjs qa/programme/c02-v4-acceptance-v7-successor.test.mjs qa/programme/c02-operational-invoice-v7-successor.test.mjs
  one $L $N $C n5-browser node qa/programme/prg05c-c01-browser-n5.mjs
  one $L $N $C o1-browser node qa/programme/prg05c-c01-pack-identity-browser.mjs
done
cd $C; mkdir -p /tmp/oprun-c78-home; CLEAN="env -i PATH=$N22:/usr/local/bin:/usr/bin:/bin HOME=/tmp/oprun-c78-home SUPERPRO_SKIP_DOTENV=1 LITESTREAM_BIN=$LITESTREAM_BIN"
$CLEAN sh -c 'node --version; npm --version; env | grep -E "^(NODE_ENV|OPRUN)" || echo "NODE_ENV/OPRUN unset"' > $O/env.txt 2>&1
( time $CLEAN npm test; echo exit=$? ) > $O/npm-plain.txt 2>&1; sum build-plain $O/npm-plain.txt; git checkout -q -- qa/reports
( time $CLEAN npm test -- --manifest; echo exit=$? ) > $O/npm-manifest.txt 2>&1; sum build-manifest $O/npm-manifest.txt; git checkout -q -- qa/reports
for s in verify:modules check:site smoke:test verify:manifest security:secrets memory:validate test:ui test:finance-ui test:onboarding-ui; do one n2222 $N22 $C ${s//:/-} npm run -s $s; done
for s in test:ui test:onboarding-ui; do one n2235 $N35 $C ${s//:/-} npm run -s $s; done
one n2222 $N22 $C preservation node scripts/release-audit.mjs --base 234f56d9818da0590d5dabf1a4fa7b7a8139a7dd --json $O/preservation.json
one n2222 $N22 $C tenant-sweep node --test scripts/tenant-sweep.test.mjs
one n2222 $N22 $C design-check node scripts/build-design-catalogue.mjs --check
one n2222 $N22 $C npm-audit npm audit --omit=dev
for f in prg05a-browser-independent prg05a-reacceptance-browser prg05b-browser-independent prg05b-broader-browser; do one n2222 $N22 $C $f node qa/programme/$f.mjs; done
echo done > $E/final-done
