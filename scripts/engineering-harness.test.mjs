import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { once } from 'node:events';
import test from 'node:test';
import { startServer } from './test-server.mjs';

test('parallel test children reserve independent loopback ports and complete IPC readiness',async t=>{
  const children=await Promise.allSettled(Array.from({length:3},()=>startServer()));
  for(const child of children)if(child.status==='fulfilled')t.after(child.value.stop);
  assert.ok(children.every(child=>child.status==='fulfilled'),children.filter(c=>c.reason).map(c=>c.reason).join('\n'));
  assert.equal(new Set(children.map(child=>child.value.base)).size,3);
  for(const {value:server} of children){
    assert.match(server.base,/^http:\/\/127\.0\.0\.1:[1-9]\d*$/);
    assert.equal((await server.call('GET','/healthz')).status,200);
    assert.ok(existsSync(server.dbPath));
    await server.stop();
    await server.stop();
    assert.ok(!existsSync(server.temp));
  }
});

test('an occupied explicit fixture port fails and cannot satisfy readiness',async t=>{
  const occupied=createServer((req,res)=>res.end('other service'));
  occupied.listen(0,'127.0.0.1');
  await once(occupied,'listening');
  t.after(()=>occupied.close());
  await assert.rejects(startServer({PORT:String(occupied.address().port)}),{code:'EADDRINUSE'});
});
