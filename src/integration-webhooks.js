import {Resend} from 'resend';

export function emailRecipient(data) {
  if (data?.to == null) return null;
  if (!Array.isArray(data.to) || data.to.length !== 1 || typeof data.to[0] !== 'string') return false;
  return data.to[0].match(/<([^>]+)>/)?.[1]?.toLowerCase() || data.to[0].trim().toLowerCase() || false;
}

export function smsReceiptState(event) {
  const p = event?.payload;
  if (!p?.id || (p.to != null && (!Array.isArray(p.to) || p.to.length !== 1))) return null;
  if (event.event_type === 'message.sent') return 'sent';
  if (event.event_type !== 'message.finalized') return null;
  const status = p.to?.[0]?.status;
  return status === 'delivered' ? 'delivered' : ['failed','delivery_failed','sending_failed','undelivered'].includes(status) ? 'failed' : null;
}

// The signature selects an account. Only a recorded send in that account can
// authorise a receipt. Inbound messages and unrelated tables are never proof.
export function installTenantIntegrationWebhooks(app,{db,credentials,verifyTelnyx,receiveEmail,receipt,receiveResend=async(key,id)=>new Resend(key).emails.receiving.get(id)}) {
  db.exec(`CREATE TABLE IF NOT EXISTS integration_tenant_receipt_events (organisation_id TEXT NOT NULL,provider TEXT NOT NULL,event_id TEXT NOT NULL,message_id TEXT NOT NULL,state TEXT NOT NULL,kind TEXT,created_at TEXT NOT NULL,applied INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(organisation_id,provider,event_id));CREATE INDEX IF NOT EXISTS tenant_receipt_message ON integration_tenant_receipt_events(organisation_id,provider,message_id,applied);`);
  if(!db.pragma('table_info(integration_tenant_receipt_events)').some(c=>c.name==='recipient'))
    db.exec('ALTER TABLE integration_tenant_receipt_events ADD COLUMN recipient TEXT');
  const channel=provider=>provider==='resend'?'email':'sms';
  function ownsMessage(org,provider,id) {
    if (!org || !['resend','telnyx'].includes(provider) || typeof id !== 'string' || !id.trim())return false;
    return db.prepare(`SELECT count(*) n FROM communication_deliveries WHERE organisation_id=? AND provider=?
      AND channel=? AND provider_id=? AND account_scope=?`).get(org,provider,channel(provider),id,'tenant:'+org).n===1;
  }
  const applyReceipts=db.transaction((org,provider,id)=>{
    if(!ownsMessage(org,provider,id))return {count:0,afterCommit:[]};
    const afterCommit=[];
    let count=0;
    for(const event of db.prepare('SELECT * FROM integration_tenant_receipt_events WHERE organisation_id=? AND provider=? AND message_id=? AND applied=0 ORDER BY created_at,event_id').all(org,provider,id)){
      const applied=receipt(provider,event.event_id,id,event.state,notify=>afterCommit.push(notify),{org,kind:event.kind,recipient:event.recipient});
      db.prepare('UPDATE integration_tenant_receipt_events SET applied=? WHERE organisation_id=? AND provider=? AND event_id=?').run(applied===false?-1:1,org,provider,event.event_id);
      if(applied!==false)count++;
    }
    return {count,afterCommit};
  });
  function applyPending(org,provider,id) {
    const {count,afterCommit}=applyReceipts.immediate(org,provider,id);
    for(const notify of afterCommit)notify();
    return count;
  }
  function queueReceipt(org,provider,eventId,id,state,kind=null,recipient=null){
    if(typeof eventId!=='string'||!eventId.trim()||typeof id!=='string'||!id.trim()||recipient===false||!['sent','delivered','opened','failed'].includes(state))return {routed:false};
    const owned=ownsMessage(org,provider,id);
    if(!owned && db.prepare('SELECT 1 FROM communication_deliveries WHERE provider=? AND channel=? AND provider_id=?').get(provider,channel(provider),id))return {routed:false};
    db.prepare('INSERT OR IGNORE INTO integration_tenant_receipt_events(organisation_id,provider,event_id,message_id,state,kind,recipient,created_at) VALUES (?,?,?,?,?,?,?,?)').run(org,provider,eventId,id,state,kind,recipient,new Date().toISOString());
    const get=db.prepare('SELECT * FROM integration_tenant_receipt_events WHERE organisation_id=? AND provider=? AND event_id=?');
    const bound=get.get(org,provider,eventId);
    if(bound.message_id!==id||bound.state!==state||bound.kind!==kind||bound.recipient!==recipient)return {routed:false};
    applyPending(org,provider,id);
    const {applied}=get.get(org,provider,eventId);
    return {routed:applied===1,pending:applied===0};
  }
  function flushPending(){
    db.prepare('DELETE FROM integration_tenant_receipt_events WHERE applied=0 AND created_at<?').run(new Date(Date.now()-7*86400000).toISOString());
    for(const e of db.prepare(`SELECT DISTINCT e.organisation_id,e.provider,e.message_id FROM integration_tenant_receipt_events e
      JOIN communication_deliveries d ON d.organisation_id=e.organisation_id AND d.provider=e.provider AND d.provider_id=e.message_id
      AND d.channel=CASE WHEN e.provider='resend' THEN 'email' ELSE 'sms' END AND d.account_scope='tenant:'||e.organisation_id
      WHERE e.applied=0 LIMIT 100`).all())applyPending(e.organisation_id,e.provider,e.message_id);
  }
  const address=value=>String(value||'').match(/<([^>]+)>/)?.[1]?.toLowerCase()||String(value||'').trim().toLowerCase();
  const active=(org,channel,to)=>db.prepare("SELECT 1 FROM comms_channels WHERE organisation_id=? AND channel=? AND lower(address)=? AND status='active'").get(org,channel,address(to));
  const owned=(org,kind)=>{try{return credentials(org)?.[kind]}catch{return null}};
  app.post('/api/webhooks/communications/resend/:organisationId',async(req,res)=>{
    const org=req.params.organisationId,own=owned(org,'email');
    if(!own?.webhook_secret)return res.status(401).json({ok:false,error:'Signed workspace email webhook is not configured.'});
    let event;try{event=new Resend('webhook-verification-only').webhooks.verify({payload:req.rawBody.toString('utf8'),headers:{id:req.get('svix-id'),timestamp:req.get('svix-timestamp'),signature:req.get('svix-signature')},webhookSecret:own.webhook_secret})}catch{return res.status(401).json({ok:false,error:'Invalid webhook signature.'})}
    const id=event.data?.email_id;
    if(event.type==='email.received'){
      if(!id)return res.status(400).json({ok:false,error:'Missing email identifier.'});
      if(!(event.data?.to||[]).some(to=>address(to)===address(own.sender)&&active(org,'email',to)))return res.json({ok:true,routed:false});
      try{
        const result=await receiveResend(own.api_key,id);if(result.error||!result.data)throw new Error('Retrieval failed');
        const mail=result.data,current=owned(org,'email');
        if(!current || current.sender!==own.sender || current.api_key!==own.api_key ||
           current.webhook_secret!==own.webhook_secret || !active(org,'email',own.sender) ||
           (mail.id && mail.id!==id))return res.json({ok:true,routed:false});
        if(!(mail.to||[]).some(to=>address(to)===address(own.sender)))return res.json({ok:true,routed:false});
        receiveEmail({organisation_id:org,channel:'email',contact_address:address(mail.from),subject:mail.subject||null,body:mail.text||'Email received; open the provider inbox for HTML content.',provider:'resend',external_message_id:id});
        return res.json({ok:true,routed:true});
      }catch{return res.status(503).json({ok:false,error:'Inbound email could not be retrieved. Retry later.'})}
    }
    const state={'email.sent':'sent','email.delivered':'delivered','email.opened':'opened','email.bounced':'failed','email.failed':'failed','email.complained':'failed','email.suppressed':'failed'}[event.type];
    const kind=event.type==='email.bounced'?'bounce':event.type==='email.complained'?'complaint':null;
    try{return res.json({ok:true,...queueReceipt(org,'resend',req.get('svix-id'),id,state,kind,emailRecipient(event.data))})}
    catch{return res.status(503).json({ok:false,error:'Receipt processing unavailable. Retry later.'})}
  });
  app.post('/api/webhooks/communications/telnyx/:organisationId',(req,res)=>{
    const org=req.params.organisationId,own=owned(org,'sms');
    if(!own?.public_key||!verifyTelnyx(req,own.public_key))return res.status(401).json({ok:false,error:'Invalid webhook signature.'});
    const event=req.body?.data,p=event?.payload;
    if(event?.event_type==='message.received'){
      if(!p?.id||!(p.to||[]).some(to=>to.phone_number===own.number&&active(org,'sms',to.phone_number)))return res.json({ok:true,routed:false});
      receiveEmail({organisation_id:org,channel:'sms',contact_address:p.from?.phone_number,body:p.text||'',provider:'telnyx',external_message_id:p.id});
      return res.json({ok:true,routed:true});
    }
    const state=smsReceiptState(event);
    if(p?.from?.phone_number && p.from.phone_number!==own.number)return res.json({ok:true,routed:false});
    try{return res.json({ok:true,...queueReceipt(org,'telnyx',event?.id,p?.id,state,null,p?.to?.[0]?.phone_number)})}
    catch{return res.status(503).json({ok:false,error:'Receipt processing unavailable. Retry later.'})}
  });
  return {ownsMessage,applyPending,flushPending};
}
