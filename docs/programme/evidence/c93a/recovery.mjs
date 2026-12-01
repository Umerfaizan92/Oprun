import { DatabaseSync } from 'node:sqlite';
import { fork } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync,mkdirSync,copyFileSync,rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const [rootArg,arg,boundary]=process.argv.slice(2);
if(rootArg==='child'){
  const journal=new DatabaseSync(join(arg,'journal.db'));
  const work=new DatabaseSync(join(arg,'work.db'));
  journal.exec("INSERT INTO action VALUES(2,'suppress',0)");
  if(boundary==='after_commit') work.exec('UPDATE state SET generation=2,suppressed=1,positive=0');
  process.send('ready');
  process.on('message',()=>assert.fail('parent should interrupt'));
}else{
  const root=mkdtempSync(join(rootArg,'c93-recovery-'));
  try {
    for(const boundary of ['after_intent','after_commit'])for(let trial=1;trial<=10;trial++){
      const dir=join(root,boundary+trial);
      mkdirSync(dir);
      let db=new DatabaseSync(join(dir,'work.db'));
      db.exec('CREATE TABLE state(generation INTEGER,suppressed INTEGER,positive INTEGER); INSERT INTO state VALUES(1,0,1)');
      db.close();
      copyFileSync(join(dir,'work.db'),join(dir,'backup.db'));
      const journal=new DatabaseSync(join(dir,'journal.db'));
      journal.exec('CREATE TABLE action(generation INTEGER PRIMARY KEY,type TEXT,sealed INTEGER)');
      const child=fork(fileURLToPath(import.meta.url),['child',dir,boundary],{stdio:['ignore','inherit','inherit','ipc']});
      const exit=once(child,'exit');
      assert.deepEqual((await once(child,'message')).slice(0,1),['ready']);
      child.kill('SIGKILL');
      assert.equal((await exit)[1],'SIGKILL');
      db=new DatabaseSync(join(dir,'work.db'));
      let current=db.prepare('SELECT * FROM state').get();
      assert.equal(current.generation,boundary==='after_commit'?2:1);
      db.close();
      copyFileSync(join(dir,'backup.db'),join(dir,'restored.db'));
      const restored=new DatabaseSync(join(dir,'restored.db'));
      const allows=(state,frontier,privacyKnown)=>privacyKnown && frontier?.sealed===1 &&
        state.generation===frontier.generation && state.suppressed===0 && state.positive===1;
      const action=journal.prepare('SELECT * FROM action').get();
      const restoredBefore=restored.prepare('SELECT * FROM state').get();
      assert.equal(allows(restoredBefore,action,true),false);
      assert.equal(allows(restoredBefore,null,false),false);
      restored.prepare('UPDATE state SET generation=?,suppressed=1,positive=0 WHERE generation<?').run(action.generation,action.generation);
      const after=restored.prepare('SELECT * FROM state').get();
      assert.equal(after.suppressed,1);
      assert.equal(allows(after,{...action,sealed:1},true),false);
      restored.close();
      journal.close();
      console.log(JSON.stringify({node:process.version,boundary,trial,signal:'SIGKILL',current,restoredBefore,action,after}));
    }
  }finally{rmSync(root,{recursive:true,force:true});}
}
