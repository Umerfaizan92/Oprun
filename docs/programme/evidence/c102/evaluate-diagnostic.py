"""CP102 diagnostic evaluation per gate-plan-addendum.md (read-only). Applies the CP098 race criteria to each
diagnostic run, separating --trace-gc lines from the JSON result line."""
import json, glob, re, collections
rows = []
for p in sorted(glob.glob('gate/diagnostic/*/*.out')):
    key = p[:-4]; ex = open(key + '.exit').read().strip()
    lines = open(p).read().splitlines()
    js = [l for l in lines if l.startswith('{')]
    gc = [l for l in lines if l.startswith('[') and ' ms: ' in l]
    pauses = []
    for l in gc:
        m = re.match(r'\[(\d+):[^\]]*\]\s+(\d+) ms: (\S+).*?MB, ([\d.]+) / ([\d.]+) ms', l)
        if m: pauses.append((int(m.group(1)), int(m.group(2)), m.group(3), float(m.group(4))))
    if ex != '0' or not js: rows.append(dict(run=key, exit=ex, json=len(js))); continue
    r = json.loads(js[-1]); locks = r['instrumentation']['trace']['locks']; w = r['writes']
    racer = r['racer'] or {}
    att = sum(1 for f in racer.get('failures', []) if any(l['at'] < f['at'] + 60 and l['at'] + l['hold'] > f['at'] for l in locks))
    fails = [f for k in ('baseline', 'capture') for f in w['failures'][k]]
    inv = collections.Counter(i['reason'] for i in r['invalidations'])
    big = sorted([round(l['hold'], 1) for l in locks if l['hold'] > 50], reverse=True)
    rows.append(dict(run=key, node=r['node'], published=r['published'], holdP95=round(r['hold']['0.95'], 2), holdMax=round(r['hold']['1'], 2),
        callsOver50ms=big, addedP95=round(w['capture']['0.95'] - w['baseline']['0.95'], 2), unrelatedWriterFailures=len(fails),
        racerUpdates=racer.get('updates'), racerFailures=racer.get('failed'), racerFailuresAttributable=att, invalidations=dict(inv),
        gcPausesOver40ms=[(pid, t, kind, ms) for pid, t, kind, ms in pauses if ms >= 40], maxGcPauseMs=max([x[3] for x in pauses], default=None)))
json.dump(rows, open('gate-diagnostic.json', 'w'), indent=1)
for x in rows: print(x)
agg = collections.defaultdict(lambda: dict(runs=0, over50=0, racerAttributable=0))
for x in rows:
    if 'node' not in x: continue
    k = x['run'].split('/')[2] + ' ' + x['node']; a = agg[k]; a['runs'] += 1; a['over50'] += len(x['callsOver50ms']); a['racerAttributable'] += x['racerFailuresAttributable']
print(dict(agg))
