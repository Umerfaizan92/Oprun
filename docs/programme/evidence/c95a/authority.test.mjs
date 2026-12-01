import test from 'node:test';
import assert from 'node:assert/strict';
import { open,atomic,digest,install,publish } from './publication.mjs';

test('trusted service issues explicitly and binds authority and immutable decision metadata',()=>{
 const db=open(':memory:');install(db);
 db.exec("INSERT INTO clock VALUES('tenant',1); INSERT INTO roster VALUES('tenant',1,'x','y');");
 db.prepare("INSERT INTO capture VALUES('tenant','fixture-published',1,1,?)").run(digest([{worker:'x',data:'y'}]));
 db.exec("INSERT INTO staged VALUES('tenant','fixture-published','x','y')");
 publish(db,'tenant','fixture-published',0);
 db.exec(`CREATE TABLE period(tenant TEXT,actor TEXT,inc INTEGER,role TEXT,PRIMARY KEY(tenant,actor,inc));
 CREATE TABLE ended(tenant TEXT,actor TEXT,inc INTEGER,PRIMARY KEY(tenant,actor,inc),FOREIGN KEY(tenant,actor,inc) REFERENCES period);
 CREATE TABLE audit(tenant TEXT,id TEXT,actor TEXT,at INTEGER,kind TEXT,details TEXT,hash TEXT,PRIMARY KEY(tenant,id));
 CREATE TABLE issuance(tenant TEXT,id TEXT,issuer TEXT,ip INTEGER,adjudicator TEXT,ap INTEGER,scope TEXT,
   at INTEGER,expires INTEGER,review INTEGER,audit TEXT,PRIMARY KEY(tenant,id),
   FOREIGN KEY(tenant,audit) REFERENCES audit,
   FOREIGN KEY(tenant,issuer,ip) REFERENCES period,FOREIGN KEY(tenant,adjudicator,ap) REFERENCES period);
 CREATE TRIGGER issuance_audit BEFORE INSERT ON issuance WHEN NOT EXISTS(
   SELECT 1 FROM audit a WHERE (a.tenant,a.id,a.actor,a.at,a.kind)=(NEW.tenant,NEW.audit,NEW.issuer,NEW.at,'issue')
     AND a.details=json_array(NEW.tenant,NEW.id,NEW.issuer,NEW.ip,NEW.adjudicator,NEW.ap,NEW.scope,NEW.at,NEW.expires,NEW.review,NEW.audit))
   BEGIN SELECT raise(ABORT,'issuance audit'); END;
 CREATE TABLE decision(tenant TEXT,id TEXT,generation INTEGER,details TEXT,audit TEXT,PRIMARY KEY(tenant,id),
   UNIQUE(tenant,generation),FOREIGN KEY(tenant,audit) REFERENCES audit);
 CREATE VIEW live AS SELECT p.* FROM period p WHERE NOT EXISTS(
   SELECT 1 FROM ended e WHERE (e.tenant,e.actor,e.inc)=(p.tenant,p.actor,p.inc));
 INSERT INTO period VALUES('tenant','owner',1,'owner'),('tenant','reviewer',1,'manager'),('tenant','requester',1,'member');`);
 for(const table of ['period','ended','audit','issuance','decision'])for(const action of ['UPDATE','DELETE'])
  db.exec(`CREATE TRIGGER protect_${table}_${action} BEFORE ${action} ON ${table} BEGIN SELECT raise(ABORT,'immutable'); END;`);
 let fixtureClock=100;
 const currentTime=()=>fixtureClock;
 const tenant='tenant';
 const live=(actor,inc,role)=>{
  const row=db.prepare('SELECT role FROM live WHERE tenant=? AND actor=? AND inc=?').get(tenant,actor,inc);
  if(!row || role && row.role!==role)throw Error('authority');
 };
 const audit=(id,actor,at,kind,details)=>{
  const body=JSON.stringify(details);
  db.prepare('INSERT INTO audit VALUES(?,?,?,?,?,?,?)').run(tenant,id,actor,at,kind,body,digest([tenant,id,actor,at,kind,body]));
 };
 const issue=(session,request)=>atomic(db,()=>{
  if(Object.keys(request).some(k=>!['id','adjudicator','ap','scope','expires','review'].includes(k)))throw Error('unexpected field');
  const at=currentTime();
  live(session.actor,session.inc,'owner');
  live(request.adjudicator,request.ap,'manager');
  if(request.scope!=='identity' || request.expires<=at || request.review<=at)throw Error('issuance bounds');
  const fields=[tenant,request.id,session.actor,session.inc,request.adjudicator,request.ap,request.scope,at,request.expires,request.review,'i:'+request.id];
  audit(fields.at(-1),session.actor,at,'issue',fields);
  db.prepare('INSERT INTO issuance VALUES(?,?,?,?,?,?,?,?,?,?,?)').run(...fields);
 });
 const decide=(session,request)=>atomic(db,()=>{
  if(Object.keys(request).some(k=>!['id','appointment','requester','rp','snapshot','result','generation'].includes(k)))throw Error('unexpected field');
  const at=currentTime();
  const g=db.prepare('SELECT * FROM issuance WHERE tenant=? AND id=?').get(tenant,request.appointment);
  if(!g || at>=Math.min(g.expires,g.review) || g.adjudicator!==session.actor || g.ap!==session.inc ||
    request.requester===session.actor || !db.prepare('SELECT 1 FROM current WHERE tenant=? AND id=?').get(tenant,request.snapshot) || request.result!=='confirmed')throw Error('authority or scope');
  live(g.issuer,g.ip,'owner');live(session.actor,session.inc,'manager');live(request.requester,request.rp);
  const details=[tenant,request.id,g.id,g.issuer,g.ip,session.actor,session.inc,request.requester,request.rp,
     request.snapshot,request.result,request.generation];
  const receipt=db.prepare('SELECT details FROM decision WHERE tenant=? AND id=?').get(tenant,request.id);
  if(receipt){
   if(receipt.details!==JSON.stringify(details))throw Error('replay mismatch');
   return 'replay';
  }
  audit('d:'+request.id,session.actor,at,'decision',[...details,at]);
  db.prepare('INSERT INTO decision VALUES(?,?,?,?,?)').run(tenant,request.id,request.generation,JSON.stringify(details),'d:'+request.id);
  return 'written';
 });
 const owner={actor:'owner',inc:1}, reviewer={actor:'reviewer',inc:1};
 const grant={id:'g',adjudicator:'reviewer',ap:1,scope:'identity',expires:150,review:125};
 assert.throws(()=>issue(reviewer,grant),/authority/);
 assert.throws(()=>issue(owner,{...grant,at:0}),/unexpected/);
 const decision={id:'d',appointment:'g',requester:'requester',rp:1,snapshot:'fixture-published',result:'confirmed',generation:1};
 assert.throws(()=>decide(reviewer,decision),/authority/);
 assert.throws(()=>issue(owner,{...grant,scope:'different'}),/bounds/);
 issue(owner,grant);
 assert.throws(()=>db.exec("INSERT INTO issuance VALUES('tenant','forged','owner',1,'reviewer',1,'identity',100,150,125,'i:g')"),/issuance audit/);
 issue(owner,{...grant,id:'expires',expires:120,review:140});
 assert.equal(decide(reviewer,decision),'written');
 assert.equal(decide(reviewer,decision),'replay');
 assert.throws(()=>decide(reviewer,{...decision,generation:2}),/replay mismatch/);
 assert.throws(()=>decide(reviewer,{...decision,rp:2}),/authority/);
 assert.throws(()=>decide(reviewer,{...decision,requester:'reviewer'}),/authority/);
 assert.throws(()=>decide(reviewer,{...decision,snapshot:'unpublished'}),/scope/);
 assert.throws(()=>decide(reviewer,{...decision,result:'substitute'}),/scope/);
 assert.throws(()=>db.exec('INSERT OR REPLACE INTO decision SELECT * FROM decision'),/immutable/);
 assert.equal(decide(reviewer,decision),'replay'); // authorization still live
 fixtureClock=120;
 assert.throws(()=>decide(reviewer,{...decision,appointment:'expires'}),/authority/);
 fixtureClock=125;
 assert.throws(()=>decide(reviewer,{...decision,at:100}),/unexpected/);
 assert.throws(()=>decide(reviewer,decision),/authority/);
 fixtureClock=110; // separate loss scenario, test-only isolated clock
 db.exec("INSERT INTO ended VALUES('tenant','owner',1); INSERT INTO period VALUES('tenant','owner',2,'owner')");
 assert.throws(()=>decide(reviewer,decision),/authority/);
 db.exec("UPDATE clock SET rev=2 WHERE tenant='tenant'");
 assert.throws(()=>decide(reviewer,decision),/authority or scope/);
 assert.equal(db.prepare("SELECT count(*) n FROM audit WHERE actor='owner' AND kind='issue'").get().n,2);
 assert.deepEqual(JSON.parse(db.prepare('SELECT details FROM decision').get().details),['tenant','d','g','owner',1,'reviewer',1,'requester',1,'fixture-published','confirmed',1]);
 db.close();
});
