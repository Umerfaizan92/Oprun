import {resendOutboundKey} from './resend-outbound.js';
import {portalMailReceipt,portalMailInbound} from './mail-centre.js';
import crypto from 'node:crypto';
import {installTenantIntegrationWebhooks,smsReceiptState,emailRecipient} from './integration-webhooks.js';
import {Resend} from 'resend';
import {z} from 'zod';
let active=null;
export function trackCommunication(context,result){try{return active?.record(context,result)}catch{ return null }}
// Preserve provider acceptance separately from local success. Callers must
// never use a fallback transport after an accepted but untracked submission.
export function finishTracked(context,result,sender) {
 if(!context)return result;
 const tracked=trackCommunication({...context,sender},result);
 if(result.sent && !tracked)return {...result,sent:false,provider_accepted:true,reconciliation_required:true,reason:'delivery_tracking_unknown'};
 return result;
}
export function communicationInbound(data){try{active?.inbound(data)}catch{}}
export function installCommunicationTracking(app,{db,env,requireSaasUser,requireSaasRole,notify,verifyTelnyx,sendFollowUp,receiveEmail,onProviderEvent,tenantCredentials=()=>null,timers=true}){
 db.exec(`CREATE TABLE IF NOT EXISTS communication_deliveries(
 id TEXT PRIMARY KEY,organisation_id TEXT NOT NULL,user_id TEXT,channel TEXT NOT NULL,recipient TEXT NOT NULL,provider TEXT NOT NULL,provider_id TEXT,status TEXT NOT NULL,category TEXT NOT NULL,subject TEXT,created_at TEXT NOT NULL,delivered_at TEXT,opened_at TEXT,replied_at TEXT,detail TEXT,follow_up_at TEXT,follow_up_state TEXT,follow_up_json TEXT);

 CREATE INDEX IF NOT EXISTS delivery_org_time ON communication_deliveries(organisation_id,created_at);
 CREATE TABLE IF NOT EXISTS communication_receipt_events(provider TEXT NOT NULL,event_id TEXT NOT NULL,provider_id TEXT,state TEXT,applied INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(provider,event_id));
 CREATE TABLE IF NOT EXISTS communication_settings(organisation_id TEXT PRIMARY KEY,follow_ups INTEGER NOT NULL DEFAULT 1);`);
 // A provider identifier is unique only within the sending account and channel.
 db.transaction(() => {
  for (const [table,columns] of [
   ['communication_deliveries',['account_scope','source_id']],
   ['communication_receipt_events',['account_scope','recipient','kind','delivery_id']]
  ]) {
   const existing=db.pragma('table_info('+table+')').map(c=>c.name);
   for(const column of columns)if(!existing.includes(column))db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} TEXT`);
  }
  db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS delivery_account_message ON communication_deliveries(account_scope,provider,channel,provider_id) WHERE provider_id IS NOT NULL;
   CREATE UNIQUE INDEX IF NOT EXISTS delivery_source ON communication_deliveries(organisation_id,source_id) WHERE source_id IS NOT NULL;
   CREATE INDEX IF NOT EXISTS delivery_message ON communication_deliveries(provider,channel,provider_id);
   CREATE INDEX IF NOT EXISTS receipt_pending ON communication_receipt_events(provider,provider_id,account_scope,applied);
   DROP INDEX IF EXISTS delivery_provider_id;`);
 }).immediate();
 let tenantWebhooks;
 const norm=(channel,value)=>channel==='email'?String(value||'').trim().toLowerCase():String(value||'').replace(/[^\d+]/g,'').replace(/^04/,'+614').replace(/^614/,'+614');
 const alert=(org,opts)=>{if(org!=='platform')void notify.notifyRoles(org,['owner','admin'],opts).catch(()=>{})};
 const accountScope=(org,channel)=>org!=='platform' && tenantCredentials(org)?.[channel] ? 'tenant:'+org : 'shared';
 function record(c,r) {
  if(!c?.organisationId || !c.recipient || !['email','sms'].includes(c.channel))return null;
  const provider=c.channel==='email'?'resend':'telnyx';
  const pid=c.channel==='email'?r.email_id:r.message_id;
  if(r.sent && (typeof pid!=='string'||!pid.trim()))return null;
  let scope=c.accountScope || accountScope(c.organisationId,c.channel);
  if(c.sender && r.sent) {
   const key=transport=>c.channel==='email'?resendOutboundKey(transport):transport.TELNYX_API_KEY;
   const actual=key(c.sender);
   if(!actual)return null;
   if(actual===key(env))scope='shared';
   else if(actual===tenantCredentials(c.organisationId)?.[c.channel]?.api_key)scope='tenant:'+c.organisationId;
   else return null;
  }
  if(scope!=='shared' && scope!=='tenant:'+c.organisationId)return null;
  const id=crypto.randomUUID(),at=new Date().toISOString(),category=c.category||'message';
  const recipient=norm(c.channel,c.recipient);
  const follow=c.followUp&&c.channel==='email'&&r.sent?JSON.stringify(c.followUp):null;
  const inserted=db.transaction(()=>{
   // A pre-migration row carries no proof of account ownership. Never let
   // re-use of its ID redirect a delayed receipt to a newer dispatch.
   if(r.sent && db.prepare('SELECT 1 FROM communication_deliveries WHERE account_scope IS NULL AND provider=? AND channel=? AND provider_id=?').get(provider,c.channel,pid))return null;
   const saved=db.prepare(`INSERT INTO communication_deliveries(id,organisation_id,user_id,channel,recipient,provider,provider_id,status,category,subject,created_at,detail,follow_up_at,follow_up_state,follow_up_json,account_scope,source_id)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING`).run(id,c.organisationId,c.userId||null,c.channel,recipient,provider,r.sent?pid:null,r.sent?'accepted':'failed',category,String(c.subject||'Business message').slice(0,180),at,r.reason||null,follow?new Date(Date.now()+86400000).toISOString():null,follow?'pending':null,follow,scope,c.sourceId||null);
   if(saved.changes!==1)return null;
   if(r.sent){
    for(const event of db.prepare('SELECT * FROM communication_receipt_events WHERE provider=? AND provider_id=? AND account_scope=? AND applied=0').all(provider,pid,scope))
     applyEvent(event);
    if(scope!=='shared')tenantWebhooks.applyPending(c.organisationId,provider,pid);
   }
   return id;
  }).immediate();
  if(inserted && category!=='marketing')alert(c.organisationId,{kind:'message_delivery',title:r.sent?'Message accepted by provider':'Message could not be sent',body:`${c.channel.toUpperCase()} · ${c.subject||category}${r.sent?' · delivery confirmation pending':'. Check sender/provider settings and the delivery log.'}`,link:'#delivery',dedupe:`delivery:${id}`});
  return inserted;
 }
 function applyEvent(event,defer=fn=>fn()) {
  const {provider,provider_id:messageId,state,account_scope:scope,kind,recipient}=event;
  const channel=provider==='resend'?'email':'sms';
  const rows=db.prepare(`SELECT * FROM communication_deliveries WHERE provider=? AND channel=? AND provider_id=? AND account_scope=?
    AND (?='shared' OR 'tenant:'||organisation_id=?) LIMIT 2`).all(provider,channel,messageId,scope,scope,scope);
  if(rows.length!==1)return false;
  const row=rows[0];
  if(recipient && row.recipient!==recipient)return false;
  const key=[provider,event.event_id,scope];
  if(!db.prepare('UPDATE communication_receipt_events SET applied=1,delivery_id=? WHERE provider=? AND event_id=? AND account_scope=? AND applied=0').run(row.id,...key).changes)return false;
  const at=new Date().toISOString(),rank={accepted:0,sent:1,delivered:2,opened:3};
  // A late failure may suppress future mail but cannot undo observed delivery.
  if(kind && row.category==='marketing' && !onProviderEvent?.(row,kind))return false;
  if(state==='failed')db.prepare("UPDATE communication_deliveries SET follow_up_state='cancelled_delivery_failure' WHERE id=? AND follow_up_state='pending'").run(row.id);
  if(row.status==='failed'||(state==='failed'?rank[row.status]>=2:rank[state]<=rank[row.status]))return true;
  db.prepare(`UPDATE communication_deliveries SET status=?,delivered_at=CASE WHEN ? IN ('delivered','opened') THEN COALESCE(delivered_at,?) ELSE delivered_at END,opened_at=CASE WHEN ?='opened' THEN COALESCE(opened_at,?) ELSE opened_at END WHERE id=? AND organisation_id=?`)
   .run(state,state,at,state,at,row.id,row.organisation_id);
  if(provider==='resend' && row.source_id?.startsWith('mail:'))portalMailReceipt(row,state,db);
  defer(()=>alert(row.organisation_id,{kind:'delivery_receipt',title:`${channel==='email'&&state==='opened'?'Email opened (tracking signal)':channel.toUpperCase()+' '+state}`,body:row.subject,link:'#delivery',dedupe:`receipt:${row.id}:${state}`}));
  return true;
 }
 function receipt(provider,eventId,messageId,state,defer,context={}) {
  if(!['resend','telnyx'].includes(provider)||typeof eventId!=='string'||!eventId.trim()||
    typeof messageId!=='string'||!messageId.trim()||!['sent','delivered','opened','failed'].includes(state)||
    (provider==='telnyx'&&state==='opened'))return false;
  const scope=context.org?'tenant:'+context.org:'shared';
  const key=JSON.stringify([scope,eventId]);
  const recipient=context.recipient==null?null:norm(provider==='resend'?'email':'sms',context.recipient);
  if(recipient==='')return false;
  const kind=context.kind||null;
  if(kind && (provider!=='resend'||state!=='failed'||!['bounce','complaint'].includes(kind)))return false;
  return db.transaction(()=>{
   db.prepare('INSERT OR IGNORE INTO communication_receipt_events(provider,event_id,provider_id,state,account_scope,recipient,kind) VALUES (?,?,?,?,?,?,?)').run(provider,key,messageId,state,scope,recipient,kind);
   const event=db.prepare('SELECT * FROM communication_receipt_events WHERE provider=? AND event_id=?').get(provider,key);
   if(event.provider_id!==messageId||event.state!==state||event.account_scope!==scope||event.recipient!==recipient||event.kind!==kind)return false;
   return !!event.applied || applyEvent(event,defer);
  }).immediate();
 }
 function telnyxReceipt(event) {
  const p=event?.payload;
  const state=smsReceiptState(event);
  if(state)receipt('telnyx',event.id,p.id,state,undefined,{recipient:p.to?.[0]?.phone_number});
 }
 function inbound({organisation_id,channel,contact_address,contact_name,id,audience}){
  db.prepare("UPDATE communication_deliveries SET replied_at=COALESCE(replied_at,?),follow_up_state=CASE WHEN follow_up_state='pending' THEN 'cancelled_reply' ELSE follow_up_state END WHERE organisation_id=? AND channel=? AND recipient=?").run(new Date().toISOString(),organisation_id,channel,norm(channel,contact_address));
  void notify.notifyRoles(organisation_id,audience==='hiring'?['owner','admin']:['owner','admin','manager','director','super_admin'],{kind:'inbound_message',title:`New ${channel} message`,body:`${contact_name||'A contact'} sent a message.`,link:'#communications/inbox',dedupe:`inbound:${id}`}).catch(()=>{});
 }
 app.get('/api/saas/message-delivery',requireSaasUser,requireSaasRole('owner','admin'),(req,res)=>res.json({ok:true,receipt_configuration:{email:Boolean(env.RESEND_WEBHOOK_SECRET),sms:Boolean(env.TELNYX_PUBLIC_KEY)},deliveries:db.prepare('SELECT id,channel,recipient,status,category,subject,created_at,delivered_at,opened_at,replied_at,detail,follow_up_at,follow_up_state FROM communication_deliveries WHERE organisation_id=? ORDER BY created_at DESC LIMIT 100').all(req.saas.organisation_id),follow_ups:db.prepare('SELECT follow_ups FROM communication_settings WHERE organisation_id=?').get(req.saas.organisation_id)?.follow_ups!==0}));
 app.put('/api/saas/message-delivery/settings',requireSaasUser,requireSaasRole('owner'),(req,res)=>{const p=z.object({follow_ups:z.boolean()}).strict().safeParse(req.body);if(!p.success)return res.status(400).json({ok:false,error:'Choose a valid follow-up setting.'});db.prepare('INSERT INTO communication_settings VALUES (?,?) ON CONFLICT(organisation_id) DO UPDATE SET follow_ups=excluded.follow_ups').run(req.saas.organisation_id,Number(p.data.follow_ups));res.json({ok:true})});
 app.post('/api/webhooks/communications/resend',async(req,res)=>{
  if(!env.RESEND_WEBHOOK_SECRET)return res.status(503).json({ok:false,error:'Receipt signing secret is not configured.'});
  let event;try{event=new Resend('webhook-verification-only').webhooks.verify({payload:req.rawBody.toString('utf8'),headers:{id:req.get('svix-id'),timestamp:req.get('svix-timestamp'),signature:req.get('svix-signature')},webhookSecret:env.RESEND_WEBHOOK_SECRET})}catch{return res.status(401).json({ok:false,error:'Invalid webhook signature.'})}
  if(event.type==='email.received'&&receiveEmail){
   const emailId=event.data?.email_id;if(!emailId)return res.status(400).json({ok:false,error:'Missing email identifier.'});
   const recipients=(event.data?.to||[]).map(to=>String(to).match(/<([^>]+)>/)?.[1]||String(to));
   const organisations=new Set(recipients.flatMap(to=>db.prepare("SELECT organisation_id FROM comms_channels WHERE channel='email' AND lower(address)=? AND status='active'").all(to.toLowerCase()).map(r=>r.organisation_id)));
   const platformMailbox=String(env.SUPERPRO_SUPPORT_EMAIL||'').trim().toLowerCase(),platformRoute=platformMailbox&&recipients.some(to=>to.toLowerCase()===platformMailbox);
   if(organisations.size>1||(platformRoute&&organisations.size))return res.json({ok:true,routed:false});
   if(!platformRoute&&organisations.size!==1)return res.json({ok:true,routed:false});
   try{const result=await new Resend(env.RESEND_API_KEY).emails.receiving.get(emailId);if(result.error||!result.data)return res.status(503).json({ok:false,error:'Inbound email could not be retrieved. Retry later.'});const mail=result.data,from=String(mail.from||'').match(/<([^>]+)>/)?.[1]||mail.from;if(platformRoute){portalMailInbound({scope:'platform',owner_id:'superpro',provider_id:emailId,from,subject:mail.subject,body:mail.text||'HTML-only email; view through your verified mail provider.'});return res.json({ok:true,routed:true});}receiveEmail({organisation_id:[...organisations][0],channel:'email',contact_address:from,subject:mail.subject||null,body:mail.text||'Email received; open the provider inbox for HTML-only content.',provider:'resend',external_message_id:emailId});return res.json({ok:true,routed:true})}catch{return res.status(503).json({ok:false,error:'Inbound email retrieval is temporarily unavailable.'})}
  }
  const state={'email.sent':'sent','email.delivered':'delivered','email.opened':'opened','email.bounced':'failed','email.failed':'failed','email.complained':'failed','email.suppressed':'failed'}[event.type];
  const recipient=emailRecipient(event.data);
  const kind=event.type==='email.bounced'?'bounce':event.type==='email.complained'?'complaint':null;
  if(recipient!==false)receipt('resend',req.get('svix-id'),event.data?.email_id,state,undefined,{recipient,kind});
  res.json({ok:true});
 });
 app.post('/api/webhooks/communications/telnyx',(req,res)=>{
  if(!verifyTelnyx(req))return res.status(401).json({ok:false,error:'Invalid webhook signature.'});
  telnyxReceipt(req.body?.data);
  res.json({ok:true});
 });
 tenantWebhooks=installTenantIntegrationWebhooks(app,{db,credentials:tenantCredentials,verifyTelnyx,receiveEmail,receipt,onProviderEvent});
 let ticking=false;
 async function tick(){
  if(ticking)return;ticking=true;
  try{tenantWebhooks.flushPending();const rows=db.prepare("SELECT d.* FROM communication_deliveries d LEFT JOIN communication_settings s ON s.organisation_id=d.organisation_id WHERE d.follow_up_state='pending' AND d.follow_up_at<=? AND d.replied_at IS NULL AND d.status<>'failed' AND COALESCE(s.follow_ups,1)=1 LIMIT 20").all(new Date().toISOString());
   for(const row of rows){
    if(!db.prepare("UPDATE communication_deliveries SET follow_up_state='sending' WHERE id=? AND follow_up_state='pending' AND replied_at IS NULL").run(row.id).changes)continue;
    try{const payload=JSON.parse(row.follow_up_json);const r=await sendFollowUp(row,payload);db.prepare('UPDATE communication_deliveries SET follow_up_state=? WHERE id=?').run(r.sent?'sent':'failed',row.id)}catch{db.prepare("UPDATE communication_deliveries SET follow_up_state='failed' WHERE id=?").run(row.id)}
   }
  }finally{ticking=false}
 }
 active={record,inbound};const timer=timers?setInterval(()=>void tick(),60000):null;timer?.unref();
 return {record,receipt,telnyxReceipt,accountScope,inbound,tick,stop(){if(timer)clearInterval(timer)}};
}
