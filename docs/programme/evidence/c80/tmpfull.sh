#!/bin/bash
# tmpfull.sh: controlled reproduction of the CP079 environment (full /tmp, TMPDIR elsewhere) versus a control, on the
# CP079 executable, Node 22.22.0 then 22.23.5. Sequential.
E=/home/claude/evidence/c80; O=$E/tmpfull
for L in n2222 n2235; do N=$([ $L = n2222 ] && echo /home/claude/node2222/node_modules/.bin || echo /opt/node22/bin)
  for MODE in full control; do unshare -rm bash $E/tmpfull-inner.sh $MODE $L $N cand526 $O; done
done
echo done > $E/tmpfull-done
