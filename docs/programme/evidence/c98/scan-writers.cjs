// CP098 independent reproduction of the CP097 WI-17 parser inventory (read-only).
// Usage: node --expose-internals scan-writers.cjs <repo> <out.json>
const { execFileSync } = require('node:child_process');
const fs = require('node:fs'), path = require('node:path');
const acorn = require('internal/deps/acorn/acorn/dist/acorn');
const walk = require('internal/deps/acorn/acorn-walk/dist/walk');
const [repo, out] = process.argv.slice(2);
const TABLES = ['organisations','workers','memberships','users','worker_compliance_requirements','worker_documents','c03_subjects','c03_evidence','c03_evidence_revisions','user_sessions'];
const files = execFileSync('git', ['ls-files', 'src'], { cwd: repo, encoding: 'utf8' }).split('\n').filter(f => /\.(m?js)$/.test(f));
const dml = new RegExp(String.raw`\b(INSERT(?:\s+OR\s+\w+)?\s+INTO|REPLACE\s+INTO|UPDATE(?:\s+OR\s+\w+)?|DELETE\s+FROM)\s+["\x60]?(\w+)`, 'gi');
const hits = [], nonconst = [], parseErrors = [];
for (const f of files) {
  const src = fs.readFileSync(path.join(repo, f), 'utf8');
  let ast;
  try { ast = acorn.parse(src, { ecmaVersion: 'latest', sourceType: 'module', locations: true, allowHashBang: true }); }
  catch (e) { parseErrors.push({ f, e: e.message }); continue; }
  const text = n => n.type === 'Literal' && typeof n.value === 'string' ? n.value : n.type === 'TemplateLiteral' ? n.quasis.map(q => q.value.cooked ?? q.value.raw).join('${}') : null;
  walk.full(ast, n => {
    const t = text(n);
    if (t != null) for (const m of t.matchAll(dml)) { const table = m[2].toLowerCase(); if (TABLES.includes(table) && table !== 'user_sessions') hits.push({ file: f, line: n.loc.start.line, verb: m[1].replace(/\s+/g, ' ').toUpperCase(), table }); }
    if (n.type === 'CallExpression' && n.callee.type === 'MemberExpression' && !n.callee.computed && ['prepare', 'exec'].includes(n.callee.property.name)) {
      const a = n.arguments[0];
      const constant = a && (a.type === 'Literal' || (a.type === 'TemplateLiteral' && a.expressions.length === 0));
      if (!constant) nonconst.push({ file: f, line: n.loc.start.line, method: n.callee.property.name, argType: a ? a.type : 'none', source: a ? src.slice(a.start, Math.min(a.end, a.start + 160)).replace(/\s+/g, ' ') : '' });
    }
  });
}
const result = { modules: files.length, parsed: files.length - parseErrors.length, parseErrors, staticDmlHits: hits.length, staticDmlByTable: hits.reduce((m, h) => (m[h.table] = (m[h.table] || 0) + 1, m), {}), nonconstantPrepareExec: nonconst.length, hits, nonconst };
fs.writeFileSync(out, JSON.stringify(result, null, 1));
console.log(JSON.stringify({ modules: result.modules, parsed: result.parsed, parseErrors: parseErrors.length, staticDmlHits: hits.length, byTable: result.staticDmlByTable, nonconstant: nonconst.length }));
