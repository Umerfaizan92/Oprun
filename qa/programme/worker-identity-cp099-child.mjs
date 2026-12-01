import {connectWorkerIdentityScratchChild} from '../../src/worker-identity-schema.js';
import {createWorkerIdentityService} from '../../src/worker-identity.js';

const {actor,method,args,interrupt}=JSON.parse(process.argv[2]);
const db=await connectWorkerIdentityScratchChild({observe(){
 if(interrupt) {
  process.send({beforeCommit:true},()=>{
   // Separate the IPC flush from the synchronous transaction suspension.
  });
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,10000);
  throw Error('interrupt marker timed out');
 }
}});
const identity=createWorkerIdentityService(db,{enabled:true,
 authenticatedContext:()=>({session_id:actor,user_id:actor,organisation_id:'t'}),
 readiness:()=>({writerCoverage:true,privacy:true,recovery:true})});
process.send({ready:true});
process.once('message',()=>{
 let result;
 try{result={ok:true,value:identity[method](args)}}
 catch(error){result={ok:false,error:error.message}}
 db.close();
 process.send(result,()=>process.disconnect());
});
