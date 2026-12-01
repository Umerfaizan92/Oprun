# CP091A execution receipt

Working directory is this evidence folder. Input database files are created by the probes beneath the specified scratch root and removed after use. The explicit binaries were `/tmp/oprun-node22220/node_modules/node/bin/node` (label 22220) and `/tmp/oprun-node22/node_modules/node/bin/node` (label 22235). Both binaries were run with identical arguments in each launch group apart from label. Launch groups overlapped on the host.

| Group | Invocation for each binary |
| --- | --- |
| Main | `bash run-load.sh NODE /dev/shm nLABEL 200:10:NORMAL 200:0:NORMAL 200:50:NORMAL 200:0:FULL 1000:0:NORMAL 10000:0:NORMAL` |
| Slow normal | `bash run-load.sh NODE /dev/shm slow-LABEL 200:1:NORMAL` |
| Additional | `bash run-load.sh NODE /dev/shm extra-LABEL 200:10:FULL 200:50:FULL 1000:0:FULL 1000:10:NORMAL 1000:10:FULL 1000:50:NORMAL 1000:50:FULL 10000:0:FULL 10000:10:NORMAL 10000:10:FULL 10000:50:NORMAL 10000:50:FULL` |
| Additional slow | `bash run-load.sh NODE /dev/shm slow-LABEL-SIZE-1-SYNC SIZE:1:SYNC`, parallel across `200:1:FULL 1000:1:NORMAL 1000:1:FULL 10000:1:NORMAL 10000:1:FULL` |
| Storage | `NODE --disable-warning=ExperimentalWarning storage.mjs /dev/shm` |
| Authority initial | `NODE --disable-warning=ExperimentalWarning --test authority.test.mjs`, original pinned as `authority-initial.test.mjs` |
| Race initial and first correction | `NODE --disable-warning=ExperimentalWarning races.mjs /dev/shm`, first version pinned as `races-initial.mjs` |
| Functional | `bash run-functional.sh NODE /dev/shm LABEL`, then `r2-LABEL` and `r3-LABEL`. Initial authority and mutation files preserve the first versions; r2 expanded authority and r3 added C-5 mutation cases. |
| Explicit checkpoint control | `NODE --disable-warning=ExperimentalWarning checkpoint.mjs /dev/shm` |
| Aggregation | `python3 summarize.py > matrix.json` |

Each test or probe has its own exit receipt and an isolated output destination. A nonzero exit on the historical race launcher is retained. The summary accepts measured cells only after an exit receipt, verifies minimum sample size and rejects duplicate cell identities. The preflight records the environmental failure preceding the probes.
