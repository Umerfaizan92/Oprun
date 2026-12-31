import { randomUUID } from 'node:crypto';
import { check, claimMessage } from './approval.js';

const now = () => new Date().toISOString();
const unknown = 'Delivery is uncertain. Check the provider before sending a replacement.';

export function installRecovery(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS comms_reply_delivery(
    message_id TEXT PRIMARY KEY REFERENCES comms_messages(id) ON DELETE CASCADE,
    organisation_id TEXT NOT NULL, claim_id TEXT UNIQUE NOT NULL,
    state TEXT NOT NULL, claimed_at TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS comms_reply_age ON comms_reply_delivery(state,claimed_at);`);
}

// Explicit stops also apply to service replies. They do not require a marketing opt-in.
export function claimReply(db,org,id,scheduled,allowed,canApprove,normalize) {
  return db.transaction(()=>{
    const m=claimMessage(db,org,id,scheduled,allowed,canApprove);
    if(!m)return null;
    const channel=m.channel==='whatsapp'?'sms':m.channel;
    if(['email','sms'].includes(channel)){
      const address=normalize(org,channel,m.contact_address);
      const blocked=!address || db.prepare(`SELECT 1 FROM marketing_suppressions WHERE owner_key=? AND channel=? AND address=?
        UNION ALL SELECT 1 FROM marketing_consents WHERE owner_key=? AND channel=? AND address=? AND (status<>'granted' OR withdrawn_at IS NOT NULL)`)
        .get(org,channel,address,org,channel,address);
      if(blocked){
        db.prepare("UPDATE comms_messages SET status='failed' WHERE id=? AND organisation_id=? AND status='sending'").run(id,org);
        db.prepare("UPDATE comms_message_schedule SET state='failed',error='Recipient opted out or was suppressed.',updated_at=? WHERE message_id=? AND organisation_id=?").run(now(),id,org);
        return null;
      }
    }
    m.claimId=randomUUID();
    check(db.prepare(`INSERT INTO comms_reply_delivery VALUES (?,?,?,'sending',?)
      ON CONFLICT(message_id) DO UPDATE SET state='sending',claim_id=excluded.claim_id,claimed_at=excluded.claimed_at
      WHERE organisation_id=excluded.organisation_id AND state='refused'`).run(id,org,m.claimId,now()).changes===1);
    return m;
  }).immediate();
}

export function finishReply(db,m,state,providerId=null) {
  return db.transaction(()=>{
    const key=[m.id,m.organisation_id];
    check(db.prepare("UPDATE comms_reply_delivery SET state=? WHERE message_id=? AND organisation_id=? AND claim_id=? AND state='sending'")
      .run(state,...key,m.claimId).changes===1);
    const status=state==='accepted'?'sent':state==='refused'?'approved':'failed';
    check(db.prepare("UPDATE comms_messages SET status=?,external_message_id=COALESCE(?,external_message_id) WHERE id=? AND organisation_id=? AND status='sending'")
      .run(status,typeof providerId==='string'?providerId:null,...key).changes===1);
    if(state==='refused')check(db.prepare('UPDATE comms_bindings SET used=0 WHERE message_id=? AND used=1').run(m.id).changes===1);
    if(m.send_at)check(db.prepare("UPDATE comms_message_schedule SET state=?,error=?,updated_at=? WHERE message_id=? AND organisation_id=? AND state='waiting'")
      .run(state==='accepted'?'sent':state,state==='accepted'?null:state==='failed'?'Provider refused the request.':unknown,now(),...key).changes===1);
  }).immediate();
}

// A timeout is never permission to reclaim an external submission.
export function recoverInterrupted(db,org=null) {
  const cutoff=new Date(Date.now()-120000).toISOString();
  db.transaction(()=>{
    const messages=db.prepare(`SELECT m.id,m.organisation_id,d.claim_id claimId,s.send_at FROM comms_messages m
      JOIN comms_reply_delivery d ON d.message_id=m.id AND d.organisation_id=m.organisation_id
      LEFT JOIN comms_message_schedule s ON s.message_id=m.id AND s.organisation_id=m.organisation_id
      WHERE d.state='sending' AND m.status='sending' AND d.claimed_at<=? AND (? IS NULL OR d.organisation_id=?)`).all(cutoff,org,org);
    for(const m of messages)finishReply(db,m,'reconciliation_required');
    const interrupted=db.prepare(`UPDATE comms_campaign_recipients SET status='reconciliation_required',error=?
      WHERE status='sending' AND (? IS NULL OR owner_key=?) AND token IN
      (SELECT token FROM comms_campaign_targets WHERE claim_id IS NOT NULL AND claimed_at<=?)
      RETURNING campaign_id,owner_key`).all(unknown,org,org,cutoff);
    for(const r of interrupted)db.prepare("UPDATE comms_campaigns SET status='reconciliation_required',error=?,updated_at=? WHERE id=? AND owner_key=? AND status='sending'")
      .run(unknown,now(),r.campaign_id,r.owner_key);
  }).immediate();
}
