import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { exportSynthetic, fixtureSchema } from './fixtures/be06-export.mjs';

const [mode,source,scratch,quantity]=process.argv.slice(2);
if(mode==='paged' || mode==='materialised') {
  const writer=new Database(source,{fileMustExist:true});
  const start=performance.now();
  let outputBytes, temporaryBytes, writerMs=null, counts;
  try {
    if(mode==='paged') {
      const exportResult=exportSynthetic({source,scratch,tenant:'fixture-local',authorize:()=>true,onPage(){
        if(writerMs!==null) return;
        const before=performance.now();
        writer.prepare("INSERT INTO fixture_jobs VALUES ('fixture-local',?,1,500)").run(Number(quantity)+1);
        writerMs=performance.now()-before;
      }});
      try {
        counts=exportResult.manifest.counts;
        outputBytes=temporaryBytes=statSync(exportResult.file).size;
        assert.equal(exportResult.bytes,outputBytes);
        assert.equal(writer.prepare("SELECT COUNT(*) n FROM fixture_jobs WHERE tenant='fixture-local'").get().n,counts.jobs+1);
      } finally {exportResult.dispose();}
    } else {
      const customers=writer.prepare("SELECT id,name FROM fixture_customers WHERE tenant='fixture-local' ORDER BY id").all();
      const jobs=writer.prepare("SELECT id,customer_id,amount_cents FROM fixture_jobs WHERE tenant='fixture-local' ORDER BY id").all();
      outputBytes=Buffer.byteLength(JSON.stringify({customers,jobs}));
      temporaryBytes=0;
      counts={customers:customers.length,jobs:jobs.length};
    }
    assert.deepEqual(counts,{customers:Number(quantity),jobs:Number(quantity)});
    console.log(JSON.stringify({mode,records:Number(quantity)*2,counts,elapsed_ms:performance.now()-start,
      peak_rss_kib:process.resourceUsage().maxRSS,temporary_bytes:temporaryBytes,output_bytes:outputBytes,writer_ms:writerMs}));
  } finally {writer.close();}
} else {
  for(const records of [100,1000,10000,100000]) {
    const dir=mkdtempSync(join(tmpdir(),'be06-volume-'));
    try {
      const file=join(dir,'fixture.sqlite'), db=new Database(file);
      try {
        db.pragma('journal_mode=WAL');
        db.pragma('foreign_keys=ON');
        db.exec(fixtureSchema);
        const insertCustomer=db.prepare('INSERT INTO fixture_customers VALUES (?,?,?,?)');
        const insertJob=db.prepare('INSERT INTO fixture_jobs VALUES (?,?,?,?)');
        db.transaction(()=>{
          for(let id=1;id<=records/2;id++) {
            insertCustomer.run('fixture-local',id,'Synthetic customer '+id,'Omitted');
            insertJob.run('fixture-local',id,id,12345);
          }
          insertCustomer.run('fixture-foreign',1,'Foreign synthetic customer','Omitted');
          insertJob.run('fixture-foreign',1,1,99999);
        })();
      } finally {db.close();}
      for(const profile of ['materialised','paged']){
        const child=spawnSync(process.execPath,[new URL(import.meta.url).pathname,profile,file,dir,String(records/2)],{encoding:'utf8'});
        assert.equal(child.status,0,child.stderr);
        process.stdout.write(child.stdout);
      }
    } finally {rmSync(dir,{recursive:true,force:true});}
  }
}
