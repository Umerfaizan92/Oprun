import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import https from "node:https";
import dns from "node:dns/promises";
import { EventEmitter } from "node:events";
import { publicFetch } from "../src/public-http.js";
import { resolvePublicAddresses } from "../src/public-network.js";

function fixture(t, transport, scenario) {
  const lookup=t.mock.method(dns,"lookup",async(host,options)=>{assert.equal(host,"public.example");assert.equal(options.all,true);return [{address:"8.8.8.8",family:4}];});
  const request=t.mock.method(transport,"request",(options,callback)=>{
    assert.equal(options.hostname,"8.8.8.8");
    assert.equal(options.headers.host,scenario.authority||"public.example");
    assert.equal(options.path,scenario.path||"/");
    assert.equal(options.port,scenario.port);
    assert.equal(options.lookup,undefined);

    if(transport===https){
      assert.equal(options.servername,"public.example");
      assert.equal(options.rejectUnauthorized,true);
      assert.equal(options.checkServerIdentity("8.8.8.8",{
        subjectaltname:"DNS:public.example"
      }),undefined);
      assert.ok(options.checkServerIdentity("8.8.8.8",{
        subjectaltname:"DNS:wrong.example"
      }) instanceof Error);
    }
    assert.equal(options.agent,false);
    assert.equal(options.family,4);
    assert.equal(options.autoSelectFamily,false);
    assert.equal(options.headers["accept-encoding"],"identity");
    const req=new EventEmitter();
    req.end=()=>queueMicrotask(()=>{
      const res=new EventEmitter();
      res.statusCode=scenario.status||200;
      res.headers=scenario.headers||{};
      res.complete=false;
      res.destroy=()=>res.emit("close");
      callback(res);
      if(scenario.event){res.emit(scenario.event);return;}
      for(const chunk of scenario.chunks||[])res.emit("data",Buffer.from(chunk));
      res.complete=true;
      res.emit("end");
    });
    return req;
  });
  return {lookup,request};
}
for(const [scheme,transport] of [["http",http],["https",https]]){
  test(scheme+" pins validated DNS and returns bounded content",async t=>{
    const f=fixture(t,transport,{chunks:["hello"," world"]});
    const r=await publicFetch(scheme+"://public.example/",{maxBytes:11});
    assert.equal(r.status,200);assert.equal(await r.text(),"hello world");
    assert.equal(f.lookup.mock.callCount(),1);assert.equal(f.request.mock.callCount(),1);
  });
}
for(const [name,scenario,pattern] of [["oversize",{chunks:["12345","67890"]},/size limit/],["encoding",{headers:{"content-encoding":"gzip"}},/Unsupported response encoding/],["aborted",{event:"aborted"},/interrupted/],["incomplete",{event:"close"},/Incomplete audit response/]]){
  test("transport refuses "+name,async t=>{fixture(t,https,scenario);await assert.rejects(publicFetch("https://public.example/",{maxBytes:8}),pattern);});
}
test("redirect returned without following destination",async t=>{const f=fixture(t,https,{status:302,headers:{location:"http://127.0.0.1/"}});const r=await publicFetch("https://public.example/");assert.equal(r.status,302);assert.equal(r.headers.get("location"),"http://127.0.0.1/");assert.equal(f.request.mock.callCount(),1);});
test("mixed DNS refused before transport",async t=>{t.mock.method(dns,"lookup",async()=>[{address:"8.8.8.8",family:4},{address:"127.0.0.1",family:4}]);const request=t.mock.method(https,"request",()=>{throw new Error("Unexpected request");});await assert.rejects(publicFetch("https://public.example/"),/Blocked non-public/);assert.equal(request.mock.callCount(),0);});
test("bracketed public IPv6 accepted and private IPv6 refused",async()=>{const noDns=async()=>{throw new Error("Unexpected DNS");};assert.deepEqual(await resolvePublicAddresses("[2606:4700:4700::1111]",noDns),[{address:"2606:4700:4700::1111",family:6}]);await assert.rejects(resolvePublicAddresses("[::1]",noDns),/Blocked non-public/);});

test("Public HTTP refuses private literal destinations before transport",async t=>{
  const h=t.mock.method(http,"request",()=>{
    throw new Error("Unexpected HTTP transport");
  });
  const hs=t.mock.method(https,"request",()=>{
    throw new Error("Unexpected HTTPS transport");
  });

  for(const url of [
    "http://127.0.0.1/",
    "http://2130706433/",
    "https://10.0.0.1/",
    "http://169.254.169.254/",
    "http://[::1]/",
    "https://[::ffff:127.0.0.1]/"
  ]){
    await assert.rejects(
      publicFetch(url),
      /Blocked non-public network destination/
    );
  }

  await assert.rejects(
    publicFetch("https://user:password@public.example/"),
    /Invalid public HTTP destination/
  );

  assert.equal(h.mock.callCount(),0);
  assert.equal(hs.mock.callCount(),0);
});

test("Pinned HTTPS preserves original authority, port and path",async t=>{
  const f=fixture(t,https,{
    authority:"public.example:8443",
    port:8443,
    path:"/audit?view=summary",
    chunks:["ok"]
  });

  const r=await publicFetch(
    "https://public.example:8443/audit?view=summary"
  );

  assert.equal(await r.text(),"ok");
  assert.equal(f.lookup.mock.callCount(),1);
  assert.equal(f.request.mock.callCount(),1);
});
