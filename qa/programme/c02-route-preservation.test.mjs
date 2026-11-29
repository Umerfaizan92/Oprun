import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import test from 'node:test';

const baseline = 'acaf6ba43644f0313259d28dc0f646acf65d52ec';
const root = fileURLToPath(new URL('../../',import.meta.url));
const git = args => execFileSync('git',args,{cwd:root,encoding:'utf8'});
const routeKeys = source => [...source.matchAll(/app\.(get|post|put|patch|delete)\(\s*([^,]+),/g)]
  .map(match=>match[1]+' '+match[2].trim());

test('C02 adds only the six authorised owner routes and leaves C01 identity routes and copy unchanged',()=>{
  const beforeFiles=git(['ls-tree','--name-only',baseline+':src']).trim().split('\n').filter(file=>file.endsWith('.js'));
  const before=beforeFiles.flatMap(file=>routeKeys(git(['show',baseline+':src/'+file]))).sort();
  const after=readdirSync(join(root,'src')).filter(file=>file.endsWith('.js'))
    .flatMap(file=>routeKeys(readFileSync(join(root,'src',file),'utf8'))).sort();
  assert.deepEqual(after,[...before,
    "get '/api/saas/pipeline/commercial-orders/:id'",
    "get '/api/saas/stock/items/:id/operations'",
    "get '/api/saas/stock/remedy-cases/:id'",
    "post '/api/saas/pipeline/commercial-operations'",
    "post '/api/saas/stock/items/:id/operations'",
    "post '/api/saas/stock/remedy-cases'",
  ].sort());
  assert.equal(git(['diff',baseline,'--','src/workspace-configuration.js','saas/workspace-interview.js','saas/workspace-interview-copy.js']), '');
});
