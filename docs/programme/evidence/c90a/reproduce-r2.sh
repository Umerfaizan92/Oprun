#!/bin/bash
# reproduce-r2.sh: CP090A (second attempt; attempt 1 stopped because /usr/bin/time is not installed, see reproduce-attempt1.log) independent reproduction of the unchanged CP089A probes (docs/programme/evidence/c89a/), sequential.
# Each runtime runs on tmpfs (/dev/shm, matching CP089A) and on the ext4 root filesystem (/tmp). Probes are executed
# read-only from the CP089A directory; every temporary database lives in a fresh TMPDIR that is removed afterwards.
R=/home/claude/c90; E=$R/docs/programme/evidence/c90a; O=$E/repro; P=docs/programme/evidence/c89a; LOG=$E/reproduce.log
cd $R
{ echo "# $(date -u +%FT%TZ) host: $(nproc) logical CPUs, $(grep -m1 'model name' /proc/cpuinfo | cut -d: -f2-), kernel $(uname -r)"
  echo "# memory: $(free -b | awk '/Mem:/{print $2" bytes total, "$7" available"}')"
  echo "# /tmp: $(findmnt -no SOURCE,FSTYPE -T /tmp) $(df -k /tmp | tail -1 | awk '{print $4"k free"}'); /dev/shm: $(findmnt -no FSTYPE -T /dev/shm) $(df -k /dev/shm | tail -1 | awk '{print $4"k free"}')"
  echo "# probe sha256: $(sha256sum $P/*.mjs $P/integrity.sql | sha256sum | cut -c1-16) (see probes.sha256)"; } > $LOG
sha256sum $P/*.mjs $P/integrity.sql > $E/probes.sha256
for N in /home/claude/node2222/node_modules/.bin/node /opt/node22/bin/node; do
  V=$($N -p process.versions.node); S=$($N -e "const{DatabaseSync}=require('node:sqlite');process.stdout.write(new DatabaseSync(':memory:').prepare('select sqlite_version() v').get().v)" 2>/dev/null)
  for FS in shm ext4; do BASE=$([ $FS = shm ] && echo /dev/shm || echo /tmp); T=$(mktemp -d $BASE/c90a-$V-XXXX); export TMPDIR=$T
    echo "# node $V sqlite $S fs $FS TMPDIR=$T free=$(df -k $BASE | tail -1 | awk '{print $4"k"}')" >> $LOG
    for t in integrity policy transitions; do F=$O/$t-$V-$FS.tap
      ( $N --disable-warning=ExperimentalWarning --test --test-reporter=tap $P/$t.test.mjs; echo exit=$? ) > $F 2>&1
      echo "$V $FS $t $(grep -E '^exit=' $F) $(grep -E '^# (pass|fail) ' $F | tr '\n' ' ')" >> $LOG; done
    ( $N $P/storage.mjs > $O/storage-$V-$FS.jsonl 2> $O/storage-$V-$FS.stderr; echo exit=$? ) > $O/storage-$V-$FS.exit 2>&1
    echo "$V $FS storage $(cat $O/storage-$V-$FS.exit) lines=$(wc -l < $O/storage-$V-$FS.jsonl)" >> $LOG
    ( $N --disable-warning=ExperimentalWarning $P/load.mjs > $O/load-$V-$FS.jsonl 2> $O/load-$V-$FS.stderr; echo exit=$? ) > $O/load-$V-$FS.exit 2>&1
    echo "$V $FS load $(cat $O/load-$V-$FS.exit) lines=$(wc -l < $O/load-$V-$FS.jsonl)" >> $LOG
    rm -rf $T; done
done
echo done > $E/reproduce-done
