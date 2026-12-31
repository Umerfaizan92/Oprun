import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import {randomUUID,randomBytes,createHash} from "node:crypto";
import Database from "better-sqlite3";
import {startServer} from "./test-server.mjs";

test("Hiring concurrent upload capacity and aborted request recovery",async(t)=>{
  const s=await startServer({JOBS_DISABLED:"1"});
  const db=new Database(s.dbPath);
  t.after(async()=>{db.close();await s.stop()});
  const org=randomUUID(),uid=randomUUID(),now=new Date().toISOString(),session=randomBytes(24).toString("hex");
  db.prepare(`INSERT INTO organisations(id,name,slug,created_at,updated_at) VALUES(?,?,?,?,?)`).run(org,"Hiring Fixture","hiring-"+org,now,now);
  db.prepare(`INSERT INTO users(id,email,full_name,password_hash,password_salt,created_at,updated_at) VALUES(?,?,?,?,?,?,?)`).run(uid,uid+"@example.test","Fixture Owner","x","x",now,now);
  db.prepare(`INSERT INTO memberships(organisation_id,user_id,role,created_at) VALUES(?,?,?,?)`).run(org,uid,"owner",now);
  db.prepare(`INSERT INTO user_sessions(id,user_id,token_hash,expires_at,created_at,last_seen_at) VALUES(?,?,?,?,?,?)`).run(randomUUID(),uid,createHash("sha256").update(session).digest("hex"),new Date(Date.now()+3600000).toISOString(),now,now);
  const role=await fetch(s.base+"/api/saas/hiring/roles",{method:"POST",headers:{origin:s.base,cookie:"fp_session="+session,"content-type":"application/json"},body:JSON.stringify({title:"Fixture Role",employment_type:"casual",location:"Perth",pay_text:"$35 an hour",description:"Synthetic hiring role.",requirements:"Fixture requirements."})});
  assert.equal(role.status,201);
  const token=new URL((await role.json()).role.apply_link).searchParams.get("t");
  const url=s.base+"/api/public/hiring/"+token+"/apply";
  const pdf=Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\n%%EOF\n");
  const pending=[];
  const counts=()=>[db.prepare("SELECT COUNT(*) n FROM hiring_applicants WHERE organisation_id=?").get(org).n,db.prepare("SELECT COUNT(*) n FROM hiring_documents WHERE organisation_id=?").get(org).n];
  async function hold(){
    const boundary="oprun-"+randomUUID();
    let request;
    const response=new Promise((resolve,reject)=>{
      request=http.request(url,{method:"POST",headers:{"content-type":"multipart/form-data; boundary="+boundary}},res=>{res.resume();res.on("end",()=>resolve(res.statusCode));res.on("error",reject)});
      request.on("error",reject);
      request.setTimeout(10000,()=>request.destroy(new Error("Upload timeout")));
    });
    response.catch(()=>{});
    pending.push({request,response});
    request.write("--"+boundary+"\r\nContent-Disposition: form-data; name=\"files\"; filename=\"fixture.pdf\"\r\nContent-Type: application/pdf\r\n\r\n");
    await new Promise((resolve,reject)=>request.write(pdf.subarray(0,12),error=>error?reject(error):resolve()));
  }
  async function send(){
    const fd=new FormData();
    fd.append("full_name","Fixture Applicant");
    fd.append("email","applicant@example.test");
    fd.append("consent","true");
    fd.append("files",new Blob([pdf]),"fixture.pdf");
    const r=await fetch(url,{method:"POST",body:fd});
    return {status:r.status,json:await r.json()};
  }
  try{
    await hold();await hold();
    await new Promise(r=>setTimeout(r,300));
    const blocked=await send();
    assert.equal(blocked.status,429);
    assert.match(blocked.json.error,/uploads are busy/i);
    assert.deepEqual(counts(),[0,0]);
  }finally{
    for(const item of pending)item.request.destroy();
    await Promise.allSettled(pending.map(item=>item.response));
  }
  await new Promise(r=>setTimeout(r,300));
  assert.deepEqual(counts(),[0,0]);
  const recovered=await send();
  assert.equal(recovered.status,201,JSON.stringify(recovered.json));
  assert.deepEqual(counts(),[1,1]);
  const doc=db.prepare("SELECT stored_path FROM hiring_documents WHERE organisation_id=?").get(org);
  assert.deepEqual(fs.readFileSync(doc.stored_path),pdf);
});
