# reconcile.py: TAP identity reconciliation for Checkpoint 082. Rows that overlap are reported separately, never summed.
import re,json,collections
D='/home/claude/evidence/c82/final'
def parse(path):
    recs=[];cur=None
    for line in open(path,errors='replace').read().split('\n'):
        m=re.match(r'^(\s*)(not ok|ok) \d+ - (.*)$',line)
        if m: cur={'ok':m.group(2)=='ok','name':m.group(3).strip(),'type':'test'}; recs.append(cur); continue
        if cur is None: continue
        m=re.match(r"^\s*location: '(.*?):\d+:\d+'",line)
        if m and 'file' not in cur: cur['file']=re.sub(r'^/home/claude/[^/]+/','',m.group(1))
        m=re.match(r"^\s*type: '(\w+)'",line)
        if m: cur['type']=m.group(1)
    return [r for r in recs if r['type']=='test']
G=['adaptive','backend','finance','foundation','queue','restore']
S=['o1-skip-scoped','cp081-suite','cp079-v2-on-cp080-pin','cp080-v2-on-cp080-pin','cp079-v2-on-current','cp080-v2-on-current','cp079-focus','c02-regression','slice-a-current','cp078-design-on-current','f6-cp078-pin','f6-on-current','hist-route-cp075','hist-o1-cp075','hist-route-on-current','hist-o1-on-current','claude-v3-independent','ai-video']
out={}
for L in ['n2222','n2235']:
    recs=[r for g in G for r in parse(f'{D}/{L}-{g}.tap')]
    ids=collections.Counter((r.get('file','?'),r['name']) for r in recs); titles=collections.Counter(r['name'] for r in recs)
    rows={}
    for s in S:
        x=parse(f'{D}/{L}-{s}.tap'); xi={(r.get('file','?'),r['name']) for r in x}
        rows[s]={'executions':len(x),'pass':sum(r['ok'] for r in x),'fail':[r['name'][:90] for r in x if not r['ok']],'overlap_with_matrix_identities':len(xi & set(ids))}
    out[L]={'matrix':{'executions':len(recs),'pass':sum(r['ok'] for r in recs),'fail':[(r.get('file'),r['name'][:90]) for r in recs if not r['ok']],
      'distinct_identities':len(ids),'distinct_titles':len(titles),'repeated_titles':{k[:70]:v for k,v in titles.items() if v>1}},'separate_rows':rows}
a=[(r.get('file'),r['name']) for g in G for r in parse(f'{D}/n2222-{g}.tap')]; b=[(r.get('file'),r['name']) for g in G for r in parse(f'{D}/n2235-{g}.tap')]
out['identical_matrix_identities_across_runtimes']=collections.Counter(a)==collections.Counter(b)
json.dump(out,open('/home/claude/evidence/c82/reconcile.json','w'),indent=1)
for L in ['n2222','n2235']:
    m=out[L]['matrix']; print(L,'matrix',m['executions'],m['pass'],len(m['fail']),m['distinct_identities'],m['distinct_titles'],m['fail'])
    for s,v in out[L]['separate_rows'].items(): print('  ',s,v['executions'],v['pass'],v['overlap_with_matrix_identities'],v['fail'][:2])
print('identical',out['identical_matrix_identities_across_runtimes'])
