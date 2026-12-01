"""CP098: classify the 193 baseline nonconstant prepare/exec arguments by potential identity-material effect (read-only)."""
import json, re, sys, collections
repo, scan, out = sys.argv[1:4]
d = json.load(open(scan))
TABLES = r'(workers|users|memberships|organisations|worker_documents|worker_compliance_requirements|c03_subjects|c03_evidence|c03_evidence_revisions)'
dml = re.compile(r'\b(INSERT(\s+OR\s+\w+)?\s+INTO|REPLACE\s+INTO|UPDATE(\s+OR\s+\w+)?|DELETE\s+FROM)\s+["`]?' + TABLES + r'\b', re.I)
ddl = re.compile(r'\b(ALTER\s+TABLE|DROP\s+TABLE|CREATE\s+TABLE)\s+["`]?' + TABLES + r'\b', re.I)
anysql = re.compile(r'\b(SELECT|INSERT|UPDATE|DELETE|CREATE|ALTER|DROP|PRAGMA|BEGIN|COMMIT|WITH)\b', re.I)
lines = {}
rows = []
for h in d['nonconst']:
    L = lines.setdefault(h['file'], open(f"{repo}/{h['file']}", encoding='utf8').read().split('\n'))
    window = '\n'.join(L[max(0, h['line'] - 9):h['line'] + 3])
    src = h['source']
    if h['method'] == 'exec' and not anysql.search(src) and re.search(r'/[^/\n]+/[gimsuy]*\.exec|\bm\s*=|RegExp|\.exec\(String\(', L[h['line'] - 1]):
        cls = 'non-SQL (RegExp.exec)'
    elif dml.search(src):
        cls = 'identity DML in literal (already in static hits)'
    elif ddl.search(src):
        cls = 'identity-table DDL (schema migration; instrumentation drift check)'
    elif h['argType'] == 'TemplateLiteral' and re.match(r'\s*`\s*(SELECT|WITH|PRAGMA)', src, re.I):
        cls = 'read-only template'
    elif h['argType'] == 'TemplateLiteral':
        cls = 'template: non-identity or other'
    elif dml.search(window):
        cls = 'DYNAMIC: identity DML text in surrounding source (manual review)'
    else:
        cls = 'dynamic: no identity DML in surrounding source'
    rows.append(dict(h, cls=cls))
summary = collections.Counter(r['cls'] for r in rows)
json.dump(dict(summary=summary, rows=rows), open(out, 'w'), indent=1)
print(json.dumps(summary, indent=1))
for r in rows:
    if r['cls'].startswith('DYNAMIC') or r['cls'].startswith('template: non'):
        print(r['cls'][:8], r['file'], r['line'], r['source'][:130])
