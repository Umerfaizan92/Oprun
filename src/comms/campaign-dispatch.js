import { createHash, randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { resendOutboundKey } from '../resend-outbound.js';

const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const now = () => new Date().toISOString();
const conflict = () => Object.assign(new Error('Campaign or approval changed. Review a new draft.'), {status:409, permanent:true});
function requireMatch(ok) { if (!ok) throw conflict(); }

export function createCampaignDispatch({db, env, transportEnv, business, publicBase, token, tracking, currentAddress}) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS comms_campaign_bindings(
      run_id TEXT PRIMARY KEY, campaign_id TEXT NOT NULL, owner_key TEXT NOT NULL, revision INTEGER NOT NULL,
      content_hash TEXT NOT NULL, proposal TEXT NOT NULL, audience TEXT NOT NULL,
      approval_id TEXT UNIQUE, approver TEXT, activated_at TEXT, UNIQUE(campaign_id,revision));
    CREATE TABLE IF NOT EXISTS comms_campaign_targets(
      token TEXT PRIMARY KEY, run_id TEXT NOT NULL, address TEXT NOT NULL, name TEXT NOT NULL,
      customer_id TEXT, subscriber_id TEXT, claim_id TEXT UNIQUE, claimed_at TEXT,
      UNIQUE(run_id,address));
    CREATE INDEX IF NOT EXISTS campaign_claim_age ON comms_campaign_targets(claimed_at);
  `);
  const get = (owner,id) => db.prepare('SELECT * FROM comms_campaigns WHERE owner_key=? AND id=?').get(owner,id);
  function fingerprint(c, via) {
    const owner=c.owner_key;
    const account=c.channel==='social'
      ? JSON.parse(c.social_targets_json || '[]').map(provider=>db.prepare('SELECT provider,status,account_label,settings_json FROM organisation_integrations WHERE organisation_id=? AND provider=?').get(owner,provider))
      : [tracking.accountScope(owner,c.channel),...(c.channel==='email'
        ? [resendOutboundKey(via),owner==='platform' ? env.PLATFORM_MAIL_FROM || env.SAAS_VERIFY_FROM : via.SAAS_VERIFY_FROM,via.RESEND_API_BASE_URL]
        : [via.TELNYX_API_KEY,via.TELNYX_FROM_NUMBER || via.TELNYX_PHONE_NUMBER,via.TELNYX_API_BASE_URL])];
    return digest([owner,c.id,c.revision,c.channel,c.name,c.body,c.subject,c.cta_url,c.send_at,
      c.segment_json,c.media_json,c.social_targets_json,account,business(owner),publicBase()]);
  }
  const transport = c => c.channel==='social' ? null : transportEnv(c.owner_key);
  function freeze(c,runId,proposal,eligible) {
    const audience=eligible.map(r=>({address:r.address,name:r.name,customer_id:r.customer_id,
      subscriber_id:r.subscriber_id || null,token:token(c.id,r.address)}));
    const hash=fingerprint(c,transport(c));
    proposal.binding=digest([runId,hash,audience]);
    requireMatch(db.prepare('INSERT INTO comms_campaign_bindings(run_id,campaign_id,owner_key,revision,content_hash,proposal,audience) VALUES (?,?,?,?,?,?,?)')
      .run(runId,c.id,c.owner_key,c.revision,hash,JSON.stringify(proposal),JSON.stringify(audience)).changes===1);
  }
  function proposal(owner,id,revision,runId) {
    const row=db.prepare('SELECT proposal FROM comms_campaign_bindings WHERE owner_key=? AND campaign_id=? AND revision=? AND run_id=?').get(owner,id,revision,runId);
    return row ? JSON.parse(row.proposal) : null;
  }
  function validate(c,runId,approvalId,actor,via) {
    requireMatch(c && c.run_id===runId && actor);
    const b=db.prepare('SELECT * FROM comms_campaign_bindings WHERE run_id=? AND owner_key=? AND campaign_id=? AND revision=?').get(runId,c.owner_key,c.id,c.revision);
    requireMatch(b && b.content_hash===fingerprint(c,via));
    const platform=c.owner_key==='platform';
    const run=db.prepare("SELECT * FROM automation_runs WHERE id=? AND action='send_campaign' AND dry_run=0 AND approval_id=?").get(runId,approvalId);
    requireMatch(run && run.scope===(platform?'platform':'business') && run.organisation_id===(platform?null:c.owner_key) && !run.edited_json && !run.execute_after);
    const a=platform
      ? db.prepare("SELECT *,decided_by actor FROM platform_approvals WHERE id=? AND run_id=? AND action='send_campaign'").get(approvalId,runId)
      : db.prepare("SELECT *,decided_by_user_id actor FROM workspace_approvals WHERE id=? AND organisation_id=? AND automation_run_id=? AND entity_id=? AND entity_type='automation_run' AND source_module='automation' AND approval_type='send_campaign'").get(approvalId,c.owner_key,runId,runId);
    requireMatch(a?.status==='approved' && a.actor===actor && !a.edited_payload_json && !a.execute_after &&
      Date.parse(a.decided_at)<=Date.parse(a.expires_at) && run.expires_at===a.expires_at);
    const p=JSON.parse(b.proposal);
    requireMatch(isDeepStrictEqual(p,JSON.parse(run.proposal_json)) && isDeepStrictEqual(p,JSON.parse(a.draft_payload_json)));
    return {b,p,run};
  }
  // Called inside the human decision transaction, before the execution job is queued.
  function register(run,approval,actor) {
    requireMatch(db.inTransaction && run.approval_id===approval.id && run.status==='awaiting_approval');
    const owner=run.organisation_id || 'platform';
    const c=get(owner,JSON.parse(run.proposal_json).campaign_id);
    requireMatch(c?.status==='pending_approval' && Date.parse(approval.expires_at)>Date.now());
    const {b,p}=validate(c,run.id,approval.id,actor,transport(c));
    const rows=JSON.parse(b.audience);
    requireMatch(p.binding===digest([run.id,b.content_hash,rows]) && p.recipients===rows.length &&
      (c.channel==='social' || rows.length>0) && !b.approval_id);
    requireMatch(!db.prepare('SELECT 1 FROM comms_campaign_recipients WHERE campaign_id=?').get(c.id));
    const target=db.prepare('INSERT INTO comms_campaign_targets(token,run_id,address,name,customer_id,subscriber_id) VALUES (?,?,?,?,?,?)');
    const recipient=db.prepare("INSERT INTO comms_campaign_recipients(campaign_id,owner_key,address,customer_id,name,status,token) VALUES (?,?,?,?,?,'registered',?)");
    for(const r of rows) {
      requireMatch(target.run(r.token,run.id,r.address,r.name,r.customer_id,r.subscriber_id).changes===1);
      requireMatch(recipient.run(c.id,owner,r.address,r.customer_id,r.name,r.token).changes===1);
    }
    requireMatch(db.prepare('UPDATE comms_campaign_bindings SET approval_id=?,approver=? WHERE run_id=? AND approval_id IS NULL').run(approval.id,actor,run.id).changes===1);
    requireMatch(db.prepare("UPDATE comms_campaigns SET status='approved',approved_revision=revision,updated_at=? WHERE id=? AND owner_key=? AND run_id=? AND status='pending_approval'").run(now(),c.id,owner,run.id).changes===1);
  }
  function activate(owner,p,run,socialCampaign) {
    return db.transaction(()=>{
      const c=get(owner,p.campaign_id);
      requireMatch(c?.status==='approved' && c.approved_revision===c.revision);
      const proof=validate(c,run.id,run.approval_id,run.approver_id,transport(c));
      requireMatch(proof.run.status==='executing' && isDeepStrictEqual(proof.p,p) && proof.b.approver===run.approver_id);
      requireMatch(db.prepare('UPDATE comms_campaign_bindings SET activated_at=? WHERE run_id=? AND approval_id=? AND activated_at IS NULL').run(now(),run.id,run.approval_id).changes===1);
      if(c.channel==='social')return socialCampaign(owner,c,run.approver_id);
      const queued=db.prepare("UPDATE comms_campaign_recipients SET status='queued' WHERE campaign_id=? AND owner_key=? AND status='registered'").run(c.id,owner).changes;
      requireMatch(queued===p.recipients);
      const send_at=c.send_at && Date.parse(c.send_at)>Date.now()?c.send_at:null;
      requireMatch(db.prepare("UPDATE comms_campaigns SET status=?,updated_at=? WHERE id=? AND owner_key=? AND status='approved'").run(send_at?'scheduled':'approved',now(),c.id,owner).changes===1);
      return {queued,send_at};
    }).immediate();
  }
  function cancel(owner,id) {
    return db.transaction(()=>{
      const changed=db.prepare("UPDATE comms_campaigns SET status='cancelled',updated_at=? WHERE id=? AND owner_key=? AND status IN ('draft','pending_approval','approved','scheduled') AND NOT(channel='social' AND status='scheduled')").run(now(),id,owner);
      if(!changed.changes)return false;
      db.prepare("UPDATE comms_campaign_recipients SET status='cancelled' WHERE campaign_id=? AND owner_key=? AND status IN ('registered','queued')").run(id,owner);
      return true;
    }).immediate();
  }
  function permitted(c,r) {
    if(r.unsubscribed_at || db.prepare('SELECT 1 FROM marketing_suppressions WHERE owner_key=? AND channel=? AND address=?').get(c.owner_key,c.channel,r.address))return false;
    if(c.owner_key==='platform')return c.channel==='email' && !!db.prepare("SELECT 1 FROM newsletter_subscribers WHERE id=? AND lower(trim(email))=? AND status='subscribed'").get(r.subscriber_id,r.address);
    const customer=db.prepare('SELECT email,phone FROM tenant_customers WHERE organisation_id=? AND id=?').get(c.owner_key,r.customer_id);
    return customer && currentAddress(c,customer)===r.address && !!db.prepare("SELECT 1 FROM marketing_consents WHERE owner_key=? AND channel=? AND address=? AND status='granted' AND withdrawn_at IS NULL AND (customer_id IS NULL OR customer_id=?)").get(c.owner_key,c.channel,r.address,r.customer_id);
  }
  const claim=db.transaction((owner,id,tok)=>{
    const c=get(owner,id);
    if(!c || !['approved','scheduled','sending'].includes(c.status) || c.approved_revision!==c.revision || (c.send_at && !(Date.parse(c.send_at)<=Date.now())))return null;
    const binding=db.prepare('SELECT approval_id,approver FROM comms_campaign_bindings WHERE run_id=? AND activated_at IS NOT NULL').get(c.run_id);
    requireMatch(binding);
    const via=transport(c);
    const {run}=validate(c,c.run_id,binding.approval_id,binding.approver,via);
    requireMatch(run.approver_id===binding.approver && ['executing','completed','completed_warning'].includes(run.status));
    const r=db.prepare(`SELECT r.*,t.subscriber_id FROM comms_campaign_recipients r JOIN comms_campaign_targets t
      ON t.token=r.token AND t.address=r.address AND t.name=r.name AND t.customer_id IS r.customer_id
      WHERE r.owner_key=? AND r.campaign_id=? AND r.token=? AND t.run_id=? AND t.claim_id IS NULL AND r.status='queued'`).get(owner,id,tok,c.run_id);
    if(!r) {
      requireMatch(!db.prepare("SELECT 1 FROM comms_campaign_recipients WHERE token=? AND status='queued'").get(tok));
      return null;
    }
    const allowed=permitted(c,r);
    requireMatch(db.prepare("UPDATE comms_campaigns SET status='sending',updated_at=? WHERE id=? AND owner_key=? AND revision=? AND run_id=? AND status IN ('approved','scheduled','sending')").run(now(),id,owner,c.revision,c.run_id).changes===1);
    requireMatch(db.prepare("UPDATE comms_campaign_recipients SET status=? WHERE owner_key=? AND campaign_id=? AND token=? AND status='queued'").run(allowed?'sending':'skipped_no_consent',owner,id,tok).changes===1);
    if(!allowed)return null;
    const claimId=randomUUID();
    requireMatch(db.prepare('UPDATE comms_campaign_targets SET claim_id=?,claimed_at=? WHERE token=? AND run_id=? AND claim_id IS NULL').run(claimId,now(),tok,c.run_id).changes===1);
    return {c,r,via,claimId,accountScope:tracking.accountScope(owner,c.channel),brand:business(owner)};
  });
  function settle({c,r,claimId},status,pid,error) {
    requireMatch(db.prepare(`UPDATE comms_campaign_recipients SET status=?,provider_id=?,sent_at=?,error=?
      WHERE campaign_id=? AND owner_key=? AND address=? AND token=? AND status='sending'
      AND EXISTS(SELECT 1 FROM comms_campaign_targets WHERE token=? AND run_id=? AND claim_id=?)`)
      .run(status,pid,status==='sent'?now():null,error,c.id,c.owner_key,r.address,r.token,r.token,c.run_id,claimId).changes===1);
  }
  function hold(owner,id) {
    db.prepare("UPDATE comms_campaigns SET status='reconciliation_required',error='Review delivery and approval records before further sends.',updated_at=? WHERE id=? AND owner_key=? AND status IN ('approved','scheduled','sending')").run(now(),id,owner);
  }
  const finish=db.transaction((owner,id)=>{
    const c=get(owner,id);
    if(c?.status==='reconciliation_required')return {done:false,reconciliation_required:true};
    if(!c || !['approved','scheduled','sending'].includes(c.status))return {done:true};
    const totals=db.prepare(`SELECT count(*) n, sum(status='queued') queued,sum(status='sending') sending,
      sum(status='sent') sent,sum(status='failed') failed,sum(status NOT IN ('sent','failed','queued','sending','skipped_no_consent')) unresolved
      FROM comms_campaign_recipients WHERE owner_key=? AND campaign_id=?`).get(owner,id);
    const expected=db.prepare(`SELECT count(*) n FROM comms_campaign_targets t
      JOIN comms_campaign_recipients r ON r.token=t.token AND r.address=t.address AND r.customer_id IS t.customer_id AND r.name=t.name
      WHERE t.run_id=? AND r.campaign_id=? AND r.owner_key=?`).get(c.run_id,id,owner).n;
    const approved=db.prepare('SELECT json_array_length(audience) n FROM comms_campaign_bindings WHERE run_id=? AND owner_key=? AND campaign_id=?').get(c.run_id,owner,id)?.n;
    if(!expected || approved!==expected || totals.n!==expected || totals.unresolved) { hold(owner,id); return {done:false,reconciliation_required:true}; }
    if(totals.queued || totals.sending)return {done:false,left:totals.queued+totals.sending};
    const status=totals.failed ? (totals.sent?'partly_failed':'failed') : totals.sent?'sent':'skipped_no_consent';
    db.prepare("UPDATE comms_campaigns SET status=?,sent_at=?,updated_at=? WHERE id=? AND owner_key=? AND run_id=? AND status='sending'").run(status,totals.sent?now():null,now(),id,owner,c.run_id);
    return {done:true,left:0};
  });
  return {freeze,proposal,register,activate,cancel,claim:claim.immediate,settle,hold,finish:finish.immediate};
}
