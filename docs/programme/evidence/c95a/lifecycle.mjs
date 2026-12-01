import { atomic } from './publication.mjs';

export function schema(db){
 db.exec(`CREATE TABLE actor(id TEXT PRIMARY KEY,role TEXT);
 CREATE TABLE worker(id TEXT PRIMARY KEY,privacy TEXT NOT NULL CHECK(privacy IN ('known','unknown','suppressed')));
 CREATE TABLE identity(id TEXT PRIMARY KEY);
 CREATE TABLE retirement(id TEXT PRIMARY KEY REFERENCES identity,actor TEXT REFERENCES actor);
 CREATE TABLE cases(id TEXT PRIMARY KEY,worker TEXT REFERENCES worker,requester TEXT REFERENCES actor);
 CREATE TABLE case_event(id TEXT PRIMARY KEY,c TEXT REFERENCES cases,n INTEGER,status TEXT,action TEXT,actor TEXT REFERENCES actor,UNIQUE(c,n));
 CREATE TABLE link_event(id TEXT PRIMARY KEY,worker TEXT REFERENCES worker,n INTEGER,state TEXT,i TEXT REFERENCES identity,actor TEXT REFERENCES actor,UNIQUE(worker,n));
 CREATE TABLE holds(c TEXT REFERENCES cases,i TEXT REFERENCES identity,PRIMARY KEY(c,i));
 CREATE TABLE releases(c TEXT,i TEXT,actor TEXT REFERENCES actor,PRIMARY KEY(c,i),FOREIGN KEY(c,i) REFERENCES holds);
 CREATE VIEW outstanding AS SELECT c,i FROM holds EXCEPT SELECT c,i FROM releases;
 CREATE VIEW head AS SELECT e.* FROM link_event e WHERE n=(SELECT max(n) FROM link_event WHERE worker=e.worker);
 CREATE VIEW reliance AS SELECT h.* FROM head h JOIN worker w ON w.id=h.worker WHERE h.state='C'
   AND w.privacy='known' AND NOT EXISTS(SELECT 1 FROM outstanding WHERE i=h.i)
   AND NOT EXISTS(SELECT 1 FROM retirement WHERE id=h.i);
 CREATE VIEW cs AS SELECT e.* FROM case_event e WHERE n=(SELECT max(n) FROM case_event WHERE c=e.c);
 INSERT INTO actor VALUES('r','requester'),('a','adjudicator'),('b','adjudicator'),('p','privacy'),('o','coordinator');
 INSERT INTO worker VALUES('x','known'),('y','known'),('z','known');`);
 for(const t of ['identity','retirement','cases','case_event','link_event','holds','releases'])for(const op of ['UPDATE','DELETE'])
  db.exec(`CREATE TRIGGER immutable_${t}_${op} BEFORE ${op} ON ${t} BEGIN SELECT raise(ABORT,'immutable'); END;`);
}
export function transition(db,{event,action,c,worker,actor,caseBefore,headBefore,target}){
 return atomic(db,()=>{
  const q=(sql,...params)=>db.prepare(sql).get(...params);
  const role=q('SELECT role FROM actor WHERE id=?',actor)?.role;
  const subject=q('SELECT * FROM worker WHERE id=?',worker);
  const h=q('SELECT * FROM head WHERE worker=?',worker);
  const k=q('SELECT cases.*,cs.status,cs.n,cs.id AS last FROM cases JOIN cs ON cs.c=cases.id WHERE cases.id=?',c);
  const state=h?.state??'U';
  const fail=()=>{throw Error('transition refused')};
  if(!subject || (h?.id??null)!==headBefore || (k?.last??null)!==caseBefore || k && k.worker!==worker)fail();
  const adjudicate=()=>{if(role!=='adjudicator'||actor===k?.requester)fail()};
  const status=value=>db.prepare('INSERT INTO case_event VALUES(?,?,?,?,?,?)').run(event,c,(k?.n??0)+1,value,action,actor);
  const link=(value,i)=>db.prepare('INSERT INTO link_event VALUES(?,?,?,?,?,?)').run(event,worker,(h?.n??0)+1,value,i,actor);
  const anchor=i=>q('SELECT 1 FROM reliance WHERE i=? AND worker<>?',i,worker);
  const known=()=>{if(subject.privacy!=='known')fail()};
  switch(action){
   case 'receive':
    if(role!=='requester'||k||!['U','C'].includes(state))fail();
    db.prepare('INSERT INTO cases VALUES(?,?,?)').run(c,worker,actor);status('intake');break;
   case 'join':
    if(role!=='requester'||k?.status!=='open_dispute'||state!=='D')fail();
    status(k.status);break;
   case 'admit':
    adjudicate();if(k?.status!=='intake'||state!=='U')fail();
    status('open');break;
   case 'inadmissible':
    adjudicate();if(k?.status!=='intake')fail();
    status('inadmissible');break;
   case 'withdraw':
    if(actor!==k?.requester||!['intake','open','open_dispute'].includes(k.status))fail();
    status(k.status==='open_dispute'?'open_dispute':'withdrawn');break;
   case 'distinct':
   case 'continuity':
    adjudicate();known();if(k?.status!=='open'||state!=='U')fail();
    if(action==='distinct')db.prepare('INSERT INTO identity VALUES(?)').run(target);
    else if(!anchor(target))fail();
    link('C',target);status('resolved');break;
   case 'dispute':
    adjudicate();if(k?.status!=='intake'||state!=='C'||target!==h.i)fail();
    db.prepare('INSERT INTO holds VALUES(?,?)').run(c,h.i);
    link('D',h.i);status('open_dispute');break;
   case 'reaffirm':
   case 'correct': {
    adjudicate();known();if(k?.status!=='open_dispute'||state!=='D'||!q('SELECT 1 FROM outstanding WHERE c=? AND i=?',c,h.i))fail();
    const previous=q('SELECT actor FROM link_event WHERE worker=? AND n=?',worker,h.n-1);
    if(previous?.actor===actor||(action==='reaffirm'?target!==h.i:target===h.i||!anchor(target)))fail();
    db.prepare('INSERT INTO releases VALUES(?,?,?)').run(c,h.i,actor);
    link('C',target);status('resolved');break;
   }
   case 'supersede':
    adjudicate();if(k?.status!=='resolved'||q('SELECT 1 FROM head WHERE i=?',target)||q('SELECT 1 FROM outstanding WHERE i=?',target))fail();
    db.prepare('INSERT INTO retirement VALUES(?,?)').run(target,actor);status(k.status);break;
   case 'privacy':
    if(role!=='privacy'||!['unknown','suppressed'].includes(target)||subject.privacy==='suppressed')fail();
    db.prepare('UPDATE worker SET privacy=? WHERE id=?').run(target,worker);
    link('E',h?.i??null);if(k)status(k.status);break;
   default:fail();
  }
 });
}
