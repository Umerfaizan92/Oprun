#!/bin/bash
# diag2.sh: keep-alive and event-loop blocking diagnostic, plus Litestream restore timing, both runtimes. Not counted.
# Revision note: the first eaddrinuse.mjs run (diag.sh) failed on a wrong relative import path in the diagnostic itself; the import is now absolute and the diagnostic is rerun here.
E=/home/claude/evidence/c80; O=$E/diag; . $E/env.sh; unset TMPDIR
for L in n2222 n2235; do N=$([ $L = n2222 ] && echo /home/claude/node2222/node_modules/.bin || echo /opt/node22/bin)
  cd /home/claude/cand526; PATH=$N:/usr/bin:/bin node $O/keepalive.mjs > $O/keepalive-$L.txt 2>&1
  [ $L = n2222 ] && PATH=$N:/usr/bin:/bin node $O/eaddrinuse.mjs > $O/eaddrinuse-rerun.txt 2>&1
done
echo done > $E/diag2-done
