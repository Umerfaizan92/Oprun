import {atomic} from './publication.mjs';
export function component(db,start){
 return db.prepare(`WITH RECURSIVE reach(c) AS (VALUES(?) UNION SELECT b.c FROM reach
   JOIN hold a ON a.c=reach.c JOIN hold b ON b.i=a.i
   WHERE NOT EXISTS(SELECT 1 FROM resolved r WHERE r.c=b.c))
   SELECT c FROM reach ORDER BY c`).all(start).map(r=>r.c);
}
export function resolve(db,{seed,cases,revision,actor}){
 return atomic(db,()=>{
  if(!db.prepare("SELECT 1 FROM actor WHERE id=? AND role='adjudicator'").get(actor))throw Error('adjudicator required');
  if(db.prepare('SELECT revision FROM clock').get().revision!==revision ||
     db.prepare('SELECT 1 FROM resolved WHERE c=?').get(seed) ||
     JSON.stringify(component(db,seed))!==JSON.stringify(cases))throw Error('component changed');
  for(const c of cases){
   db.prepare('INSERT INTO resolved VALUES(?,?,?)').run(c,actor,revision);
   db.prepare('INSERT INTO release SELECT c,i,? FROM hold WHERE c=?').run(actor,c);
  }
  db.exec('UPDATE clock SET revision=revision+1');
 });
}
