import {createHash,randomBytes,verify} from 'node:crypto';
import {z} from 'zod';

const ident=z.string().regex(/^fixture-[a-z0-9-]{1,80}$/);
const proofSchema=z.object({
  caseId:ident, subject:ident, tenant:ident, realm:z.enum(['platform','subscriber']),
  scope:z.literal('replace_lost_passkeys'), provenance:ident, timestamp:z.number().int().nonnegative()
}).strict();
const hash=value=>createHash('sha256').update(value).digest('hex');

export function createRecoveryFixture(db,{proofKey,clock}) {
  if(db.prepare("SELECT 1 FROM sqlite_schema WHERE name IN ('organisations','platform_users')").get())
    throw new Error('Application identity stores are prohibited');
  db.exec(`
    CREATE TABLE synthetic_recovery_cases(id TEXT PRIMARY KEY, subject TEXT, tenant TEXT, realm TEXT,
      generation INTEGER, evidence TEXT, provenance TEXT, observed INTEGER, expires INTEGER, state TEXT DEFAULT 'pending');
    CREATE TABLE synthetic_recovery_intents(case_id TEXT, phase TEXT, rationale TEXT NOT NULL, PRIMARY KEY(case_id,phase));
    CREATE TABLE synthetic_recovery_officers(id TEXT PRIMARY KEY, duty TEXT);
    CREATE TABLE synthetic_recovery_events(case_id TEXT, phase TEXT, actor TEXT, rationale TEXT,
      ceremony TEXT UNIQUE, recorded INTEGER, PRIMARY KEY(case_id,phase));
    CREATE TRIGGER recovery_no_update BEFORE UPDATE ON synthetic_recovery_events
      BEGIN SELECT RAISE(ABORT,'Recovery history is immutable'); END;
    CREATE TRIGGER recovery_no_delete BEFORE DELETE ON synthetic_recovery_events
      BEGIN SELECT RAISE(ABORT,'Recovery history is immutable'); END;
    CREATE TRIGGER recovery_no_replace BEFORE INSERT ON synthetic_recovery_events WHEN EXISTS
      (SELECT 1 FROM synthetic_recovery_events WHERE ceremony=NEW.ceremony OR (case_id=NEW.case_id AND phase=NEW.phase))
      BEGIN SELECT RAISE(ABORT,'Recovery history is immutable'); END;
  `);
  const person = db.prepare('SELECT * FROM person WHERE id=? AND active=1');
  const row = db.prepare('SELECT * FROM synthetic_recovery_cases WHERE id=?');
  const requestId=(id,phase)=>`${id}-${phase}`;
  const pending=db.transaction((id,subject)=>{
    if(!ident.safeParse(id).success || !ident.safeParse(subject).success) return false;
    const p=person.get(subject);
    if(!p) return false;
    return db.prepare(`INSERT OR IGNORE INTO synthetic_recovery_cases(id,subject,tenant,realm,generation,expires)
      VALUES (?,?,?,?,?,?)`).run(id,subject,p.tenant,p.realm,p.generation,clock()+300_000).changes===1;
  });
  const admit=db.transaction((payload,signature)=>{
    if(typeof payload!=='string'||payload.length>2048||!Buffer.isBuffer(signature)||signature.length!==64) return false;
    let parsed;
    try {parsed=proofSchema.safeParse(JSON.parse(payload));} catch {return false;}
    if(!parsed.success || JSON.stringify(parsed.data)!==payload || !verify(null,Buffer.from(payload),proofKey,signature)) return false;
    const e=parsed.data, c=row.get(e.caseId), now=clock(), p=person.get(e.subject);
    if(!c || c.state!=='pending' || c.expires<=now || e.timestamp>now || now-e.timestamp>60_000 ||
      c.subject!==e.subject || c.tenant!==e.tenant || c.realm!==e.realm || p?.generation!==c.generation) return false;
    const expires=Math.min(c.expires,e.timestamp+60_000);
    db.prepare("UPDATE synthetic_recovery_cases SET state='verified',evidence=?,provenance=?,observed=?,expires=? WHERE id=?").run(hash(payload),e.provenance,e.timestamp,expires,c.id);
    return true;
  });
  const prepare=db.transaction((id,phase,rationale)=>{
    const c=row.get(id);
    if(!c || !['investigate','approve'].includes(phase) || typeof rationale!=='string' ||
      !rationale.trim() || rationale.length>500 || c.expires<=clock() ||
      c.state!==(phase==='investigate'?'verified':'investigated')) return false;
    if(!db.prepare('INSERT OR IGNORE INTO synthetic_recovery_intents VALUES (?,?,?)').run(id,phase,rationale.trim()).changes) return false;
    db.prepare('INSERT INTO approval_request VALUES (?,?,?,?,1,?)').run(requestId(id,phase),c.subject,c.tenant,c.realm,c.expires);
    return true;
  });
  const decide=db.transaction((id,phase)=>{
    const c=row.get(id), now=clock();
    if(!c || !['investigate','approve'].includes(phase) || c.expires<=now) return null;
    const intent=db.prepare('SELECT rationale FROM synthetic_recovery_intents WHERE case_id=? AND phase=?').get(id,phase);
    if(!intent) return null;
    if(c.state!==(phase==='investigate'?'verified':'investigated')) return null;
    const p=person.get(c.subject);
    if(!p || p.generation!==c.generation || p.tenant!==c.tenant || p.realm!==c.realm) return null;
    const check=(step)=>{
      const proof=db.prepare('SELECT * FROM approval WHERE request=?').get(requestId(id,step));
      if(!proof || proof.actor===c.subject || now-proof.at>60_000) return null;
      const actor=person.get(proof.actor);
      const duty=db.prepare('SELECT duty FROM synthetic_recovery_officers WHERE id=?').get(proof.actor);
      const key=db.prepare('SELECT 1 FROM passkey WHERE id=? AND person=? AND revoked=0').get(proof.credential,proof.actor);
      return actor?.role==='approver' && actor.generation===proof.generation && actor.tenant===c.tenant && actor.realm===c.realm && duty?.duty===step && key ? proof : null;
    };
    const proof=check(phase);
    const investigator=phase==='approve'?check('investigate'):null;
    if(!proof || (phase==='approve' && (!investigator || investigator.actor===proof.actor))) return null;
    db.prepare('INSERT INTO synthetic_recovery_events VALUES (?,?,?,?,?,?)').run(id,phase,proof.actor,intent.rationale,proof.ceremony,now);
    if(phase==='investigate') {
      db.prepare("UPDATE synthetic_recovery_cases SET state='investigated' WHERE id=?").run(id);
      return {pending:true};
    }
    const replacement=randomBytes(32).toString('base64url');
    db.prepare('UPDATE passkey SET revoked=1 WHERE person=?').run(c.subject);
    db.prepare('DELETE FROM human_session WHERE person=?').run(c.subject);
    db.prepare('UPDATE person SET generation=generation+1,bootstrap=?,bootstrap_expires=? WHERE id=?')
      .run(hash(replacement),now+60_000,c.subject);
    db.prepare("UPDATE synthetic_recovery_cases SET state='replacement_issued' WHERE id=?").run(id);
    return {replacement};
  });
  return {
    pending:(...args)=>pending.immediate(...args), admit:(...args)=>admit.immediate(...args),
    prepare:(...args)=>prepare.immediate(...args), decide:(...args)=>decide.immediate(...args)
  };
}
