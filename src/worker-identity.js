import { appendAuditLog } from './db.js';
import { identityDigest, workerIdentityTestWriter } from './worker-identity-schema.js';

const maximumRoster = 200;
const activeOrganisation = ['active','trial','trialing'];
const reviewerRoles = ['admin','manager'];
const outcomes = ['supported','refused'];

function requireState(condition,message) {
  if (!condition) throw new Error('worker identity: '+message);
}
function requireId(value) {
  requireState(typeof value==='string' && value.length>0 && value.length<=128,'invalid identifier');
  return value;
}

// No startup integration, environment switch or HTTP adapter. The context and
// readiness providers are trusted test composition, never request parameters.
export function createWorkerIdentityService(db,{enabled=false,authenticatedContext,readiness}={}) {
  const write=enabled===true && workerIdentityTestWriter(db);
  const get=(sql,...args)=>db.prepare(sql).get(...args);
  const all=(sql,...args)=>db.prepare(sql).all(...args);
  const run=(sql,...args)=>db.prepare(sql).run(...args);
  function operation(work,{restrictive=false}={}) {
    requireState(write && typeof authenticatedContext==='function' && typeof readiness==='function','disabled');
    return write(()=>{
      const now=Date.now();
      const context=authenticatedContext();
      const actor=context?.user_id;
      const tenant=context?.organisation_id;
      const session=get(`SELECT s.user_id,m.role,o.status FROM user_sessions s
        JOIN users u ON u.id=s.user_id AND u.status='active'
        JOIN memberships m ON m.user_id=s.user_id AND m.status='active'
        JOIN organisations o ON o.id=m.organisation_id
        WHERE s.id=? AND s.user_id=? AND m.organisation_id=? AND s.expires_at>?`,
      context?.session_id??null,actor??null,tenant??null,new Date(now).toISOString());
      requireState(session && activeOrganisation.includes(session.status),'authenticated context required');
      const ready=readiness(tenant);
      requireState(ready?.writerCoverage===true && (restrictive || ready?.privacy===true && ready?.recovery===true),'readiness uncertain');
      return work({now,actor,tenant,role:session.role});
    });
  }
  function live(tenant,actor) {
    const member=get("SELECT m.role FROM memberships m JOIN users u ON u.id=m.user_id AND u.status='active' WHERE m.organisation_id=? AND m.user_id=? AND m.status='active'",tenant,actor);
    requireState(member,'actor authority lost');
    return member.role;
  }
  function period(tenant,actor) {
    const role=live(tenant,actor);
    let row=get(`SELECT p.* FROM wi_period p WHERE (tenant,actor)=(?,?)
      AND NOT EXISTS(SELECT 1 FROM wi_period_end e WHERE (e.tenant,e.actor,e.generation)=(p.tenant,p.actor,p.generation))`,tenant,actor);
    if (!row) {
      const generation=get('SELECT coalesce(max(generation),0)+1 n FROM wi_period WHERE (tenant,actor)=(?,?)',tenant,actor).n;
      run('INSERT INTO wi_period VALUES(?,?,?,?)',tenant,actor,generation,role);
      row={actor,role,generation};
    }
    requireState(row.role===role,'authority incarnation uncertain');
    return row;
  }
  function exactPeriod(tenant,actor,generation) {
    const row=period(tenant,actor);
    requireState(row.generation===generation,'authority incarnation ended');
    return row;
  }
  function grant(context,id) {
    const {tenant,actor,now}=context;
    const row=get('SELECT * FROM wi_appointment WHERE (tenant,id)=(?,?)',tenant,id);
    requireState(row && row.reviewer===actor && now<Math.min(row.expires,row.review_due),'appointment unavailable');
    requireState(exactPeriod(tenant,row.issuer,row.issuer_generation).role==='owner' &&
      reviewerRoles.includes(exactPeriod(tenant,actor,row.reviewer_generation).role),'appointment authority lost');
    return row;
  }
  function audit({tenant,actor,role},action,id,metadata) {
    return appendAuditLog(db,{organisation_id:tenant,user_id:actor,user_role:role,module:'worker_identity',
      action:'worker_identity.'+action,entity_type:'worker_identity',entity_id:id,metadata}).id;
  }
  const current=tenant=>get('SELECT * FROM wi_current WHERE tenant=?',tenant);
  function fullRoster(tenant) {
    requireState(!get('SELECT 1 FROM wi_privacy WHERE tenant=? LIMIT 1',tenant),'lawful roster uncertain after privacy restriction');
    const {n}=get('SELECT count(*) n FROM workers WHERE organisation_id=?',tenant);
    requireState(n<=maximumRoster,'complete roster exceeds 200');
    requireState(n>0,'roster empty');
    return all('SELECT id AS worker FROM workers WHERE organisation_id=? ORDER BY id',tenant);
  }
  function reviewFor(context,id) {
    const row=get('SELECT * FROM wi_review WHERE (tenant,id)=(?,?)',context.tenant,id);
    requireState(row && row.reviewer===context.actor && !restricted(context.tenant,row.subject),'review unavailable');
    const approval=grant(context,row.appointment);
    exactPeriod(context.tenant,row.requester,row.requester_generation);
    requireState(current(context.tenant)?.seq===row.publication,'snapshot no longer current');
    requireState(linkedActor(context.tenant,row.subject)===row.requester,'linked requester changed');
    eligiblePublication(context.tenant);
    return {row,approval};
  }
  const caseRow=(tenant,id)=>get(`SELECT c.*,e.status,e.revision,e.action FROM wi_case c
     JOIN wi_case_event e ON (e.tenant,e.case_id)=(c.tenant,c.id)
     WHERE (c.tenant,c.id)=(?,?) ORDER BY e.revision DESC LIMIT 1`,tenant,id);
  const head=(tenant,subject)=>get('SELECT * FROM wi_head WHERE (tenant,subject)=(?,?)',tenant,subject);
  const restricted=(tenant,subject)=>get("SELECT 1 FROM wi_privacy WHERE tenant=? AND subject IN (?, '*')",tenant,subject);
  const linkedActor=(tenant,subject)=>get('SELECT user_id FROM workers WHERE (organisation_id,id)=(?,?)',tenant,subject)?.user_id;
  function eligiblePublication(tenant) {
    const p=current(tenant);
    if(!p)return null;
    const closed=get('SELECT digest FROM wi_roster_closed WHERE (tenant,revision)=(?,?)',tenant,p.revision);
    requireState(closed.digest===identityDigest(fullRoster(tenant)),'roster instrumentation mismatch');
    return p;
  }
  const anchor=(tenant,id,subject)=>all("SELECT subject FROM wi_head WHERE (tenant,identity,status)=(?,?,'confirmed') AND subject<>?",tenant,id,subject)
    .some(row=>!restricted(tenant,row.subject)) && !get('SELECT 1 FROM wi_retirement WHERE (tenant,identity)=(?,?)',tenant,id);
  const held=(tenant,id)=>get('SELECT 1 FROM wi_outstanding WHERE (tenant,identity)=(?,?)',tenant,id);
  function candidateEvidence(row,action,target,pinned=null) {
    requireState(['distinct','continuity','reaffirm','correct','correct_distinct'].includes(action),'outcome action required');
    requireId(target);
    const peers=all(`SELECT worker FROM wi_disposition WHERE (tenant,review,result)=(?,?,'supported')
      AND worker<>? ORDER BY worker`,row.tenant,row.id,row.subject);
    if(action==='distinct'||action==='correct_distinct'){
      requireState(!peers.length,'distinct outcome conflicts with supported peers');
      return null;
    }
    const anchors=peers.map(({worker})=>{
      const h=head(row.tenant,worker);
      requireState(h?.status==='confirmed' && h.identity===target && !restricted(row.tenant,worker) &&
        !get('SELECT 1 FROM wi_retirement WHERE (tenant,identity)=(?,?)',row.tenant,target),
      'supported peer is not a usable target');
      return h;
    });
    if(action==='reaffirm')return null;
    requireState(anchors.length && !held(row.tenant,target),'supported target anchor required');
    const selected=pinned ? anchors.find(h=>h.subject===pinned.anchor && h.revision===pinned.anchor_revision) : anchors[0];
    requireState(selected,'pinned target anchor changed');
    return selected;
  }
  function step(context,{caseId,expected,expectedHead,action,target,review,appointment},componentCases) {
    const {tenant,actor}=context;
    const c=caseRow(tenant,caseId);
    requireState(c && c.revision===expected,'stale case predecessor');
    const h=head(tenant,c.subject);
    requireState((h?.revision??null)===expectedHead,'stale relationship predecessor');
    const g=period(tenant,actor).generation;
    const revision=c.revision+1;
    let status, link, release=false, outcome;
    const own=()=>requireState(actor===c.requester && g===c.requester_generation,'requester authority required');
    const adjudicate=()=>{
      requireState(actor!==c.requester && linkedActor(tenant,c.subject)===c.requester,'adjudicator conflict or requester changed');
      const a=grant(context,appointment);
      exactPeriod(tenant,c.requester,c.requester_generation);
      return a;
    };
    const reviewed=()=>{
      adjudicate();
      requireState(!restricted(tenant,c.subject),'restrictive privacy');
      const row=get(`SELECT d.*,b.case_id,b.case_revision FROM wi_decision d JOIN wi_case_review b USING(tenant,review)
        WHERE (d.tenant,d.review)=(?,?)`,tenant,review);
      requireState(row?.subject===c.subject && row.case_id===caseId && row.case_revision===expected &&
        row.reviewer===actor && row.appointment===appointment && row.requester===c.requester &&
        row.requester_generation===c.requester_generation && row.publication===current(tenant)?.seq &&
        row.disposition==='supported','exact supported review required');
      const intent=get('SELECT * FROM wi_intent WHERE (tenant,review)=(?,?)',tenant,review);
      requireState(intent?.action===action && intent.target===target,'exact review outcome required');
      candidateEvidence({tenant,id:review,subject:c.subject},action,target,intent);
      outcome=row.review;
    };
    switch(action) {
      case 'admit':
        adjudicate();requireState(c.status==='intake' && !h,'assessment unavailable');status='open';break;
      case 'inadmissible':
        adjudicate();requireState(c.status==='intake','intake unavailable');status='inadmissible';break;
      case 'join':
        own();requireState(c.status==='disputed' && h?.case_id===caseId,'dispute unavailable');status='disputed';break;
      case 'withdraw':
        own();requireState(['intake','open','disputed'].includes(c.status),'withdrawal unavailable');
        requireState(c.status!=='open' || !h,'assessment has a relationship dependency');
        status=c.status==='disputed'?'disputed':'withdrawn';break;
      case 'dispute':
        adjudicate();requireState(c.status==='intake' && h?.status==='confirmed' && target===h.identity,'dispute target unavailable');
        status='disputed';link={target,status:'disputed'};break;
      case 'distinct':
      case 'continuity':
        reviewed();requireState(c.status==='open' && !h,'establishment unavailable');
        requireId(target);
        if(action==='distinct')run('INSERT INTO wi_identity VALUES(?,?,?)',tenant,target,caseId);
        else requireState(anchor(tenant,target,c.subject) && !held(tenant,target),'anchor unavailable');
        status='resolved';link={target,status:'confirmed'};break;
      case 'reaffirm':
      case 'correct':
      case 'correct_distinct': {
        reviewed();requireState(c.status==='disputed' && h?.status==='disputed' && h.case_id===caseId,'dispute unavailable');
        requireState(get('SELECT 1 FROM wi_outstanding WHERE (tenant,case_id,identity)=(?,?,?)',tenant,caseId,h.identity),'dispute hold unavailable');
        const previous=get(`SELECT e.actor FROM wi_link l JOIN wi_case_event e ON (e.tenant,e.case_id,e.revision)=(l.tenant,l.case_id,l.case_revision)
          WHERE (l.tenant,l.subject,l.revision)=(?,?,?)`,tenant,c.subject,h.previous);
        requireState(previous?.actor!==actor,'previous adjudicator conflict');
        const others=all('SELECT case_id FROM wi_outstanding WHERE tenant=? AND identity=? AND case_id<>?',tenant,h.identity,caseId);
        requireState(!others.length || others.every(row=>componentCases?.has(row.case_id)),'coordinated adjudication required');
        requireId(target);
        if(action==='reaffirm')requireState(target===h.identity,'reaffirmation identity mismatch');
        else {
          requireState(target!==h.identity,'correction identity unchanged');
          if(action==='correct_distinct')run('INSERT INTO wi_identity VALUES(?,?,?)',tenant,target,caseId);
          else requireState(anchor(tenant,target,c.subject) && !held(tenant,target),'correction anchor unavailable');
        }
        status='resolved';link={target,status:'confirmed'};release=true;break;
      }
      default: throw new Error('worker identity: unsupported transition');
    }
    run('INSERT INTO wi_case_event VALUES(?,?,?,?,?,?,?,?)',tenant,caseId,revision,expected,actor,g,action,status);
    if(link)run('INSERT INTO wi_link VALUES(?,?,?,?,?,?,?,?)',tenant,c.subject,(h?.revision??0)+1,h?.revision??null,caseId,revision,link.target,link.status);
    if(action==='dispute')run('INSERT INTO wi_hold VALUES(?,?,?)',tenant,caseId,h.identity);
    if(release)run('INSERT INTO wi_release VALUES(?,?,?,?)',tenant,caseId,h.identity,revision);
    if(outcome)run('INSERT INTO wi_case_outcome VALUES(?,?,?,?)',tenant,caseId,revision,outcome);
    audit(context,'case_transition',caseId,{action,revision,subject:c.subject,target:link?.target??null,review:outcome??null});
    return revision;
  }
  return Object.freeze({
    closeRoster() {
      return operation(({tenant,role})=>{
        requireState(role==='owner','owner required');
        const rows=fullRoster(tenant);
        run('INSERT INTO wi_clock VALUES(?,1) ON CONFLICT DO NOTHING',tenant);
        const {revision}=get('SELECT revision FROM wi_clock WHERE tenant=?',tenant);
        const existing=get('SELECT * FROM wi_roster_closed WHERE (tenant,revision)=(?,?)',tenant,revision);
        if(existing) {
          requireState(existing.digest===identityDigest(rows),'roster instrumentation mismatch');
          return revision;
        }
        for(const {worker} of rows)run('INSERT INTO wi_roster VALUES(?,?,?)',tenant,revision,worker);
        run('INSERT INTO wi_roster_closed VALUES(?,?,?,?)',tenant,revision,rows.length,identityDigest(rows));
        return revision;
      });
    },
    stage({id,revision,workers:members}) {
      return operation(({tenant,role})=>{
        requireId(id);
        requireState(role==='owner' && Array.isArray(members) && members.length>0 && members.length<=maximumRoster,'staging request refused');
        run('INSERT INTO wi_capture VALUES(?,?,?) ON CONFLICT DO NOTHING',tenant,id,revision);
        for(const worker of members)run('INSERT INTO wi_stage VALUES(?,?,?,?)',tenant,id,revision,requireId(worker));
      });
    },
    publish({id,expectedSequence}) {
      return operation(({tenant,role})=>{
        requireState(role==='owner','owner required');
        const c=get('SELECT * FROM wi_capture JOIN wi_roster_closed USING(tenant,revision) WHERE (tenant,id)=(?,?)',tenant,id);
        const clock=get('SELECT revision FROM wi_clock WHERE tenant=?',tenant);
        const seq=get('SELECT coalesce(max(seq),0) n FROM wi_publication WHERE tenant=?',tenant).n;
        requireState(c && c.revision===clock?.revision && expectedSequence===seq,'stale capture or predecessor');
        const rows=all('SELECT worker FROM wi_stage WHERE (tenant,capture)=(?,?) ORDER BY worker',tenant,id);
        const actual=fullRoster(tenant);
        requireState(rows.length===c.count && identityDigest(rows)===c.digest && identityDigest(actual)===c.digest,'incomplete or substituted roster');
        run('INSERT INTO wi_publication VALUES(?,?,?,?)',tenant,seq+1,id,c.revision);
        return seq+1;
      });
    },
    current() {
      return operation(({tenant})=>eligiblePublication(tenant));
    },
    issueAppointment(request) {
      return operation(context=>{
        const {tenant,actor,now,role}=context;
        requireState(Object.keys(request).every(key=>['id','reviewer','expires','reviewDue'].includes(key)),'unexpected issuance field');
        const {id,reviewer,expires,reviewDue}=request;
        requireId(id);requireId(reviewer);
        requireState(role==='owner' && actor!==reviewer && Number.isSafeInteger(expires) &&
          Number.isSafeInteger(reviewDue) && now<reviewDue && reviewDue<=expires &&
          expires-now<=366*86400000,'issuance refused');
        const o=period(tenant,actor),r=period(tenant,reviewer);
        requireState(reviewerRoles.includes(r.role),'reviewer role required');
        const event=audit(context,'appointment',id,{reviewer,issuerGeneration:o.generation,reviewerGeneration:r.generation,expires,reviewDue});
        run('INSERT INTO wi_appointment VALUES(?,?,?,?,?,?,?,?,?,?,?)',tenant,id,actor,o.generation,reviewer,r.generation,
          'identity_review',now,expires,reviewDue,event);
      });
    },
    openReview({id,subject,appointment,prior=null,caseId=null}) {
      return operation(context=>{
        const {tenant,actor}=context;
        requireId(id);requireId(subject);
        const g=grant(context,appointment),p=eligiblePublication(tenant);
        requireState(p && !restricted(tenant,subject) && get('SELECT 1 FROM wi_roster WHERE (tenant,revision,worker)=(?,?,?)',tenant,p.revision,subject),'subject unavailable');
        const worker=get('SELECT user_id FROM workers WHERE (organisation_id,id)=(?,?)',tenant,subject);
        requireState(worker?.user_id && worker.user_id!==actor,'linked requester required');
        const r=period(tenant,worker.user_id);
        if(prior!==null){
          const previous=get('SELECT r.* FROM wi_review r JOIN wi_final f ON (f.tenant,f.review)=(r.tenant,r.id) WHERE (r.tenant,r.id)=(?,?)',tenant,prior);
          requireState(previous?.subject===subject && previous.reviewer!==actor && p.seq>=previous.publication,'invalid review successor');
        }
        run('INSERT INTO wi_review VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',tenant,id,subject,p.seq,p.capture,p.revision,
          r.actor,r.generation,appointment,actor,g.reviewer_generation,prior);
        if(caseId!==null) {
          const c=caseRow(tenant,caseId);
          requireState(c?.subject===subject && c.requester===r.actor && ['open','disputed'].includes(c.status),'review case unavailable');
          run('INSERT INTO wi_case_review VALUES(?,?,?,?)',tenant,id,caseId,c.revision);
        }
      });
    },
    recordDisposition({review,worker,result}) {
      return operation(context=>{
        const {row}=reviewFor(context,review);
        run(`INSERT INTO wi_disposition VALUES(?,?,?,?,?,?,?) ON CONFLICT(tenant,review,worker)
          DO UPDATE SET result=excluded.result`,row.tenant,row.id,row.publication,row.capture,row.revision,worker,result);
      });
    },
    receive({id,subject}) {
      return operation(context=>{
        const {tenant,actor}=context;
        requireId(id);requireId(subject);
        requireState(linkedActor(tenant,subject)===actor,'linked requester required; representative access unavailable');
        requireState(head(tenant,subject)?.status!=='disputed','join existing dispute instead');
        const generation=period(tenant,actor).generation;
        run('INSERT INTO wi_case VALUES(?,?,?,?,?)',tenant,id,subject,actor,generation);
        run("INSERT INTO wi_case_event VALUES(?,?,1,NULL,?,?,'receive','intake')",tenant,id,actor,generation);
        audit(context,'case_received',id,{subject});
        return 1;
      });
    },
    transition(request) {
      return operation(context=>step(context,request));
    },
    resolveComponent({seed,items}) {
      return operation(context=>{
        const {tenant}=context;
        requireState(Array.isArray(items) && items.length>0 && items.length<=maximumRoster,'invalid component');
        const component=all(`WITH RECURSIVE reach(id) AS (VALUES(?) UNION SELECT b.case_id FROM reach
          JOIN wi_outstanding a ON a.tenant=? AND a.case_id=reach.id
          JOIN wi_outstanding b ON b.tenant=a.tenant AND b.identity=a.identity)
          SELECT id FROM reach ORDER BY id`,seed,tenant).map(row=>row.id);
        requireState(JSON.stringify(component)===JSON.stringify(items.map(item=>item.caseId).sort()),'component changed');
        requireState(items.every(item=>['reaffirm','correct','correct_distinct'].includes(item.action)) &&
          get('SELECT 1 FROM wi_outstanding WHERE (tenant,case_id)=(?,?)',tenant,seed),'component outcome required');
        const members=new Set(component);
        return items.map(item=>step(context,item,members));
      });
    },
    supersede({caseId,revision,identity,appointment}) {
      return operation(context=>{
        const {tenant,actor}=context;
        grant(context,appointment);
        const c=caseRow(tenant,caseId);
        requireState(c?.revision===revision && c.status==='resolved' && c.requester!==actor,'retirement case unavailable');
        requireState(get(`SELECT 1 FROM wi_case_outcome o JOIN wi_decision d USING(tenant,review)
          WHERE (o.tenant,o.case_id,o.revision,d.reviewer)=(?,?,?,?)`,tenant,caseId,revision,actor),'retirement authority unavailable');
        run('INSERT INTO wi_retirement VALUES(?,?,?,?)',tenant,identity,caseId,revision);
        audit(context,'identity_retired',identity,{caseId,revision});
      });
    },
    restrictPrivacy({subject,status}) {
      return operation(context=>{
        const {tenant,role}=context;
        requireState(role==='owner' && ['unknown','suppressed'].includes(status) &&
          (subject==='*'||get('SELECT 1 FROM workers WHERE (organisation_id,id)=(?,?)',tenant,subject)),'privacy restriction refused');
        const revision=get('SELECT coalesce(max(revision),0)+1 n FROM wi_privacy WHERE (tenant,subject)=(?,?)',tenant,subject).n;
        const event=audit(context,'privacy_restricted',subject,{revision,status});
        run('INSERT INTO wi_privacy VALUES(?,?,?,?,?)',tenant,subject,revision,status,event);
        run('UPDATE wi_clock SET revision=revision+1 WHERE tenant=?',tenant);
      },{restrictive:true});
    },
    finalise({review,disposition,outcome=null}) {
      return operation(context=>{
        const {row,approval}=reviewFor(context,review),tenant=row.tenant;
        requireState(outcomes.includes(disposition),'invalid disposition');
        const replay=get('SELECT * FROM wi_decision WHERE (tenant,review)=(?,?)',tenant,review);
        if(replay){
          const intent=get('SELECT * FROM wi_intent WHERE (tenant,review)=(?,?)',tenant,review);
          requireState((intent ? outcome?.action===intent.action && outcome?.target===intent.target : outcome===null),'conflicting outcome replay');
          requireState(replay.disposition===disposition,'conflicting decision replay');
          if(intent)candidateEvidence(row,intent.action,intent.target,intent);
          return replay.generation;
        }
        run('INSERT INTO wi_final VALUES(?,?)',tenant,review);
        const bound=get('SELECT * FROM wi_case_review WHERE (tenant,review)=(?,?)',tenant,review);
        if(bound && disposition==='supported'){
          const c=caseRow(tenant,bound.case_id),h=head(tenant,row.subject);
          const isInitial=['distinct','continuity'].includes(outcome?.action);
          requireState(c?.revision===bound.case_revision && (isInitial ? c.status==='open' && !h :
            c.status==='disputed' && h?.case_id===c.id && h.status==='disputed'),'review outcome predecessor changed');
          const same=outcome?.action==='reaffirm';
          requireState(outcome && (isInitial || (same ? outcome.target===h?.identity : outcome.target!==h?.identity)),'invalid outcome target');
          if(['distinct','correct_distinct'].includes(outcome.action))
            requireState(!get('SELECT 1 FROM wi_identity WHERE (tenant,id)=(?,?)',tenant,outcome.target),'identity already exists');
          const selected=candidateEvidence(row,outcome.action,outcome.target);
          run('INSERT INTO wi_intent VALUES(?,?,?,?,?,?)',tenant,review,outcome.action,outcome.target,selected?.subject??null,selected?.revision??null);
        } else requireState(outcome===null,'outcome requires a supported case review');
        const generation=get('SELECT coalesce(max(generation),0)+1 n FROM wi_decision WHERE (tenant,subject)=(?,?)',tenant,row.subject).n;
        const event=audit(context,'decision',review,{subject:row.subject,generation,publication:row.publication,disposition,
          appointment:row.appointment,requester:row.requester,requesterGeneration:row.requester_generation,
          reviewerGeneration:row.reviewer_generation,issuer:approval.issuer,issuerGeneration:approval.issuer_generation});
        run('INSERT INTO wi_decision VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',tenant,row.subject,generation,review,row.publication,row.capture,
          row.requester,row.requester_generation,row.appointment,row.reviewer,row.reviewer_generation,approval.issuer,approval.issuer_generation,disposition,event);
        return generation;
      });
    },
  });
}
