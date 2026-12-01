// CP098: print the exact SQL literal text at given src file:line locations of the accepted baseline (read-only).
const fs = require('node:fs'), acorn = require('internal/deps/acorn/acorn/dist/acorn'), walk = require('internal/deps/acorn/acorn-walk/dist/walk');
const [repo, ...locs] = process.argv.slice(2); const out = {};
for (const loc of locs) {
  const [file, line] = loc.split(':'); const src = fs.readFileSync(`${repo}/${file}`, 'utf8');
  const ast = acorn.parse(src, { ecmaVersion: 'latest', sourceType: 'module', locations: true, allowHashBang: true });
  walk.full(ast, n => { if (n.loc.start.line === Number(line) && ((n.type === 'Literal' && typeof n.value === 'string') || n.type === 'TemplateLiteral') && /\b(INSERT|UPDATE|DELETE)\b/i.test(src.slice(n.start, n.end))) (out[loc] ??= []).push(n.type === 'Literal' ? n.value : n.quasis.map(q => q.value.cooked).join('${}')); });
}
console.log(JSON.stringify(out, null, 1));
