CREATE TABLE wi_schema (
  version INTEGER PRIMARY KEY CHECK(version=1),
  trigger_digest TEXT NOT NULL
);
CREATE TABLE wi_clock (
  tenant TEXT PRIMARY KEY REFERENCES organisations(id),
  revision INTEGER NOT NULL CHECK(revision>0)
);
CREATE TABLE wi_roster (
  tenant TEXT REFERENCES organisations(id),
  revision INTEGER,
  worker TEXT,
  PRIMARY KEY(tenant,revision,worker)
) WITHOUT ROWID;
CREATE TABLE wi_roster_closed (
  tenant TEXT REFERENCES organisations(id),
  revision INTEGER,
  count INTEGER NOT NULL CHECK(count BETWEEN 1 AND 200),
  digest TEXT NOT NULL CHECK(length(digest)=64),
  PRIMARY KEY(tenant,revision)
) WITHOUT ROWID;
CREATE TABLE wi_capture (
  tenant TEXT,
  id TEXT,
  revision INTEGER NOT NULL,
  PRIMARY KEY(tenant,id),
  UNIQUE(tenant,id,revision),
  FOREIGN KEY(tenant,revision) REFERENCES wi_roster_closed
) WITHOUT ROWID;
CREATE TABLE wi_stage (
  tenant TEXT,
  capture TEXT,
  revision INTEGER,
  worker TEXT,
  PRIMARY KEY(tenant,capture,worker),
  FOREIGN KEY(tenant,capture,revision) REFERENCES wi_capture(tenant,id,revision),
  FOREIGN KEY(tenant,revision,worker) REFERENCES wi_roster
) WITHOUT ROWID;
CREATE TABLE wi_publication (
  tenant TEXT,
  seq INTEGER CHECK(seq>0),
  capture TEXT NOT NULL,
  revision INTEGER NOT NULL,
  PRIMARY KEY(tenant,seq),
  UNIQUE(tenant,capture),
  UNIQUE(tenant,seq,capture),
  FOREIGN KEY(tenant,capture,revision) REFERENCES wi_capture(tenant,id,revision)
) WITHOUT ROWID;
CREATE VIEW wi_current AS
SELECT p.* FROM wi_publication p JOIN wi_clock c USING(tenant)
WHERE p.revision=c.revision AND p.seq=(SELECT max(seq) FROM wi_publication WHERE tenant=p.tenant);
CREATE TRIGGER wi_clock_update BEFORE UPDATE ON wi_clock
WHEN NEW.tenant<>OLD.tenant OR NEW.revision<>OLD.revision+1
BEGIN SELECT raise(ABORT,'identity clock sequence'); END;
CREATE TRIGGER wi_clock_delete BEFORE DELETE ON wi_clock
BEGIN SELECT raise(ABORT,'identity clock immutable'); END;
CREATE TRIGGER wi_roster_append BEFORE INSERT ON wi_roster
WHEN EXISTS(SELECT 1 FROM wi_roster_closed WHERE (tenant,revision)=(NEW.tenant,NEW.revision))
 OR NOT EXISTS(SELECT 1 FROM wi_clock WHERE (tenant,revision)=(NEW.tenant,NEW.revision))
 OR NOT EXISTS(SELECT 1 FROM workers WHERE (organisation_id,id)=(NEW.tenant,NEW.worker))
BEGIN SELECT raise(ABORT,'identity roster closed or worker not current'); END;
CREATE TRIGGER wi_roster_close BEFORE INSERT ON wi_roster_closed
WHEN NOT EXISTS(SELECT 1 FROM wi_clock WHERE (tenant,revision)=(NEW.tenant,NEW.revision))
 OR NEW.count<>(SELECT count(*) FROM wi_roster WHERE (tenant,revision)=(NEW.tenant,NEW.revision))
 OR NEW.count<>(SELECT count(*) FROM workers WHERE organisation_id=NEW.tenant)
 OR EXISTS(SELECT 1 FROM wi_roster r WHERE (r.tenant,r.revision)=(NEW.tenant,NEW.revision)
   AND NOT EXISTS(SELECT 1 FROM workers w WHERE (w.organisation_id,w.id)=(r.tenant,r.worker)))
BEGIN SELECT raise(ABORT,'identity roster count or revision'); END;
CREATE TRIGGER wi_stage_append BEFORE INSERT ON wi_stage
WHEN EXISTS(SELECT 1 FROM wi_publication WHERE (tenant,capture)=(NEW.tenant,NEW.capture))
BEGIN SELECT raise(ABORT,'identity capture published'); END;
CREATE TRIGGER wi_publish_guard BEFORE INSERT ON wi_publication
WHEN NOT EXISTS(SELECT 1 FROM wi_clock WHERE (tenant,revision)=(NEW.tenant,NEW.revision))
 OR NEW.seq<>(SELECT coalesce(max(seq),0)+1 FROM wi_publication WHERE tenant=NEW.tenant)
 OR (SELECT count(*) FROM wi_stage WHERE (tenant,capture)=(NEW.tenant,NEW.capture)) <>
    (SELECT count FROM wi_roster_closed WHERE (tenant,revision)=(NEW.tenant,NEW.revision))
BEGIN SELECT raise(ABORT,'identity publication sequence or membership'); END;
CREATE TABLE wi_period (
  tenant TEXT REFERENCES organisations(id),
  actor TEXT,
  generation INTEGER CHECK(generation>0),
  role TEXT NOT NULL,
  PRIMARY KEY(tenant,actor,generation)
) WITHOUT ROWID;
CREATE TABLE wi_period_end (
  tenant TEXT,
  actor TEXT,
  generation INTEGER,
  PRIMARY KEY(tenant,actor,generation),
  FOREIGN KEY(tenant,actor,generation) REFERENCES wi_period
) WITHOUT ROWID;
CREATE TRIGGER wi_period_order BEFORE INSERT ON wi_period
WHEN NEW.generation<>(SELECT coalesce(max(generation),0)+1 FROM wi_period WHERE (tenant,actor)=(NEW.tenant,NEW.actor))
 OR EXISTS(SELECT 1 FROM wi_period p WHERE (p.tenant,p.actor)=(NEW.tenant,NEW.actor)
  AND NOT EXISTS(SELECT 1 FROM wi_period_end e WHERE (e.tenant,e.actor,e.generation)=(p.tenant,p.actor,p.generation)))
BEGIN SELECT raise(ABORT,'identity authority generation'); END;
CREATE TABLE wi_appointment (
  tenant TEXT,
  id TEXT,
  issuer TEXT NOT NULL,
  issuer_generation INTEGER NOT NULL,
  reviewer TEXT NOT NULL,
  reviewer_generation INTEGER NOT NULL,
  scope TEXT NOT NULL CHECK(scope='identity_review'),
  issued INTEGER NOT NULL,
  expires INTEGER NOT NULL,
  review_due INTEGER NOT NULL,
  audit TEXT NOT NULL UNIQUE REFERENCES audit_logs(id),
  PRIMARY KEY(tenant,id),
  UNIQUE(tenant,id,reviewer,reviewer_generation),
  UNIQUE(tenant,id,issuer,issuer_generation),
  FOREIGN KEY(tenant,issuer,issuer_generation) REFERENCES wi_period,
  FOREIGN KEY(tenant,reviewer,reviewer_generation) REFERENCES wi_period,
  CHECK(issuer<>reviewer AND issued<expires AND issued<review_due)
) WITHOUT ROWID;
CREATE TRIGGER wi_appointment_role BEFORE INSERT ON wi_appointment
WHEN NOT EXISTS(SELECT 1 FROM wi_period WHERE (tenant,actor,generation,role)=(NEW.tenant,NEW.issuer,NEW.issuer_generation,'owner'))
 OR NOT EXISTS(SELECT 1 FROM wi_period WHERE (tenant,actor,generation)=(NEW.tenant,NEW.reviewer,NEW.reviewer_generation) AND role IN ('admin','manager'))
 OR NOT EXISTS(SELECT 1 FROM audit_logs WHERE (id,organisation_id,user_id,action,entity_id)=(NEW.audit,NEW.tenant,NEW.issuer,'worker_identity.appointment',NEW.id))
BEGIN SELECT raise(ABORT,'identity appointment association'); END;
CREATE TABLE wi_review (
  tenant TEXT,
  id TEXT,
  subject TEXT NOT NULL,
  publication INTEGER NOT NULL,
  capture TEXT NOT NULL,
  revision INTEGER NOT NULL,
  requester TEXT NOT NULL,
  requester_generation INTEGER NOT NULL,
  appointment TEXT NOT NULL,
  reviewer TEXT NOT NULL,
  reviewer_generation INTEGER NOT NULL,
  prior TEXT,
  PRIMARY KEY(tenant,id),
  UNIQUE(tenant,id,publication,capture,revision),
  UNIQUE(tenant,id,subject,publication,capture,requester,requester_generation,appointment,reviewer,reviewer_generation),
  FOREIGN KEY(tenant,publication,capture) REFERENCES wi_publication(tenant,seq,capture),
  FOREIGN KEY(tenant,capture,revision) REFERENCES wi_capture(tenant,id,revision),
  FOREIGN KEY(tenant,revision,subject) REFERENCES wi_roster,
  FOREIGN KEY(tenant,requester,requester_generation) REFERENCES wi_period,
  FOREIGN KEY(tenant,appointment,reviewer,reviewer_generation) REFERENCES wi_appointment(tenant,id,reviewer,reviewer_generation),
  FOREIGN KEY(tenant,prior) REFERENCES wi_review,
  CHECK(requester<>reviewer)
) WITHOUT ROWID;
CREATE TABLE wi_disposition (
  tenant TEXT,
  review TEXT,
  publication INTEGER NOT NULL,
  capture TEXT NOT NULL,
  revision INTEGER NOT NULL,
  worker TEXT,
  result TEXT NOT NULL CHECK(result IN ('supported','refused','unresolved')),
  PRIMARY KEY(tenant,review,worker),
  FOREIGN KEY(tenant,review,publication,capture,revision) REFERENCES wi_review(tenant,id,publication,capture,revision),
  FOREIGN KEY(tenant,revision,worker) REFERENCES wi_roster
) WITHOUT ROWID;
CREATE TABLE wi_final (
  tenant TEXT,
  review TEXT,
  PRIMARY KEY(tenant,review),
  FOREIGN KEY(tenant,review) REFERENCES wi_review
) WITHOUT ROWID;
CREATE TRIGGER wi_final_count BEFORE INSERT ON wi_final
WHEN (SELECT count(*) FROM wi_disposition WHERE (tenant,review)=(NEW.tenant,NEW.review) AND result<>'unresolved') <>
 (SELECT c.count FROM wi_review r JOIN wi_roster_closed c USING(tenant,revision) WHERE (r.tenant,r.id)=(NEW.tenant,NEW.review))
BEGIN SELECT raise(ABORT,'identity incomplete review'); END;
CREATE TRIGGER wi_disposition_final_insert BEFORE INSERT ON wi_disposition
WHEN EXISTS(SELECT 1 FROM wi_final WHERE (tenant,review)=(NEW.tenant,NEW.review))
BEGIN SELECT raise(ABORT,'identity review final'); END;
CREATE TRIGGER wi_disposition_final_update BEFORE UPDATE ON wi_disposition
WHEN EXISTS(SELECT 1 FROM wi_final WHERE (tenant,review) IN ((OLD.tenant,OLD.review),(NEW.tenant,NEW.review)))
 OR (NEW.tenant,NEW.review,NEW.publication,NEW.capture,NEW.revision,NEW.worker) <>
    (OLD.tenant,OLD.review,OLD.publication,OLD.capture,OLD.revision,OLD.worker)
BEGIN SELECT raise(ABORT,'identity review final or association'); END;
CREATE TRIGGER wi_disposition_final_delete BEFORE DELETE ON wi_disposition
WHEN EXISTS(SELECT 1 FROM wi_final WHERE (tenant,review)=(OLD.tenant,OLD.review))
BEGIN SELECT raise(ABORT,'identity review final'); END;
CREATE TABLE wi_decision (
  tenant TEXT,
  subject TEXT,
  generation INTEGER CHECK(generation>0),
  review TEXT NOT NULL,
  publication INTEGER NOT NULL,
  capture TEXT NOT NULL,
  requester TEXT NOT NULL,
  requester_generation INTEGER NOT NULL,
  appointment TEXT NOT NULL,
  reviewer TEXT NOT NULL,
  reviewer_generation INTEGER NOT NULL,
  issuer TEXT NOT NULL,
  issuer_generation INTEGER NOT NULL,
  disposition TEXT NOT NULL CHECK(disposition IN ('supported','refused')),
  audit TEXT NOT NULL UNIQUE REFERENCES audit_logs(id),
  PRIMARY KEY(tenant,subject,generation),
  UNIQUE(tenant,review),
  FOREIGN KEY(tenant,review) REFERENCES wi_final,
  FOREIGN KEY(tenant,appointment,issuer,issuer_generation) REFERENCES wi_appointment(tenant,id,issuer,issuer_generation),
  FOREIGN KEY(tenant,review,subject,publication,capture,requester,requester_generation,appointment,reviewer,reviewer_generation)
   REFERENCES wi_review(tenant,id,subject,publication,capture,requester,requester_generation,appointment,reviewer,reviewer_generation)
) WITHOUT ROWID;
CREATE TRIGGER wi_decision_order BEFORE INSERT ON wi_decision
WHEN NEW.generation<>(SELECT coalesce(max(generation),0)+1 FROM wi_decision WHERE (tenant,subject)=(NEW.tenant,NEW.subject))
 OR NOT EXISTS(SELECT 1 FROM audit_logs WHERE (id,organisation_id,user_id,action,entity_id)=(NEW.audit,NEW.tenant,NEW.reviewer,'worker_identity.decision',NEW.review))
BEGIN SELECT raise(ABORT,'identity decision association'); END;
CREATE TABLE wi_case (
  tenant TEXT REFERENCES organisations(id),
  id TEXT,
  subject TEXT NOT NULL,
  requester TEXT NOT NULL,
  requester_generation INTEGER NOT NULL,
  PRIMARY KEY(tenant,id),
  UNIQUE(tenant,id,subject),
  FOREIGN KEY(tenant,requester,requester_generation) REFERENCES wi_period
) WITHOUT ROWID;
CREATE TABLE wi_case_event (
  tenant TEXT,
  case_id TEXT,
  revision INTEGER CHECK(revision>0),
  previous INTEGER,
  actor TEXT NOT NULL,
  actor_generation INTEGER NOT NULL,
  action TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('intake','open','disputed','withdrawn','inadmissible','resolved')),
  PRIMARY KEY(tenant,case_id,revision),
  CHECK((revision=1 AND previous IS NULL) OR (revision>1 AND previous IS NOT NULL AND previous=revision-1)),
  FOREIGN KEY(tenant,case_id) REFERENCES wi_case,
  FOREIGN KEY(tenant,case_id,previous) REFERENCES wi_case_event,
  FOREIGN KEY(tenant,actor,actor_generation) REFERENCES wi_period
) WITHOUT ROWID;
CREATE TRIGGER wi_case_edge BEFORE INSERT ON wi_case_event
WHEN NOT (
  (NEW.revision=1 AND NEW.action='receive' AND NEW.status='intake') OR EXISTS(
   SELECT 1 FROM wi_case_event p WHERE (p.tenant,p.case_id,p.revision)=(NEW.tenant,NEW.case_id,NEW.previous)
   AND ((p.status='intake' AND ((NEW.action='admit' AND NEW.status='open') OR
          (NEW.action='inadmissible' AND NEW.status='inadmissible') OR (NEW.action='dispute' AND NEW.status='disputed')))
     OR (p.status IN ('intake','open') AND NEW.action='withdraw' AND NEW.status='withdrawn')
     OR (p.status='open' AND NEW.action IN ('distinct','continuity') AND NEW.status='resolved')
     OR (p.status='disputed' AND NEW.action IN ('join','withdraw') AND NEW.status='disputed')
     OR (p.status='disputed' AND NEW.action IN ('reaffirm','correct','correct_distinct') AND NEW.status='resolved'))
  ))
BEGIN SELECT raise(ABORT,'identity case transition'); END;
CREATE TABLE wi_identity (
  tenant TEXT,
  id TEXT,
  birth_case TEXT NOT NULL,
  PRIMARY KEY(tenant,id),
  FOREIGN KEY(tenant,birth_case) REFERENCES wi_case
) WITHOUT ROWID;
CREATE TABLE wi_link (
  tenant TEXT,
  subject TEXT,
  revision INTEGER CHECK(revision>0),
  previous INTEGER,
  case_id TEXT NOT NULL,
  case_revision INTEGER NOT NULL,
  identity TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('confirmed','disputed')),
  PRIMARY KEY(tenant,subject,revision),
  UNIQUE(tenant,case_id,case_revision),
  CHECK((revision=1 AND previous IS NULL) OR (revision>1 AND previous IS NOT NULL AND previous=revision-1)),
  FOREIGN KEY(tenant,subject,previous) REFERENCES wi_link,
  FOREIGN KEY(tenant,case_id,subject) REFERENCES wi_case(tenant,id,subject),
  FOREIGN KEY(tenant,case_id,case_revision) REFERENCES wi_case_event,
  FOREIGN KEY(tenant,identity) REFERENCES wi_identity
) WITHOUT ROWID;
CREATE TRIGGER wi_link_edge BEFORE INSERT ON wi_link
WHEN NOT EXISTS(SELECT 1 FROM wi_case_event e WHERE (e.tenant,e.case_id,e.revision)=(NEW.tenant,NEW.case_id,NEW.case_revision)
 AND ((NEW.revision=1 AND NEW.status='confirmed' AND e.action IN ('distinct','continuity')) OR EXISTS(
 SELECT 1 FROM wi_link p WHERE (p.tenant,p.subject,p.revision)=(NEW.tenant,NEW.subject,NEW.previous) AND
 ((p.status='confirmed' AND NEW.status='disputed' AND NEW.identity=p.identity AND e.action='dispute')
 OR (p.status='disputed' AND NEW.status='confirmed' AND p.case_id=NEW.case_id AND
 ((e.action='reaffirm' AND NEW.identity=p.identity) OR (e.action IN ('correct','correct_distinct') AND NEW.identity<>p.identity)))))))
BEGIN SELECT raise(ABORT,'identity link transition'); END;
CREATE TABLE wi_hold (
  tenant TEXT,
  case_id TEXT,
  identity TEXT,
  PRIMARY KEY(tenant,case_id,identity),
  FOREIGN KEY(tenant,case_id) REFERENCES wi_case,
  FOREIGN KEY(tenant,identity) REFERENCES wi_identity
) WITHOUT ROWID;
CREATE TABLE wi_release (
  tenant TEXT,
  case_id TEXT,
  identity TEXT,
  case_revision INTEGER NOT NULL,
  PRIMARY KEY(tenant,case_id,identity),
  FOREIGN KEY(tenant,case_id,identity) REFERENCES wi_hold,
  FOREIGN KEY(tenant,case_id,case_revision) REFERENCES wi_case_event
) WITHOUT ROWID;
CREATE TRIGGER wi_release_outcome BEFORE INSERT ON wi_release
WHEN NOT EXISTS(SELECT 1 FROM wi_case_event WHERE (tenant,case_id,revision,status)=(NEW.tenant,NEW.case_id,NEW.case_revision,'resolved')
 AND action IN ('reaffirm','correct','correct_distinct'))
 OR NOT EXISTS(SELECT 1 FROM wi_link n JOIN wi_link p ON (p.tenant,p.subject,p.revision)=(n.tenant,n.subject,n.previous)
   WHERE (n.tenant,n.case_id,n.case_revision,p.identity)=(NEW.tenant,NEW.case_id,NEW.case_revision,NEW.identity)
      AND n.status='confirmed' AND p.status='disputed')
BEGIN SELECT raise(ABORT,'identity hold requires lifecycle outcome'); END;
CREATE VIEW wi_outstanding AS SELECT tenant,case_id,identity FROM wi_hold EXCEPT SELECT tenant,case_id,identity FROM wi_release;
CREATE VIEW wi_head AS SELECT w.* FROM wi_link w WHERE revision=(SELECT max(revision) FROM wi_link WHERE (tenant,subject)=(w.tenant,w.subject));
CREATE TABLE wi_retirement (
  tenant TEXT,
  identity TEXT,
  case_id TEXT NOT NULL,
  case_revision INTEGER NOT NULL,
  PRIMARY KEY(tenant,identity),
  FOREIGN KEY(tenant,identity) REFERENCES wi_identity,
  FOREIGN KEY(tenant,case_id,case_revision) REFERENCES wi_case_event
) WITHOUT ROWID;
CREATE TRIGGER wi_retire_scope BEFORE INSERT ON wi_retirement
WHEN EXISTS(SELECT 1 FROM wi_head WHERE (tenant,identity)=(NEW.tenant,NEW.identity))
 OR EXISTS(SELECT 1 FROM wi_outstanding WHERE (tenant,identity)=(NEW.tenant,NEW.identity))
 OR NOT EXISTS(SELECT 1 FROM wi_link n JOIN wi_link p
   ON (p.tenant,p.subject,p.revision)=(n.tenant,n.subject,n.previous)
   WHERE (n.tenant,n.case_id,n.case_revision,p.identity)=(NEW.tenant,NEW.case_id,NEW.case_revision,NEW.identity)
     AND n.status='confirmed' AND p.status='disputed' AND n.identity<>p.identity)
BEGIN SELECT raise(ABORT,'identity retirement scope or dependency'); END;
CREATE TABLE wi_privacy (
  tenant TEXT REFERENCES organisations(id),
  subject TEXT,
  revision INTEGER CHECK(revision>0),
  status TEXT NOT NULL CHECK(status IN ('unknown','suppressed')),
  audit TEXT NOT NULL UNIQUE REFERENCES audit_logs(id),
  PRIMARY KEY(tenant,subject,revision)
) WITHOUT ROWID;
CREATE TRIGGER wi_privacy_order BEFORE INSERT ON wi_privacy
WHEN NEW.revision<>(SELECT coalesce(max(revision),0)+1 FROM wi_privacy WHERE (tenant,subject)=(NEW.tenant,NEW.subject))
 OR EXISTS(SELECT 1 FROM wi_privacy WHERE (tenant,subject,status)=(NEW.tenant,NEW.subject,'suppressed'))
BEGIN SELECT raise(ABORT,'identity privacy revision'); END;
CREATE TABLE wi_case_review (
  tenant TEXT,
  review TEXT,
  case_id TEXT NOT NULL,
  case_revision INTEGER NOT NULL,
  PRIMARY KEY(tenant,review),
  FOREIGN KEY(tenant,review) REFERENCES wi_review,
  FOREIGN KEY(tenant,case_id,case_revision) REFERENCES wi_case_event
) WITHOUT ROWID;
CREATE TRIGGER wi_case_review_before_final BEFORE INSERT ON wi_case_review
WHEN EXISTS(SELECT 1 FROM wi_final WHERE (tenant,review)=(NEW.tenant,NEW.review))
BEGIN SELECT raise(ABORT,'identity case binding requires open review'); END;
CREATE TABLE wi_case_outcome (
  tenant TEXT,
  case_id TEXT,
  revision INTEGER,
  review TEXT NOT NULL,
  PRIMARY KEY(tenant,case_id,revision),
  UNIQUE(tenant,review),
  FOREIGN KEY(tenant,case_id,revision) REFERENCES wi_case_event,
  FOREIGN KEY(tenant,review) REFERENCES wi_decision(tenant,review)
) WITHOUT ROWID;
CREATE TRIGGER wi_case_actor BEFORE INSERT ON wi_case_event
WHEN NOT EXISTS(
 SELECT 1 FROM wi_case c JOIN wi_period p ON (p.tenant,p.actor,p.generation)=(NEW.tenant,NEW.actor,NEW.actor_generation)
 WHERE (c.tenant,c.id)=(NEW.tenant,NEW.case_id)
 AND NOT EXISTS(SELECT 1 FROM wi_period_end e WHERE (e.tenant,e.actor,e.generation)=(p.tenant,p.actor,p.generation))
 AND ((NEW.action IN ('receive','join','withdraw') AND (p.actor,p.generation)=(c.requester,c.requester_generation))
   OR (NEW.action NOT IN ('receive','join','withdraw') AND p.actor<>c.requester AND p.role IN ('admin','manager'))))
BEGIN SELECT raise(ABORT,'identity case actor'); END;
CREATE TRIGGER wi_hold_outcome BEFORE INSERT ON wi_hold
WHEN NOT EXISTS(SELECT 1 FROM wi_head h JOIN wi_case_event e ON (e.tenant,e.case_id,e.revision)=(h.tenant,h.case_id,h.case_revision)
 WHERE (h.tenant,h.case_id,h.identity,h.status,e.action)=(NEW.tenant,NEW.case_id,NEW.identity,'disputed','dispute'))
BEGIN SELECT raise(ABORT,'identity hold requires dispute'); END;

CREATE TRIGGER wi_review_successor BEFORE INSERT ON wi_review
WHEN NEW.prior IS NOT NULL AND NOT EXISTS(
 SELECT 1 FROM wi_review p JOIN wi_final f ON (f.tenant,f.review)=(p.tenant,p.id)
 WHERE (p.tenant,p.id,p.subject)=(NEW.tenant,NEW.prior,NEW.subject)
 AND p.reviewer<>NEW.reviewer AND p.publication<=NEW.publication
 AND EXISTS(SELECT 1 FROM wi_current c WHERE (c.tenant,c.seq,c.capture,c.revision)=
 (NEW.tenant,NEW.publication,NEW.capture,NEW.revision)))
BEGIN SELECT raise(ABORT,'identity invalid review successor'); END;
CREATE TABLE wi_intent (
  tenant TEXT,
  review TEXT,
  action TEXT NOT NULL CHECK(action IN ('distinct','continuity','reaffirm','correct','correct_distinct')),
  target TEXT NOT NULL,
  anchor TEXT,
  anchor_revision INTEGER,
  PRIMARY KEY(tenant,review),
  FOREIGN KEY(tenant,review) REFERENCES wi_case_review,
  FOREIGN KEY(tenant,review) REFERENCES wi_final,
  FOREIGN KEY(tenant,review,anchor) REFERENCES wi_disposition(tenant,review,worker),
  FOREIGN KEY(tenant,anchor,anchor_revision) REFERENCES wi_link(tenant,subject,revision),
  CHECK((action IN ('continuity','correct') AND anchor IS NOT NULL AND anchor_revision IS NOT NULL) OR
        (action NOT IN ('continuity','correct') AND anchor IS NULL AND anchor_revision IS NULL))
) WITHOUT ROWID;
CREATE TRIGGER wi_intent_before_decision BEFORE INSERT ON wi_intent
WHEN EXISTS(SELECT 1 FROM wi_decision WHERE (tenant,review)=(NEW.tenant,NEW.review))
BEGIN SELECT raise(ABORT,'identity outcome intent requires undecided review'); END;
CREATE TRIGGER wi_case_outcome_intent BEFORE INSERT ON wi_case_outcome
WHEN NOT EXISTS(
 SELECT 1 FROM wi_intent i JOIN wi_case_review b USING(tenant,review)
 JOIN wi_case_event e ON (e.tenant,e.case_id,e.revision)=(NEW.tenant,NEW.case_id,NEW.revision)
 JOIN wi_link l ON (l.tenant,l.case_id,l.case_revision)=(e.tenant,e.case_id,e.revision)
 JOIN wi_decision d USING(tenant,review)
 WHERE (i.tenant,i.review,b.case_id,b.case_revision,i.action,i.target,d.disposition)=
 (NEW.tenant,NEW.review,NEW.case_id,e.previous,e.action,l.identity,'supported')
 AND (i.anchor IS NULL OR EXISTS(SELECT 1 FROM wi_head h
   WHERE (h.tenant,h.subject,h.revision,h.identity,h.status)=(i.tenant,i.anchor,i.anchor_revision,i.target,'confirmed'))))
BEGIN SELECT raise(ABORT,'identity outcome intent mismatch'); END;

CREATE TRIGGER wi_intent_anchor BEFORE INSERT ON wi_intent
WHEN (NEW.action IN ('distinct','correct_distinct') AND EXISTS(
 SELECT 1 FROM wi_disposition d JOIN wi_review r ON (r.tenant,r.id)=(d.tenant,d.review)
 WHERE (d.tenant,d.review,d.result)=(NEW.tenant,NEW.review,'supported') AND d.worker<>r.subject))
 OR (NEW.anchor IS NOT NULL AND NOT EXISTS(
 SELECT 1 FROM wi_disposition d JOIN wi_review r ON (r.tenant,r.id)=(d.tenant,d.review)
 JOIN wi_head h ON (h.tenant,h.subject)=(d.tenant,d.worker)
 WHERE (d.tenant,d.review,d.worker,d.result,h.identity,h.revision,h.status)=
 (NEW.tenant,NEW.review,NEW.anchor,'supported',NEW.target,NEW.anchor_revision,'confirmed') AND d.worker<>r.subject))
 OR (NEW.action IN ('continuity','correct','reaffirm') AND EXISTS(
 SELECT 1 FROM wi_disposition d JOIN wi_review r ON (r.tenant,r.id)=(d.tenant,d.review)
 WHERE (d.tenant,d.review,d.result)=(NEW.tenant,NEW.review,'supported') AND d.worker<>r.subject
 AND NOT EXISTS(
  SELECT 1 FROM wi_head h
  WHERE (h.tenant,h.subject,h.identity,h.status)=(d.tenant,d.worker,NEW.target,'confirmed')
  AND NOT EXISTS(SELECT 1 FROM wi_privacy p WHERE p.tenant=h.tenant AND p.subject IN (h.subject,'*'))
  AND NOT EXISTS(SELECT 1 FROM wi_retirement x WHERE (x.tenant,x.identity)=(h.tenant,h.identity)))))
BEGIN SELECT raise(ABORT,'identity candidate evidence mismatch'); END;
CREATE TRIGGER wi_decision_requires_intent BEFORE INSERT ON wi_decision
WHEN NEW.disposition='supported'
 AND EXISTS(SELECT 1 FROM wi_case_review WHERE (tenant,review)=(NEW.tenant,NEW.review))
 AND NOT EXISTS(SELECT 1 FROM wi_intent WHERE (tenant,review)=(NEW.tenant,NEW.review))
BEGIN SELECT raise(ABORT,'identity case decision requires intent'); END;
