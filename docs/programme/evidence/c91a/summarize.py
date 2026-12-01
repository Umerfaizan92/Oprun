"""Validate expected cell receipts and emit a compact, reproducible matrix."""
from pathlib import Path
import json

ROOT = Path(__file__).resolve().parent
cells = {}
for path in sorted(ROOT.glob("*/*-*-*.jsonl")):
    if not path.name[0].isdigit() or not path.with_suffix(".exit").exists():
        continue
    rc = int(path.with_suffix(".exit").read_text())
    if rc:
        continue
    row = json.loads(path.read_text())
    key = (row["node"], row["size"], row["rate"], row["sync"])
    assert key not in cells
    assert len(row["captures"]) == 200
    success = sum(c["success"] for c in row["captures"])
    writes = row.get("writes")
    if key[2]:
        assert all(writes[p]["n"] >= 200 for p in ("baseline", "capture"))
    cells[key] = {
        "evidence": str(path.relative_to(ROOT)),
        "successful": success,
        "unresolved": 200 - success,
        "retries": sum(c["attempts"] - 1 for c in row["captures"]),
        "captureBusy": len(row["errors"]),
        "lockHoldP95Ms": row["hold"]["0.95"],
        "lockHoldP99Ms": row["hold"]["0.99"],
        "additionalWriteP95Ms": writes["capture"]["0.95"] - writes["baseline"]["0.95"] if writes else None,
        "baselineWrites": writes["baseline"]["n"] if writes else 0,
        "captureWrites": writes["capture"]["n"] if writes else 0,
        "writeFailures": sum(map(len, writes["failures"].values())) if writes else 0,
    }

matrix = []
for runtime in ("v22.22.0", "v22.23.5"):
    for size in (200, 1000, 10000):
        for rate in (0, 1, 10, 50):
            for sync in ("NORMAL", "FULL"):
                key = (runtime, size, rate, sync)
                matrix.append(dict(node=runtime, size=size, offeredRate=rate, synchronous=sync,
                                   tmpfs=cells.get(key), durable=None))
print(json.dumps(matrix, indent=2))
