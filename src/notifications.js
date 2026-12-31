// Personal alerts. Each alert belongs to one user in one business. Urgent ones (a job offered to a worker) also go to the
// person's mobile by text; everything else stays in the app bell, so nobody is messaged more than they need to be.
import crypto from 'node:crypto';
import {z} from 'zod';
import { sendTextMessage } from './notify.js';

export function installNotifications(app, { db, env, requireSaasUser, push = null, smsEnv = null }) {
  db.exec(`CREATE TABLE IF NOT EXISTS notification_preferences(organisation_id TEXT NOT NULL,user_id TEXT NOT NULL,muted INTEGER NOT NULL DEFAULT 0,sound INTEGER NOT NULL DEFAULT 0,browser INTEGER NOT NULL DEFAULT 0,sms INTEGER NOT NULL DEFAULT 1,PRIMARY KEY(organisation_id,user_id));`);
  const preferences=(org,user)=>{const row=db.prepare('SELECT muted,sound,browser,sms FROM notification_preferences WHERE organisation_id=? AND user_id=?').get(org,user)||{muted:0,sound:0,browser:0,sms:1};return Object.fromEntries(Object.entries(row).map(([k,v])=>[k,Boolean(v)]))};
  app.get('/api/saas/notification-preferences',requireSaasUser,(req,res)=>res.json({ok:true,preferences:preferences(req.saas.organisation_id,req.saas.user_id)}));
  app.put('/api/saas/notification-preferences',requireSaasUser,(req,res)=>{
    const p=z.object({muted:z.boolean(),sound:z.boolean(),browser:z.boolean(),sms:z.boolean()}).strict().safeParse(req.body);
    if(!p.success)return res.status(400).json({ok:false,error:'Choose valid notification preferences.'});
    db.prepare('INSERT INTO notification_preferences(organisation_id,user_id,muted,sound,browser,sms) VALUES (?,?,?,?,?,?) ON CONFLICT(organisation_id,user_id) DO UPDATE SET muted=excluded.muted,sound=excluded.sound,browser=excluded.browser,sms=excluded.sms').run(req.saas.organisation_id,req.saas.user_id,...['muted','sound','browser','sms'].map(k=>Number(p.data[k])));
    res.json({ok:true,preferences:p.data});
  });
  const orgName = (org) => db.prepare(`SELECT COALESCE(display_name,name) n FROM organisations WHERE id=?`).get(org)?.n || 'Oprun';

  async function notifyUser(org, userId, { kind, title, body = '', link = '', urgent = false, dedupe = null }) {
    if(!db.prepare("SELECT 1 FROM memberships WHERE organisation_id=? AND user_id=? AND status='active'").get(org,userId))return null;
    const id = crypto.randomUUID(), at = new Date().toISOString();
    const ins = db.prepare(`INSERT OR IGNORE INTO user_notifications (id,organisation_id,user_id,kind,title,body,link,urgent,dedupe_key,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)`)
      .run(id, org, userId, kind, String(title).slice(0, 180), String(body).slice(0, 600), link, urgent ? 1 : 0, dedupe, at);
    // Every new alert also goes to the person's phones/desktops (closed app included) unless they muted alerts.
    if (ins.changes && push && !preferences(org,userId).muted) void push.pushToUser(org, userId, { id, kind, title, body, link, urgent }).catch(() => {});
    if (!ins.changes || !urgent || !preferences(org,userId).sms) return ins.changes ? { id } : null;
    const phone = db.prepare(`SELECT phone FROM users WHERE id=?`).get(userId)?.phone;
    // A business that connected its own SMS sender alerts its team from it; otherwise the platform sender is used.
    let viaEnv = env; try { const own = smsEnv?.(org); if (own && String(own.TELNYX_API_KEY || '').trim() && String(own.TELNYX_FROM_NUMBER || '').trim()) viaEnv = own; } catch { /* platform sender */ }
    // T-189: enquiry alerts come from Oprun's enquiry sender (a sender name such as "OprunEnq" or a mobile number set
    // as ENQUIRY_SMS_FROM), so the owner recognises them; the security sender is never used for them.
    const enquiry = /^(receptionist_call|enquiry|new_enquiry)/.test(String(kind));
    if (enquiry && String(env.ENQUIRY_SMS_FROM || '').trim()) viaEnv = { ...env, TELNYX_FROM_NUMBER: String(env.ENQUIRY_SMS_FROM).trim(), TELNYX_PHONE_NUMBER: '', TELNYX_MESSAGING_PROFILE_ID: env.ENQUIRY_SMS_MESSAGING_PROFILE_ID || env.TELNYX_MESSAGING_PROFILE_ID || '' };
    const text = enquiry ? `New enquiry for ${orgName(org)}: ${title}${body ? '. ' + body : ''}` : `${orgName(org)}: ${title}${body ? '. ' + body : ''}`;
    let r = await sendTextMessage(viaEnv, { to: phone,delivery:{organisationId:org,userId,category:kind,subject:title}, text: text.slice(0, 300) });
    // One more try from the platform's own number when a different sender was refused (never for a phone problem).
    if (!r.sent && !r.reconciliation_required && viaEnv !== env && r.reason !== 'no_valid_mobile_number') r = await sendTextMessage(env, { to: phone,delivery:{organisationId:org,userId,category:kind,subject:title}, text: text.slice(0, 300) });
    if (!r.sent) console.warn('[ALERT SMS] not sent', JSON.stringify({ organisation_id: org, kind, reason: r.reason, own_sender: viaEnv !== env && !enquiry }));
    db.prepare(`UPDATE user_notifications SET sms_status=? WHERE id=?`).run(r.sent ? 'sent' : r.reason, id);
    return { id, sms: r.sent };
  }
  async function notifyRoles(org, roles, opts) {
    const users = db.prepare(`SELECT user_id FROM memberships WHERE organisation_id=? AND status='active' AND role IN (${roles.map(() => '?').join(',')})`).all(org, ...roles);
    for (const u of users){if(u.user_id===opts.excludeUserId)continue;await notifyUser(org, u.user_id, { ...opts, dedupe: opts.dedupe ? `${opts.dedupe}:${u.user_id}` : null });}
  }

  app.get('/api/saas/notifications', requireSaasUser, (req, res) => {
    const rows = db.prepare(`SELECT id,kind,title,body,link,urgent,created_at,read_at FROM user_notifications WHERE user_id=? AND organisation_id=? ORDER BY created_at DESC LIMIT 50`).all(req.saas.user_id, req.saas.organisation_id);
    res.json({ ok: true, notifications: rows, unread: db.prepare('SELECT COUNT(*) n FROM user_notifications WHERE user_id=? AND organisation_id=? AND read_at IS NULL').get(req.saas.user_id,req.saas.organisation_id).n,preferences:preferences(req.saas.organisation_id,req.saas.user_id) });
  });
  app.post('/api/saas/notifications/read', requireSaasUser, (req, res) => {
    const p=z.object({ids:z.array(z.string().uuid()).max(50).optional()}).safeParse(req.body||{});
    if(!p.success)return res.status(400).json({ok:false,error:'Choose valid notifications.'});
    const ids=p.data.ids;
    if(!ids||ids.length)db.prepare(`UPDATE user_notifications SET read_at=? WHERE user_id=? AND organisation_id=? AND read_at IS NULL${ids?' AND id IN ('+ids.map(()=>'?').join(',')+')':''}`).run(new Date().toISOString(),req.saas.user_id,req.saas.organisation_id,...(ids||[]));
    res.json({ ok: true });
  });
  function auditEvent(req,event,entityId,auditId){
    const map={
      'worker.created':['Employee / worker added','#workforce'],
      'team.invitation_created':['Staff invitation created','#team'],
      'team.invitation_accepted':['Employee joined the business','#team'],
      'team.role_authorised':['Staff authorisation updated','#team'],
      'worker.document_uploaded':['Worker document uploaded','#workforce'],
      'worker.onboarding_invited':['Workforce onboarding invitation created','#workforce'],
      'customer.created':['Customer added','#customers'],
      'staff_chat.message':['New staff message','#staff-chat'],
      // Business activity (not logs): each reaches the bell and, through push, the person's phone.
      'enquiry.created':['New job enquiry','#work/enquiries',1],
      'customer.created_from_inbox':['New customer from the inbox','#customers/directory',1],
      'quote.created_from_enquiry':['Quote drafted','#work/quotes',1],
      'quote.booking_created':['Quote accepted and booked','#work/bookings',1],
      'work_order.created':['New job created','#work/jobs',1],
      'work_order.completed':['Job completed','#work/jobs',1],
      'job_offer.responded':['A worker responded to a job offer','#work/jobs',1],
      'invoice.issued':['Invoice issued','#money/invoices',2],
      'payment.recorded_manually':['Payment recorded','#money/payments',2],
      'approval.requested':['Approval needed','#today/approvals',1],
      'meeting.created':['Video meeting scheduled','#communications/meetings',1],
      'growth.posts_approved':['Posts approved for publishing','#growth/hub',1]
    };
    const match=map[event];if(!match)return;
    // 1 = work activity for senior staff; 2 = money activity, owner/admin only (managers cannot see finance).
    const activity=Boolean(match[2]);
    const roles=event==='staff_chat.message'?['owner','admin','manager','super_admin','director','employee','contractor']:match[2]===1?['owner','admin','manager','super_admin','director']:['owner','admin'];
    const actor=req.saas.full_name||db.prepare('SELECT full_name FROM users WHERE id=?').get(req.saas.user_id)?.full_name||'A team member';
    void notifyRoles(req.saas.organisation_id,roles,{kind:event.replaceAll('.','_'),title:event==='staff_chat.message'?`New message from ${actor}`:match[0],body:event==='staff_chat.message'?'Open Office chat to read and reply.':activity?`By ${actor}. Tap to open.`:`${actor} updated the business. Open the relevant section to review.`,link:match[1],excludeUserId:(event==='staff_chat.message'||activity)?req.saas.user_id:null,dedupe:`audit:${auditId}`}).catch(()=>{});
  }
  return { notifyUser, notifyRoles, auditEvent };
}
