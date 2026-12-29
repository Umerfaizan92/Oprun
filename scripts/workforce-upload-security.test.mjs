import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import {startServer} from "./test-server.mjs";
import {seedOwner} from "./visual/session.mjs";

test("Workforce evidence upload security",{timeout:120000},async t=>{
  const s=await startServer({JOBS_DISABLED:"1",PLATFORM_RECEIPT_DISPATCH:"0",WORKFORCE_MAX_FILE_MB:"1"});
  t.after(()=>s.stop());
  const owner=await seedOwner(s);
  const db=new Database(s.dbPath);
  t.after(()=>db.close());
  const now=new Date().toISOString(),id=()=>crypto.randomUUID(),hash=v=>crypto.createHash("sha256").update(v).digest("hex");
  const org=owner.org,other=id(),worker=id(),foreign=id(),doc=id(),foreignDoc=id(),token=crypto.randomBytes(32).toString("hex"),invite=id();
  const uid=db.prepare(`SELECT user_id FROM memberships WHERE organisation_id=? AND role=?`).get(org,"owner").user_id;
  db.prepare(`INSERT INTO organisations(id,name,slug,created_at,updated_at) VALUES(?,?,?,?,?)`).run(other,"Synthetic other business",other,now,now);
  for(const [w,o] of [[worker,org],[foreign,other]])db.prepare(`INSERT INTO workers(id,organisation_id,full_name,status,created_at,updated_at) VALUES(?,?,?,?,?,?)`).run(w,o,"Synthetic worker","active",now,now);
  for(const [d,w] of [[doc,worker],[foreignDoc,foreign]])db.prepare(`INSERT INTO worker_documents(id,worker_id,document_type,created_at,updated_at) VALUES(?,?,?,?,?)`).run(d,w,"identity",now,now);
  db.prepare(`INSERT INTO worker_onboarding_invites(id,organisation_id,worker_id,token_hash,status,expires_at,created_by_user_id,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)`).run(invite,org,worker,hash(token),"active",new Date(Date.now()+3600000).toISOString(),uid,now,now);
  const png=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=","base64");
  const staff=(w=worker,d=doc)=>`/api/saas/workers/${w}/documents/${d}/upload`;
  const onboarding=(d=doc)=>`/api/workforce/onboarding/${token}/documents/${d}`;
  const record=()=>db.prepare(`SELECT * FROM worker_documents WHERE id=?`).get(doc);
  const root=path.join(s.temp,"uploads");
  const files=()=>fs.existsSync(root)?fs.readdirSync(root,{recursive:true}).map(String).sort():[];
  async function upload(url,cookie,bytes=png,mime="image/png",name="fixture.exe"){
    const form=new FormData();
    form.append("file",new Blob([bytes],{type:mime}),name);
    const r=await fetch(s.base+url,{method:"POST",headers:{origin:s.base,...(cookie?{cookie}:{})},body:form});
    return {status:r.status,text:await r.text()};
  }
  async function refused(url,cookie,status,bytes=png){
    const before=record(),disk=files(),foreignBefore=db.prepare(`SELECT * FROM worker_documents WHERE id=?`).get(foreignDoc);
    const r=await upload(url,cookie,bytes);
    assert.equal(r.status,status,r.text);
    assert.deepEqual(record(),before);
    assert.deepEqual(files(),disk);
    assert.deepEqual(db.prepare(`SELECT * FROM worker_documents WHERE id=?`).get(foreignDoc),foreignBefore);
  }
  await t.test("Anonymous staff upload refused",()=>refused(staff(),null,401));
  await t.test("Cross tenant worker refused",()=>refused(staff(foreign,foreignDoc),owner.cookie,404));
  await t.test("Wrong document refused",()=>refused(staff(worker,foreignDoc),owner.cookie,404));
  await t.test("Unknown document refused",()=>refused(staff(worker,id()),owner.cookie,404));
  await t.test("False PNG signature refused",()=>refused(staff(),owner.cookie,415,Buffer.from("not a real image")));
  await t.test("Authorised staff upload uses canonical filename",async()=>{
    const r=await upload(staff(),owner.cookie);
    assert.equal(r.status,201,r.text);
    const row=record();
    assert.equal(row.verification_status,"review_required");
    assert.equal(row.mime_type,"image/png");
    assert.equal(row.size_bytes,png.length);
    assert.equal(path.extname(row.stored_path),".png");
    assert.equal(path.dirname(row.stored_path),`workforce/${worker}`);
    assert.deepEqual(fs.readFileSync(path.join(root,row.stored_path)),png);
  });
  await t.test("Invitation cannot upload unrelated document",()=>refused(onboarding(foreignDoc),null,404));
  await t.test("Valid invitation uploads evidence and preserves previous file",async()=>{
    const previous=record().stored_path;
    const r=await upload(onboarding(),null);
    assert.equal(r.status,201,r.text);
    assert.notEqual(record().stored_path,previous);
    assert.deepEqual(fs.readFileSync(path.join(root,previous)),png);
    assert.deepEqual(fs.readFileSync(path.join(root,record().stored_path)),png);
  });
  await t.test("Delegated worker identity scope and permission revocation",async()=>{
    const user=id(),session=id(),raw=crypto.randomBytes(24).toString("hex"),cookie="fp_session="+raw;
    db.prepare(`INSERT INTO users(id,email,full_name,password_hash,password_salt,email_verified,created_at,updated_at) VALUES(?,?,?,?,?,1,?,?)`).run(user,user+"@example.test","Synthetic delegated worker","x","x",now,now);
    db.prepare(`INSERT INTO memberships(organisation_id,user_id,role,created_at) VALUES(?,?,?,?)`).run(org,user,"worker",now);
    db.prepare(`INSERT INTO user_sessions(id,user_id,token_hash,expires_at,created_at,last_seen_at) VALUES(?,?,?,?,?,?)`).run(session,user,hash(raw),new Date(Date.now()+3600000).toISOString(),now,now);
    const legal=await s.call("GET","/api/saas/legal",{cookie});
    const version=legal.json?.version||legal.json?.data?.version;
    if(version)await s.call("POST","/api/saas/legal/accept",{cookie,body:{version,agree:true}});
    db.prepare(`INSERT INTO staff_access_policies(organisation_id,user_id,membership_created_at,mode,grants_json,revision,updated_by,updated_at) VALUES(?,?,?,?,?,?,?,?)`).run(org,user,now,"custom",JSON.stringify(["workforce.read","workforce.create"]),1,uid,now);
    await refused(staff(),cookie,403);
    db.prepare(`UPDATE workers SET user_id=? WHERE id=?`).run(user,worker);
    const allowed=await upload(staff(),cookie);
    assert.equal(allowed.status,201,allowed.text);
    db.prepare(`UPDATE staff_access_policies SET grants_json=?,revision=revision+1 WHERE organisation_id=? AND user_id=?`).run("[]",org,user);
    await refused(staff(),cookie,403);
    db.prepare(`UPDATE workers SET user_id=NULL WHERE id=?`).run(worker);
  });
  await t.test("Invitation revoked during multipart upload",async()=>{
    const boundary="oprun-"+id();
    const before=record(),disk=files();
    const http=await import("node:http");
    db.prepare(`UPDATE worker_onboarding_invites SET opened_at=NULL WHERE id=?`).run(invite);
    let request;
    const response=new Promise((resolve,reject)=>{
      request=http.request(s.base+onboarding(),{method:"POST",headers:{origin:s.base,"content-type":"multipart/form-data; boundary="+boundary}},res=>{
        res.resume();res.on("end",()=>resolve(res.statusCode));res.on("error",reject);
      });
      request.on("error",reject);
      request.setTimeout(10000,()=>request.destroy(new Error("Upload timed out")));
    });
    try{
      request.write("--"+boundary+"\r\nContent-Disposition: form-data; name=\"file\"; filename=\"fixture.png\"\r\nContent-Type: image/png\r\n\r\n");
      request.write(png.subarray(0,12));
      const deadline=Date.now()+5000;
      while(!db.prepare(`SELECT opened_at FROM worker_onboarding_invites WHERE id=?`).get(invite).opened_at){
        assert.ok(Date.now()<deadline,"Upload did not reach invitation authorization");
        await new Promise(r=>setTimeout(r,25));
      }
      db.prepare(`UPDATE worker_onboarding_invites SET status=? WHERE id=?`).run("revoked",invite);
      request.end(Buffer.concat([png.subarray(12),Buffer.from("\r\n--"+boundary+"--\r\n")]));
      assert.equal(await response,401);
      assert.deepEqual(record(),before);
      assert.deepEqual(files(),disk);
    }finally{
      request.destroy();
      await response.catch(()=>{});
      db.prepare(`UPDATE worker_onboarding_invites SET status=? WHERE id=?`).run("active",invite);
    }
  });
  await t.test("Concurrent upload capacity and recovery",async()=>{
    const http=await import("node:http"),pending=[];
    const before=record(),disk=files();
    async function hold(){
      const boundary="oprun-"+id();
      let request;
      const response=new Promise((resolve,reject)=>{
        request=http.request(s.base+staff(),{method:"POST",headers:{origin:s.base,cookie:owner.cookie,"content-type":"multipart/form-data; boundary="+boundary}},res=>{
          res.resume();res.on("end",()=>resolve(res.statusCode));res.on("error",reject);
        });
        request.on("error",reject);
        request.setTimeout(10000,()=>request.destroy(new Error("Upload timed out")));
      });
      response.catch(()=>{});
      pending.push({request,response});
      request.write("--"+boundary+"\r\nContent-Disposition: form-data; name=\"file\"; filename=\"fixture.png\"\r\nContent-Type: image/png\r\n\r\n");
      await new Promise((resolve,reject)=>request.write(png.subarray(0,12),error=>error?reject(error):resolve()));
    }
    try{
      await hold();
      await hold();
      await new Promise(r=>setTimeout(r,300));
      const blocked=await upload(staff(),owner.cookie);
      assert.equal(blocked.status,429,blocked.text);
      assert.deepEqual(record(),before);
      assert.deepEqual(files(),disk);
    }finally{
      for(const item of pending)item.request.destroy();
      await Promise.allSettled(pending.map(item=>item.response));
    }
    await new Promise(r=>setTimeout(r,300));
    const recovered=await upload(staff(),owner.cookie);
    assert.equal(recovered.status,201,recovered.text);
    assert.deepEqual(fs.readFileSync(path.join(root,record().stored_path)),png);
  });
  await t.test("Revoked invitation refused",async()=>{
    db.prepare(`UPDATE worker_onboarding_invites SET status=? WHERE id=?`).run("revoked",invite);
    await refused(onboarding(),null,401);
  });
  await t.test("Expired invitation refused",async()=>{
    db.prepare(`UPDATE worker_onboarding_invites SET status=?,expires_at=? WHERE id=?`).run("active",new Date(Date.now()-1000).toISOString(),invite);
    await refused(onboarding(),null,401);
  });
  await t.test("Malformed expiry refused",async()=>{
    db.prepare(`UPDATE worker_onboarding_invites SET expires_at=? WHERE id=?`).run("invalid",invite);
    await refused(onboarding(),null,401);
  });
  await t.test("Inconsistent tenant invitation refused",async()=>{
    db.prepare(`UPDATE worker_onboarding_invites SET organisation_id=?,expires_at=? WHERE id=?`).run(other,new Date(Date.now()+3600000).toISOString(),invite);
    await refused(onboarding(),null,401);
  });
});
