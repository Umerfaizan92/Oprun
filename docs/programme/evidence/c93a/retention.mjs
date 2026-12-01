import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { mkdtempSync,rmSync,statSync } from 'node:fs';
import { join } from 'node:path';

const root=mkdtempSync(join(process.argv[2],'c93-retention-'));
const hash=s=>createHash('sha256').update(s).digest('hex');
const roster=Array.from({length:200},(_,i)=>[hash('w'+i).slice(0,32),hash('e'+i).slice(0,32),hash('id'+i),hash('r'+i),hash('policy').slice(0,24)]);
try{
 for(const ratio of [.1,1,10])for(const model of ['A','B1'])for(const policy of ['all','referenced']){
   // Each checkpoint is a fresh database to avoid conflating retained content with freelist history.
   for(const day of [30,90,365]){
     const path=join(root,'data.db'),db=new DatabaseSync(path);
     db.exec(`CREATE TABLE capture(id INTEGER PRIMARY KEY, version INTEGER, status TEXT);
       CREATE TABLE roster(capture INTEGER,worker TEXT,engagement TEXT,evidence TEXT,rev TEXT,policy TEXT,
         PRIMARY KEY(capture,worker)) WITHOUT ROWID;
       CREATE INDEX roster_worker ON roster(worker,capture);
       CREATE TABLE assessment(id INTEGER PRIMARY KEY,version INTEGER,status TEXT,capture INTEGER);`);
     const capture=db.prepare('INSERT INTO capture VALUES(?,?,?)');
     const put=db.prepare('INSERT INTO roster VALUES(?,?,?,?,?,?)');
     const assessment=db.prepare('INSERT INTO assessment VALUES(?,?,?,?)');
     let caps=0,assessments=0,completed=0,open=0,closed=0,unreferenced=0;
     const versions=Math.floor(day*(2/3)/ratio);
     db.exec('BEGIN');
     for(let version=1;version<=versions;version++){
       const statuses=ratio===.1 ?
         [version%10===0?'completed':version===versions?'open':version%2===0?'abandoned':'refreshed']
         :Array(ratio).fill('completed');
       let shared;
       for(const status of statuses){
         if(status==='completed')completed++;
         else if(status==='open')open++;
         else closed++;
         const retained=policy==='all'||['completed','open'].includes(status);
         let cap=null;
         if(retained){
           cap=model==='B1'&&shared?shared:++caps;
           if(cap!==shared){
             capture.run(cap,version,status);
             if(!['completed','open'].includes(status))unreferenced++;
             const step=Math.ceil(version*72*ratio);
             const modified=(step-1)%roster.length;
             for(const [index,row] of roster.entries())
               put.run(cap,...(index===modified?row.with(3,hash('tick'+step)):row));
             if(model==='B1')shared=cap;
           }
         }
         assessment.run(++assessments,version,status,cap);
       }
     }
     db.exec('COMMIT');
     const perStatus=db.prepare(`SELECT CASE WHEN c.status IN ('completed','open') THEN 'referenced' ELSE 'unreferenced' END AS kind,
       sum(length(r.worker)+length(r.engagement)+length(r.evidence)+length(r.rev)+length(r.policy)) textBytes
       FROM roster r JOIN capture c ON r.capture=c.id GROUP BY kind`).all();
     console.log(JSON.stringify({node:process.version,model,ratio,policy,day,versions,assessments,completed,open,closed,caps,unreferenced,
       physical:statSync(path).size,perStatus,objects:db.prepare('SELECT name,sum(pgsize) allocated,sum(payload) payload FROM dbstat GROUP BY name').all()}));
     db.close();rmSync(path);
   }
 }
}finally{rmSync(root,{recursive:true,force:true});}
