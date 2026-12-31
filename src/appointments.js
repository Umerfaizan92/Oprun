import { ensureTestModeTable } from './workspace-class.js';
// T-184: Appointments and the business calendar (Work > Bookings).
// - One calendar: bookings (work orders), appointments, Oprun video meetings and Zoom meetings.
// - Suggested free times inside the business's hours, with clash warnings.
// - A video appointment gets its own Oprun meeting and guest link automatically.
// - Reminders: the customer reminder is shown word for word when the appointment is made and is sent only if the
//   person ticks it (that tick is the approval); the team gets an in-app and phone alert before it starts.
import crypto from 'node:crypto';
import { z } from 'zod';
import rateLimit from 'express-rate-limit';

const HOSTS = ['owner', 'admin', 'manager', 'super_admin', 'director'];
const KIND = { in_person: 'In person', phone: 'Phone call', video: 'Video call' };

// Local wall-clock time in a time zone -> UTC Date (no library: correct across daylight saving changes).
// Resolve local wall-clock time without silently shifting DST gaps.
// Ambiguous local times are refused rather than selecting an offset.
export function zonedToUtc(date, hh, mm, tz) {
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date) ||
     !Number.isInteger(hh) || hh<0 || hh>23 ||
     !Number.isInteger(mm) || mm<0 || mm>59)
    throw new RangeError('Invalid local date or time.');

  const target=`${date}T${String(hh).padStart(2,'0')}:${String(mm).padStart(2,'0')}:00`;
  const guess=Date.parse(target+'Z');

  if(!Number.isFinite(guess) ||
     new Date(guess).toISOString().slice(0,19)!==target)
    throw new RangeError('Invalid calendar date.');

  const formatter=new Intl.DateTimeFormat('en-US',{
    timeZone:tz,
    hourCycle:'h23',
    year:'numeric',
    month:'2-digit',
    day:'2-digit',
    hour:'2-digit',
    minute:'2-digit',
    second:'2-digit'
  });

  const wall=instant=>{
    const p=Object.fromEntries(
      formatter.formatToParts(new Date(instant))
        .map(x=>[x.type,x.value])
    );
    return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}`;
  };

  const offsets=new Set();

  for(let h=-36;h<=36;h+=6){
    const instant=guess+h*3600000;
    offsets.add(Date.parse(wall(instant)+'Z')-instant);
  }

  const matches=[...offsets]
    .map(offset=>guess-offset)
    .filter(instant=>wall(instant)===target);

  if(matches.length!==1)
    throw new RangeError(matches.length
      ?'Ambiguous local time. Choose another time.'
      :'This local time does not exist. Choose another time.');

  return new Date(matches[0]);
}


export function installAppointments(app, { db, env = {}, requireSaasUser, requireSaasRole, saasAudit, dispatch, notifications, operationalAuthority, authorizeMutation, now = () => Date.now() }) {
  db.exec(`CREATE TABLE IF NOT EXISTS appointments (
    id TEXT PRIMARY KEY, organisation_id TEXT NOT NULL, customer_id TEXT, contact_name TEXT, contact_email TEXT, contact_phone TEXT,
    title TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'in_person', starts_at TEXT NOT NULL, duration_min INTEGER NOT NULL DEFAULT 30,
    location TEXT, notes TEXT, meeting_id TEXT, status TEXT NOT NULL DEFAULT 'scheduled',
    remind_customer INTEGER NOT NULL DEFAULT 0, remind_channel TEXT, remind_before_min INTEGER NOT NULL DEFAULT 1440, reminder_text TEXT,
    reminded_at TEXT, reminder_error TEXT, staff_before_min INTEGER NOT NULL DEFAULT 30, staff_alerted_at TEXT,
    created_by TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS appointments_org_time ON appointments(organisation_id, starts_at);

    CREATE TABLE IF NOT EXISTS appointment_approval_consumptions (
      token_hash TEXT PRIMARY KEY,
      organisation_id TEXT NOT NULL,
      actor_id TEXT NOT NULL,
      appointment_id TEXT NOT NULL,
      consumed_at TEXT NOT NULL,
      expires_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS appointment_approval_expiry
      ON appointment_approval_consumptions(expires_at);

    CREATE TABLE IF NOT EXISTS appointment_reminder_attempts (
      id TEXT PRIMARY KEY,
      organisation_id TEXT NOT NULL,
      appointment_id TEXT NOT NULL,
      appointment_revision TEXT NOT NULL,
      channel TEXT NOT NULL,
      state TEXT NOT NULL CHECK(
        state IN (
          'claimed',
          'submitted',
          'uncertain',
          'not_configured'
        )
      ),
      claimed_at TEXT NOT NULL,
      resolved_at TEXT,
      provider_reference TEXT,
      UNIQUE(organisation_id,appointment_id)
    );

    CREATE INDEX IF NOT EXISTS appointment_reminder_attempt_org
      ON appointment_reminder_attempts(
        organisation_id,appointment_id,state
      );
    `);

  const reminderAttempt=(o,id)=>db.prepare(
    `SELECT state,provider_reference FROM appointment_reminder_attempts
     WHERE organisation_id=? AND appointment_id=?`
  ).get(o,id);

  const reminderDeliveryState=a=>{
    const attempt=reminderAttempt(
      a.organisation_id,a.id
    );

    if(attempt?.state==='claimed'||
       attempt?.state==='uncertain'||
       a.reminder_error==='Reminder delivery could not be confirmed.')
      return 'delivery_uncertain';

    if(attempt?.state==='submitted'&&
       String(attempt.provider_reference||'').startsWith('simulated-'))
      return 'simulated';

    if(attempt?.state==='submitted'||a.reminded_at)
      return 'sent';

    if(attempt?.state==='not_configured')
      return 'failed';

    if(a.remind_customer)
      return a.reminder_error?'failed':'scheduled';

    if(a.reminder_error==='Reminder approval invalidated by appointment change.')
      return 'approval_required';

    return 'off';
  };
  const iso = () => new Date(now()).toISOString();
  const org = (req) => req.saas.organisation_id;
  const host = [requireSaasUser, requireSaasRole(...HOSTS)];

  const mutationAllowed=(req,action)=>
    HOSTS.includes(req.saas?.role) &&
    typeof authorizeMutation==='function' &&
    authorizeMutation(req,action)===true;

  const mutationGuard=action=>(req,res,next)=>{
    if(!mutationAllowed(req,action))
      return fail(res,403,'You are not authorised to change appointments.');
    next();
  };
  const limiter = rateLimit({ windowMs: 60_000, limit: 60, standardHeaders: true, legacyHeaders: false });
  const fail = (res, status, error, extra = {}) => res.status(status).json({ ok: false, error, ...extra });
  const orgRow = (o) => db.prepare('SELECT COALESCE(display_name,name) name, timezone, country FROM organisations WHERE id=?').get(o) || {};
  const tzOf = (o) => orgRow(o).timezone || 'Australia/Perth';
  const fmt = (v, tz) => new Date(v).toLocaleString('en-AU', { timeZone: tz, weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  const base = () => String(env.PUBLIC_BASE_URL || 'https://www.oprun.ai').replace(/\/$/, '');
  const secretKey = String(env.SAAS_SESSION_SECRET || env.SESSION_SECRET || env.INTEGRATION_ENCRYPTION_KEY || '').trim();
  const guestLink = (m) => (secretKey && m ? `${base()}/saas/meet.html?m=${m.id}#t=${crypto.createHmac('sha256', secretKey).update(`meeting-guest:${m.id}:${m.guest_nonce}`).digest('base64url').slice(0, 32)}` : null);
  const has = (t) => { try { db.prepare(`SELECT 1 FROM ${t} LIMIT 1`).get(); return true; } catch { return false; } };

  // Everything on the calendar between two times.
  function events(o, from, to) {
    const out = [];
    for (const a of db.prepare("SELECT a.*, c.name customer_name FROM appointments a LEFT JOIN tenant_customers c ON c.id=a.customer_id AND c.organisation_id=a.organisation_id WHERE a.organisation_id=? AND a.status<>'cancelled' AND a.starts_at < ? AND datetime(a.starts_at, '+' || a.duration_min || ' minutes') > datetime(?) ORDER BY a.starts_at").all(o, to, from)) {
      const m = a.meeting_id ? db.prepare('SELECT * FROM meetings WHERE id=? AND organisation_id=?').get(a.meeting_id,o) : null;
      out.push({ id: a.id, type: 'appointment', kind: a.kind, kind_label: KIND[a.kind] || a.kind, title: a.title, start: a.starts_at, end: new Date(Date.parse(a.starts_at) + a.duration_min * 6e4).toISOString(), who: a.customer_name || a.contact_name || null,
        location: a.location, notes: a.notes, status: a.status, link: m && m.status === 'open' ? guestLink(m) : null, meeting_id: a.meeting_id, reminder: reminderDeliveryState(a), reminder_error: a.reminder_error, contact_email: a.contact_email, contact_phone: a.contact_phone });
    }
    if (has('work_orders')) for (const w of db.prepare("SELECT w.id,w.title,w.start_at,w.estimated_hours,w.status,w.address,c.name customer FROM work_orders w LEFT JOIN tenant_customers c ON c.id=w.customer_id AND c.organisation_id=w.organisation_id WHERE w.organisation_id=? AND w.status<>'cancelled' AND julianday(w.start_at)<julianday(?) AND julianday(w.start_at)+(CASE WHEN w.estimated_hours>0 THEN w.estimated_hours ELSE 1 END)/24.0>julianday(?) ORDER BY w.start_at").all(o, to, from))
      out.push({ id: w.id, type: 'booking', title: w.title, start: w.start_at, end: new Date(Date.parse(w.start_at) + (Number(w.estimated_hours) || 1) * 36e5).toISOString(), who: w.customer, location: w.address, status: w.status });
    if (has('meetings')) for (const m of db.prepare("SELECT * FROM meetings WHERE organisation_id=? AND status='open' AND julianday(starts_at)<julianday(?) AND julianday(starts_at)+30.0/1440>julianday(?) AND id NOT IN (SELECT meeting_id FROM appointments WHERE organisation_id=meetings.organisation_id AND meeting_id IS NOT NULL)").all(o, to, from))
      out.push({ id: m.id, type: 'meeting', title: m.title, start: m.starts_at, end: new Date(Date.parse(m.starts_at) + 30 * 6e4).toISOString(), status: 'open' });
    if (has('zoom_meetings')) for (const m of db.prepare("SELECT * FROM zoom_meetings WHERE organisation_id=? AND status='scheduled' AND julianday(start_time)<julianday(?) AND julianday(start_time)+COALESCE(NULLIF(duration,0),30)/1440.0>julianday(?)").all(o, to, from))
      out.push({ id: m.id, type: 'zoom', title: m.topic, start: m.start_time, end: new Date(Date.parse(m.start_time) + (m.duration || 30) * 6e4).toISOString(), link: m.join_url, status: 'scheduled' });
    return out.sort((a, b) => a.start.localeCompare(b.start));
  }
  const overlaps = (o, start, end, exceptId = null) => events(o, start, end).filter((e) => e.id !== exceptId && Date.parse(e.start) < Date.parse(end) && Date.parse(e.end) > Date.parse(start));
  const visibleBookings = (req,load,maskHidden) => operationalAuthority ? operationalAuthority.calendar(req,load,maskHidden) : load();

  app.get('/api/saas/calendar', ...host, (req, res) => {
    if(!mutationAllowed(req,'read'))
      return fail(res,403,'You are not authorised to view the business calendar.');

    res.set('Cache-Control','private, no-store');
    const from = Date.parse(req.query.from), to = Date.parse(req.query.to);
    if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from || to - from > 62 * 864e5) return fail(res, 400, 'Choose a date range of up to two months.');
    const load = () => events(org(req),new Date(from).toISOString(),new Date(to).toISOString());
    const visible = visibleBookings(req,load);
    res.json({ ok: true, timezone: tzOf(org(req)), events: visible });
  });

  // Suggested free times: weekdays 8:00-17:00 in the business's time zone (Saturday 9:00-13:00), on the half hour,
  // never in the past and never overlapping anything already on the calendar.
  app.get('/api/saas/appointments/slots', ...host, (req, res) => {
    if(!mutationAllowed(req,'read'))
      return fail(res,403,'You are not authorised to view the business calendar.');

    res.set('Cache-Control','private, no-store');
    const date=String(req.query.date||'');
    const dur=Number(req.query.duration??30);
    if(!Number.isInteger(dur)||dur<15||dur>480)
      return fail(res,400,'Choose a duration between 15 and 480 minutes.');
    const parsedDate=new Date(`${date}T12:00:00Z`);
    if(!/^\d{4}-\d{2}-\d{2}$/.test(date) ||
       !Number.isFinite(parsedDate.getTime()) ||
       parsedDate.toISOString().slice(0,10)!==date)
      return fail(res,400,'Choose a valid calendar date.');
    const tz = tzOf(org(req)), day = new Date(`${date}T12:00:00Z`).getUTCDay();
    const hours = day === 0 ? null : day === 6 ? [9, 13] : [8, 17];
    if (!hours) return res.json({ ok: true, slots: [], note: 'Sunday is outside the default suggested hours. Pick another day or enter a time.' });
    let dayStart,dayEnd;
    try{
      dayStart=zonedToUtc(date,0,0,tz).toISOString();
      const next=new Date(`${date}T12:00:00Z`);
      next.setUTCDate(next.getUTCDate()+1);
      dayEnd=zonedToUtc(next.toISOString().slice(0,10),0,0,tz).toISOString();
    }catch{
      return fail(res,400,'Choose a valid business calendar date.');
    }
    const busy = events(org(req), dayStart, dayEnd);
    const slots = [];
    for (let m = hours[0] * 60; m + dur <= hours[1] * 60 && slots.length < 8; m += 30) {
      let s;
      try{
        s=zonedToUtc(date,Math.floor(m/60),m%60,tz);
      }catch{
        continue;
      }
      const e=new Date(s.getTime()+dur*6e4);
      if (s.getTime() < now() + 15 * 6e4) continue;
      if (busy.some((b) => Date.parse(b.start) < e.getTime() && Date.parse(b.end) > s.getTime())) continue;
      slots.push({ start: s.toISOString(), label: s.toLocaleTimeString('en-AU', { timeZone: tz, hour: 'numeric', minute: '2-digit' }) });
    }
    res.json({ ok: true, slots, note: slots.length ? null : 'No suggested times available within the default scheduling hours.' });
  });

  const reminderText = (a, tz, bizName, link) => `Reminder from ${bizName}: ${a.title} on ${fmt(a.starts_at, tz)}${a.kind === 'video' && link ? `. Join the video call: ${link}` : a.kind === 'phone' ? '. We will call you.' : a.location ? ` at ${a.location}` : ''}. If you need to change it, reply to this message or call us.`;
  const schema = z.object({
    customer_id: z.string().max(80).optional(), contact_name: z.string().trim().max(160).optional(), contact_email: z.email().max(200).optional(), contact_phone: z.string().trim().max(40).optional(),
    title: z.string().trim().min(2).max(200), kind: z.enum(['in_person', 'phone', 'video']).default('in_person'), starts_at: z.iso.datetime(), duration_min: z.number().int().min(15).max(480).default(30),
    location: z.string().trim().max(300).optional(), notes: z.string().trim().max(2000).optional(),
    remind_customer: z.boolean().default(false), remind_channel: z.enum(['email', 'sms']).optional(), remind_before_min: z.number().int().refine((v) => [60, 120, 1440, 2880].includes(v)).default(1440),
    staff_before_min: z.number().int().refine((v) => [0, 15, 30, 60].includes(v)).default(30),
    approve_reminder: z.boolean().default(false),
    reminder_approval_token: z.string().max(256).optional(),
    allow_overlap: z.boolean().default(false)
  }).strict();

  // Bind approval to the authenticated workspace and reviewed message.
  const approvalLifetime=10*60*1000;

  function approvalContent(req,d,cust,email,phone){
    const o=org(req);
    const business=orgRow(o).name||'us';
    const timezone=tzOf(o);

    const link=d.kind==='video'
      ?'[Secure video link generated when saved]'
      :null;

    return {
      organisation:o,
      actor:req.saas.user_id,
      session:req.saas.session_id,
      customer:cust?.id||null,
      contact:d.contact_name||cust?.name||null,
      recipient:d.remind_channel==='email'?email:phone,
      channel:d.remind_channel,
      before:d.remind_before_min,
      title:d.title,
      kind:d.kind,
      start:d.starts_at,
      duration:d.duration_min,
      location:d.location||null,
      timezone,
      business,
      subject:`Reminder: ${d.title}`,
      text:reminderText(d,timezone,business,link)
    };
  }

  function approvalSignature(content,expires){
    return crypto.createHmac('sha256',secretKey)
      .update('appointment-reminder-approval:v1:')
      .update(JSON.stringify({content,expires}))
      .digest('hex');
  }

  function approvalHash(token){
    return crypto.createHash('sha256')
      .update(token)
      .digest('hex');
  }

  function consumeApproval(req,token,appointmentId){
    const hash=approvalHash(token);
    const expires=Number(token.split('.')[0]);

    return db.prepare(`
      INSERT INTO appointment_approval_consumptions
        (token_hash,organisation_id,actor_id,
         appointment_id,consumed_at,expires_at)
      VALUES (?,?,?,?,?,?)
      ON CONFLICT(token_hash) DO NOTHING
    `).run(
      hash,
      org(req),
      req.saas.user_id,
      appointmentId,
      iso(),
      expires
    ).changes===1;
  }

  function validApproval(req,d,cust,email,phone){
    if(!secretKey||!req.saas.session_id||
       !d.approve_reminder||!d.reminder_approval_token)
      return false;

    const match=/^([0-9]{13})[.]([a-f0-9]{64})$/
      .exec(d.reminder_approval_token);

    if(!match)return false;

    const expires=Number(match[1]);

    if(expires<=now()||expires>now()+approvalLifetime)
      return false;

    const expected=approvalSignature(
      approvalContent(req,d,cust,email,phone),
      expires
    );

    return crypto.timingSafeEqual(
      Buffer.from(match[2],'hex'),
      Buffer.from(expected,'hex')
    );
  }

  app.post('/api/saas/appointments', limiter, ...host, mutationGuard('create'), (req, res) => {
    const p = schema.safeParse(req.body || {}); if (!p.success) return fail(res, 400, p.error.issues[0]?.message || 'Check the appointment details.');
    const result=db.transaction(()=>{
    if(!mutationAllowed(req,'create'))
      return {status:403,error:'Appointment creation is not authorised.'};

    const d = p.data, o = org(req), tz = tzOf(o);
    if (Date.parse(d.starts_at) < now() - 5 * 6e4) return {status:400,error:'Choose a time that has not passed.'};
    let cust = null;
    if (d.customer_id) { cust = db.prepare('SELECT id,name,email,phone FROM tenant_customers WHERE id=? AND organisation_id=?').get(d.customer_id, o); if (!cust) return {status:404,error:'Customer not found.'}; }
    const email = d.contact_email || cust?.email || null, phone = d.contact_phone || cust?.phone || null;
    if (d.remind_customer) {
      if(!d.approve_reminder)
        return {
          status:400,
          error:'Review and explicitly approve the customer reminder.'
        };
      if (!d.remind_channel) return {status:400,error:'Choose email or SMS for the reminder.'};

      if(!validApproval(req,d,cust,email,phone))
        return {
          status:400,
          error:'Reminder approval is missing, expired or changed. Review the reminder again.'
        };
      if (d.remind_channel === 'email' && !email) return {status:400,error:'Add the customer\'s email to send an email reminder.'};
      if (d.remind_channel === 'sms' && !phone) return {status:400,error:'Add the customer\'s mobile number to send an SMS reminder.'};
    }
    if(d.remind_customer&&db.prepare(
      'SELECT 1 FROM appointment_approval_consumptions WHERE token_hash=?'
    ).get(approvalHash(d.reminder_approval_token)))
      return {
        status:409,
        error:'This reminder approval has already been used. Review a new reminder preview.'
      };

    const end = new Date(Date.parse(d.starts_at) + d.duration_min * 6e4).toISOString();
    const clash = visibleBookings(req,() => overlaps(o,d.starts_at,end),true);
    if(clash.length&&!d.allow_overlap)
      return {
        status:409,
        error:`This time overlaps ${clash.map(c=>`"${c.title}"`).slice(0,3).join(', ')}.`,
        conflicts:clash.map(c=>({
          title:c.title,start:c.start,type:c.type
        }))
      };
    const id=crypto.randomUUID(),at=iso();

    if(d.remind_customer){
      if(!consumeApproval(req,d.reminder_approval_token,id))
        return {
          status:409,
          error:'This reminder approval has already been used. Review a new reminder preview.'
        };
    }

    let meetingId=null,meeting=null;

      if (d.kind === 'video' && has('meetings')) {
        meetingId = crypto.randomUUID();
        db.prepare("INSERT INTO meetings (id,organisation_id,title,mode,starts_at,status,guests_allowed,guest_nonce,created_by,created_at) VALUES (?,?,?,'video',?,'open',1,?,?,?)").run(meetingId, o, d.title.slice(0, 120), d.starts_at, crypto.randomBytes(12).toString('hex'), req.saas.user_id, at);
        meeting = db.prepare('SELECT * FROM meetings WHERE id=?').get(meetingId);
      }
      const text = d.remind_customer ? reminderText({ ...d }, tz, orgRow(o).name || 'us', guestLink(meeting)) : null;
      db.prepare(`INSERT INTO appointments (id,organisation_id,customer_id,contact_name,contact_email,contact_phone,title,kind,starts_at,duration_min,location,notes,meeting_id,remind_customer,remind_channel,remind_before_min,reminder_text,staff_before_min,created_by,created_at,updated_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(id, o, cust?.id || null, d.contact_name || cust?.name || null, email, phone, d.title, d.kind, d.starts_at, d.duration_min, d.location || null, d.notes || null, meetingId, d.remind_customer ? 1 : 0, d.remind_customer ? d.remind_channel : null, d.remind_before_min, text, d.staff_before_min, req.saas.user_id, at, at);
    return {
      status:201,id,
      kind:d.kind,
      reminder:d.remind_customer?d.remind_channel:'off',
      appointment:events(
        o,
        new Date(Date.parse(d.starts_at)-1).toISOString(),
        end
      ).find(e=>e.id===id),
      overlaps:clash.length
    };
    }).immediate();

    if(result.status!==201)
      return fail(res,result.status,result.error,
        result.conflicts?{conflicts:result.conflicts}:{});

    saasAudit(req,'appointment.created','appointment',
      result.id,{kind:result.kind,reminder:result.reminder});

    res.status(201).json({
      ok:true,
      appointment:result.appointment,
      overlaps:result.overlaps
    });
  });

  // Preview the message template and exact delivery destination.
  app.post('/api/saas/appointments/preview',
    limiter,...host,mutationGuard('create'),(req,res)=>{

    const parsed=schema.safeParse(req.body||{});

    if(!parsed.success)
      return fail(res,400,'Complete the appointment details first.');

    const d=parsed.data;

    if(!secretKey||!req.saas.session_id)
      return fail(res,503,'Reminder approval is unavailable.');

    if(!d.remind_customer||!d.remind_channel)
      return fail(res,400,'Choose a reminder channel.');

    if(Date.parse(d.starts_at)<=now())
      return fail(res,400,'Choose a future appointment time.');

    const o=org(req);

    const cust=d.customer_id
      ?db.prepare(
        'SELECT id,name,email,phone FROM tenant_customers WHERE id=? AND organisation_id=?'
      ).get(d.customer_id,o)
      :null;

    if(d.customer_id&&!cust)
      return fail(res,404,'Customer not found.');

    const email=d.contact_email||cust?.email||null;
    const phone=d.contact_phone||cust?.phone||null;

    const content=approvalContent(req,d,cust,email,phone);

    if(!content.recipient)
      return fail(res,400,'Add a recipient for the selected reminder channel.');

    if(d.kind==='video'&&!has('meetings'))
      return fail(res,503,'Video meetings are unavailable.');

    const expires=now()+approvalLifetime;

    res.set('Cache-Control','no-store');

    res.json({
      ok:true,
      text:content.text,
      subject:content.subject,
      recipient:content.recipient,
      channel:content.channel,
      before:content.before,
      expires_at:new Date(expires).toISOString(),
      approval_token:`${expires}.${approvalSignature(content,expires)}`,
      generated_video_link:d.kind==='video'
    });
  });

  app.patch('/api/saas/appointments/:id', limiter, ...host, mutationGuard('edit'), (req, res) => {
    const result=db.transaction(()=>{
    if(!mutationAllowed(req,'edit'))
      return {status:403,error:'Appointment editing is not authorised.'};

    const a=db.prepare(
      'SELECT * FROM appointments WHERE id=? AND organisation_id=?'
    ).get(req.params.id,org(req));

    if(!a)
      return {status:404,error:'Appointment not found.'};
    const p = z.object({ status: z.enum(['scheduled', 'done', 'cancelled']).optional(), starts_at: z.iso.datetime().optional(), duration_min: z.number().int().min(15).max(480).optional(), notes: z.string().max(2000).optional(), allow_overlap: z.boolean().default(false) }).strict().safeParse(req.body || {});
    if (!p.success) return {status:400,error:'Check the changes.'};
    const d = p.data, starts = d.starts_at || a.starts_at, dur = d.duration_min || a.duration_min, end = new Date(Date.parse(starts) + dur * 6e4).toISOString();
    if ((d.starts_at || d.duration_min) && !d.allow_overlap) {
      const clash = visibleBookings(req,() => overlaps(org(req),starts,end,a.id).filter(c => c.id !== a.meeting_id),true);
      if(clash.length)
        return {
          status:409,
          error:`This time overlaps ${clash.map(c=>`"${c.title}"`).slice(0,3).join(', ')}.`
        };
    }
    const moved=Boolean(d.starts_at&&d.starts_at!==a.starts_at);
    const durationChanged=Boolean(
      d.duration_min&&d.duration_min!==a.duration_min
    );

    const approvalInvalidated=moved||durationChanged||
      Boolean(d.status&&d.status!==a.status);

    if(moved&&Date.parse(starts)<now()-5*6e4)
      return {
        status:400,
        error:'Choose a time that has not passed.'
      };

    if(a.status!=='scheduled'&&
       (moved||durationChanged||d.status==='scheduled'))
      return {
        status:409,
        error:'Create a new appointment instead of reopening a closed appointment.'
      };
    db.prepare(`UPDATE appointments SET
      status=?,starts_at=?,duration_min=?,notes=?,
      remind_customer=CASE WHEN ? THEN 0 ELSE remind_customer END,
      reminder_error=CASE
        WHEN reminder_error='Reminder delivery could not be confirmed.'
        THEN reminder_error
        WHEN ? AND remind_customer=1 AND reminded_at IS NULL
        THEN 'Reminder approval invalidated by appointment change.'
        ELSE reminder_error END,
      staff_alerted_at=CASE WHEN ? THEN NULL ELSE staff_alerted_at END,
      updated_at=?
      WHERE id=? AND organisation_id=?`)
      .run(
        d.status||a.status,starts,dur,d.notes??a.notes,
        approvalInvalidated?1:0,
        approvalInvalidated?1:0,
        moved?1:0,
        iso(),a.id,org(req)
      );

    if (a.meeting_id && (moved || d.status === 'cancelled')) db.prepare(`UPDATE meetings SET starts_at=?${d.status === 'cancelled' ? ",status='ended',ended_at=?" : ''} WHERE id=? AND organisation_id=?`).run(...(d.status === 'cancelled' ? [starts, iso(), a.meeting_id, org(req)] : [starts, a.meeting_id, org(req)]));
    return {
      status:200,id:a.id,
      appointmentStatus:d.status||null,
      moved:Boolean(moved),
      reminderApprovalInvalidated:
        Boolean(approvalInvalidated&&a.remind_customer)
    };
    }).immediate();

    if(result.status!==200)
      return fail(res,result.status,result.error);

    saasAudit(req,'appointment.updated','appointment',
      result.id,{
        status:result.appointmentStatus,
        moved:result.moved,
        reminderApprovalInvalidated:
          result.reminderApprovalInvalidated
      });

    res.json({
      ok:true,
      reminderApprovalInvalidated:
        result.reminderApprovalInvalidated
    });
  });

  // Reapprove an existing appointment without creating another booking.
  const reapprovalSchema=z.object({
    remind_channel:z.enum(['email','sms']),
    remind_before_min:z.number().int()
      .refine(v=>[60,120,1440,2880].includes(v)),
    approve_reminder:z.boolean().default(false),
    reminder_approval_token:z.string().max(256).optional()
  }).strict();

  function existingApproval(req,a,d){
    const timezone=tzOf(a.organisation_id);
    const business=orgRow(a.organisation_id).name||'us';

    const meeting=a.meeting_id
      ?db.prepare(
        'SELECT * FROM meetings WHERE id=? AND organisation_id=?'
      ).get(a.meeting_id,a.organisation_id)
      :null;

    const link=meeting&&meeting.status==='open'
      ?guestLink(meeting):null;

    if(a.kind==='video'&&!link)return null;

    return {
      purpose:'existing-appointment-reminder',
      organisation:a.organisation_id,
      actor:req.saas.user_id,
      session:req.saas.session_id,
      appointment:a.id,
      revision:a.updated_at,
      customer:a.customer_id,
      recipient:d.remind_channel==='email'
        ?a.contact_email:a.contact_phone,
      channel:d.remind_channel,
      before:d.remind_before_min,
      title:a.title,
      kind:a.kind,
      start:a.starts_at,
      duration:a.duration_min,
      location:a.location,
      timezone,
      business,
      subject:`Reminder: ${a.title}`,
      text:reminderText(a,timezone,business,link)
    };
  }

  function reapprovalContext(req){
    if(!mutationAllowed(req,'edit'))
      return {status:403,error:'Appointment editing is not authorised.'};

    if(!secretKey||!req.saas.session_id)
      return {status:503,error:'Reminder approval is unavailable.'};

    const parsed=reapprovalSchema.safeParse(req.body||{});

    if(!parsed.success)
      return {status:400,error:'Check the reminder details.'};

    const a=db.prepare(
      'SELECT * FROM appointments WHERE id=? AND organisation_id=?'
    ).get(req.params.id,org(req));

    if(!a)
      return {status:404,error:'Appointment not found.'};

    if(a.status!=='scheduled'||Date.parse(a.starts_at)<=now())
      return {status:409,error:'Only future scheduled appointments can be approved.'};

    const previousAttempt=reminderAttempt(
      a.organisation_id,a.id
    );

    if(previousAttempt?.state==='claimed'||
       previousAttempt?.state==='uncertain'||
       a.reminder_error==='Reminder delivery could not be confirmed.')
      return {
        status:409,
        error:'The previous delivery outcome is uncertain. Reconcile it with the provider before sending another reminder.'
      };

    if(a.reminded_at||previousAttempt)
      return {
        status:409,
        error:'A previous reminder attempt requires reconciliation before another reminder can be approved.'
      };

    const d=parsed.data;
    const content=existingApproval(req,a,d);

    if(!content||!content.recipient)
      return {status:400,error:'The reminder recipient or video link is unavailable.'};

    return {status:200,a,d,content};
  }

  app.post('/api/saas/appointments/:id/reminder-preview',
    limiter,...host,mutationGuard('edit'),(req,res)=>{

    const result=db.transaction(
      ()=>reapprovalContext(req)
    )();

    if(result.status!==200)
      return fail(res,result.status,result.error);

    const {content}=result;
    const expires=now()+approvalLifetime;

    res.set('Cache-Control','no-store');

    res.json({
      ok:true,
      text:content.text,
      subject:content.subject,
      recipient:content.recipient,
      channel:content.channel,
      before:content.before,
      expires_at:new Date(expires).toISOString(),
      approval_token:`${expires}.${approvalSignature(content,expires)}`
    });
  });

  app.post('/api/saas/appointments/:id/reminder-approve',
    limiter,...host,mutationGuard('edit'),(req,res)=>{

    const result=db.transaction(()=>{
      const context=reapprovalContext(req);

      if(context.status!==200)return context;

      const {a,d,content}=context;

      const match=/^([0-9]{13})[.]([a-f0-9]{64})$/
        .exec(d.reminder_approval_token||'');

      if(!d.approve_reminder||!match)
        return {status:400,error:'Review and approve the reminder first.'};

      const expires=Number(match[1]);

      if(expires<=now()||expires>now()+approvalLifetime)
        return {status:400,error:'Reminder approval expired.'};

      const expected=approvalSignature(content,expires);

      if(!crypto.timingSafeEqual(
        Buffer.from(match[2],'hex'),
        Buffer.from(expected,'hex')
      ))
        return {status:400,error:'Appointment or reminder details changed. Review again.'};

      if(!consumeApproval(req,d.reminder_approval_token,a.id))
        return {status:409,error:'This reminder approval has already been used.'};

      const changed=db.prepare(`
        UPDATE appointments SET
          remind_customer=1,
          remind_channel=?,
          remind_before_min=?,
          reminder_text=?,
          reminder_error=NULL,
          updated_at=?
        WHERE id=? AND organisation_id=?
          AND status='scheduled'
          AND reminded_at IS NULL
          AND updated_at=?
      `).run(
        d.remind_channel,
        d.remind_before_min,
        content.text,
        iso(),
        a.id,a.organisation_id,a.updated_at
      );

      if(changed.changes!==1)
        throw new Error('Appointment changed during reminder approval.');

      return {status:200,id:a.id,channel:d.remind_channel};
    }).immediate();

    if(result.status!==200)
      return fail(res,result.status,result.error);

    saasAudit(req,'appointment.reminder.approved',
      'appointment',result.id,{channel:result.channel});

    res.json({ok:true});
  });

  // ---- reminders and team alerts ----
  ensureTestModeTable(db);

  const workspaceRevoked = org => Boolean(
    db.prepare(`
      SELECT 1 FROM organisation_test_mode
      WHERE organisation_id=?
        AND revoked_at IS NOT NULL
    `).get(org)
  );

  let sweeping = false;
  async function sweep() {
    if (sweeping) return; sweeping = true;
    try {
      const t = now(), soon = new Date(t + 49 * 36e5).toISOString(), past = new Date(t - 36e5).toISOString();
      for (const a of db.prepare("SELECT * FROM appointments WHERE status='scheduled' AND starts_at BETWEEN ? AND ? ORDER BY starts_at LIMIT 200").all(past, soon)) {
        if(workspaceRevoked(a.organisation_id))
          continue;

        const start = Date.parse(a.starts_at);
        if (a.remind_customer && !a.reminded_at && !a.reminder_error && t >= start - a.remind_before_min * 6e4 && t < start) {
          // Persist a unique attempt before contacting any provider.
          // An unresolved attempt must never be automatically replayed.
          const attemptId=crypto.randomUUID();

          const claimed=db.transaction(()=>{
            if(workspaceRevoked(a.organisation_id))
              return false;

            if(reminderAttempt(a.organisation_id,a.id))
              return false;

            const current=db.prepare(`
              SELECT id FROM appointments
              WHERE id=? AND organisation_id=?
                AND status='scheduled'
                AND remind_customer=1
                AND reminded_at IS NULL
                AND reminder_error IS NULL
                AND starts_at=?
                AND updated_at=?
                AND remind_channel IS ?
                AND reminder_text IS ?
                AND contact_email IS ?
                AND contact_phone IS ?
            `).get(
              a.id,a.organisation_id,
              a.starts_at,a.updated_at,a.remind_channel,
              a.reminder_text,a.contact_email,a.contact_phone
            );

            if(!current||Date.parse(a.starts_at)<=now())
              return false;

            return db.prepare(`
              INSERT OR IGNORE INTO appointment_reminder_attempts(
                id,organisation_id,appointment_id,
                appointment_revision,channel,state,claimed_at
              ) VALUES(?,?,?,?,?,'claimed',?)
            `).run(
              attemptId,a.organisation_id,a.id,
              a.updated_at,a.remind_channel,iso()
            ).changes===1;
          }).immediate();

          if(claimed){
            let state='uncertain';
            let reason='Reminder delivery could not be confirmed.';
            let providerReference=null;

            try{
              const externalId=await dispatch({
                id:attemptId,
                organisation_id:a.organisation_id,
                purpose:'appointment_reminder',
                channel:a.remind_channel,
                contact_address:a.remind_channel==='email'
                  ?a.contact_email:a.contact_phone,
                subject:`Reminder: ${a.title}`,
                body:a.reminder_text
              });

              if(externalId?.simulated===true){
                const reference=externalId.reference;

                if(typeof reference!=='string'||
                   !reference.startsWith('simulated-'))
                  throw new Error(
                    'Simulation reference could not be confirmed.'
                  );

                // Preserve the existing durable state constraint.
                // A simulated reference is not provider acceptance.
                state='submitted';
                reason=null;
                providerReference=reference;
              }else{
                if(typeof externalId!=='string'||
                   !externalId.trim())
                  throw new Error(
                    'Provider acceptance could not be confirmed.'
                  );

                state='submitted';
                reason=null;
                providerReference=externalId.trim();
              }

            }catch(error){
              if(error?.code==='NOT_CONFIGURED'){
                state='not_configured';
                reason='Reminder provider is not configured.';
              }
            }

            // Reconcile by immutable attempt identity, not the
            // mutable appointment revision or current status.
            db.transaction(()=>{
              const resolved=db.prepare(`
                UPDATE appointment_reminder_attempts
                SET state=?,resolved_at=?,provider_reference=?
                WHERE id=? AND organisation_id=?
                  AND appointment_id=? AND state='claimed'
              `).run(
                state,iso(),providerReference,
                attemptId,a.organisation_id,a.id
              );

              if(resolved.changes!==1)
                throw new Error(
                  'Reminder attempt reconciliation failed.'
                );

              db.prepare(`
                UPDATE appointments SET
                  reminded_at=CASE
                    WHEN ?='submitted' AND ?=0 THEN ?
                    ELSE reminded_at END,
                  reminder_error=?
                WHERE id=? AND organisation_id=?
              `).run(
                state,
                String(providerReference||'').startsWith('simulated-')?1:0,
                iso(),reason,
                a.id,a.organisation_id
              );
            }).immediate();

            if(reason){
              notifications?.notifyRoles?.(
                a.organisation_id,
                ['owner','admin'],
                {
                  kind:'appointment',
                  title:'Reminder requires attention: '+a.title,
                  body:reason,
                  link:'#work/bookings',
                  dedupe:'appt-fail:'+attemptId
                }
              ).catch(()=>{});
            }
          }
        }
        if(workspaceRevoked(a.organisation_id))
          continue;

        if (a.staff_before_min && !a.staff_alerted_at && t >= start - a.staff_before_min * 6e4 && t < start + 5 * 6e4) {
          if (db.prepare(`UPDATE appointments SET staff_alerted_at=?
      WHERE id=? AND organisation_id=?
        AND status='scheduled'
        AND staff_alerted_at IS NULL
        AND NOT EXISTS (
          SELECT 1 FROM organisation_test_mode tm
          WHERE tm.organisation_id=appointments.organisation_id
            AND tm.revoked_at IS NOT NULL
        )
        AND starts_at=?
        AND updated_at=?`)
      .run(iso(),a.id,a.organisation_id,
        a.starts_at,a.updated_at).changes)
            notifications?.notifyRoles?.(a.organisation_id, ['owner', 'admin', 'manager'], { kind: 'appointment', title: `${KIND[a.kind] || 'Appointment'} at ${fmt(a.starts_at, tzOf(a.organisation_id)).split(', ').pop()}: ${a.title}`, body: [a.contact_name, a.location].filter(Boolean).join(' · ') || 'Open Bookings for details.', link: '#work/bookings', dedupe: `appt:${a.id}` }).catch(() => {});
        }
      }
    } finally { sweeping = false; }
  }
  const timer = setInterval(() => { sweep().catch(() => {}); }, Number(env.APPOINTMENT_SWEEP_MS) || 60_000); timer.unref?.();
  return { sweep, events };
}
