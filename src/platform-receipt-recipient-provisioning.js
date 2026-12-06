import { randomUUID } from 'node:crypto';
import { createExplicitPlatformReceiptRecipient } from './platform-receipts.js';

export function createReceiptRecipientProvisioning(db) {
  const resolve = createExplicitPlatformReceiptRecipient(db);
  db.exec(`
    CREATE TABLE IF NOT EXISTS platform_receipt_recipient_proposals (
      id TEXT PRIMARY KEY, org TEXT NOT NULL, owner_id TEXT NOT NULL,
      owner_membership TEXT NOT NULL, recipient_id TEXT NOT NULL,
      recipient_membership TEXT NOT NULL, address TEXT NOT NULL, created_at TEXT NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS platform_receipt_recipient_actions (
      id TEXT PRIMARY KEY, org TEXT NOT NULL, subject TEXT NOT NULL, actor TEXT NOT NULL,
      action TEXT NOT NULL CHECK(action IN ('proposed','confirmed','revoked')),
      recorded_at TEXT NOT NULL, UNIQUE(subject,action)
    ) STRICT;
    CREATE TRIGGER IF NOT EXISTS receipt_recipient_actions_no_update BEFORE UPDATE ON platform_receipt_recipient_actions
      BEGIN SELECT RAISE(ABORT,'Recipient evidence is immutable'); END;
    CREATE TRIGGER IF NOT EXISTS receipt_recipient_actions_no_delete BEFORE DELETE ON platform_receipt_recipient_actions
      BEGIN SELECT RAISE(ABORT,'Recipient evidence is immutable'); END;
    CREATE TRIGGER IF NOT EXISTS receipt_recipient_actions_no_replace BEFORE INSERT ON platform_receipt_recipient_actions
      WHEN EXISTS(SELECT 1 FROM platform_receipt_recipient_actions
        WHERE id=NEW.id OR (subject=NEW.subject AND action=NEW.action))
      BEGIN SELECT RAISE(ABORT,'Recipient evidence is immutable'); END;
  `);
  for (const [trigger, event, condition, scope] of [
    ['user_drift', 'UPDATE OF email,email_verified,status ON users',
      'NEW.email IS NOT OLD.email OR NEW.email_verified IS NOT OLD.email_verified OR NEW.status IS NOT OLD.status',
      'user_id=OLD.id'],
    ['member_drift', 'UPDATE ON memberships',
      'NEW.status IS NOT OLD.status OR NEW.role IS NOT OLD.role OR NEW.created_at IS NOT OLD.created_at OR NEW.user_id IS NOT OLD.user_id OR NEW.organisation_id IS NOT OLD.organisation_id',
      'organisation_id=OLD.organisation_id AND user_id=OLD.user_id'],
    ['member_removed', 'DELETE ON memberships', '1', 'organisation_id=OLD.organisation_id AND user_id=OLD.user_id'],
  ]) {
    db.exec(`CREATE TRIGGER IF NOT EXISTS receipt_recipient_${trigger} BEFORE ${event}
      WHEN ${condition} BEGIN
        INSERT INTO platform_receipt_recipient_actions
        SELECT hex(randomblob(16)),organisation_id,id,'system:binding-drift','revoked',strftime('%Y-%m-%dT%H:%M:%fZ','now')
          FROM platform_receipt_recipient_authorisations WHERE status='active' AND ${scope};
        UPDATE platform_receipt_recipient_authorisations SET status='revoked',revision=revision+1
        WHERE status='active' AND ${scope};
      END;`);
  }
  // Retire only historical application grants that prove self-authorisation.
  // Preserve unaffected grants and keep the original actions auditable.
  db.transaction(() => {
    const selfAuthorised = db.prepare(`SELECT a.id,a.organisation_id FROM platform_receipt_recipient_authorisations a
      JOIN platform_receipt_recipient_proposals p ON p.id=a.id AND p.org=a.organisation_id
      WHERE a.status='active' AND p.owner_id=a.user_id`).all();
    const revoke = db.prepare("UPDATE platform_receipt_recipient_authorisations SET status='revoked',revision=revision+1 WHERE id=?");
    const audit = db.prepare(`INSERT INTO platform_receipt_recipient_actions VALUES (?,?,?,'system:independent-confirmation','revoked',?)`);
    for (const item of selfAuthorised) {
      revoke.run(item.id);
      audit.run(randomUUID(),item.organisation_id,item.id,new Date().toISOString());
    }
  }).immediate();
  const member = db.prepare(`SELECT m.role,m.created_at,u.email,u.email_verified FROM memberships m
    JOIN users u ON u.id=m.user_id WHERE m.organisation_id=? AND m.user_id=? AND m.status='active' AND u.status='active'`);
  const eligible = (org, id) => {
    const m = member.get(org,id);
    return m?.email_verified === 1 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(m.email) ? m : null;
  };
  const session = db.prepare('SELECT 1 FROM user_sessions WHERE id=? AND user_id=? AND expires_at>?');
  const active = db.prepare("SELECT id FROM platform_receipt_recipient_authorisations WHERE organisation_id=? AND status='active'");
  const proposals = db.prepare(`SELECT p.* FROM platform_receipt_recipient_proposals p
    WHERE p.org=? AND p.recipient_id=? AND NOT EXISTS (SELECT 1 FROM platform_receipt_recipient_actions a
      WHERE a.subject=p.id AND a.action IN ('confirmed','revoked')) ORDER BY p.created_at DESC LIMIT 20`);
  const candidates = db.prepare(`SELECT m.user_id,u.email FROM memberships m JOIN users u ON u.id=m.user_id
    WHERE m.organisation_id=? AND m.status='active' AND u.status='active' AND u.email_verified=1
    ORDER BY u.email,m.user_id`);
  const ownerPending = db.prepare(`SELECT p.id,p.address FROM platform_receipt_recipient_proposals p WHERE p.org=?
    AND NOT EXISTS (SELECT 1 FROM platform_receipt_recipient_actions a
      WHERE a.subject=p.id AND a.action IN ('confirmed','revoked')) ORDER BY p.created_at DESC LIMIT 20`);
  const event = db.prepare('INSERT INTO platform_receipt_recipient_actions VALUES (?,?,?,?,?,?)');
  const scope = (who, now) => {
    const org = who.organisation_id, user = who.user_id;
    return session.get(who.session_id,user,now) && member.get(org,user);
  };
  const read = db.transaction(who => {
    const current = scope(who,new Date().toISOString());
    if (!current) return null;
    const org = who.organisation_id;
    const recipient = resolve(org);
    return { can_manage: current.role === 'owner', authorised: Boolean(recipient),
      has_active_record: current.role === 'owner' && Boolean(active.get(org)),
      candidates: current.role === 'owner' ? candidates.all(org).filter(row => row.user_id !== who.user_id && eligible(org,row.user_id)) : [],
      owner_pending: current.role === 'owner' ? ownerPending.all(org) : [],
      pending: proposals.all(org,who.user_id).filter(row => row.owner_id !== who.user_id).map(({id,address}) => ({id,address})) };
  });

  const write = db.transaction((who, input) => {
    const now = new Date().toISOString();
    const actor = scope(who,now);
    if (!actor) return 403;
    const org = who.organisation_id, user = who.user_id;
    if (input.action === 'propose') {
      if (actor.role !== 'owner') return 403;
      const target = input.recipient_id;
      if (!target || target === user) return 409;
      const recipient = eligible(org,target);
      if (!recipient || active.get(org) || ownerPending.all(org).length) return 409;
      const id = randomUUID();
      db.prepare('INSERT INTO platform_receipt_recipient_proposals VALUES (?,?,?,?,?,?,?,?)')
        .run(id,org,user,actor.created_at,target,recipient.created_at,recipient.email,now);
      event.run(randomUUID(),org,id,user,'proposed',now);
      return 201;
    }
    if (input.action === 'confirm') {
      if (input.confirm !== true) return 400;
      const proposal = proposals.all(org,user).find(row => row.id === input.id);
      if (!proposal) return 404;
      const owner = member.get(org,proposal.owner_id);
      const recipient = eligible(org,user);
      if (proposal.owner_id === user || owner?.role !== 'owner' || owner.created_at !== proposal.owner_membership ||
          !recipient || recipient.created_at !== proposal.recipient_membership ||
          recipient.email !== proposal.address || active.get(org)) return 409;
      const evidence = randomUUID();
      event.run(evidence,org,proposal.id,user,'confirmed',now);
      db.prepare('INSERT INTO platform_receipt_recipient_authorisations VALUES (?,?,?,?,?,?,' +
        "'active',1)").run(proposal.id,org,user,recipient.created_at,recipient.email,evidence);
      return 201;
    }
    if (input.action !== 'revoke') return 400;
    if (actor.role !== 'owner') return 403;
    const rows = active.all(org);
    for (const row of rows) {
      db.prepare("UPDATE platform_receipt_recipient_authorisations SET status='revoked',revision=revision+1 WHERE organisation_id=? AND id=?")
        .run(org,row.id);
      event.run(randomUUID(),org,row.id,user,'revoked',now);
    }
    if (input.id) {
      const pending = db.prepare(`SELECT id FROM platform_receipt_recipient_proposals WHERE org=? AND id=?
        AND NOT EXISTS (SELECT 1 FROM platform_receipt_recipient_actions WHERE subject=? AND action IN ('confirmed','revoked'))`)
        .get(org,input.id,input.id);
      if (pending) event.run(randomUUID(),org,pending.id,user,'revoked',now);
    }
    return 200;
  });
  return { read: who => read.deferred(who), write: (who, input) => write.immediate(who,input) };
}
