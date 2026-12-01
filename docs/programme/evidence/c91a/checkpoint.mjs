import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';

// Checkpoint mechanics control, separate from the timed load cells.
const root=mkdtempSync(join(process.argv[2],'c91-checkpoint-'));
try {
  for(const sync of ['NORMAL','FULL']){
    const path=join(root,sync+'.db');
    const db=new DatabaseSync(path);
    db.exec('PRAGMA journal_mode=WAL; PRAGMA wal_autocheckpoint=0; PRAGMA busy_timeout=20; PRAGMA synchronous='+sync);
    db.exec('CREATE TABLE sample(id INTEGER PRIMARY KEY, content TEXT); INSERT INTO sample VALUES(1,hex(zeroblob(2000)))');
    const reader=new DatabaseSync(path);
    reader.exec('BEGIN');
    const read=reader.prepare('SELECT length(content) n FROM sample WHERE id=1');
    assert.equal(read.get().n,4000);
    db.exec("UPDATE sample SET content=hex(zeroblob(2400)) WHERE id=1");
    const run=kind=>{
      const start=performance.now();
      const result=db.prepare('PRAGMA wal_checkpoint('+kind+')').get();
      return {elapsedMs:performance.now()-start,...result};
    };
    const pinned=run('TRUNCATE');
    assert.equal(pinned.busy,1);
    reader.exec('COMMIT');
    const released=run('TRUNCATE');
    assert.equal(released.busy,0);
    assert.equal(db.prepare('SELECT length(content) n FROM sample WHERE id=1').get().n,4800);
    console.log(JSON.stringify({node:process.version,sqlite:db.prepare('SELECT sqlite_version() v').get().v,sync,pinned,released}));
    reader.close();
    db.close();
  }
}finally{rmSync(root,{recursive:true,force:true});}
