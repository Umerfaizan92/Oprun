import test from 'node:test';
import assert from 'node:assert/strict';
import {open} from './publication.mjs';
import {schema,transition} from './lifecycle.mjs';
test('relational transitions preserve case and relationship history and restrictive holds',()=>{
 const db=open(':memory:');schema(db);
 let serial=0;
 const apply=(action,c,worker,actor,target,override={})=>transition(db,{
  event:'e'+(++serial),action,c,worker,actor,target,
  caseBefore:db.prepare('SELECT id FROM cs WHERE c=?').get(c)?.id??null,
  headBefore:db.prepare('SELECT id FROM head WHERE worker=?').get(worker)?.id??null,...override});
 const deny=(...args)=>assert.throws(()=>apply(...args),/transition refused/);
 const receive=(c,w)=>apply('receive',c,w,'r');
 const state=c=>db.prepare('SELECT status FROM cs WHERE c=?').get(c)?.status;
 receive('cx','x');
 deny('distinct','cx','x','a','i');
 apply('admit','cx','x','a');
 deny('distinct','cx','x','a','i',{caseBefore:null});
 apply('distinct','cx','x','a','i');
 receive('discard','z');apply('inadmissible','discard','z','a');
 assert.equal(state('discard'),'inadmissible');
 receive('withdraw','z');apply('withdraw','withdraw','z','r');
 receive('openwithdraw','z');apply('admit','openwithdraw','z','a');apply('withdraw','openwithdraw','z','r');
 receive('cy','y');apply('admit','cy','y','a');apply('distinct','cy','y','a','j');
 receive('cz','z');apply('admit','cz','z','a');apply('continuity','cz','z','a','j');
 receive('d','x');apply('dispute','d','x','a','i');apply('join','d','x','r');apply('withdraw','d','x','r');
 assert.equal(state('d'),'open_dispute');
 assert.equal(db.prepare('SELECT count(*) n FROM outstanding').get().n,1);
 deny('reaffirm','d','x','a','i');deny('reaffirm','d','x','b','j');
 apply('reaffirm','d','x','b','i');
 receive('d2','x');apply('dispute','d2','x','b','i');deny('correct','d2','x','a','i');deny('correct','d2','x','a','missing');
 deny('supersede','cx','x','a','i');
 apply('correct','d2','x','a','j');apply('supersede','d2','x','a','i');
 apply('privacy','cz','z','p','unknown');
 assert.equal(db.prepare("SELECT count(*) n FROM reliance WHERE worker='z'").get().n,0);
 assert.throws(()=>db.exec("UPDATE case_event SET status='open'"),/immutable/);
 assert.throws(()=>db.exec("DELETE FROM link_event"),/immutable/);
 assert.equal(db.prepare('PRAGMA foreign_key_check').all().length,0);
 db.close();
});
