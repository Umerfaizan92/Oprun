"""Independent recomputation of the CP091A load matrix from raw JSONL (read-only)."""
import json, sys, collections
from pathlib import Path
SRC = Path(__file__).resolve().parent.parent / "c91a"
cells = []
for p in sorted(SRC.glob("*/*-*-*.jsonl")):
    if not p.name[0].isdigit(): continue
    ex = p.with_suffix(".exit").read_text().strip()
    r = json.loads(p.read_text())
    w = r.get("writes")
    caps = r["captures"]
    fails = w["failures"] if w else {"baseline": [], "capture": []}
    cells.append(dict(
        file=str(p.relative_to(SRC)), exit=ex, node=r["node"], size=r["size"], rate=r["rate"], sync=r["sync"],
        sched=len(caps), ok=sum(c["success"] for c in caps), unresolved=sum(not c["success"] for c in caps),
        retries=sum(c["attempts"] - 1 for c in caps), busy=len(r["errors"]),
        busyMsgs=dict(collections.Counter(e["message"] for e in r["errors"])),
        nb=w["baseline"]["n"] if w else 0, nc=w["capture"]["n"] if w else 0,
        bp95=w["baseline"]["0.95"] if w else None, cp95=w["capture"]["0.95"] if w else None,
        bmax=w["baseline"]["1"] if w else None, cmax=w["capture"]["1"] if w else None,
        fb=len(fails["baseline"]), fc=len(fails["capture"]),
        failCodes=dict(collections.Counter(str((f.get("code"), f["message"])) for ph in fails.values() for f in ph)),
        failElapsed=sorted(round(f["elapsed"], 1) for ph in fails.values() for f in ph),
        hold=r["hold"], wait=r["wait"], prep=r["preparation"], persist=r["persistence"], commit=r["commitProxy"],
        checkpoint=r["metadata"]["checkpoint"], journal=r["metadata"]["journal"], synchronous=r["metadata"]["synchronous"],
        sqlite=r["metadata"]["sqlite"]))
keys = collections.Counter((c["node"], c["size"], c["rate"], c["sync"]) for c in cells)
tot = lambda k: sum(c[k] for c in cells)
nz = [c for c in cells if c["rate"]]
out = dict(cells=len(cells), duplicates=[k for k, v in keys.items() if v > 1], nonzeroExit=[c["file"] for c in cells if c["exit"] != "0"],
           scheduled=tot("sched"), persisted=tot("ok"), unresolved=tot("unresolved"), retries=tot("retries"), captureBusy=tot("busy"),
           baselineWrites=sum(c["nb"] for c in nz), captureWrites=sum(c["nc"] for c in nz),
           failedWrites=sum(c["fb"] + c["fc"] for c in nz), failedBaseline=sum(c["fb"] for c in nz),
           phasesBelow200=[c["file"] for c in nz if c["nb"] < 200 or c["nc"] < 200],
           failCells={c["file"]: dict(fc=c["fc"], fb=c["fb"], unresolved=c["unresolved"], codes=c["failCodes"], elapsed=c["failElapsed"]) for c in cells if c["fb"] + c["fc"]},
           unresolvedCells={c["file"]: c["unresolved"] for c in cells if c["unresolved"]})
json.dump(dict(summary=out, cells=cells), open(sys.argv[1], "w"), indent=1)
print(json.dumps(out, indent=1))
