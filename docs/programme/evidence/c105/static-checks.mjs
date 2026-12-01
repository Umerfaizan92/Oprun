// CP105 static review checks (Claude-owned, read-only). Run from the repository root: node <this> > static-checks.txt
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process';
const root = process.cwd(); const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const out = (k, v) => console.log('## ' + k + '\n' + (typeof v === 'string' ? v : JSON.stringify(v, null, 1)) + '\n');
out('HEAD', execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim());
const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? (['node_modules', '.git', 'docs', 'qa', 'data'].includes(e.name) ? [] : walk(path.join(d, e.name))) : [path.join(d, e.name)]);
const files = walk(root).map(f => path.relative(root, f)).filter(f => /\.(js|mjs|sql|html)$/.test(f));
out('C03 table readers (src, saas, scripts)', files.filter(f => /c03_(evidence|subjects|evidence_revisions|commands)/.test(fs.readFileSync(f, 'utf8'))).sort());
out('Callers of the C03 evidence API path', files.filter(f => fs.readFileSync(f, 'utf8').includes('/api/saas/c03/evidence')).sort());
const ui = read('saas/workspace-evidence.js'), copySrc = read('saas/workspace-evidence-copy.js');
out('Register module: storage, telemetry, AI, search, export, innerHTML usage', Object.fromEntries(['localStorage', 'sessionStorage', 'indexedDB', 'caches', 'navigator.sendBeacon', 'gtag', 'posthog', 'analytics', 'track(', '/api/saas/ai', 'search', 'export', 'innerHTML', 'insertAdjacentHTML', 'console.'].map(k => [k, (ui.match(new RegExp(k.replace(/[.(]/g, m => '\\' + m), 'g')) || []).length])));
const copy = Function('window', copySrc + ';return window.OprunEvidenceCopy;')({});
out('Copy: key count and languages per key', { keys: Object.keys(copy).length, notFourLanguages: Object.entries(copy).filter(([, v]) => !Array.isArray(v) || v.length !== 4 || v.some(x => !x)).map(([k]) => k) });
out('Copy: English values', Object.fromEntries(Object.entries(copy).map(([k, v]) => [k, v[0]])));
out('Copy: English values mentioning verification, approval, compliance, eligibility, certification, official or matching', Object.entries(copy).filter(([, v]) => /verif|approv|complian|eligib|certif|official|match|valid/i.test(v[0])).map(([k, v]) => k + ': ' + v[0]));
out('Copy keys used by the module but missing from the copy', [...new Set([...ui.matchAll(/t\('([a-zA-Z_]+)'\)/g)].map(m => m[1]))].filter(k => !copy[k]));
const html = read('saas/workspace.html'); const sheets = [...html.matchAll(/<link[^>]+rel="stylesheet"[^>]*href="([^"]+)"|<link[^>]+href="([^"]+)"[^>]*rel="stylesheet"/g)].map(m => (m[1] || m[2]).split('?')[0]);
out('Workspace stylesheet order: last five', sheets.slice(-5));
out('Evidence scripts placement', [...html.matchAll(/<script[^>]+src="(workspace-evidence[^"]*)"/g)].map(m => m[1]));
// Route inventories with the O1 / C02 regular expression (all src/*.js).
const routesAt = dir => fs.readdirSync(path.join(dir, 'src')).filter(f => f.endsWith('.js')).flatMap(f => [...fs.readFileSync(path.join(dir, 'src', f), 'utf8').matchAll(/app\.(get|post|put|patch|delete)\(\s*([^,]+),/g)].map(m => m[1] + ' ' + m[2].trim())).sort();
const pins = { defectiveC01_0d22405: '/home/claude/cand0d2', cp075_0901169: '/home/claude/c75', baselineCp103_0dee7f8: '/home/claude/c103', candidate_1040fa7: root };
const inv = Object.fromEntries(Object.entries(pins).map(([k, d]) => [k, routesAt(d)]));
const diff = (a, b) => { const A = [...inv[a]], B = [...inv[b]]; const added = B.filter(x => { const i = A.indexOf(x); if (i < 0) return true; A.splice(i, 1); return false; }); return { added, removed: A }; };
out('Route counts', Object.fromEntries(Object.entries(inv).map(([k, v]) => [k, v.length])));
out('Routes: CP075 vs defective C01 (historical O1 difference)', diff('defectiveC01_0d22405', 'cp075_0901169'));
out('Routes: baseline CP103 vs defective C01', diff('defectiveC01_0d22405', 'baselineCp103_0dee7f8'));
out('Routes: candidate vs baseline CP103 (CP104 increment)', diff('baselineCp103_0dee7f8', 'candidate_1040fa7'));
