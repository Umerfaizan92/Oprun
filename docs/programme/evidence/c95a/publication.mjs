import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
export const digest=rows=>createHash('sha256').update(JSON.stringify(rows)).digest('hex');
export function open(path){
 const db=new DatabaseSync(path);
 db.exec('PRAGMA busy_timeout=50; PRAGMA foreign_keys=ON; PRAGMA recursive_triggers=ON');
 return db;
}
export function atomic(db,fn){
 db.exec('BEGIN IMMEDIATE');
 try{const result=fn();db.exec('COMMIT');return result}
 catch(error){db.exec('ROLLBACK');throw error}
}
export function install(db){
 db.exec(`PRAGMA journal_mode=WAL;
 CREATE TABLE roster(tenant TEXT, rev INTEGER, worker TEXT, data TEXT, PRIMARY KEY(tenant,rev,worker));
 CREATE TABLE clock(tenant TEXT PRIMARY KEY, rev INTEGER NOT NULL);
 CREATE TABLE capture(tenant TEXT,id TEXT,rev INTEGER NOT NULL,n INTEGER NOT NULL,digest TEXT NOT NULL,PRIMARY KEY(tenant,id));
 CREATE TABLE staged(tenant TEXT,id TEXT,worker TEXT,data TEXT,PRIMARY KEY(tenant,id,worker),
   FOREIGN KEY(tenant,id) REFERENCES capture);
 CREATE TABLE publication(tenant TEXT,seq INTEGER,id TEXT,PRIMARY KEY(tenant,seq),UNIQUE(tenant,id),
   FOREIGN KEY(tenant,id) REFERENCES capture);
 CREATE VIEW published AS SELECT s.* FROM staged s JOIN publication p USING(tenant,id);
 CREATE VIEW current AS SELECT p.* FROM publication p JOIN capture c USING(tenant,id) JOIN clock k USING(tenant)
   WHERE c.rev=k.rev AND p.seq=(SELECT max(seq) FROM publication WHERE tenant=p.tenant);
 CREATE TRIGGER publication_order BEFORE INSERT ON publication WHEN
   NEW.seq<>(SELECT coalesce(max(seq),0)+1 FROM publication WHERE tenant=NEW.tenant)
    OR NOT EXISTS(SELECT 1 FROM capture c JOIN clock k USING(tenant)
       WHERE (c.tenant,c.id,c.rev)=(NEW.tenant,NEW.id,k.rev))
   BEGIN SELECT raise(ABORT,'publication order'); END;
 CREATE TRIGGER stop_append BEFORE INSERT ON staged WHEN EXISTS(
   SELECT 1 FROM publication WHERE (tenant,id)=(NEW.tenant,NEW.id))
   BEGIN SELECT raise(ABORT,'published immutable'); END;`);
 for(const table of ['roster','capture','staged','publication'])for(const action of ['UPDATE','DELETE'])
  db.exec(`CREATE TRIGGER protect_${table}_${action} BEFORE ${action} ON ${table} BEGIN SELECT raise(ABORT,'immutable'); END;`);
}
export function publish(db,tenant,id,observed,interrupt=false){
 return atomic(db,()=>{
  const c=db.prepare('SELECT * FROM capture WHERE tenant=? AND id=?').get(tenant,id);
  const clock=db.prepare('SELECT rev FROM clock WHERE tenant=?').get(tenant);
  const latest=db.prepare('SELECT coalesce(max(seq),0) n FROM publication WHERE tenant=?').get(tenant).n;
  if(!c || !clock || c.rev!==clock.rev || latest!==observed)throw Error('stale publication');
  const rows=db.prepare('SELECT worker,data FROM staged WHERE tenant=? AND id=? ORDER BY worker').all(tenant,id);
  const roster=db.prepare('SELECT worker,data FROM roster WHERE tenant=? AND rev=? ORDER BY worker').all(tenant,c.rev);
  if(!rows.length || rows.length!==c.n || digest(rows)!==c.digest || digest(rows)!==digest(roster))throw Error('invalid roster');
  db.prepare('INSERT INTO publication VALUES(?,?,?)').run(tenant,latest+1,id);
  if(interrupt)throw Error('interrupted');
  return latest+1;
 });
}
