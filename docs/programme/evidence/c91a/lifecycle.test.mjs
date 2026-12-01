import assert from 'node:assert/strict';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';

// A, R and P are adjudicator, requester and privacy executor. U/C/D/E
// describe a relationship; I/S describe a separate identity terminal state.
const edges=[
 ['U','none','receive','R','same','U','intake'],
 ['C','none','receive','R','same','C','intake'],
 ['D','open','join','R','same','D','open'],
 ['U','intake','admit','A','same','U','open'],
 ['U','open','continuity','A','different','C','resolved'],
 ['U','open','distinct','A','different','C','resolved'],
 ['C','intake','dispute','A','same','D','open'],
 ['D','open','reaffirm','A','same','C','resolved'],
 ['D','open','correct','A','different','C','resolved'],
 ['U','open','withdraw','A','same','U','withdrawn'],
 ['D','open','withdraw','R','same','D','open'],
 ['I','none','supersede','A','same','S','none'],
];
for(const head of ['U','C','D']) {
  edges.push([head,'intake','withdraw','A','same',head,'withdrawn']);
  edges.push([head,'intake','inadmissible','A','same',head,'inadmissible']);
  for(const status of ['none','intake','open','resolved','withdrawn','inadmissible'])
    edges.push([head,status,'privacy','P','same','E',status]);
}
test('CP087A relationship, case, actor and relationship-change complement',()=>{
  const db=new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE rule(h,c,e,r,m,nh,nc,PRIMARY KEY(h,c,e,r,m)) WITHOUT ROWID;
    CREATE TABLE event(h,c,e,r,m,nh,nc, requester,actor,previous,holds,dependencies,anchor);
    CREATE TRIGGER gate BEFORE INSERT ON event WHEN NOT EXISTS(
       SELECT 1 FROM rule WHERE (h,c,e,r,m,nh,nc)=(NEW.h,NEW.c,NEW.e,NEW.r,NEW.m,NEW.nh,NEW.nc))
       OR (NEW.r='A' AND NEW.requester=NEW.actor)
       OR (NEW.e IN ('reaffirm','correct') AND NEW.actor=NEW.previous)
       OR (NEW.e='supersede' AND (NEW.holds<>0 OR NEW.dependencies<>0))
       OR (NEW.e IN ('continuity','correct') AND NEW.anchor<>1)
       BEGIN SELECT raise(ABORT,'transition refused'); END;`);
  const seed=db.prepare('INSERT INTO rule VALUES(?,?,?,?,?,?,?)');
  for(const edge of edges) seed.run(...edge);
  const insert=db.prepare('INSERT INTO event VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)');
  const witnesses=['r','a','previous',0,0,1];
  const heads=['U','C','D','E','I','S'], states=['none','intake','open','resolved','withdrawn','inadmissible'];
  const events=[...new Set(edges.map(x=>x[2])),'override'];
  const byEdge=new Map(edges.map(x=>[JSON.stringify(x.slice(0,5)),x]));
  let accepted=0, refused=0;
  for(const h of heads)for(const c of states)for(const e of events)for(const r of ['A','R','P','owner'])
    for(const m of ['same','different']){
      const key=[h,c,e,r,m];
      const allowed=byEdge.get(JSON.stringify(key));
      if(allowed){insert.run(...allowed,...witnesses); accepted++;}
      else{assert.throws(()=>insert.run(...key,'C','resolved',...witnesses),/refused/); refused++;}
    }
  for(const [action,index,bad] of [
    ['reaffirm',1,'r'],['reaffirm',1,'previous'],['correct',5,0],
    ['continuity',5,0],['supersede',3,1],['supersede',4,1],
  ]){
    const edge=edges.find(x=>x[2]===action);
    assert.throws(()=>insert.run(...edge,...witnesses.with(index,bad)),/refused/);
  }
  assert.equal(db.prepare('SELECT count(*) n FROM event').get().n,accepted);
  console.log(JSON.stringify({accepted,refused,extraNegative:6}));
  db.close();
});
