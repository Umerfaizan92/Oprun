# CP093A reproduction receipt

Every file was created in this evidence directory. Scratch databases were created and removed by each probe below the supplied tmpfs root. Shell launchers retain per-run exit receipts. The explicit Node binaries were `/tmp/oprun-node22220/node_modules/node/bin/node` (22220) and `/tmp/oprun-node22/node_modules/node/bin/node` (22235).

| Experiment | Command as executed |
| --- | --- |
| Contention | `bash run.sh /dev/shm`. The launcher's order file records all cells, which run sequentially. |
| Authority | `bash functional.sh authority authority.test.mjs` with original archived as `authority-initial.test.mjs`, followed by `bash functional.sh authority-r2 authority.test.mjs`. |
| Anchored lifecycle | `bash functional.sh lifecycle lifecycle.test.mjs` and `bash functional.sh lifecycle-r2 lifecycle.test.mjs` after adding the closed-case check. The first source is archived as `lifecycle-initial.test.mjs`. |
| Dispositions and B2 | `bash functional.sh candidates candidates.test.mjs` and `bash functional.sh candidates-r2 candidates.test.mjs` with explicit gap refusal. The first source is archived as `candidates-initial.test.mjs`. |
| Scoped revision and mutation materiality | `bash functional.sh fence fence.test.mjs` |
| Overlapping processes | Both explicit binaries ran `NODE --disable-warning=ExperimentalWarning overlap.mjs /dev/shm`. |
| Privacy and interruption | Both explicit binaries ran `NODE --disable-warning=ExperimentalWarning recovery.mjs /dev/shm`. |
| Equivalent retention | Both explicit binaries ran `NODE --disable-warning=ExperimentalWarning retention.mjs /dev/shm`. |
| Aggregation | `python3 summarize.py > matrix.json` after the exit receipts were available. |

The first authority run exited 1 on both versions. The corrected run exited 0 on both. A refusal assertion is counted as a pass only when the specified invalid operation failed. Contention processes may exit 0 with threshold failures because the probes preserve observations; the matrix evaluates each threshold separately.
