"""CP100: evaluate the corrected engineered-service durable gate per gate-plan.md (read-only). CP098 evaluator logic unchanged; run set = gate/runs + gate/race10 (8 runs)."""
import json, glob, os, collections
out = []
for p in sorted(glob.glob('gate/runs/*.jsonl') + glob.glob('gate/race10/*.jsonl')):
    ex = open(p[:-6] + '.exit').read().strip()
    if ex != '0': out.append(dict(run=p, exit=ex)); continue
    r = json.load(open(p)); w = r['writes']; ins = r['instrumentation']; st = ins['writerStamps']; ph = ins['writerPhases']; locks = ins['trace']['locks']; muts = ins['trace']['mutate']
    fails = [dict(phase=k, **f) for k in ('baseline', 'capture') for f in w['failures'][k]]
    ov = lambda f: any(l['at'] < f['at'] + f['elapsed'] and l['at'] + l['hold'] > f['at'] for l in locks) or any(m[0] < f['at'] + f['elapsed'] and m[0] + m[1] > f['at'] for m in muts)
    inv = collections.Counter(i['reason'] for i in r['invalidations'])
    add = w['capture']['0.95'] - w['baseline']['0.95']
    rate = lambda k, a, b: round(len(st[k]) / ((b - a) / 1000), 3)
    caps = r['captures']
    c = dict(run=p[:-6], node=r['node'], race=r['race'], published=r['published'], scheduled=len(caps), unresolved=sum(not x['success'] for x in caps),
             retries=sum(x['attempts'] - 1 for x in caps), busyErrors=len(r['errors']), invalidations=dict(inv),
             hold=r['hold'], holdByKind=r['holdByKind'], work=r['work'], preWork=r['preWork'], materialChange=r['materialChange'], persistence=r['persistence'],
             baseline=w['baseline'], capture=w['capture'], addedP95=add, failures=len(fails), attributable=sum(ov(f) for f in fails),
             rates=dict(offered=r['rate'], baseline=rate('baseline', ph['baseline'], ph['capture']), capture=rate('capture', ph['capture'], ph['stop'])),
             captureWritesDuringScheduling=sum(1 for a, _ in st['capture'] if a <= ins['schedulingEnd']),
             walSaltChanges=sum(a != b for a, b in zip([l['salt'] for l in locks if l['salt']], [l['salt'] for l in locks if l['salt']][1:])),
             racer=r['racer'], current=r['verification']['current'], metadata=r['metadata'])
    crit = dict(lockP95=r['hold']['0.95'] <= 50, addedWriteP95=add <= 25, noAttributableFailures=c['attributable'] == 0,
                noUnrelatedInvalidations=inv.get('unrelated_writer', 0) == 0, verifiedExit0=True,
                samples=len(caps) >= 200 and w['baseline']['n'] >= 200 and w['capture']['n'] >= 200)
    if r['race']:
        crit['raceStaleOnlyRosterRevision'] = set(inv) <= {'roster_revision'}  # plan wording (vacuous when none occur)
        c['raceExercised'] = inv.get('roster_revision', 0) > 0
        c['racerFailuresAttributable'] = sum(1 for f in (r['racer'] or {}).get('failures', []) if any(l['at'] < f['at'] + 60 and l['at'] + l['hold'] > f['at'] for l in locks))
        crit['noAttributableRacerFailures'] = c['racerFailuresAttributable'] == 0
    c['criteria'] = crit; c['pass'] = all(crit.values()); out.append(c)
gate = [c for c in out if 'validation' not in c['run']]
res = dict(overall='PASS' if len(gate) == 8 and all(c.get('pass') for c in gate) else 'FAIL', gateRuns=len(gate), raceExercised={c['run']: c.get('raceExercised') for c in gate if c.get('race')}, runs=out)
json.dump(res, open('gate-evaluation.json', 'w'), indent=1)
f = lambda d: '/'.join(f"{d[k]:.2f}" for k in ('0.5', '0.95', '0.99', '1'))
for c in out:
    if 'pass' not in c: print(c); continue
    k = c['holdByKind']
    print(f"{c['run'][5:]:22} {c['node']} pub={c['published']} unres={c['unresolved']} retr={c['retries']} inv={c['invalidations']} | hold {f(c['hold'])} | close/stage/publish p95 {k['closeRoster']['0.95']:.2f}/{k['stage']['0.95']:.2f}/{k['publish']['0.95']:.2f} | work95 {c['work']['0.95']:.2f} | mat95 {c['materialChange']['0.95']:.2f} | base {c['baseline']['0.95']:.3f} n={c['baseline']['n']} cap {c['capture']['0.95']:.3f} n={c['capture']['n']} max {c['capture']['1']:.1f} | add95 {c['addedP95']:.3f} | fail {c['failures']}/{c['attributable']} | rate {c['rates']['baseline']}/{c['rates']['capture']} | e2e95 {c['persistence']['0.95']:.1f} | salt {c['walSaltChanges']} | racer {({k: v for k, v in (c['racer'] or {}).items() if k != 'failures'})} exercised={c.get('raceExercised')} | {'PASS' if c['pass'] else 'FAIL'}")
print('OVERALL', res['overall'], res['gateRuns'], res['raceExercised'])
