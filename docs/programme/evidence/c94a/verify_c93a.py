"""CP094A: recompute a CP093A-style cell matrix from raw JSONL, independently of summarize.py.
Usage: python3 -I verify_c93a.py <runs-dir> <out.json> [label]
"""
import json, sys, glob, os, collections, datetime

def q(a, p):
    s = sorted(a)
    if not s: return None
    import math
    return s[max(0, math.ceil(p * len(s)) - 1)]

runs, out_path = sys.argv[1], sys.argv[2]
cells = []
for path in sorted(glob.glob(os.path.join(runs, '*.jsonl'))):
    name = os.path.basename(path)[:-6]
    ex = open(path[:-6] + '.exit').read().strip() if os.path.exists(path[:-6] + '.exit') else None
    if ex != '0':
        cells.append(dict(cell=name, exit=ex)); continue
    r = json.load(open(path))
    ins = r['instrumentation']; tr = ins['trace']; ph = ins['writerPhases']; st = ins['writerStamps']; w = r['writes']
    locks = [(l['at'], l['at'] + l['hold'], l) for l in tr['locks']]
    muts = [(a, a + d) for a, d in tr['mutate']]
    def overlaps(f):
        a, b = f['at'], f['at'] + f['elapsed']
        return any(s < b and e > a for s, e, _ in locks) or any(s < b and e > a for s, e in muts)
    fails = [dict(phase=k, **f) for k in ('baseline', 'capture') for f in w['failures'][k]]
    kinds = collections.defaultdict(list)
    for _, _, l in locks: kinds[l['kind']].append(l['hold'])
    salts = [l['salt'] for _, _, l in locks if l['salt']]
    inv = collections.Counter(i['reason'] for i in r['invalidations'])
    caps = r['captures']
    def rate(phase, t0, t1):
        d = (t1 - t0) / 1000
        return dict(seconds=round(d, 3), successful=len(st[phase]), failed=len(w['failures'][phase]), observedPerSecond=round(len(st[phase]) / d, 3))
    add = w['capture']['0.95'] - w['baseline']['0.95']
    attributable = sum(overlaps(f) for f in fails)
    c = dict(cell=name, exit=ex, node=r['node'], sqlite=r['metadata']['sqlite'], variant=r['variant'], size=r['size'], rate=r['rate'], sync=r['sync'],
             journal=r['metadata']['journal'], synchronousPragma=r['metadata']['synchronous'], root=ins['root'],
             scheduled=len(caps), published=sum(x['success'] for x in caps), unresolved=sum(not x['success'] for x in caps),
             retries=sum(x['attempts'] - 1 for x in caps), captureBusyErrors=len(r['errors']),
             invalidations=dict(inv), unrelatedInvalidations=inv.get('unrelated_writer', 0),
             baselineN=w['baseline']['n'], captureN=w['capture']['n'],
             rates=dict(offered=r['rate'], baseline=rate('baseline', ph['baseline'], ph['capture']), capture=rate('capture', ph['capture'], ph['stop'])),
             captureWritesDuringScheduling=sum(1 for a, _ in st['capture'] if a <= r['schedulingEnd']),
             writeFailures=len(fails), baselineFailures=sum(f['phase'] == 'baseline' for f in fails), attributableFailures=attributable,
             failureCodes=dict(collections.Counter(f"{f.get('errcode')}:{f.get('message')}" for f in fails)),
             hold=r['hold'], holdByKind={k: dict(n=len(v), p95=q(v, .95), max=max(v)) for k, v in kinds.items()},
             wait=r['wait'], commit=r['commitProxy'], persistence=r['persistence'], preparation=r['preparation'],
             baselineWrite=w['baseline'], captureWrite=w['capture'], addedWriteP95=add,
             transactions=len(locks), walSaltChangesSampled=sum(a != b for a, b in zip(salts, salts[1:])),
             checkpointAtEnd=r['metadata']['checkpoint'],
             start=datetime.datetime.fromtimestamp(ph['baseline'] / 1000, datetime.UTC).isoformat(timespec='seconds') if ph else None,
             end=datetime.datetime.fromtimestamp(ins['captureEnd'] / 1000, datetime.UTC).isoformat(timespec='seconds'))
    c['criteria'] = dict(noAttributableFailures=attributable == 0, addedWriteP95=add <= 25, lockP95=r['hold']['0.95'] <= 50,
                         noUnrelatedInvalidations=c['unrelatedInvalidations'] == 0, verifiedExit0=ex == '0',
                         samples=len(caps) >= 200 and c['baselineN'] >= 200 and c['captureN'] >= 200)
    c['pass'] = all(c['criteria'].values())
    cells.append(c)
agg = collections.defaultdict(lambda: collections.Counter())
for c in cells:
    if 'variant' not in c: continue
    a = agg[c['variant']]
    a['cells'] += 1; a['passed'] += c['pass']; a['scheduled'] += c['scheduled']; a['published'] += c['published']
    a['unresolved'] += c['unresolved']; a['retries'] += c['retries']; a['writeFailures'] += c['writeFailures']
    a['attributable'] += c['attributableFailures']; a['unrelatedInvalidations'] += c['unrelatedInvalidations']
    a['baselineWrites'] += c['baselineN']; a['captureWrites'] += c['captureN']
summary = {k: dict(v, maxLockP95=max(c['hold']['0.95'] for c in cells if c.get('variant') == k),
                   maxAddedP95=max(c['addedWriteP95'] for c in cells if c.get('variant') == k),
                   persistenceP95Range=[min(c['persistence']['0.95'] for c in cells if c.get('variant') == k), max(c['persistence']['0.95'] for c in cells if c.get('variant') == k)])
           for k, v in agg.items()}
json.dump(dict(runs=runs, summary=summary, cells=cells), open(out_path, 'w'), indent=1)
print(json.dumps(dict(cells=len(cells), nonzeroExit=[c['cell'] for c in cells if c.get('exit') != '0'], summary=summary), indent=1))
for c in cells:
    if 'variant' not in c: continue
    print(f"{c['cell']:28} pass={c['pass']} pub={c['published']} unres={c['unresolved']} retr={c['retries']} inv={c['invalidations']} "
          f"fail={c['writeFailures']}/{c['attributableFailures']} hold95={c['hold']['0.95']:.2f} holdmax={c['hold']['1']:.2f} add95={c['addedWriteP95']:.2f} "
          f"wait95={c['wait']['0.95']:.3f} persist95={c['persistence']['0.95']:.1f} rate={c['rates']['baseline']['observedPerSecond']}/{c['rates']['capture']['observedPerSecond']} "
          f"nb/nc={c['baselineN']}/{c['captureN']} during={c['captureWritesDuringScheduling']} salt={c['walSaltChangesSampled']} kinds={ {k: round(v['p95'], 2) for k, v in c['holdByKind'].items()} }")
