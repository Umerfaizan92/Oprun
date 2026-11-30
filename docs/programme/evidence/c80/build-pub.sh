#!/bin/bash
# build-pub.sh: the full manifest build on the CP079 publication commit eb64189 (runtime identical to 526df6f, manifest
# regenerated), both runtimes, npm 11.19.1, clean environment, real /tmp. Run after diagnostics.
E=/home/claude/evidence/c80; O=$E/final; . $E/env.sh; unset TMPDIR
N22=/home/claude/node2222/node_modules/.bin; N35=/opt/node22/bin; NPM11=/home/claude/npm11/node_modules/.bin
cd /home/claude/pub80
for L in n2222 n2235; do N=$([ $L = n2222 ] && echo $N22 || echo $N35)
  mkdir -p /tmp/oprun-c80-pub-$L; CLEAN="env -i PATH=$NPM11:$N:/usr/local/bin:/usr/bin:/bin HOME=/tmp/oprun-c80-pub-$L SUPERPRO_SKIP_DOTENV=1 LITESTREAM_BIN=$LITESTREAM_BIN PLAYWRIGHT_BROWSERS_PATH=$PLAYWRIGHT_BROWSERS_PATH"
  ( time $CLEAN npm test -- --manifest; echo exit=$? ) > $O/$L-pub-npm-manifest.txt 2>&1
  echo "$L pub-build-manifest $(grep -E '^exit=' $O/$L-pub-npm-manifest.txt) $(grep -hE 'checks passed|FAIL' $O/$L-pub-npm-manifest.txt | tail -3 | tr '\n' ' ')" >> $E/final.log
  git checkout -q -- qa/reports
done
( PATH=$N22:/usr/local/bin:/usr/bin:/bin npm run -s verify:manifest; echo exit=$? ) > $O/pub-verify-manifest.txt 2>&1; echo "pub verify-manifest $(tail -2 $O/pub-verify-manifest.txt | tr '\n' ' ')" >> $E/final.log
echo done > $E/build-pub-done
