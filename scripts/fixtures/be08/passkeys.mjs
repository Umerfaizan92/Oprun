// Loopback-only staging fixture. No application route or bootstrap imports this module.
import { createHash, randomBytes } from 'node:crypto';
import {
  generateAuthenticationOptions, generateRegistrationOptions,
  verifyAuthenticationResponse, verifyRegistrationResponse
} from '@simplewebauthn/server';

const hash = value => createHash('sha256').update(value).digest('hex');
const secret = () => randomBytes(32).toString('base64url');
const token = value => typeof value === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value);
const rpID = 'localhost';
const fixtureId = /^fixture-[a-z0-9-]{1,80}$/;

export function createPasskeyFixture(db, { origin, clock }) {
  if (!/^https?:\/\/localhost:\d+$/.test(origin) ||
      db.prepare("SELECT 1 FROM sqlite_schema WHERE name IN ('organisations','platform_users')").get())
    throw new Error('Expected isolated loopback identity fixture');
  db.exec(`
    CREATE TABLE person(id TEXT PRIMARY KEY, realm TEXT, tenant TEXT, role TEXT, active INTEGER DEFAULT 1,
      generation INTEGER DEFAULT 1, bootstrap TEXT, bootstrap_expires INTEGER);
    CREATE TABLE passkey(id TEXT PRIMARY KEY, person TEXT NOT NULL, public_key BLOB, counter INTEGER,
      device_type TEXT, backed_up INTEGER, revoked INTEGER DEFAULT 0);
    CREATE TABLE challenge(id TEXT PRIMARY KEY, person TEXT NOT NULL, purpose TEXT NOT NULL,
      value TEXT NOT NULL, binding TEXT, generation INTEGER NOT NULL, expires INTEGER NOT NULL,
      request TEXT, revision INTEGER, used INTEGER DEFAULT 0);
    CREATE TABLE human_session(hash TEXT PRIMARY KEY, person TEXT NOT NULL, generation INTEGER NOT NULL,
      credential TEXT NOT NULL, issued INTEGER NOT NULL, expires INTEGER NOT NULL);
    CREATE TABLE recovery_referral(hash TEXT PRIMARY KEY, person TEXT, generation INTEGER, expires INTEGER, claimed INTEGER DEFAULT 0);
    CREATE TABLE approval_request(id TEXT PRIMARY KEY, requester TEXT, tenant TEXT, realm TEXT,
      revision INTEGER, expires INTEGER);
    CREATE TABLE approval(request TEXT PRIMARY KEY, actor TEXT, credential TEXT, revision INTEGER, ceremony TEXT, at INTEGER, generation INTEGER);
    CREATE TABLE history(id INTEGER PRIMARY KEY, actor TEXT, action TEXT, credential TEXT, at INTEGER);
  `);
  for (const [table, key] of [['approval','request'],['history','id']]) {
    for (const op of ['UPDATE','DELETE','INSERT']) db.exec(`
      CREATE TRIGGER fixture_${table}_${op} BEFORE ${op} ON ${table}
      ${op === 'INSERT' ? `WHEN EXISTS(SELECT 1 FROM ${table} WHERE ${key}=NEW.${key})` : ''}
      BEGIN SELECT RAISE(ABORT,'Fixture history is immutable'); END`);
  }
  const getPerson = db.prepare('SELECT * FROM person WHERE id=? AND active=1');
  const activeKeys = db.prepare('SELECT id FROM passkey WHERE person=? AND revoked=0 ORDER BY id');
  const credential = db.prepare('SELECT * FROM passkey WHERE id=? AND person=? AND revoked=0');
  const history = db.prepare('INSERT INTO history(actor,action,credential,at) VALUES (?,?,?,?)');
  const session = (value) => token(value) && db.prepare(`SELECT s.* FROM human_session s JOIN person p
    ON p.id=s.person AND p.active=1 AND p.generation=s.generation JOIN passkey k ON k.id=s.credential
    AND k.person=p.id AND k.revoked=0 WHERE s.hash=? AND s.expires>?`).get(hash(value),clock());
  const freshSession = (value,id) => {
    const found=session(value);
    return found?.person===id && clock()-found.issued<=60_000;
  };
  const requests = db.prepare('SELECT * FROM approval_request WHERE id=?');
  const canApprove = (person,request,revision) => request && request.revision===revision && request.expires>clock() &&
    person.role==='approver' && person.id!==request.requester && person.realm===request.realm && person.tenant===request.tenant;
  const authorises = (person,purpose,authority) => purpose === 'register'
    ? (token(authority) && person.bootstrap===hash(authority) && (person.bootstrap_expires==null || person.bootstrap_expires>clock()) && !activeKeys.all(person.id).length) || freshSession(authority,person.id)
    : purpose === 'authenticate' || (purpose === 'approve' && freshSession(authority,person.id));
  async function begin({id,purpose,authority,request=null,revision=null}) {
    const p=getPerson.get(id);
    if(!p || !authorises(p,purpose,authority) ||
      (purpose==='approve' && !canApprove(p,requests.get(request),revision))) return null;
    const ids=activeKeys.all(id);
    const options = purpose==='register'
      ? await generateRegistrationOptions({rpName:'Oprun synthetic',rpID,userID:Buffer.from(id),userName:id,
          attestationType:'none',excludeCredentials:ids,authenticatorSelection:{residentKey:'required',userVerification:'required'}})
      : await generateAuthenticationOptions({rpID,allowCredentials:ids,userVerification:'required'});
    const handle=secret();
    db.prepare('INSERT INTO challenge VALUES (?,?,?,?,?,?,?,?,?,0)').run(handle,id,purpose,options.challenge,
      purpose==='authenticate'?null:hash(authority),p.generation,clock()+60_000,request,revision);
    return {handle,options};
  }
  const take=db.transaction((id,handle,authority)=>{
    const c=db.prepare('SELECT * FROM challenge WHERE id=? AND person=? AND used=0 AND expires>?').get(handle,id,clock());
    const p=getPerson.get(id);
    if(!c || !p || p.generation!==c.generation || !authorises(p,c.purpose,authority) ||
      (c.binding!==null && (!token(authority) || hash(authority)!==c.binding))) return null;
    db.prepare('UPDATE challenge SET used=1 WHERE id=?').run(handle);
    return c;
  });
  const persist=db.transaction((c,response,verified,authority,previous)=>{
    const p=getPerson.get(c.person);
    if(!p || p.generation!==c.generation || c.expires<=clock() || !authorises(p,c.purpose,authority)) return null;
    if(c.purpose==='register') {
      const info=verified.registrationInfo, key=info.credential;
      if(db.prepare('SELECT 1 FROM passkey WHERE id=?').get(key.id)) return null;
      db.prepare('INSERT INTO passkey VALUES (?,?,?,?,?,?,0)').run(key.id,p.id,Buffer.from(key.publicKey),key.counter,
        info.credentialDeviceType,Number(info.credentialBackedUp));
      db.prepare('UPDATE person SET bootstrap=NULL,bootstrap_expires=NULL WHERE id=?').run(p.id);
      history.run(p.id,'enrol',key.id,clock());
      return {credential:key.id};
    }
    const current=credential.get(response.id,p.id), info=verified.authenticationInfo;
    if(!current || current.counter!==previous.counter || current.device_type!==info.credentialDeviceType) return null;
    if(c.purpose==='approve' && (!canApprove(p,requests.get(c.request),c.revision) ||
      db.prepare('SELECT 1 FROM approval WHERE request=?').get(c.request))) return null;
    db.prepare('UPDATE passkey SET counter=?,backed_up=? WHERE id=?').run(info.newCounter,Number(info.credentialBackedUp),current.id);
    if(c.purpose==='approve') {
      db.prepare('INSERT INTO approval VALUES (?,?,?,?,?,?,?)').run(c.request,p.id,current.id,c.revision,c.id,clock(),p.generation);
      return {approved:true};
    }
    const value=secret();
    db.prepare('INSERT INTO human_session VALUES (?,?,?,?,?,?)').run(hash(value),p.id,p.generation,current.id,clock(),clock()+300_000);
    history.run(p.id,'authenticate',current.id,clock());
    return {session:value};
  });
  async function finish({id,handle,response,authority}) {
    const c=take.immediate(id,handle,authority);
    if(!c || !response) return null;
    const expected={response,expectedChallenge:c.value,expectedOrigin:origin,expectedRPID:rpID,requireUserVerification:true};
    let verified, previous;
    try {
      if(c.purpose==='register') verified=await verifyRegistrationResponse(expected);
      else {
        previous=credential.get(response.id,id);
        const handle=response.response?.userHandle;
        if(!previous || (handle != null && handle!==Buffer.from(id).toString('base64url'))) return null;
        verified=await verifyAuthenticationResponse({...expected,credential:{id:previous.id,
          publicKey:previous.public_key,counter:previous.counter}});
      }
    } catch { return null; }
    return verified.verified ? persist.immediate(c,response,verified,authority,previous) : null;
  }
  const revoke=db.transaction((id,value)=>{
    const active=session(value);
    if(!active || !freshSession(value,active.person) || active.credential===id || !credential.get(id,active.person) ||
      activeKeys.all(active.person).length<2) return false;
    db.prepare('UPDATE passkey SET revoked=1 WHERE id=?').run(id);
    db.prepare('UPDATE person SET generation=generation+1 WHERE id=?').run(active.person);
    history.run(active.person,'revoke_and_invalidate_sessions',id,clock());
    return true;
  });
  const issueReferral=db.transaction(value=>{
    const active=session(value);
    if(!active || !freshSession(value,active.person)) return null;
    const code=secret();
    db.prepare('INSERT INTO recovery_referral(hash,person,generation,expires) VALUES (?,?,?,?)')
      .run(hash(code),active.person,active.generation,clock()+3_600_000);
    history.run(active.person,'recovery_referral_issued',active.credential,clock());
    return code;
  });
  const refer=db.transaction((id,code)=>{
    const p=getPerson.get(id);
    if(!p || !token(code)) return false;
    const result=db.prepare(`UPDATE recovery_referral SET claimed=1
      WHERE hash=? AND person=? AND generation=? AND claimed=0 AND expires>?`)
      .run(hash(code),id,p.generation,clock());
    if(!result.changes) return false;
    history.run(id,'recovery_pending_identity_proof',null,clock());
    return true;
  });
  return {
    provision(id,realm,tenant,role) {
      if(!fixtureId.test(id)||!fixtureId.test(tenant)||!['platform','subscriber'].includes(realm)||
        !['approver','member'].includes(role)) throw new Error('Invalid fixture identity');
      const code=secret();
      db.prepare('INSERT INTO person(id,realm,tenant,role,bootstrap) VALUES (?,?,?,?,?)').run(id,realm,tenant,role,hash(code));
      return code;
    },
    begin,finish,session,issueReferral:(...args)=>issueReferral.immediate(...args),refer:(...args)=>refer.immediate(...args),revoke:(...args)=>revoke.immediate(...args)
  };
}
