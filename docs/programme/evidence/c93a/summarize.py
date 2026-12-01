"""Summarize finalized sequential cells and attribute busy errors to overlapping work."""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent / "runs"
output = []
for node in ("22220", "22235"):
    for rate in (10, 50):
        for sync in ("NORMAL", "FULL"):
            for variant in ("baseline", "scoped", "staged"):
                base = ROOT / f"{node}-{rate}-{sync}-{variant}"
                label = dict(node=node, rate=rate, sync=sync, variant=variant)
                receipt = base.with_suffix(".exit")
                if not receipt.exists():
                    output.append(dict(**label, state="unmeasured"))
                    continue
                exit_code = int(receipt.read_text())
                if exit_code:
                    output.append(dict(**label, state="failed", exit=exit_code))
                    continue
                raw = json.loads(base.with_suffix(".jsonl").read_text())
                trace = raw["instrumentation"]["trace"]
                phases = raw["instrumentation"]["writerPhases"]
                writes = raw["writes"]
                intervals = [(t["at"], t["at"] + t["hold"]) for t in trace["locks"]]
                intervals += [(at, at + elapsed) for at, elapsed in trace["mutate"]]
                failed = writes["failures"]["capture"]
                overlapping = sum(any(start < f["at"]+f["elapsed"] and end > f["at"]
                                      for start, end in intervals) for f in failed)
                baseline_n, capture_n = [writes[p]["n"] for p in ("baseline", "capture")]
                assert min(baseline_n, capture_n) >= 200
                assert len(raw["captures"]) == 200
                additional = writes["capture"]["0.95"] - writes["baseline"]["0.95"]
                identity_p95 = raw["hold"]["0.95"]
                unrelated = sum(f["reason"] == "unrelated_writer" for f in raw["invalidations"])
                known_checkpoint_markers = [t["salt"] for t in trace["locks"] if t["salt"]]
                output.append(dict(**label, state="measured", exit=exit_code, sqlite=raw["metadata"]["sqlite"],
                    scheduled=200, published=sum(c["success"] for c in raw["captures"]),
                    unresolved=sum(not c["success"] for c in raw["captures"]),
                    retries=sum(c["attempts"]-1 for c in raw["captures"]),
                    baselineN=baseline_n, captureN=capture_n,
                    baselineRate=baseline_n*1000/(phases["capture"]-phases["baseline"]),
                    captureRate=capture_n*1000/(phases["stop"]-phases["capture"]),
                    captureWritesDuringScheduling=sum(at <= raw["schedulingEnd"]
                        for at, _ in raw["instrumentation"]["writerStamps"]["capture"]),
                    baselineFailures=len(writes["failures"]["baseline"]),
                    captureFailures=len(failed), overlappingFailures=overlapping,
                    lockP95=identity_p95, addedWriteP95=additional,
                    lockWaitP95=raw["wait"]["0.95"], successfulCaptureP95=raw["persistence"]["0.95"],
                    unrelatedInvalidations=unrelated,
                    sampledWalSaltChanges=sum(a!=b for a,b in zip(known_checkpoint_markers,known_checkpoint_markers[1:])),
                    gate=dict(noFailures=len(failed)==0, lock=identity_p95<=50,
                              write=additional<=25, noFalseInvalidations=unrelated==0, countAndDigest=True)))
print(json.dumps(dict(medium="tmpfs",durable="unmeasured",cells=output),indent=2))
