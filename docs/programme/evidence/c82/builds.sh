#!/bin/bash
# builds.sh: mandatory CP082 full builds on the exact frozen executable e170d39 (/home/claude/cande17), Node 22.22.0 and
# 22.23.5, plain and manifest, npm 11.19.1, env -i, TMPDIR unset so every temporary file is physically under /tmp (ext4
# root filesystem, not tmpfs). Storage and the committed checksum manifest are verified before every build. Sequential.
E=/home/claude/evidence/c82; O=$E/builds; LOG=$E/builds.log; . $E/env.sh; unset TMPDIR
N22=/home/claude/node2222/node_modules/.bin; N35=/opt/node22/bin; NPM11=/home/claude/npm11/node_modules/.bin
C=/home/claude/cande17; cd $C
[ "$(git rev-parse HEAD)" = e170d396cf796ae555bf7880cbf9964f6accb501 ] || { echo "wrong executable" >> $LOG; exit 1; }
for L in n2222 n2235; do N=$([ $L = n2222 ] && echo $N22 || echo $N35)
  mkdir -p /tmp/oprun-c82-home-$L; CLEAN="env -i PATH=$NPM11:$N:/usr/local/bin:/usr/bin:/bin HOME=/tmp/oprun-c82-home-$L SUPERPRO_SKIP_DOTENV=1 LITESTREAM_BIN=$LITESTREAM_BIN PLAYWRIGHT_BROWSERS_PATH=$PLAYWRIGHT_BROWSERS_PATH"
  for kind in plain manifest; do A=$([ $kind = manifest ] && echo "-- --manifest" || echo ""); F=$O/$L-npm-$kind.txt
    { echo "# executable $(git rev-parse HEAD) status-clean=$([ -z "$(git status --porcelain)" ] && echo yes || echo no)"
      echo "# /tmp: $(findmnt -no SOURCE,FSTYPE -T /tmp) $(df -k /tmp | tail -1)"
      $CLEAN sh -c 'echo "# node $(node --version) npm $(npm --version) TMPDIR=${TMPDIR:-unset} NODE_ENV=${NODE_ENV:-unset}"'
      echo "# committed manifest check: $(PATH=$N:/usr/bin:/bin node scripts/verify-manifest.mjs 2>&1 | tail -1)"; } > $F
    ( time $CLEAN npm test $A; echo exit=$? ) >> $F 2>&1
    echo "$L build-$kind $(grep -E '^exit=' $F) $(grep -hE 'checks passed|FAIL' $F | tail -2 | tr '\n' ' ') [$(df -k /tmp | tail -1 | awk '{print $4"k free"}')]" >> $LOG
    git checkout -q -- qa/reports
  done
done
echo done > $E/builds-done
