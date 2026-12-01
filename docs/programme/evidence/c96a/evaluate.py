"""CP096A: evaluate the corrected-mechanism 200-worker durable regression (read-only)."""
import json, sys, glob, os, collections, math
def q(a, p):
    s = sorted(a); return s[max(0, math.ceil(p * len(s)) - 1)] if s else None
out = []
for p in sorted(glob.glob(os.path.join(sys.argv[1], '*.jsonl'))):
    ex = open(p[:-6] + '.exit').read().strip()
    if ex != '0': out.append(dict(run=os.path.basename(p), exit=ex)); continue
    r = json.load(open(p)); ins = r['instrumentation']; tr = ins['trace']; ph = ins['writerPhases']; st = ins['writerStamps']; w = r['writes']
    locks = tr['locks']; muts = tr['mutate']
    fails = [dict(phase=k, **f) for k in ('baseline', 'capture') for f in w['failures'][k]]
    ov = lambda f: any(l['at'] < f['at'] + f['elapsed'] and l['at'] + l['hold'] > f['at'] for l in locks) or any(m[0] < f['at'] + f['elapsed'] and m[0] + m[1] > f['at'] for m in muts)
    attributable = sum(ov(f) for f in fails)
    inv = collections.Counter(i['reason'] for i in r['invalidations'])
    add = w['capture']['0.95'] - w['baseline']['0.95']
    kinds = collections.defaultdict(list)
    for l in locks: kinds[l['kind']].append(l)
    salts = [l['salt'] for l in locks if l['salt']]
    caps = r['captures']
    rate = lambda k, a, b: round(len(st[k]) / ((b - a) / 1000), 3)
    c = dict(run=os.path.basename(p)[:-6], exit=ex, node=r['node'], meta=r['metadata'], published=r['published'], scheduled=len(caps),
             unresolved=sum(not x['success'] for x in caps), retries=sum(x['attempts'] - 1 for x in caps), busyErrors=len(r['errors']),
             invalidations=dict(inv), hold=r['hold'], holdAll=r['holdAll'], wait=r['wait'], commit=r['commit'], persistence=r['persistence'], preparation=r['preparation'],
             byKind={k: dict(n=len(v), p95=q([l['hold'] for l in v], .95), max=max(l['hold'] for l in v), commitMax=max(l['commit'] for l in v), rollbacks=sum(l['outcome'] == 'ROLLBACK' for l in v)) for k, v in kinds.items()},
             baseline=w['baseline'], capture=w['capture'], addedP95=add, failures=len(fails), attributable=attributable,
             rates=dict(offered=r['rate'], baseline=rate('baseline', ph['baseline'], ph['capture']), capture=rate('capture', ph['capture'], ph['stop'])),
             walSaltChanges=sum(a != b for a, b in zip(salts, salts[1:])))
    c['criteria'] = dict(lockP95=r['hold']['0.95'] <= 50, addedWriteP95=add <= 25, noAttributableFailures=attributable == 0,
                         noUnrelatedInvalidations=inv.get('unrelated_writer', 0) == 0, verifiedExit0=True,
                         samples=len(caps) >= 200 and w['baseline']['n'] >= 200 and w['capture']['n'] >= 200)
    c['pass'] = all(c['criteria'].values()); out.append(c)
gate = [c for c in out if 'pass' in c]
res = dict(runs=out, overall='PASS' if len(gate) == len(out) and all(c['pass'] for c in gate) else 'FAIL', count=len(out))
json.dump(res, open(sys.argv[2], 'w'), indent=1)
f = lambda d: '/'.join(f"{d[k]:.3f}" for k in ('0.5', '0.95', '0.99', '1'))
for c in out:
    if 'pass' not in c: print(c); continue
    print(f"{c['run']:32} {c['node']} pub={c['published']} unres={c['unresolved']} retr={c['retries']} inv={c['invalidations']} | hold {f(c['hold'])} (n={c['hold']['n']}) | kinds { {k:(v['n'],round(v['p95'],2),round(v['max'],1)) for k,v in c['byKind'].items()} } | wait95 {c['wait']['0.95']:.3f} | base {f(c['baseline'])} n={c['baseline']['n']} | cap {f(c['capture'])} n={c['capture']['n']} | add95 {c['addedP95']:.3f} | fail {c['failures']}/{c['attributable']} | rate {c['rates']['baseline']}/{c['rates']['capture']} | e2e95 {c['persistence']['0.95']:.1f} | salt {c['walSaltChanges']} | {'PASS' if c['pass'] else 'FAIL'}")
print('OVERALL', res['overall'], res['count'])
