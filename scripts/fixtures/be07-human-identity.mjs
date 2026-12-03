// Isolated policy harness. The consumeProof adapter represents a previously verified ceremony.
// This module neither verifies WebAuthn nor participates in application sign-in.
import { createHash, randomBytes } from 'node:crypto';
import { z } from 'zod';

const opaqueToken = () => randomBytes(32).toString('base64url');
const digest = token => createHash('sha256').update(token).digest('hex');
const validToken = value => typeof value === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value);
const fixtureId = value => typeof value === 'string' && /^fixture-[a-z0-9-]{1,80}$/.test(value);
const approval = z.object({
  request: z.string(), revision: z.number().int().positive(), scope: z.string().min(1).max(80),
  key: z.uuidv4(), rationale: z.string().trim().min(1).max(500)
}).strict();

export function createSyntheticIdentity(db, { proofFor, clock }) {
  if (db.prepare("SELECT 1 FROM sqlite_schema WHERE name IN ('organisations','platform_users')").get())
    throw new Error('Application identity stores are outside this fixture');
  db.exec(`
    CREATE TABLE IF NOT EXISTS fixture_people(
      id TEXT PRIMARY KEY, realm TEXT NOT NULL, tenant TEXT NOT NULL, kind TEXT NOT NULL,
      role TEXT NOT NULL, generation INTEGER NOT NULL DEFAULT 1, active INTEGER NOT NULL DEFAULT 1,
      valid_until INTEGER NOT NULL, credential TEXT
    );
    CREATE TABLE IF NOT EXISTS fixture_sessions(token_hash TEXT PRIMARY KEY, person TEXT NOT NULL,
      generation INTEGER NOT NULL, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS fixture_used_proofs(id TEXT PRIMARY KEY);
    CREATE TABLE IF NOT EXISTS fixture_recovery_codes(code_hash TEXT PRIMARY KEY, person TEXT NOT NULL,
      generation INTEGER NOT NULL, expires INTEGER NOT NULL, redeemed INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS fixture_invites(token_hash TEXT PRIMARY KEY, person TEXT NOT NULL,
      realm TEXT NOT NULL, tenant TEXT NOT NULL, issuer TEXT NOT NULL, generation INTEGER NOT NULL, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS fixture_requests(id TEXT PRIMARY KEY, realm TEXT NOT NULL, tenant TEXT NOT NULL,
      requester TEXT NOT NULL, scope TEXT NOT NULL, revision INTEGER NOT NULL, deadline INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS fixture_approvals(request TEXT PRIMARY KEY, command_key TEXT NOT NULL,
      actor TEXT NOT NULL, realm TEXT NOT NULL, tenant TEXT NOT NULL, scope TEXT NOT NULL, revision INTEGER NOT NULL,
      rationale TEXT NOT NULL, proof TEXT NOT NULL, at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS fixture_identity_history(id INTEGER PRIMARY KEY, actor TEXT NOT NULL,
      subject TEXT NOT NULL, operation TEXT NOT NULL, at INTEGER NOT NULL);
  `);
  for (const [table, key] of [['fixture_approvals','request'],['fixture_identity_history','id'],['fixture_used_proofs','id']]) {
    for (const operation of ['UPDATE','DELETE','INSERT']) {
      const condition = operation === 'INSERT'
        ? `WHEN EXISTS(SELECT 1 FROM ${table} WHERE ${key}=NEW.${key})` : '';
      db.exec(`CREATE TRIGGER IF NOT EXISTS ${table}_block_${operation} BEFORE ${operation} ON ${table} ${condition}
        BEGIN SELECT RAISE(ABORT,'Identity evidence is immutable'); END`);
    }
  }
  const person = db.prepare('SELECT * FROM fixture_people WHERE id=?');
  const audit = db.prepare('INSERT INTO fixture_identity_history(actor,subject,operation,at) VALUES (?,?,?,?)');
  const sessionFor = db.prepare(`SELECT p.* FROM fixture_sessions s JOIN fixture_people p ON p.id=s.person
    WHERE s.token_hash=? AND s.expires>? AND p.active=1 AND p.valid_until>? AND p.generation=s.generation`);
  const identity = (token, now) => validToken(token) ? sessionFor.get(digest(token),now,now) : null;
  const human = actor => actor?.kind === 'human';
  const proof = (handle, actor, purpose, binding, now) => {
    const p = proofFor(handle);
    if (!p || !fixtureId(p.id) || !fixtureId(p.credential) ||
        p.method !== 'fixture_verified_uv' || p.person !== actor.id || p.realm !== actor.realm ||
        p.tenant !== actor.tenant || p.purpose !== purpose || p.binding !== binding ||
        !Number.isSafeInteger(p.at) || p.at > now || now-p.at > 60_000 ||
        db.prepare('SELECT 1 FROM fixture_used_proofs WHERE id=?').get(p.id)) return null;
    if (purpose !== 'enrol' && actor.credential !== p.credential) return null;
    return p;
  };
  const consume = id => db.prepare('INSERT INTO fixture_used_proofs VALUES (?)').run(id);
  const sameScope = (a,b) => a.realm === b.realm && a.tenant === b.tenant;
  const login = db.transaction((id, handle, challenge) => {
    if (!fixtureId(challenge)) return null;
    const now=clock(), actor=person.get(id);
    if (!human(actor) || actor.active !== 1 || actor.valid_until <= now) return null;
    const verified = proof(handle,actor,'login',challenge,now);
    if (!verified) return null;
    consume(verified.id);
    const token = opaqueToken();
    db.prepare('INSERT INTO fixture_sessions VALUES (?,?,?,?)').run(digest(token),id,actor.generation,now+300_000);
    audit.run(id,id,'login',now);
    return token;
  });
  const invite = db.transaction((token, subject, handle) => {
    const now=clock(), actor=identity(token,now);
    if (!human(actor) || actor.role !== 'administrator' || !fixtureId(subject) || person.get(subject)) return null;
    const verified = proof(handle,actor,'invite',JSON.stringify([digest(token),subject]),now);
    if (!verified) return null;
    consume(verified.id);
    const invitation = opaqueToken();
    db.prepare('INSERT INTO fixture_invites VALUES (?,?,?,?,?,?,?)')
      .run(digest(invitation),subject,actor.realm,actor.tenant,actor.id,actor.generation,now+300_000);
    audit.run(actor.id,subject,'invite',now);
    return invitation;
  });
  const enrol = db.transaction((invitation, handle) => {
    if (!validToken(invitation)) return false;
    const now=clock();
    const invitationHash=digest(invitation);
    const inviteRow=db.prepare('SELECT * FROM fixture_invites WHERE token_hash=? AND expires>?').get(invitationHash,now);
    if (!inviteRow || person.get(inviteRow.person)) return false;
    const issuer=person.get(inviteRow.issuer);
    if (!human(issuer) || !issuer.active || issuer.valid_until<=now || issuer.role!=='administrator' ||
        issuer.generation!==inviteRow.generation || !sameScope(issuer,inviteRow)) return false;
    const verified=proof(handle,{id:inviteRow.person,realm:inviteRow.realm,tenant:inviteRow.tenant},'enrol',invitationHash,now);
    if (!verified) return false;
    consume(verified.id);
    db.prepare(`INSERT INTO fixture_people(id,realm,tenant,kind,role,valid_until,credential)
      VALUES (?,?,?,'human','employee',?,?)`).run(inviteRow.person,inviteRow.realm,inviteRow.tenant,now+3_600_000,verified.credential);
    db.prepare('DELETE FROM fixture_invites WHERE token_hash=?').run(invitationHash);
    audit.run(inviteRow.person,inviteRow.person,'enrol_employee',now);
    return true;
  });
  const suspend = db.transaction((token, id, handle) => {
    const now=clock(), actor=identity(token,now), target=person.get(id);
    if (!human(actor) || actor.role!=='administrator' || !target || !sameScope(actor,target) ||
        !['employee','approver'].includes(target.role) || target.active!==1) return false;
    const verified = proof(handle,actor,'suspend',JSON.stringify([digest(token),id]),now);
    if (!verified) return false;
    consume(verified.id);
    db.prepare('UPDATE fixture_people SET active=0,generation=generation+1 WHERE id=?').run(id);
    audit.run(actor.id,id,'suspend',now);
    return true;
  });
  const issueRecoveryCode = db.transaction((token, handle) => {
    const now=clock(), actor=identity(token,now);
    if (!human(actor)) return null;
    const verified=proof(handle,actor,'recovery_issue',digest(token),now);
    if (!verified) return null;
    consume(verified.id);
    const code=opaqueToken();
    db.prepare('INSERT INTO fixture_recovery_codes(code_hash,person,generation,expires) VALUES (?,?,?,?)')
      .run(digest(code),actor.id,actor.generation,now+3_600_000);
    audit.run(actor.id,actor.id,'recovery_code_issued',now);
    return code;
  });
  const referRecovery = db.transaction((id,code) => {
    if (!validToken(code)) return false;
    const now=clock(), actor=person.get(id);
    if (!human(actor) || !actor.active || actor.valid_until<=now) return false;
    const result=db.prepare(`UPDATE fixture_recovery_codes SET redeemed=1
      WHERE code_hash=? AND person=? AND generation=? AND expires>? AND redeemed=0`)
      .run(digest(code),id,actor.generation,now);
    if (!result.changes) return false;
    audit.run(id,id,'recovery_referred_without_session',now);
    return true;
  });
  const approve = db.transaction((token, command, handle) => {
    const now=clock(), actor=identity(token,now), parsed=approval.safeParse(command);
    if (!human(actor) || actor.role!=='approver') return 403;
    if (!parsed.success) return 400;
    const c=parsed.data, key=c.key.toLowerCase();
    const request=db.prepare('SELECT * FROM fixture_requests WHERE id=?').get(c.request);
    if (!request || !sameScope(actor,request) || actor.id===request.requester) return 403;
    if (request.scope!==c.scope || request.revision!==c.revision) return 409;
    const prior=db.prepare('SELECT * FROM fixture_approvals WHERE request=?').get(c.request);
    if (prior) return prior.command_key===key && prior.actor===actor.id && prior.revision===c.revision &&
      prior.scope===c.scope && prior.rationale===c.rationale ? 200 : 409;
    if (request.deadline<=now) return 409;
    const binding=JSON.stringify([digest(token),c.request,c.revision,c.scope,c.rationale,key]);
    const verified=proof(handle,actor,'approve',binding,now);
    if (!verified) return 403;
    consume(verified.id);
    db.prepare('INSERT INTO fixture_approvals VALUES (?,?,?,?,?,?,?,?,?,?)')
      .run(c.request,key,actor.id,actor.realm,actor.tenant,c.scope,c.revision,c.rationale,verified.id,now);
    audit.run(actor.id,c.request,'approve',now);
    return 200;
  });
  return {
    login:(...args)=>login.immediate(...args), invite:(...args)=>invite.immediate(...args),
    enrol:(...args)=>enrol.immediate(...args), suspend:(...args)=>suspend.immediate(...args),
    issueRecoveryCode:(...args)=>issueRecoveryCode.immediate(...args),
    referRecovery:(...args)=>referRecovery.immediate(...args),
    approve:(...args)=>approve.immediate(...args), identity:token=>identity(token,clock())?.id || null
  };
}
