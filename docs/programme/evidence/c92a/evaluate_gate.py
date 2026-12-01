"""Evaluate the unchanged CP090A/CP091A gate criteria on CP092A runs (read-only)."""
import json, sys, glob, os
rows = []
for p in sorted(glob.glob('runs/*/200-10-NORMAL.jsonl')):
    g = p.split('/')[1]
    if not os.path.exists(p[:-6] + '.exit'): continue
    ex = open(p[:-6] + '.exit').read().strip()
    r = json.loads(open(p).read()) if ex == '0' else None
    if r is None: rows.append(dict(run=g, exit=ex)); continue
    w = r['writes']; caps = r['captures']
    add = w['capture']['0.95'] - w['baseline']['0.95']
    fails = sum(map(len, w['failures'].values()))
    crit = dict(lockP95=r['hold']['0.95'] <= 50, addedWriteP95=add <= 25, zeroWriteFailures=fails == 0,
                verifiedExit0=ex == '0', samples=len(caps) >= 200 and w['baseline']['n'] >= 200 and w['capture']['n'] >= 200)
    rows.append(dict(run=g, node=r['node'], sqlite=r['metadata']['sqlite'], journal=r['metadata']['journal'], synchronous=r['metadata']['synchronous'],
        scheduled=len(caps), persisted=sum(c['success'] for c in caps), unresolved=sum(not c['success'] for c in caps),
        retries=sum(c['attempts'] - 1 for c in caps), captureBusyErrors=len(r['errors']),
        hold=r['hold'], wait=r['wait'], preparation=r['preparation'], persistence=r['persistence'], commit=r['commitProxy'],
        baseline=w['baseline'], capture=w['capture'], addedP95=add, writeFailures=fails, checkpointAtEnd=r['metadata']['checkpoint'],
        criteria=crit, gate='PASS' if all(crit.values()) else 'FAIL'))
gate = [r for r in rows if r['run'].startswith('gate-')]
out = dict(runs=rows, gateOverall='PASS' if gate and all(r.get('gate') == 'PASS' for r in gate) and len(gate) == 6 else 'FAIL', gateRuns=len(gate))
json.dump(out, open('gate-evaluation.json', 'w'), indent=1)
for r in rows:
    if 'hold' not in r: print(r); continue
    f = lambda d: '/'.join(f"{d[k]:.3f}" for k in ('0.5', '0.95', '0.99', '1'))
    print(f"{r['run']:18} {r['node']} ok={r['persisted']} unres={r['unresolved']} retr={r['retries']} | hold {f(r['hold'])} | wait {f(r['wait'])} | commit {f(r['commit'])} | base n={r['baseline']['n']} {f(r['baseline'])} | cap n={r['capture']['n']} {f(r['capture'])} | add95={r['addedP95']:.3f} fail={r['writeFailures']} | {r['gate']} ckpt={r['checkpointAtEnd']}")
print('OVERALL', out['gateOverall'], out['gateRuns'])
