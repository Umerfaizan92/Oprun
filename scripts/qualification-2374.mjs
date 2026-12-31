import fs from 'node:fs';
import { startServer } from './test-server.mjs';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';

const MAIL_SECRET='mail-secret-'+randomBytes(8).toString('hex'),META_SECRET='meta-secret-'+randomBytes(8).toString('hex');
const server=await startServer({JOBS_DISABLED:'1',NODE_OPTIONS:'--import=./scripts/comms-loopback.mjs',SAAS_VERIFICATION_TEST_MODE:'0',
  INBOUND_EMAIL_WEBHOOK_SECRET:MAIL_SECRET,META_APP_SECRET:META_SECRET,WHATSAPP_VERIFY_TOKEN:'verify-me'});
const {base,dbPath}=server;
const request=async(method,url,cookie,body,headers={})=>{const r=await fetch(base+url,{method,headers:{origin:base,...(cookie?{cookie}:{}),...(body!==undefined?{'content-type':'application/json'}:{}),...headers},body:body!==undefined?(typeof body==='string'?body:JSON.stringify(body)):undefined});const text=await r.text();let json=null;try{json=JSON.parse(text)}catch{}return {status:r.status,json,text,headers:r.headers}};
let db=null;
try{
  db=new Database(dbPath);
  const now=new Date().toISOString(),expires=new Date(Date.now()+3600000).toISOString();
  const A=randomUUID(),B=randomUUID();
  const org=db.prepare('INSERT INTO organisations (id,name,slug,created_at,updated_at) VALUES (?,?,?,?,?)');
  org.run(A,'Platform A','platform-a-'+A,now,now);org.run(B,'Platform B','platform-b-'+B,now,now);
  const cookies={},ids={};
  for(const [key,tenant,role] of [['owner',A,'owner'],['admin',A,'admin'],['manager',A,'manager'],['worker',A,'employee'],['ownerB',B,'owner']]){
    const uid=randomUUID(),token=randomBytes(24).toString('hex');
    db.prepare('INSERT INTO users (id,email,full_name,password_hash,password_salt,created_at,updated_at) VALUES (?,?,?,?,?,?,?)').run(uid,key+'-'+uid+'@example.test',key,'x','x',now,now);
    db.prepare('INSERT INTO memberships (organisation_id,user_id,role,created_at) VALUES (?,?,?,?)').run(tenant,uid,role,now);
    db.prepare('INSERT INTO user_sessions (id,user_id,token_hash,expires_at,created_at,last_seen_at) VALUES (?,?,?,?,?,?)').run(randomUUID(),uid,createHash('sha256').update(token).digest('hex'),expires,now,now);
    cookies[key]='fp_session='+token;ids[key]=uid;
  }


  const call=(method,url,{cookie,body,headers}={})=>request(method,url,cookie,body,headers);
  const created=await call('POST','/api/support/cases',{body:{reporter_name:'Case Reporter',reporter_email:'case@example.test',category:'technical',subject:'Dashboard',details:'Missing dashboard information'}});
  assert.equal(created.status,201,created.text);
  const ticket=created.json.case, lookup='/api/support/cases/'+ticket.reference_code;
  assert.equal((await call('GET',lookup+'?email=case@example.test')).status,404);
  assert.equal((await call('POST',lookup+'/attachments',{body:{email:'case@example.test'}})).status,403);
  assert.equal((await call('GET',lookup,{headers:{'X-Case-Access':ticket.case_access_token}})).status,200);
  const ack=id=>call('POST','/api/saas/governance/policies/'+id+'/acknowledge',{cookie:cookies.worker,body:{}});
  assert.equal((await ack('au-marketing-1.0')).status,404);
  assert.equal((await ack('au-trade-site-1.0')).status,404);
  assert.equal((await ack('au-workplace-1.0')).status,200);
  const room=(await call('POST','/api/saas/meetings',{cookie:cookies.owner,body:{title:'Authority checks'}})).json.meeting;
  const grants=actions=>db.prepare(`INSERT OR REPLACE INTO staff_access_policies(organisation_id,user_id,membership_created_at,updated_by,mode,grants_json,updated_at)
    VALUES (?,?,?,?,'custom',?,?)`).run(A,ids.manager,now,ids.owner,JSON.stringify(actions.map(a=>'meetings.'+a)),now);
  const meeting=(path,body={})=>request('POST','/api/saas/meetings'+path,cookies.manager,body);
  grants(['read']);
  assert.equal((await meeting('',{title:'Denied'})).status,403);
  assert.equal((await meeting('/'+room.id+'/join')).status,403);
  grants(['read','manage','join']);
  const join=await meeting('/'+room.id+'/join');
  assert.equal(join.status,200);
  assert.equal((await meeting('/invite',{meeting_id:room.id,channel:'email',to:'sam@example.test'})).status,403);
  grants(['read','join']);
  assert.equal((await request('POST','/api/meetings/call/transcription',null,{on:true},{'x-meeting-peer':join.json.peer_secret})).status,403);
  assert.equal((await request('GET','/api/saas/meetings/'+room.id+'/transcript',cookies.manager)).status,403);
  assert.equal((await meeting('/'+room.id+'/end')).status,403);
  db.prepare('DELETE FROM staff_access_policies WHERE user_id=?').run(ids.manager);
  const mk = async (cookie, title) => call('POST', '/api/saas/hiring/roles', { cookie, body: { title, employment_type: 'casual', location: 'Perth', pay_text: '$35 an hour', description: 'Help our crew.', requirements: 'White card' } });
  for (const who of ['manager', 'worker']) assert.equal((await mk(cookies[who], 'Nope')).status, 403, `${who} must not reach hiring`);
  const role = await mk(cookies.owner, 'Site labourer'); assert.equal(role.status, 201, role.text);
  const rid = role.json.role.id, link = role.json.role.apply_link, token = new URL(link).searchParams.get('t');
  assert.equal((await call('GET', `/api/saas/hiring/roles/${rid}/ads`, { cookie: cookies.ownerB })).status, 404, 'other business cannot see the role');
  // ads: drafts first, share link only after approval
  const gen = await call('POST', `/api/saas/hiring/roles/${rid}/ads/generate`, { cookie: cookies.owner, body: { platforms: ['facebook', 'x', 'whatsapp', 'sms', 'email'] } });
  assert.equal(gen.status, 201, gen.text); assert.equal(gen.json.ads.length, 5);
  const fb = gen.json.ads.find((a) => a.platform === 'facebook'); assert.equal(fb.status, 'draft'); assert.equal(fb.share_url, null); assert.ok(fb.body.includes('src=facebook'));
  const x = gen.json.ads.find((a) => a.platform === 'x'); assert.ok(x.body.length <= 400);
  assert.equal((await call('POST', `/api/saas/hiring/ads/${fb.id}/shared`, { cookie: cookies.owner, body: {} })).status, 409, 'cannot mark a draft as posted');
  const ap = await call('POST', `/api/saas/hiring/ads/${fb.id}/approve`, { cookie: cookies.owner, body: {} }); assert.equal(ap.status, 200); assert.ok(ap.json.ad.share_url.startsWith('https://www.facebook.com/'));
  const invite={request_id:randomUUID(),email:'applicant@example.invalid'};
  const invitePath=id=>'/api/saas/hiring/ads/'+id+'/send';
  assert.equal((await call('POST',invitePath(fb.id),{cookie:cookies.worker,body:invite})).status,403);
  assert.equal((await call('POST',invitePath(fb.id),{cookie:cookies.ownerB,body:invite})).status,404);
  assert.equal((await call('POST',invitePath(fb.id),{cookie:cookies.owner,body:invite})).status,200);
  assert.equal((await call('POST',invitePath(fb.id),{cookie:cookies.owner,body:invite})).status,200);
  assert.equal((await call('POST','/api/saas/hiring/ads/'+x.id+'/approve',{cookie:cookies.owner,body:{}})).status,200);
  assert.equal((await call('POST',invitePath(x.id),{cookie:cookies.owner,body:invite})).status,409);

  const pub = await call('GET', `/api/public/hiring/${token}`); assert.equal(pub.status, 200, pub.text); assert.equal(pub.json.role.title, 'Site labourer'); assert.ok(!JSON.stringify(pub.json).includes(A), 'no internal ids leak');
  assert.equal((await call('GET', '/api/public/hiring/deadbeef')).status, 404);
  const send = async (extra, files = []) => { const fd = new FormData(); fd.append('full_name', 'Alex Applicant'); fd.append('email', 'alex.applicant@example.com'); fd.append('message', 'Five years on site.'); fd.append('src', 'facebook'); for (const [k, v] of Object.entries(extra)) fd.append(k, v); for (const f of files) { fd.append('kinds', f.kind); fd.append('files', new Blob([f.bytes]), f.name); } const r = await fetch(`${base}/api/public/hiring/${token}/apply`, { method: 'POST', body: fd }); return { status: r.status, json: await r.json().catch(() => ({})) }; };
  assert.equal((await send({})).status, 400, 'consent is required');
  assert.equal((await send({ consent: 'true' }, [{ kind: 'resume', name: 'virus.pdf', bytes: Buffer.from('MZ\x90\x00 this is not a pdf at all') }])).status, 400, 'file type is judged by content, not name');
  assert.equal((await send({consent:'true'},[{kind:'resume',name:'fake.docx',bytes:Buffer.from('PK\x03\x04not a document')}])).status,400);
  // Minimal deflated OOXML with content types, root relationship and a Word body.
  const docx=Buffer.from('UEsDBBQAAAAIAA+Vml10JJxTuwAAAD4BAAATAAAAW0NvbnRlbnRfVHlwZXNdLnhtbJWQuQ7CMAyGX6XKiqgRAwNquwArMPACVuq2EbkUuxxvT8o1sDHa//FZrk73SFzcnPVcq0EkrgFYD+SQyxDJZ6ULyaHkMfUQUZ+xJ1guFivQwQt5mcvUoZpqSx2OVordLa/ZBF+rRJZVsXkZJ1atMEZrNErW4eLbH8r8TShz8unhwUSeZYOCpjpcKCXTUnHEJHt0uQ6uIbXQBj26jCgn41+80HVG0zc/tcUUNDEb3ztbfhWHxn/ugOfbmgdQSwMEFAAAAAgAD5WaXWF7L0OJAAAA8gAAAAsAAABfcmVscy8ucmVsc43POw4CIRAG4KsQDrCzWlgYoLLZ1ngBAsMjLo8MGPX2UlisxsJy5p98f0accdU9ltxCrI090pqb5KH3egRoJmDSbSoV80hcoaT7GMlD1eaqPcJ+ng9AW4MrsTXZYiWnxe44uzwr/mMX56LBUzG3hLn/qPi6GLImj13yeyEL9r2eBstBCfh4Ub0AUEsDBBQAAAAIAA+Vml2kElP4egAAAJ4AAAARAAAAd29yZC9kb2N1bWVudC54bWxFzjEOwjAMBdCrVD0ArhgYopCFIyCxlyQ0kWo7coxCb09TBpb3ZVtfsm0msH9jJB0+uFI17Tom1WIAqk8R53riEmm/vVhw1n2UBRpLKMI+1pppwRXO03QBnDONzjbz5LD1LB3pqLtvpClq9sPtYaFvunJYDn8t+H/kvlBLAQIUAxQAAAAIAA+Vml10JJxTuwAAAD4BAAATAAAAAAAAAAAAAACAAQAAAABbQ29udGVudF9UeXBlc10ueG1sUEsBAhQDFAAAAAgAD5WaXWF7L0OJAAAA8gAAAAsAAAAAAAAAAAAAAIAB7AAAAF9yZWxzLy5yZWxzUEsBAhQDFAAAAAgAD5WaXaQSU/h6AAAAngAAABEAAAAAAAAAAAAAAIABngEAAHdvcmQvZG9jdW1lbnQueG1sUEsFBgAAAAADAAMAuQAAAEcCAAAAAA==','base64');
  const corrupt=Buffer.from(docx);
  corrupt[70]^=1;
  const uploadDocx=bytes=>send({consent:'true'},[{kind:'resume',name:'application.docx',bytes}]);
  assert.equal((await uploadDocx(corrupt)).status,400);
  assert.equal((await uploadDocx(docx)).status,201);
  const plain = db.prepare('SELECT id FROM hiring_applicants WHERE organisation_id=?').get(A);
  assert.equal((await call('POST','/api/saas/hiring/applicants/'+plain.id+'/summarise',{cookie:cookies.owner,body:{}})).status,403);
  assert.equal((await call('DELETE','/api/saas/hiring/applicants/'+plain.id,{cookie:cookies.owner})).status,200);
  const pdf = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.from('1 0 obj<<>>endobj\n%%EOF\n')]);
  const ok = await send({ consent: 'true', ai_consent:'true' }, [{ kind: 'resume', name: 'cv.pdf', bytes: pdf }]); assert.equal(ok.status, 201, JSON.stringify(ok.json));
  // owner sees it; others do not
  const list = await call('GET', '/api/saas/hiring/applicants', { cookie: cookies.owner }); assert.equal(list.json.applicants.length, 1); assert.equal(list.json.applicants[0].source, 'facebook');
  const aid = list.json.applicants[0].id;
  for (const who of ['manager', 'worker', 'ownerB']) { const r = await call('GET', `/api/saas/hiring/applicants/${aid}`, { cookie: cookies[who] }); assert.ok([403, 404].includes(r.status), `${who} must not read applicants`); }
  const det = await call('GET', `/api/saas/hiring/applicants/${aid}`, { cookie: cookies.owner }); assert.equal(det.json.applicant.documents.length, 1);
  const dl = await fetch(`${base}/api/saas/hiring/documents/${det.json.applicant.documents[0].id}/download`, { headers: { cookie: cookies.owner } });
  assert.equal(dl.status, 200); assert.equal(dl.headers.get('content-type'), 'application/pdf'); assert.match(dl.headers.get('content-disposition'), /^attachment/); assert.equal(dl.headers.get('x-content-type-options'), 'nosniff');
  const dlB = await fetch(`${base}/api/saas/hiring/documents/${det.json.applicant.documents[0].id}/download`, { headers: { cookie: cookies.ownerB } }); assert.equal(dlB.status, 404);
  const documentId=det.json.applicant.documents[0].id;
  const document=db.prepare("SELECT * FROM hiring_documents WHERE id=?").get(documentId);
  const download=()=>fetch(`${base}/api/saas/hiring/documents/${documentId}/download`,{headers:{cookie:cookies.owner}});
  assert.deepEqual(Buffer.from(await dl.arrayBuffer()),pdf);
  assert.equal((await call("GET",`/api/public/hiring/${token.slice(0,4)}-${token.slice(4)}`)).status,404);
  const original=document.stored_path;
  const preserved=original+".qualification-preserved";
  fs.renameSync(original,preserved);
  try{
    fs.symlinkSync(preserved,original);
    assert.equal((await download()).status,404,"symbolic link refused");
    fs.unlinkSync(original);
    fs.linkSync(preserved,original);
    assert.equal((await download()).status,404,"hard link refused");
    fs.unlinkSync(original);
    fs.writeFileSync(original,Buffer.alloc(8*1024*1024+1));
    assert.equal((await download()).status,404,"oversized stored file refused");
    fs.unlinkSync(original);
    fs.writeFileSync(original,Buffer.alloc(pdf.length,65));
    assert.equal((await download()).status,404,"altered document refused");
  }finally{
    if(fs.existsSync(original)||fs.lstatSync(original,{throwIfNoEntry:false}))fs.unlinkSync(original);
    fs.renameSync(preserved,original);
  }
  try{
    db.prepare("UPDATE hiring_documents SET stored_path=? WHERE id=?").run(original+".unexpected",documentId);
    assert.equal((await download()).status,404,"unexpected path refused");
    db.prepare("UPDATE hiring_documents SET stored_path=?,organisation_id=? WHERE id=?").run(original,B,documentId);
    assert.equal((await download()).status,404,"inconsistent tenant refused");
    assert.equal((await call("GET",`/api/saas/hiring/applicants/${aid}`,{cookie:cookies.owner})).json.applicant.documents.length,0);
  }finally{
    db.prepare("UPDATE hiring_documents SET stored_path=?,organisation_id=? WHERE id=?").run(original,A,documentId);
  }
  const restored=await download();
  assert.equal(restored.status,200);
  assert.deepEqual(Buffer.from(await restored.arrayBuffer()),pdf);
  console.log("PASS hiring document containment, integrity and tenant relationship checks");
  const sm = await call('POST', `/api/saas/hiring/applicants/${aid}/summarise`, { cookie: cookies.owner, body: {} }); assert.equal(sm.status, 200); assert.match(sm.json.note, /not a recommendation/i);
  // isolation: the whole-workspace export never contains hiring data
  const ex = await call('GET', '/api/saas/data-export?format=json', { cookie: cookies.owner }); assert.ok(!ex.text.includes('alex.applicant@example.com'), 'applicant data must stay out of exports');
  const applicantCount=()=>db.prepare("SELECT COUNT(*) n FROM hiring_applicants WHERE organisation_id=?").get(A).n;
  const documentCount=()=>db.prepare("SELECT COUNT(*) n FROM hiring_documents WHERE organisation_id=?").get(A).n;
  const tenantDirectory=original.slice(0,original.lastIndexOf("/")).split("/").slice(0,-1).join("/");
  const before={applicants:applicantCount(),documents:documentCount(),directories:fs.readdirSync(tenantDirectory).sort()};
  db.exec("CREATE TRIGGER qualification_hiring_failure BEFORE INSERT ON hiring_documents BEGIN SELECT RAISE(ABORT, "+String.fromCharCode(39)+"Synthetic persistence failure"+String.fromCharCode(39)+"); END");
  try{
    const failed=await send({consent:"true"},[{kind:"resume",name:"failure.pdf",bytes:pdf}]);
    assert.equal(failed.status,500);
    assert.equal(applicantCount(),before.applicants);
    assert.equal(documentCount(),before.documents);
    assert.deepEqual(fs.readdirSync(tenantDirectory).sort(),before.directories);
    assert.deepEqual(fs.readFileSync(original),pdf);
  }finally{db.exec("DROP TRIGGER qualification_hiring_failure")}
  console.log("PASS hiring transaction rollback and failed upload cleanup");
  // closing the role stops applications; deleting removes the files
  assert.equal((await call('POST', `/api/saas/hiring/roles/${rid}/close`, { cookie: cookies.owner, body: {} })).status, 200);
  assert.equal((await send({ consent: 'true' })).status, 410);
  const stored = db.prepare(`SELECT stored_path FROM hiring_documents WHERE applicant_id=?`).get(aid).stored_path; assert.ok(fs.existsSync(stored));
  db.prepare('UPDATE hiring_documents SET stored_path=? WHERE applicant_id=?').run('/unexpected/location',aid);
  assert.equal((await call('DELETE','/api/saas/hiring/applicants/'+aid,{cookie:cookies.owner})).status,500);
  assert.ok(fs.existsSync(stored));
  db.prepare('UPDATE hiring_documents SET stored_path=? WHERE applicant_id=?').run(stored,aid);
  assert.equal((await call('DELETE', `/api/saas/hiring/applicants/${aid}`, { cookie: cookies.owner })).status, 200); assert.ok(!fs.existsSync(stored), 'uploaded file is deleted with the applicant');
  console.log('PASS support, governance, meeting permissions and recruitment');
} finally { db?.close(); await server.stop(); }
