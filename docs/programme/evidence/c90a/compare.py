# compare.py: CP090A comparison of CP089A recorded JSONL with the independent reproduction (deterministic sizes must
# match exactly; timings are reported, not compared for equality). Output: compare.json and a printed summary.
import json, glob, os
D = os.path.dirname(os.path.abspath(__file__)); C = os.path.join(D, '..', 'c89a')
def rows(p): return [json.loads(l) for l in open(p) if l.strip()]
def storage(p): return {(r['size'], r['model']): r for r in rows(p) if 'size' in r}
out = {'storage': {}, 'load': {}}
for v in ['22.22.0', '22.23.5']:
    ref = storage(f'{C}/storage-{v}.jsonl')
    for fs in ['shm', 'ext4']:
        p = f'{D}/repro/storage-{v}-{fs}.jsonl'
        if not os.path.exists(p): continue
        mine = storage(p); key = f'{v}-{fs}'; out['storage'][key] = []
        for k, r in sorted(ref.items()):
            m = mine.get(k)
            obj = lambda x: {o['name']: (o['allocated'], o['payload']) for o in x['physical']['objects']}
            out['storage'][key].append({'size': k[0], 'model': k[1],
              'physical_equal': bool(m) and m['physical']['physical'] == r['physical']['physical'],
              'objects_equal': bool(m) and obj(m) == obj(r), 'captures_equal': bool(m) and m['captureSamples'] == r['captureSamples'],
              'physical': m and m['physical']['physical'], 'tx_p95_ms': m and round(m['transactionMs']['0.95'], 3),
              'tx_max_ms': m and round(m['transactionMs']['1'], 2), 'backup_ms': m and round(m['backupMs'], 2),
              'restore_check_ms': m and round(m['restoreAndCheckMs'], 1), 'reopened_p95_ms': m and round(m['reopenedLookupMs']['0.95'], 4),
              'plan': m and m['queryPlan'][0]['detail']})
        p = f'{D}/repro/load-{v}-{fs}.jsonl'
        if os.path.exists(p):
            L = rows(p)
            out['load'][key] = {'scenarios': len(L), 'captures': sum(x['attempts'] for x in L), 'failed': sum(x['failed'] for x in L),
              'retries': sum(x['retries'] for x in L), 'unrelated_write_failures': sum(x['writes']['failures'] for x in L),
              'worst_prep_p95_ms': round(max(x['preparations']['p95'] for x in L), 3), 'worst_lock_p95_ms': round(max(x['locks']['p95'] for x in L), 3),
              'per_scenario': [[x['size'], x['rate'], x['retries'], x['writes']['baseline']['n'], x['writes']['capture']['n']] for x in L]}
json.dump(out, open(f'{D}/compare.json', 'w'), indent=1)
for k, v in out['storage'].items():
    print(k, 'all sizes equal:', all(x['physical_equal'] and x['objects_equal'] and x['captures_equal'] for x in v),
          '| 10k tx p95 A/B1/B2:', [x['tx_p95_ms'] for x in v if x['size'] == 10000], 'max:', [x['tx_max_ms'] for x in v if x['size'] == 10000],
          '| 10k restore+check ms:', [x['restore_check_ms'] for x in v if x['size'] == 10000])
for k, v in out['load'].items(): print(k, {a: b for a, b in v.items() if a != 'per_scenario'})
