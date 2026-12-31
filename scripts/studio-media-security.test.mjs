import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {checkedMediaDirectory,checkedMediaPath,verifyStudioMedia,readVerifiedStudioMedia} from "../src/studio-media-safety.js";
import {inspectUpload} from "../src/file-safety.js";

test("Required malware scanning refuses an unconfigured scanner",async()=>{
  const jpeg=Buffer.from([255,216,255,224,0,16,255,217]);
  const blocked=await inspectUpload(jpeg,{declaredType:"image/jpeg",env:{MALWARE_SCAN_REQUIRED:"1"}});
  assert.equal(blocked.ok,false);
  assert.equal(blocked.reason,"scanner_unavailable");
  const optional=await inspectUpload(jpeg,{declaredType:"image/jpeg",env:{}});
  assert.equal(optional.ok,true);
  assert.equal(optional.scan.status,"not_scanned");
});

test("Studio media filesystem containment and signature enforcement",t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),"studio-security-"));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const org="fixture-tenant";
  const dir=checkedMediaDirectory(root,"studio",org,{create:true});
  const jpeg=Buffer.from([255,216,255,224,0,16,255,217]);
  const original=path.join(dir,"original.jpg");
  fs.writeFileSync(original,jpeg);
  assert.equal(checkedMediaPath(root,org,"original.jpg",{size:jpeg.length}),original);
  assert.doesNotThrow(()=>verifyStudioMedia(original,"image/jpeg"));
  assert.throws(()=>verifyStudioMedia(original,"video/mp4"));
  assert.throws(()=>checkedMediaPath(root,org,"original.jpg",{size:999}));
  assert.throws(()=>checkedMediaPath(root,org,"../original.jpg"));
  assert.throws(()=>checkedMediaDirectory(root,"studio","../tenant"));
  assert.throws(()=>checkedMediaPath(root,"other-tenant","original.jpg"));
  const symbolic=path.join(dir,"symbolic.jpg");
  fs.symlinkSync(original,symbolic);
  assert.throws(()=>checkedMediaPath(root,org,"symbolic.jpg"));
  assert.throws(()=>verifyStudioMedia(symbolic,"image/jpeg"));
  const hard=path.join(dir,"hard.jpg");
  fs.linkSync(original,hard);
  assert.throws(()=>checkedMediaPath(root,org,"hard.jpg"));
  assert.throws(()=>verifyStudioMedia(original,"image/jpeg"));
  fs.unlinkSync(hard);
  const empty=path.join(dir,"empty.jpg");
  fs.writeFileSync(empty,Buffer.alloc(0));
  assert.throws(()=>checkedMediaPath(root,org,"empty.jpg"));
  fs.symlinkSync(dir,path.join(root,"studio","linked-tenant"));
  assert.throws(()=>checkedMediaDirectory(root,"studio","linked-tenant"));
  assert.deepEqual(fs.readFileSync(original),jpeg);
});


import Database from "better-sqlite3";
import {startServer} from "./test-server.mjs";
import {seedOwner} from "./visual/session.mjs";

test("Studio authenticated upload security",{timeout:120000},async t=>{
  const s=await startServer({JOBS_DISABLED:"1",STUDIO_MEDIA_MAX_MB:"1",CLAMAV_HOST:"",MALWARE_SCAN_REQUIRED:"0"});
  const a=await seedOwner(s),b=await seedOwner(s,{email:"studio-security-b@example.test"});
  const db=new Database(s.dbPath);
  t.after(async()=>{db.close();await s.stop();});
  const dir=path.join(s.temp,"uploads","studio",a.org);
  const png=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=","base64");
  const rows=()=>db.prepare("SELECT * FROM tenant_media WHERE organisation_id=? ORDER BY id").all(a.org);
  const files=()=>fs.existsSync(dir)?fs.readdirSync(dir).sort():[];
  async function upload(parts=[png],cookie=a.cookie){
    const form=new FormData();
    for(const bytes of parts)form.append("files",new Blob([bytes],{type:"image/png"}),"fixture.png");
    const r=await fetch(s.base+"/api/saas/media",{method:"POST",headers:{origin:s.base,...(cookie?{cookie}:{})},body:form});
    return {status:r.status,text:await r.text()};
  }
  async function refused(parts,status,cookie=a.cookie){
    const before=rows(),disk=files(),r=await upload(parts,cookie);
    assert.equal(r.status,status,r.text);
    assert.deepEqual(rows(),before);
    assert.deepEqual(files(),disk);
  }
  await refused([png],401,null);
  const valid=await upload();
  assert.equal(valid.status,201,valid.text);
  assert.equal(rows().length,1);
  const m=rows()[0],file=path.join(dir,m.stored_name);
  assert.deepEqual(fs.readFileSync(file),png);
  assert.equal(fs.statSync(file).mode&0o777,0o600);
  await refused([Buffer.from("not a PNG")],400);
  await refused([png,Buffer.from("invalid second file")],400);
  const large=Buffer.concat([png,Buffer.alloc(600*1024)]);
  await refused([large,large],400);
  db.exec("CREATE TRIGGER fixture_reject_studio BEFORE INSERT ON tenant_media BEGIN SELECT RAISE(ABORT,'fixture rollback'); END");
  try{await refused([png],500);}finally{db.exec("DROP TRIGGER fixture_reject_studio");}
  const http=await import("node:http");
  const pause=ms=>new Promise(r=>setTimeout(r,ms));
  async function waitFor(check){const deadline=Date.now()+5000;while(!check()){assert.ok(Date.now()<deadline,"Upload state did not settle");await pause(25);}}
  function hold(cookie=a.cookie){
    const boundary="studio-security-"+Date.now()+"-"+Math.random().toString(16).slice(2);
    let request;
    const response=new Promise((resolve,reject)=>{
      request=http.request(s.base+"/api/saas/media",{method:"POST",headers:{origin:s.base,cookie,"content-type":"multipart/form-data; boundary="+boundary}},res=>{res.resume();res.on("end",()=>resolve(res.statusCode));res.on("error",reject);});
      request.on("error",reject);
      request.setTimeout(10000,()=>request.destroy(new Error("Upload timeout")));
    });
    response.catch(()=>{});
    request.write("--"+boundary+"\r\nContent-Disposition: form-data; name=\"files\"; filename=\"fixture.png\"\r\nContent-Type: image/png\r\n\r\n");
    request.write(Buffer.concat([png,Buffer.alloc(8192)]));
    return {request,response,boundary};
  }
  const before=rows(),disk=files();
  const pending=hold();
  try{
    await waitFor(()=>files().length>disk.length);
    const blocked=await upload();
    assert.equal(blocked.status,429,blocked.text);
    assert.deepEqual(rows(),before);
  }finally{pending.request.destroy();await pending.response.catch(()=>{});}
  await waitFor(()=>JSON.stringify(files())===JSON.stringify(disk));
  assert.deepEqual(rows(),before);
  const interrupted=hold();
  try{
    interrupted.request.write("\r\n--"+interrupted.boundary+"\r\nContent-Disposition: form-data; name=\"files\"; filename=\"second.png\"\r\nContent-Type: image/png\r\n\r\n");
    interrupted.request.write(Buffer.concat([png,Buffer.alloc(16384)]));
    await waitFor(()=>{const added=files().filter(name=>!disk.includes(name));return added.length===2&&added.some(name=>fs.statSync(path.join(dir,name)).size===png.length+8192);});
    assert.deepEqual(rows(),before);
  }finally{interrupted.request.destroy();await interrupted.response.catch(()=>{});}
  await waitFor(()=>JSON.stringify(files())===JSON.stringify(disk));
  assert.deepEqual(rows(),before);
  assert.deepEqual(fs.readFileSync(file),png);
  await refused([Buffer.alloc(0)],400);
  const c=await seedOwner(s,{email:"studio-security-c@example.test"});
  const dirB=path.join(s.temp,"uploads","studio",b.org);
  const filesB=()=>fs.existsSync(dirB)?fs.readdirSync(dirB).sort():[];
  const diskB=filesB(),globalA=hold(),globalB=hold(b.cookie);
  try{
    await waitFor(()=>files().length>disk.length&&filesB().length>diskB.length);
    const blocked=await upload([png],c.cookie);
    assert.equal(blocked.status,429,blocked.text);
    assert.equal(db.prepare("SELECT COUNT(*) n FROM tenant_media WHERE organisation_id=?").get(c.org).n,0);
  }finally{
    globalA.request.destroy();globalB.request.destroy();
    await Promise.allSettled([globalA.response,globalB.response]);
  }
  await waitFor(()=>JSON.stringify(files())===JSON.stringify(disk)&&JSON.stringify(filesB())===JSON.stringify(diskB));
  assert.deepEqual(rows(),before);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM tenant_media WHERE organisation_id=?").get(b.org).n,0);
  const recoveredC=await upload([png],c.cookie);
  assert.equal(recoveredC.status,201,recoveredC.text);
  const revoked=hold();
  try{
    await waitFor(()=>files().length>disk.length);
    db.prepare("UPDATE memberships SET status=? WHERE organisation_id=? AND user_id=?").run("revoked",a.org,a.uid);
    revoked.request.end("\r\n--"+revoked.boundary+"--\r\n");
    assert.equal(await revoked.response,403);
    assert.deepEqual(rows(),before);
    assert.deepEqual(files(),disk);
  }finally{revoked.request.destroy();await revoked.response.catch(()=>{});db.prepare("UPDATE memberships SET status=? WHERE organisation_id=? AND user_id=?").run("active",a.org,a.uid);}
  const recovered=await upload();
  assert.equal(recovered.status,201,recovered.text);
  const url="/api/saas/media/"+m.id+"/file";
  assert.equal((await s.call("GET",url,{cookie:a.cookie})).status,200);
  assert.equal((await s.call("GET",url,{cookie:b.cookie})).status,404);
  fs.writeFileSync(file,Buffer.alloc(png.length));
  assert.equal((await s.call("GET",url,{cookie:a.cookie})).status,404);
  fs.writeFileSync(file,png);
  assert.equal((await s.call("GET",url,{cookie:a.cookie})).status,200);
});


test("Streaming malware scanner protocol security",{timeout:30000},async t=>{
  const {scanFile}=await import("../src/file-safety.js");
  const net=await import("node:net");
  const root=fs.mkdtempSync(path.join(os.tmpdir(),"studio-scan-"));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const file=path.join(root,"fixture.bin"),payload=Buffer.alloc(150000,65);
  fs.writeFileSync(file,payload);
  async function scan(mode){
    let received=Buffer.alloc(0),chunks=[],complete=false;
    const sockets=new Set();
    const server=net.createServer(socket=>{
      sockets.add(socket);socket.on("close",()=>sockets.delete(socket));socket.on("error",()=>{});
      if(mode==="premature"){socket.end("stream: OK\0");return;}
      if(mode==="disconnect"){socket.destroy();return;}
      socket.on("data",data=>{
        received=Buffer.concat([received,data]);
        if(complete)return;
        if(received.length<10)return;
        if(received.subarray(0,10).toString()!=="zINSTREAM\0"){socket.destroy();return;}
        let offset=10,parts=[];
        while(received.length>=offset+4){
          const n=received.readUInt32BE(offset);offset+=4;
          if(n===0){complete=true;chunks=parts;if(mode!=="timeout")socket.end(mode==="clean"?"stream: OK\0":mode==="infected"?"stream: Synthetic.Test FOUND\0":"unexpected response\0");return;}
          if(n>65536){socket.destroy();return;}
          if(received.length<offset+n)return;
          parts.push(received.subarray(offset,offset+n));offset+=n;
        }
      });
    });
    await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
    try{
      const result=await scanFile(file,{enabled:true,required:true,host:"127.0.0.1",port:server.address().port,timeoutMs:1000},payload.length);
      if(["clean","infected","invalid"].includes(mode)){assert.ok(complete);assert.deepEqual(Buffer.concat(chunks),payload);}
      return result.status;
    }finally{for(const socket of sockets)socket.destroy();await new Promise(resolve=>server.close(resolve));}
  }
  assert.equal(await scan("clean"),"clean");
  assert.equal(await scan("infected"),"infected");
  for(const mode of ["premature","disconnect","invalid","timeout"])assert.equal(await scan(mode),"unavailable",mode);
  assert.equal((await scanFile(file,{enabled:false,required:true},payload.length)).status,"unavailable");
  assert.equal((await scanFile(file,{enabled:false,required:false},payload.length)).status,"not_scanned");
});


test("Studio mandatory scanner endpoint enforcement",{timeout:60000},async t=>{
  const s=await startServer({JOBS_DISABLED:"1",STUDIO_MEDIA_MAX_MB:"1",CLAMAV_HOST:"",MALWARE_SCAN_REQUIRED:"1"});
  t.after(()=>s.stop());
  const a=await seedOwner(s);
  const db=new Database(s.dbPath);
  t.after(()=>db.close());
  const dir=path.join(s.temp,"uploads","studio",a.org);
  const png=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=","base64");
  const rows=()=>db.prepare("SELECT * FROM tenant_media WHERE organisation_id=? ORDER BY id").all(a.org);
  const files=()=>fs.existsSync(dir)?fs.readdirSync(dir).sort():[];
  const before=rows(),disk=files();
  const form=new FormData();
  form.append("files",new Blob([png],{type:"image/png"}),"fixture.png");
  const r=await fetch(s.base+"/api/saas/media",{method:"POST",headers:{origin:s.base,cookie:a.cookie},body:form});
  const text=await r.text();
  assert.equal(r.status,503,text);
  assert.deepEqual(rows(),before);
  assert.deepEqual(files(),disk);
});

test("Bounded voice sample reading rejects unsafe files",t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),"voice-security-"));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));

  const file=path.join(root,"sample.mp3");
  const bytes=Buffer.from([73,68,51,4,0,0,0,0]);

  fs.writeFileSync(file,bytes);

  assert.deepEqual(
    readVerifiedStudioMedia(file,"audio/mpeg",1024),
    bytes
  );

  assert.throws(()=>readVerifiedStudioMedia(file,"image/png",1024));
  assert.throws(()=>readVerifiedStudioMedia(file,"audio/mpeg",4));

  const sym=path.join(root,"symbolic.mp3");
  fs.symlinkSync(file,sym);
  assert.throws(()=>readVerifiedStudioMedia(sym,"audio/mpeg",1024));

  const hard=path.join(root,"hard.mp3");
  fs.linkSync(file,hard);
  assert.throws(()=>readVerifiedStudioMedia(file,"audio/mpeg",1024));
  fs.unlinkSync(hard);

  const empty=path.join(root,"empty.mp3");
  fs.writeFileSync(empty,Buffer.alloc(0));
  assert.throws(()=>readVerifiedStudioMedia(empty,"audio/mpeg",1024));

  assert.throws(()=>readVerifiedStudioMedia(root,"audio/mpeg",1024));

  const originalRead=fs.readSync;
  t.mock.method(fs,"readSync",(...args)=>{
    const n=originalRead(...args);
    fs.appendFileSync(file,Buffer.from([0]));
    return n;
  });

  assert.throws(()=>readVerifiedStudioMedia(file,"audio/mpeg",1024));
});
