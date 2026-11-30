# reconcile.py: TAP identity reconciliation for Checkpoint 078 (adapted from CP070).
import re,os,json,collections
D='/home/claude/evidence/c78/final'
def parse(path):
    recs=[];cur=None
    for line in open(path,errors='replace').read().split('\n'):
        m=re.match(r'^(\s*)(not ok|ok) \d+ - (.*)$',line)
        if m: cur={'indent':len(m.group(1)),'ok':m.group(2)=='ok','name':m.group(3).strip(),'type':'test'}; recs.append(cur); continue
        if cur is None: continue
        m=re.match(r"^\s*location: '(.*?):\d+:\d+'",line)
        if m and 'file' not in cur: cur['file']=re.sub(r'^/home/claude/[^/]+/','',m.group(1))
        m=re.match(r"^\s*type: '(\w+)'",line)
        if m: cur['type']=m.group(1)
    return [r for r in recs if r['type']=='test']
G=['adaptive','backend','finance','foundation','queue','restore']
out={}
for L in ['n2222','n2235']:
    recs=[r for g in G for r in parse(f'{D}/{L}-{g}.tap')]
    titles=collections.Counter(r['name'] for r in recs)
    ids=collections.Counter((r.get('file','?'),r['name']) for r in recs)
    foc=parse(f'{D}/{L}-focus.tap')+parse(f'{D}/{L}-c02-focus.tap'); sup=[r for g in ['claude-c03-independent','claude-f6-successor','claude-slice-b-design','claude-v7-preserved'] for r in parse(f'{D}/{L}-{g}.tap')]
    fid={(r.get('file','?'),r['name']) for r in foc}; sid={(r.get('file','?'),r['name']) for r in sup}
    out[L]={'executions':len(recs),'pass':sum(r['ok'] for r in recs),'fail':[(r.get('file'),r['name'][:100]) for r in recs if not r['ok']],
      'distinct_titles':len(titles),'repeated_titles':{k[:90]:v for k,v in titles.items() if v>1},
      'repeated_file_title':{f'{k[0]} :: {k[1][:60]}':v for k,v in ids.items() if v>1},
      'focused':{'tests':len(foc),'pass':sum(r['ok'] for r in foc),'overlap_with_matrix':len(fid & set(ids))},
      'claude':{'tests':len(sup),'pass':sum(r['ok'] for r in sup),'overlap_with_matrix_titles':len({n for _,n in sid} & set(titles)),'names':[n[:90] for _,n in sid]}}
a=[(r.get('file'),r['name']) for g in G for r in parse(f'{D}/n2222-{g}.tap')]; b=[(r.get('file'),r['name']) for g in G for r in parse(f'{D}/n2235-{g}.tap')]
out['identical_identity_across_runtimes']=collections.Counter(a)==collections.Counter(b)
json.dump(out,open('/home/claude/evidence/c78/reconcile.json','w'),indent=1); print(json.dumps(out,indent=1))
