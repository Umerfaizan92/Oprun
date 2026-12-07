// Sole-owner recipient verification is separate from payments and receipt recovery.
export function createSoleOwnerReceiptVerification(db, platform) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS platform_receipt_verification_entitlements (
      id TEXT PRIMARY KEY, actor_id TEXT NOT NULL REFERENCES platform_users(id),
      org TEXT NOT NULL REFERENCES organisations(id), actor_revision INTEGER NOT NULL,
      issued_by TEXT NOT NULL CHECK(issued_by<>actor_id AND length(trim(issued_by))>0),
      evidence_ref TEXT NOT NULL CHECK(length(trim(evidence_ref))>0),
      expires_at INTEGER NOT NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS receipt_verification_entitlement_scope
      ON platform_receipt_verification_entitlements(actor_id,org,expires_at);
    CREATE TABLE IF NOT EXISTS platform_receipt_verification_revocations (
      entitlement_id TEXT PRIMARY KEY REFERENCES platform_receipt_verification_entitlements(id),
      revoked_by TEXT NOT NULL, recorded_at TEXT NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS platform_receipt_sole_owner_requests (
      proposal_id TEXT PRIMARY KEY REFERENCES platform_receipt_recipient_proposals(id)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS platform_receipt_sole_owner_approvals (
      proposal_id TEXT PRIMARY KEY REFERENCES platform_receipt_sole_owner_requests(proposal_id),
      officer_id TEXT NOT NULL, entitlement_id TEXT NOT NULL REFERENCES platform_receipt_verification_entitlements(id),
      actor_revision INTEGER NOT NULL, address_revision INTEGER NOT NULL, approved_at TEXT NOT NULL,
      evidence_ref TEXT NOT NULL CHECK(length(trim(evidence_ref))>0)
    ) STRICT;
  `);
  for (const [table,key] of [
    ['platform_receipt_verification_entitlements','id'],
    ['platform_receipt_verification_revocations','entitlement_id'],
    ['platform_receipt_sole_owner_requests','proposal_id'],
    ['platform_receipt_sole_owner_approvals','proposal_id'],
  ]) {
    for (const op of ['UPDATE','DELETE']) db.exec(`CREATE TRIGGER IF NOT EXISTS ${table}_no_${op}
      BEFORE ${op} ON ${table} BEGIN SELECT RAISE(ABORT,'Receipt verification history is immutable'); END;`);
    db.exec(`CREATE TRIGGER IF NOT EXISTS ${table}_no_replace BEFORE INSERT ON ${table}
      WHEN EXISTS(SELECT 1 FROM ${table} WHERE ${key}=NEW.${key})
      BEGIN SELECT RAISE(ABORT,'Receipt verification history is immutable'); END;`);
  }
  const invalidate = (from, condition) => `
    INSERT INTO platform_receipt_recipient_actions
    SELECT hex(randomblob(16)),p.org,p.id,'system:independent-verification-drift','revoked',
      strftime('%Y-%m-%dT%H:%M:%fZ','now') FROM ${from}
    WHERE ${condition} AND NOT EXISTS (SELECT 1 FROM platform_receipt_recipient_actions a
      WHERE a.subject=p.id AND a.action IN ('confirmed','revoked'));
  `;
  const approved = `platform_receipt_sole_owner_approvals a
    JOIN platform_receipt_recipient_proposals p ON p.id=a.proposal_id`;
  const requested = `platform_receipt_sole_owner_requests s
    JOIN platform_receipt_recipient_proposals p ON p.id=s.proposal_id`;
  for (const [key,event,when,from,condition] of [
    ['officer','UPDATE OF id,status,email,role,revision,grants_json ON platform_users',
      'NEW.id IS NOT OLD.id OR NEW.status IS NOT OLD.status OR NEW.email IS NOT OLD.email OR NEW.role IS NOT OLD.role OR NEW.revision IS NOT OLD.revision OR NEW.grants_json IS NOT OLD.grants_json',
      approved,'a.officer_id=OLD.id'],
    ['officer_delete','DELETE ON platform_users','1',approved,'a.officer_id=OLD.id'],
    ['officer_revoke','AFTER INSERT ON platform_receipt_verification_revocations','1',approved,'a.entitlement_id=NEW.entitlement_id'],
    ['owner_insert','AFTER INSERT ON memberships',"NEW.role='owner'",requested,'p.org=NEW.organisation_id AND p.owner_id<>NEW.user_id'],
    ['owner_change','UPDATE ON memberships',
      "(OLD.role='owner' OR NEW.role='owner') AND (NEW.role IS NOT OLD.role OR NEW.status IS NOT OLD.status OR NEW.created_at IS NOT OLD.created_at OR NEW.user_id IS NOT OLD.user_id OR NEW.organisation_id IS NOT OLD.organisation_id)",
      requested,'p.org IN (OLD.organisation_id,NEW.organisation_id)'],
    ['owner_delete','DELETE ON memberships',"OLD.role='owner'",requested,'p.org=OLD.organisation_id'],
  ]) {
    const clause=event.startsWith('AFTER ') ? event : 'BEFORE '+event;
    db.exec(`CREATE TRIGGER IF NOT EXISTS receipt_verify_drift_${key} ${clause}
      WHEN ${when} BEGIN ${invalidate(from,condition)} END;`);
  }
  const soleOwner = db.prepare("SELECT user_id FROM memberships WHERE organisation_id=? AND role='owner' LIMIT 2");
  const isSole = (org,user) => {
    const rows=soleOwner.all(org);
    return rows.length===1 && rows[0].user_id===user;
  };
  const request = db.prepare('INSERT INTO platform_receipt_sole_owner_requests VALUES (?)');
  const isRequest = db.prepare('SELECT 1 FROM platform_receipt_sole_owner_requests WHERE proposal_id=?');
  const verificationBinding = db.prepare(`SELECT p.*,b.address_revision
    FROM platform_receipt_recipient_proposals p JOIN platform_receipt_sole_owner_requests s ON s.proposal_id=p.id
    JOIN platform_receipt_proposal_revisions b ON b.proposal_id=p.id
    JOIN memberships m ON m.organisation_id=p.org AND m.user_id=p.owner_id
      AND m.role='owner' AND m.status='active' AND m.created_at=p.owner_membership AND m.created_at=p.recipient_membership
    JOIN users u ON u.id=p.recipient_id AND u.status='active' AND u.email_verified=1 AND u.email=p.address
    WHERE p.id=? AND p.owner_id=p.recipient_id AND b.address_revision=(
      SELECT max(id) FROM platform_receipt_address_revisions WHERE user_id=p.recipient_id)
    AND NOT EXISTS (SELECT 1 FROM platform_receipt_recipient_actions a
      WHERE a.subject=p.id AND a.action IN ('confirmed','revoked'))`);
  const officer = db.prepare(`SELECT e.id,e.actor_revision FROM platform_receipt_verification_entitlements e
    JOIN platform_users o ON o.id=e.actor_id AND o.revision=e.actor_revision AND o.status='active'
    WHERE e.actor_id=? AND e.org=? AND e.expires_at>? AND o.id<>?
      AND lower(trim(o.email))<>lower(trim(?)) AND NOT EXISTS (
        SELECT 1 FROM platform_receipt_verification_revocations r WHERE r.entitlement_id=e.id)
    LIMIT 2`);
  const approval = db.prepare('SELECT * FROM platform_receipt_sole_owner_approvals WHERE proposal_id=?');
  const insertApproval = db.prepare('INSERT INTO platform_receipt_sole_owner_approvals VALUES (?,?,?,?,?,?,?)');
  const getOfficer = (actor, proposal) => {
    const rows=officer.all(actor,proposal.org,Date.now(),proposal.owner_id,proposal.address);
    return rows.length===1 ? rows[0] : null;
  };
  const approvedFor = (id, revision) => {
    const p=verificationBinding.get(id);
    const a=approval.get(id);
    if (!p || !a || p.address_revision!==revision || a.address_revision!==revision || !isSole(p.org,p.owner_id)) return false;
    const grant=getOfficer(a.officer_id,p);
    return grant?.id===a.entitlement_id && grant.actor_revision===a.actor_revision;
  };
  function authorisedOfficer(req,id) {
    const identity=platform.receiptPrincipal(req);
    if (!identity || identity.kind!=='platform-individual' || identity.shared || !(identity.expiresAt>Date.now())) return {status:403};
    const p=verificationBinding.get(id);
    if (!p || !isSole(p.org,p.owner_id)) return {status:404};
    const grant=getOfficer(identity.id,p);
    if (!grant) return {status:404};
    return { identity,p,grant };
  }
  const inspect = db.transaction((req,id) => {
    const access=authorisedOfficer(req,id);
    if (access.status) return access;
    const {p}=access;
    return { status:200,request:{id:p.id,organisation_id:p.org,owner_id:p.owner_id,address:p.address,
      membership_created_at:p.owner_membership,address_revision:p.address_revision,
      approved:approvedFor(id,p.address_revision)} };
  });
  const approve = db.transaction((req,id,evidenceRef) => {
    const access=authorisedOfficer(req,id);
    if (access.status) return access.status;
    const {identity,p,grant}=access;
    const existing=approval.get(id);
    if (existing) return approvedFor(id,p.address_revision) && existing.officer_id===identity.id && existing.evidence_ref===evidenceRef ? 200 : 409;
    insertApproval.run(id,identity.id,grant.id,grant.actor_revision,p.address_revision,new Date().toISOString(),evidenceRef);
    return 201;
  });
  return { isSole, request:id=>request.run(id), isRequest:id=>Boolean(isRequest.get(id)), approvedFor,
    inspect:(req,id)=>inspect.deferred(req,id), approve:(req,id,evidenceRef)=>approve.immediate(req,id,evidenceRef) };
}
