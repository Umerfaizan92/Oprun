import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';

const root=mkdtempSync(join(process.argv[2],'c91-storage-'));
const hash=text=>createHash('sha256').update(text).digest('hex');
const size=200;
try {
  for(const ratio of [.1,1,10]) for(const model of ['A','B1','B2']) {
    const file=join(root,'s.db'), db=new DatabaseSync(file);
    db.exec(`CREATE TABLE roster(worker TEXT PRIMARY KEY,engagement TEXT,evidence TEXT,revision TEXT,policy TEXT) WITHOUT ROWID;
      CREATE TABLE version(id INTEGER PRIMARY KEY, digest TEXT);
      CREATE TABLE stored(version INTEGER, worker TEXT,engagement TEXT,evidence TEXT,revision TEXT,policy TEXT,
        PRIMARY KEY(version,worker)) WITHOUT ROWID;
      CREATE INDEX worker_history ON stored(worker,version);
      CREATE TABLE decision(id INTEGER PRIMARY KEY,capture INTEGER);`);
    const put=db.prepare('INSERT INTO roster VALUES(?,?,?,?,?)');
    const roster=[];
    for(let i=0;i<size;i++){
      const worker=hash('worker:'+i).slice(0,32);
      roster.push(worker);
      put.run(worker,hash('engagement:'+i).slice(0,32),hash('evidence:'+i),hash('revision:'+i),hash('policy').slice(0,24));
    }
    const change=db.prepare('UPDATE roster SET revision=? WHERE worker=?');
    const copy=db.prepare('INSERT INTO stored SELECT ?, * FROM roster');
    const delta=db.prepare('INSERT INTO stored SELECT ?, * FROM roster WHERE worker=?');
    const pin=db.prepare('INSERT INTO version VALUES(?,?)');
    const decide=db.prepare('INSERT INTO decision VALUES(?,?)');
    let decisions=0, versions=0, unreferenced=0;
    if(model==='B2') copy.run(0);
    for(let day=1;day<=365;day++){
      db.exec('BEGIN');
      for(let tick=0;tick<48;tick++){
        // Half-hour steps model one material edit per step (1% of 200 per hour).
        const step=(day-1)*48+tick+1;
        const worker=roster[step%size];
        change.run(hash('change:'+step),worker);
        if(model==='B2') delta.run(step,worker);
        // Target ~20 decisions per 30 days. The selected ratio controls how
        // often the simulation captures a version versus completes a decision.
        const capturesPerDay=(2/3)/ratio;
        if(Math.floor(step*capturesPerDay/48)===Math.floor((step-1)*capturesPerDay/48)) continue;
        versions++;
        pin.run(step,hash('version:'+step));
        const count=ratio===.1 ? (versions%10===0 ? 1 : 0) : ratio;
        if(!count) unreferenced++;
        if(model==='B1') copy.run(step);
        for(let i=0;i<count;i++){
          decisions++;
          if(model==='A') copy.run(decisions);
          decide.run(decisions,model==='A'?decisions:step);
        }
      }
      db.exec('COMMIT');
      if([30,90,365].includes(day)){
        const objects=db.prepare('SELECT name,sum(payload) payload,sum(pgsize) allocation FROM dbstat GROUP BY name ORDER BY name').all();
        console.log(JSON.stringify({node:process.version,sqlite:db.prepare('SELECT sqlite_version() v').get().v,ratio,model,
          day,workers:size,churn:day*48,versions,unreferenced,decisions,physical:statSync(file).size,
          bytesPerDecision:decisions ? statSync(file).size/decisions : null,objects}));
      }
    }
    db.close();
    rmSync(file);
  }
} finally { rmSync(root,{recursive:true,force:true}); }
