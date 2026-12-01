"""Analyse CP092A instrumented runs: offered vs observed rates, checkpoint commits, failure attribution (read-only)."""
import json, glob
BUSY_STEPS = [1, 3, 8, 18, 33, 50]  # SQLite default busy-handler cumulative retry instants (ms) with busy_timeout=50
def q(a, p):
    s = sorted(a); return s[max(0, -(-int(p * 1000) * len(s) // 1000) - 1)] if s else None
out = {}
for p in sorted(glob.glob('runs/trace-*/*.jsonl') + glob.glob('runs/contention-*/*.jsonl')):
    r = json.load(open(p)); ins = r['instrumentation']; ph = ins['writerPhases']; st = ins['writerStamps']; tr = ins['trace']
    w = r['writes']; fails = w['failures']
    locks = [(l['at'], l['at'] + l['hold'], l) for l in tr['locks']]
    muts = [(a, a + d) for a, d in tr['mutate']]
    capStart = min(l[0] for l in locks); capEnd = max(l[1] for l in locks)
    def phase_stats(name, t0, t1):
        ok = len(st[name]); nf = len(fails[name]); dur = (t1 - t0) / 1000
        return dict(seconds=round(dur, 3), successful=ok, failed=nf, observedRate=round(ok / dur, 3), attemptRate=round((ok + nf) / dur, 3))
    rates = dict(offered=r['rate'], baseline=phase_stats('baseline', ph['baseline'], ph['capture']),
                 capture=phase_stats('capture', ph['capture'], ph['stop']))
    capWritesDuringCaptures = sum(1 for a, d in st['capture'] if a <= capEnd)
    rates['captureWritesWhileCapturesActive'] = capWritesDuringCaptures
    rates['captureWritesAfterLastCapture'] = len(st['capture']) - capWritesDuringCaptures
    # checkpoint behaviour: WAL salt changes between successive commits mark a WAL restart (a completed checkpoint).
    commits = [l for _, _, l in locks if l['kind'] == 'commit']
    restarts = [i for i in range(1, len(commits)) if commits[i]['salt'] != commits[i - 1]['salt']]
    slow = [i for i, c in enumerate(commits) if c['commit'] > 2.0]
    ckpt = dict(commits=len(commits), walRestarts=len(restarts), slowCommitsOver2ms=len(slow),
                slowCommitFollowedByRestart=sum(1 for i in slow if i + 1 in restarts),
                slowCommitMs=sorted(round(commits[i]['commit'], 2) for i in slow)[-6:],
                ordinaryCommitP95=q([c['commit'] for i, c in enumerate(commits) if i not in slow], .95),
                rollbacksAfterFence=sum(1 for _, _, l in locks if l['kind'] == 'rollback'))
    def overlap(a, b):
        hit = [l for l in locks if l[0] < b and l[1] > a]; mh = [m for m in muts if m[0] < b and m[1] > a]
        return dict(identityLocks=len(hit), maxOverlappingHoldMs=round(max((l[2]['hold'] for l in hit), default=0), 2),
                    lockKinds=sorted({l[2]['kind'] for l in hit}), mutations=len(mh),
                    lockStartedBeforeWrite=any(l[0] <= a for l in hit))
    failAttr = [dict(phase=k, elapsed=round(f['elapsed'], 2), errcode=f.get('errcode'), errstr=f.get('errstr'), code=f.get('code'), **overlap(f['at'], f['at'] + f['elapsed'])) for k in fails for f in fails[k]]
    slowWrites = [(a, d) for a, d in st['capture'] if d > 5]
    slowAttr = [overlap(a, a + d) for a, d in slowWrites]
    lat = [d for _, d in st['capture']]
    quant = {str(s): sum(1 for d in lat if s - 0.5 <= d < s + 2.0) for s in BUSY_STEPS[1:5]}
    holdsCommit = [l[2]['hold'] for l in locks if l[2]['kind'] == 'commit']
    out[p] = dict(node=r['node'], size=r['size'], rate=r['rate'], sync=r['sync'], root=ins['root'],
        captures=dict(ok=sum(c['success'] for c in r['captures']), unresolved=sum(not c['success'] for c in r['captures']), retries=sum(c['attempts'] - 1 for c in r['captures'])),
        hold=r['hold'], commitHoldOver50=sum(h > 50 for h in holdsCommit), commitHoldOver33=sum(h > 33 for h in holdsCommit),
        mutateMs=dict(p95=q([d for _, d in tr['mutate']], .95), max=max(d for _, d in tr['mutate'])),
        writes=dict(baselineP95=w['baseline']['0.95'], captureP95=w['capture']['0.95'], addedP95=w['capture']['0.95'] - w['baseline']['0.95'], captureMax=w['capture']['1']),
        rates=rates, checkpoint=ckpt, failures=failAttr,
        slowCaptureWrites=dict(count=len(slowWrites), overlappingIdentityLock=sum(1 for s in slowAttr if s['identityLocks']), withMutationOnly=sum(1 for s in slowAttr if s['mutations'] and not s['identityLocks']), unexplained=sum(1 for s in slowAttr if not s['identityLocks'] and not s['mutations'])),
        busyHandlerClusters=quant)
json.dump(out, open('trace-analysis.json', 'w'), indent=1)
for p, o in out.items():
    print('\n==', p, o['node'], o['rate'], o['sync'], o['root'])
    print(' captures', o['captures'], 'hold p95/p99/max', round(o['hold']['0.95'], 2), round(o['hold']['0.99'], 2), round(o['hold']['1'], 2), 'commitHolds>33', o['commitHoldOver33'], '>50', o['commitHoldOver50'], 'mutate', o['mutateMs'])
    print(' writes', {k: round(v, 3) for k, v in o['writes'].items()})
    print(' rates', o['rates'])
    print(' ckpt', o['checkpoint'])
    print(' slow', o['slowCaptureWrites'], 'clusters', o['busyHandlerClusters'])
    for f in o['failures']: print('  FAIL', f)
