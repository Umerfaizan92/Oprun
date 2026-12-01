import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { createDb } from './db.js';
import Database from 'better-sqlite3';
import { randomUUID, createHash } from 'node:crypto';

const ddl = readFileSync(new URL('./worker-identity-schema.sql', import.meta.url), 'utf8').trim();
const connections = new WeakMap();
const scratchConnections = new WeakSet();
export const identityDigest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');

// Unknown updates on sensitive child tables invalidate conservatively.
const tables = {
  organisations: ['id','id status'],
  workers: ['organisation_id','id organisation_id user_id status employment_type work_rights_status declared_work_status visa_subclass visa_expiry work_restrictions privacy_accepted_at self_onboarding_submitted_at vevo_status vevo_checked_at vevo_reference vevo_work_rights_expiry vevo_conditions fair_work_retain_until legal_hold'],
  memberships: ['organisation_id','organisation_id user_id role status created_at'],
  users: [null,'id status'],
  worker_compliance_requirements: ['organisation_id',null],
  worker_documents: [null,null],
  c03_subjects: ['organisation_id',null],
  c03_evidence: ['organisation_id',null],
  c03_evidence_revisions: ['organisation_id',null],
};

function inventory(db) {
  return identityDigest(['sqlite_schema','sqlite_temp_schema'].map(schema =>
    db.prepare(`SELECT name,tbl_name,sql FROM ${schema} WHERE ${schema==='sqlite_temp_schema'? '1=1' : "type='trigger'"} ORDER BY name`).all()));
}

function definitions(db) {
  const statements = ddl.split(/\n(?=CREATE )/).map(sql=>sql.trim().replace(/;$/,''));
  for (const table of ['schema','roster','roster_closed','capture','stage','publication','period','period_end','appointment','review','final','decision','case','case_event','identity','link','hold','release','retirement','privacy','case_review','case_outcome','intent']) {
    for (const action of ['UPDATE','DELETE']) statements.push(
      `CREATE TRIGGER wi_${table}_no_${action.toLowerCase()} BEFORE ${action} ON wi_${table} BEGIN SELECT raise(ABORT,'identity history immutable'); END`);
  }
  for(const table of ['clock','roster','roster_closed','capture','stage','publication','period','appointment','review','final','decision','case','case_event','identity','link','hold','release','retirement','privacy','case_review','case_outcome','intent']) {
    statements.push(`CREATE TRIGGER wi_${table}_trusted BEFORE INSERT ON wi_${table} WHEN wi_test_writer()<>1
      BEGIN SELECT raise(ABORT,'identity trusted writer required'); END`);
  }
  for(const action of ['INSERT','UPDATE','DELETE'])
    statements.push(`CREATE TRIGGER wi_disposition_trusted_${action.toLowerCase()} BEFORE ${action} ON wi_disposition
      WHEN wi_test_writer()<>1 BEGIN SELECT raise(ABORT,'identity trusted writer required'); END`);
  for (const [table,[tenant,fields]] of Object.entries(tables)) {
    const cols=db.prepare(`PRAGMA table_info(${table})`).all().map(row=>row.name);
    if (!cols.length && table.startsWith('c03_')) continue;
    if (!cols.length || tenant&&!cols.includes(tenant) || fields?.split(' ').some(field=>!cols.includes(field)))
      throw new Error('identity unsupported parent: '+table);
    const optional=table==='workers'?'data_ack_at data_ack_by data_ack_note work_location country engagement'.split(' ').filter(field=>cols.includes(field)):[];
    for (const action of ['INSERT','UPDATE','DELETE']) {
      const when=action==='UPDATE' && fields ? ' WHEN '+[...fields.split(' '),...optional].map(field=>`NEW.${field} IS NOT OLD.${field}`).join(' OR ') : '';
      const keys=field=>action==='UPDATE'?`OLD.${field},NEW.${field}`:`${action==='INSERT'?'NEW':'OLD'}.${field}`;
      let scope=tenant?keys(tenant):null;
      if(table==='users')scope=`SELECT organisation_id FROM memberships WHERE user_id IN (${keys('id')})
         UNION SELECT tenant FROM wi_period WHERE actor IN (${keys('id')})`;
      if(table==='worker_documents')scope=`SELECT organisation_id FROM workers WHERE id IN (${keys('worker_id')})`;
      const affected=' WHERE tenant IN ('+scope+')';
      let end='';
      if(action!=='INSERT' && ['users','memberships','organisations'].includes(table)) {
        const scope=table==='users'?'actor=OLD.id':table==='memberships'?
          'tenant=OLD.organisation_id AND actor=OLD.user_id':'tenant=OLD.id';
        end=` INSERT OR IGNORE INTO wi_period_end SELECT tenant,actor,generation FROM wi_period WHERE ${scope};`;
      }
      statements.push(`CREATE TRIGGER wi_track_${table}_${action.toLowerCase()} AFTER ${action} ON ${table}${when} BEGIN UPDATE wi_clock SET revision=revision+1${affected};${end} END`);
    }
  }
  return statements;
}

export function verifyWorkerIdentitySchema(db) {
  if (db.pragma('database_list').some(row=>row.name!=='main' && row.name!=='temp')) throw new Error('identity attached database unsupported');
  if (!db.pragma('foreign_keys',{simple:true}) || !db.pragma('recursive_triggers',{simple:true}))
    throw new Error('identity SQLite writer prerequisites');
  const expected=new Map(definitions(db).map(sql=>[/^CREATE \w+ (\w+)/.exec(sql)[1],sql]));
  const actual=db.prepare("SELECT name,sql FROM sqlite_schema WHERE name GLOB 'wi_*'").all();
  if (expected.size!==actual.length || actual.some(row=>expected.get(row.name)!==row.sql))
    throw new Error('identity schema drift');
  const marker=db.prepare('SELECT version,trigger_digest FROM wi_schema').all();
  if(marker.length!==1 || marker[0].version!==1 || marker[0].trigger_digest!==inventory(db))
    throw new Error('identity instrumentation uncertain');
}

// Explicit installation is limited to an empty in-memory database or a fresh scratch file this module created.
export function installWorkerIdentityTestSchema(db,{isolatedTest=false,observe=()=>{}}={}) {
  if (!isolatedTest || db.inTransaction || db.pragma('database_list').some(row=>row.name!=='main' && row.name!=='temp' || row.name==='main' && row.file && !scratchConnections.has(db)))
    throw new Error('identity isolated installation required');
  if(connections.has(db)) throw new Error('identity connection already installed');
  if(db.prepare("SELECT 1 FROM sqlite_temp_schema LIMIT 1").get())
    throw new Error('identity temporary instrumentation uncertain');
  db.transaction(()=>{
    if (db.prepare('SELECT 1 FROM organisations LIMIT 1').get()) throw new Error('identity test database must start empty');
    if (!db.prepare("SELECT 1 FROM sqlite_schema WHERE name GLOB 'wi_*'").get()) {
      for(const sql of definitions(db))db.exec(sql);
      observe('after-ddl');
      db.prepare('INSERT INTO wi_schema VALUES(1,?)').run(inventory(db));
    }
    verifyWorkerIdentitySchema(db);
    if(db.pragma('foreign_key_check').length || db.pragma('integrity_check',{simple:true})!=='ok')
      throw new Error('identity installation integrity check failed');
  }).immediate();
  registerTestWriter(db);
}
function registerTestWriter(db,observe=()=>{}) {
  let writing=false;
  db.function('wi_test_writer',()=>Number(writing));
  connections.set(db,work=>{
    if(writing || db.inTransaction) throw new Error('identity transaction nesting');
    return db.transaction(()=>{
      verifyWorkerIdentitySchema(db);
      writing=true;
      try { const result=work(); observe(); return result; } finally { writing=false; }
    }).immediate();
  });
}
export function workerIdentityTestWriter(db){return connections.get(db)}

export function openWorkerIdentityScratch(root,{isolatedTest=false}={}) {
  if(!isolatedTest)throw new Error('identity isolated scratch authorisation required');
  const directory=mkdtempSync(join(root,'oprun-worker-identity-'));
  const path=join(directory,'fixture.sqlite');
  let db;
  try {
    db=createDb(path);
    db.pragma('busy_timeout=50');
    scratchConnections.add(db);
    installWorkerIdentityTestSchema(db,{isolatedTest:true});
    const {dev,ino}=statSync(path);
    const seal=randomUUID();
    writeFileSync(join(directory,'creator.json'),JSON.stringify({pid:process.pid,dev,ino,seal}),{flag:'wx',mode:0o600});
    return {db,path,authoriseChild(child){
      if(!db.open || !child.connected)throw new Error('identity scratch IPC authorisation required');
      const ticket=randomUUID();
      child.once('message',message=>{
        if(db.open && message?.identityScratch===ticket){
          child.send({identityScratch:ticket,path,dev,ino,seal});
        }
      });
      child.send({identityScratchChallenge:ticket});
    },close(){
      if(db.open)db.close();
      rmSync(directory,{recursive:true,force:true});
    }};
  } catch(error) {
    db?.close();
    rmSync(directory,{recursive:true,force:true});
    throw error;
  }
}

// Test harness only. The creator owns the live parent IPC endpoint and supplies
// the exact fresh scratch file and inode, rather than accepting a child path.
export async function connectWorkerIdentityScratchChild({observe}={}) {
  if(!process.connected || !process.send)throw new Error('identity scratch IPC required');
  const wait=()=>new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{process.off('message',receive);reject(new Error('identity scratch IPC timeout'));},5000);
    function receive(message){clearTimeout(timer);resolve(message);}
    process.once('message',receive);
  });
  const {identityScratchChallenge:ticket}=await wait();
  if(typeof ticket!=='string')throw new Error('identity scratch challenge required');
  const reply=wait();
  process.send({identityScratch:ticket});
  const evidence=await reply;
  if(evidence?.identityScratch!==ticket || typeof evidence.path!=='string' ||
      basename(evidence.path)!=='fixture.sqlite' || !basename(dirname(evidence.path)).startsWith('oprun-worker-identity-'))
    throw new Error('identity scratch capability refused');
  const {path,dev,ino,seal}=evidence;
  const creator=JSON.parse(readFileSync(join(dirname(path),'creator.json'),'utf8'));
  if(creator.pid!==process.ppid || creator.dev!==dev || creator.ino!==ino || creator.seal!==seal)
    throw new Error('identity scratch creator not authorised');
  const file=statSync(path);
  if(!file.isFile() || file.dev!==dev || file.ino!==ino)throw new Error('identity scratch file changed');
  const db=new Database(path,{fileMustExist:true,timeout:50});
  try{
    db.pragma('foreign_keys=ON');
    db.pragma('recursive_triggers=ON');
    verifyWorkerIdentitySchema(db);
    registerTestWriter(db,observe);
    return db;
  }catch(error){db.close();throw error;}
}
