// Keep the server's original proposal separate from the editable approvals queue.
export function check(value) {
  if (!value) throw Object.assign(new Error('Message approval is stale or inconsistent.'), { status: 409 });
}

export function guardDraft(db, thread, allowed) {
  if (!allowed) throw Object.assign(new Error('Inbox permission denied.'), { status: 403 });
  check(db.prepare('SELECT 1 FROM comms_threads WHERE id=? AND organisation_id=? AND channel=? AND contact_address=? AND subject IS ?')
    .get(thread.id, thread.organisation_id, thread.channel, thread.contact_address, thread.subject));
}

function message(db, org, id) {
  return db.prepare(`SELECT m.*,t.channel,t.contact_address,t.subject,s.send_at,s.state,s.organisation_id schedule_org
    FROM comms_messages m JOIN comms_threads t ON t.id=m.thread_id AND t.organisation_id=m.organisation_id
    LEFT JOIN comms_message_schedule s ON s.message_id=m.id
    WHERE m.id=? AND m.organisation_id=? AND m.direction='outbound' AND m.kind='message'`).get(id, org);
}

function payload(m) {
  return { organisation_id:m.organisation_id, message_id:m.id, thread_id:m.thread_id, channel:m.channel,
    to:m.contact_address, subject:m.subject, body:m.body, send_at:m.send_at };
}

export function proposal(db, org, id, draft) {
  const m = message(db, org, id);
  check(m?.status === 'pending_approval' && !m.approval_id);
  check(!m.send_at || (m.schedule_org === org && m.state === 'waiting'));
  return { ...draft, ...payload(m) };
}

export function bind(db, org, id, approvalId) {
  const a = db.prepare("SELECT * FROM workspace_approvals WHERE id=? AND organisation_id=? AND entity_type='comms_message' AND entity_id=? AND status='pending'").get(approvalId, org, id);
  check(a && db.inTransaction);
  check(db.prepare("UPDATE comms_messages SET approval_id=? WHERE id=? AND organisation_id=? AND approval_id IS NULL AND status='pending_approval'").run(a.id,id,org).changes === 1);
  db.prepare('INSERT INTO comms_bindings(message_id,approval_id,original) VALUES (?,?,?)').run(id,a.id,identity(a));
}

function identity(a) {
  return JSON.stringify([a.id,a.organisation_id,a.entity_type,a.entity_id,a.source_module,a.approval_type,
    a.requested_by_user_id,a.expires_at,a.draft_payload_json]);
}

export function validEdit(edit, row) {
  if (!edit || typeof edit.body !== 'string' || !edit.body.trim() || edit.body.length > 4000) return false;
  // The approvals form posts the whole proposal. Only wording may differ.
  const original = JSON.parse(row.draft_payload_json);
  return Object.keys(edit).every(k => k === 'body' || (Object.hasOwn(original,k) && original[k] === edit[k]));
}

function matches(m, a, binding) {
  if (!a || !binding || binding.approval_id !== m.approval_id || binding.original !== identity(a) ||
      a.execute_after || (a.expires_at != null && !(Date.parse(a.expires_at) > Date.now()))) return false;
  const draft = JSON.parse(a.draft_payload_json);
  return Object.entries(payload(m)).every(([key,value]) => key === 'body' && binding.decision
    ? value === binding.body : draft[key] === value);
}

export function decideMessage(db, row, status, edited) {
  if (row.entity_type !== 'comms_message') return;
  const m = message(db,row.organisation_id,row.entity_id);
  const b = db.prepare('SELECT * FROM comms_bindings WHERE message_id=?').get(row.entity_id);
  const current = db.prepare('SELECT * FROM workspace_approvals WHERE id=?').get(row.id);
  check(current?.status === status && current.decided_by_user_id && identity(current) === identity(row));
  check(m?.status === 'pending_approval' && !b?.decision && matches(m,row,b));
  check(m.state === null || (m.state === 'waiting' && m.schedule_org === row.organisation_id));
  let body = m.body;
  if (edited && status === 'approved') {
    const edit = JSON.parse(edited);
    check(validEdit(edit,row));
    body = edit.body;
  }
  check(db.prepare("UPDATE comms_messages SET status=?,body=? WHERE id=? AND organisation_id=? AND approval_id=? AND status='pending_approval'")
    .run(status,body,m.id,m.organisation_id,row.id).changes === 1);
  check(db.prepare('UPDATE comms_bindings SET decision=?,approver=?,body=?,edited=? WHERE approval_id=? AND decision IS NULL')
    .run(status,current.decided_by_user_id,body,edited || null,row.id).changes === 1);
}

export function claimMessage(db, org, id, scheduled, allowed, canApprove) {
  return db.transaction(() => {
    if (!allowed()) return null;
    const m = message(db,org,id);
    if (m?.status !== 'approved' || !!m.schedule_org !== scheduled) return null;
    if (scheduled && (m.schedule_org !== org || m.state !== 'waiting' || !(Date.parse(m.send_at) <= Date.now()))) return null;
    const b = db.prepare('SELECT * FROM comms_bindings WHERE message_id=?').get(id);
    if (!b || b.used) return null;
    if (b.approval_id) {
      const a = db.prepare("SELECT * FROM workspace_approvals WHERE id=? AND organisation_id=? AND status='approved'").get(b.approval_id,org);
      if (b.decision !== 'approved' || !matches(m,a,b) || b.edited !== a.edited_payload_json ||
          b.approver !== a.decided_by_user_id || !canApprove(org,b.approver)) return null;
    } else if (!scheduled || m.approval_id || b.original !== JSON.stringify(payload(m))) return null;
    check(db.prepare("UPDATE comms_messages SET status='sending' WHERE id=? AND organisation_id=? AND status='approved'").run(id,org).changes === 1);
    check(db.prepare('UPDATE comms_bindings SET used=1 WHERE message_id=? AND used=0').run(id).changes === 1);
    return m;
  }).immediate();
}
