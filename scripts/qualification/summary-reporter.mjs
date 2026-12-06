import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const scripts = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const legacy = new Set([
  'branding-update-logo.test.mjs',
  'saas-branding-organisations.test.mjs',
  'saas-platform.test.mjs',
  'suggestions.test.mjs',
  'workorder-runtime-auth.test.mjs',
].map(name => resolve(scripts,name)));

export default async function* report(source) {
  const completion = new Set();
  const partial = new Map();
  const marker = "OPRUN_QUALIFICATION_SCRIPT_COMPLETE";
  const wrappers = new Map();
  const summaries = new Set();
  let aggregate;
  for await (const { type, data } of source) {
    const file = typeof data.file === 'string' ? resolve(data.file) : null;
    if (type === 'test:stdout' && legacy.has(file) && typeof data.message === 'string') {
      const lines = ((partial.get(file) ?? '') + data.message).split('\n');
      const tail = lines.pop();
      // A line longer than the marker cannot qualify, even if its tail matches.
      partial.set(file, tail.length > marker.length + 1 ? '!' : tail);
      if (lines.some(line => line.replace(/\r$/, '') === marker)) completion.add(file);
    }
    if (type === 'test:pass' && legacy.has(file) && data.nesting === 0 &&
        typeof data.name === 'string' && resolve(data.name) === file && !data.skip && !data.todo) wrappers.set(file,data);
    if (type !== 'test:summary') continue;
    if (!data.file) aggregate = data;
    else {
      if (file) summaries.add(file);
      yield JSON.stringify(data) + '\n';
    }
  }
  for (const [file,data] of wrappers) {
    if (!completion.has(file) || summaries.has(file)) continue;
    yield JSON.stringify({ file,success:true,attribution:'legacy-script-terminal-marker-and-file-pass',
      counts:{ tests:1,passed:1,failed:0,cancelled:0,skipped:0 },duration_ms:data.details.duration_ms }) + '\n';
  }
  if (aggregate) yield JSON.stringify(aggregate) + '\n';
}
