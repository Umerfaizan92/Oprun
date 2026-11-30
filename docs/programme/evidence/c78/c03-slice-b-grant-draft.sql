-- Claude corrected DRAFT for central review (Checkpoint 078). NOT installed by the application and NOT a migration.
-- Disposable SQLite probes only (qa/programme/c03-slice-b-grant-design-review.test.mjs). Requires the C03 v1 objects.
-- Timestamps are canonical UTC 'YYYY-MM-DDTHH:MM:SS.sssZ'. Users are referenced (not memberships) so that grant and
-- decision history survives membership removal; current membership, role and status are checked by triggers at write
-- time and by the service at decision and replay time.

CREATE TABLE c03_review_grants (
  organisation_id TEXT NOT NULL REFERENCES organisations(id),
  grant_id TEXT NOT NULL,
  reviewer_user_id TEXT NOT NULL REFERENCES users(id),
  granted_by TEXT NOT NULL REFERENCES users(id),
  subject_id TEXT NOT NULL,
  category TEXT NOT NULL CHECK(category IN ('business_identity','licence','professional_registration')),
  country_code TEXT NOT NULL CHECK(length(country_code)=2 AND country_code=upper(country_code)),
  subdivision_code TEXT CHECK(subdivision_code IS NULL OR (length(subdivision_code) BETWEEN 1 AND 3 AND subdivision_code=upper(subdivision_code))),
  method TEXT NOT NULL CHECK(method IN ('manual_official')),
  created_audit_id TEXT NOT NULL,
  PRIMARY KEY(organisation_id,grant_id),
  UNIQUE(organisation_id,created_audit_id),
  FOREIGN KEY(organisation_id,subject_id) REFERENCES c03_subjects(organisation_id,subject_id),
  FOREIGN KEY(organisation_id,created_audit_id) REFERENCES audit_logs(organisation_id,id),
  CHECK(reviewer_user_id<>granted_by)
) STRICT;

CREATE TABLE c03_review_grant_revisions (
  organisation_id TEXT NOT NULL,
  grant_id TEXT NOT NULL,
  revision INTEGER NOT NULL CHECK(revision>0),
  based_on INTEGER,
  disposition TEXT NOT NULL CHECK(disposition IN ('active','revoked')),
  effective_at TEXT NOT NULL CHECK(effective_at GLOB '[2-9][0-9][0-9][0-9]-[01][0-9]-[0-3][0-9]T[0-2][0-9]:[0-5][0-9]:[0-5][0-9].[0-9][0-9][0-9]Z'),
  expires_at TEXT NOT NULL CHECK(expires_at GLOB '[2-9][0-9][0-9][0-9]-[01][0-9]-[0-3][0-9]T[0-2][0-9]:[0-5][0-9]:[0-5][0-9].[0-9][0-9][0-9]Z'),
  reason_code TEXT NOT NULL CHECK(reason_code IN ('granted','shortened','revoked_by_owner','revoked_membership_change','revoked_conflict')),
  recorded_by TEXT NOT NULL REFERENCES users(id),
  recorded_at TEXT NOT NULL,
  audit_id TEXT NOT NULL,
  PRIMARY KEY(organisation_id,grant_id,revision),
  UNIQUE(organisation_id,audit_id),
  FOREIGN KEY(organisation_id,grant_id) REFERENCES c03_review_grants(organisation_id,grant_id),
  FOREIGN KEY(organisation_id,grant_id,based_on) REFERENCES c03_review_grant_revisions(organisation_id,grant_id,revision),
  FOREIGN KEY(organisation_id,audit_id) REFERENCES audit_logs(organisation_id,id),
  CHECK((revision=1 AND based_on IS NULL AND disposition='active' AND reason_code='granted') OR (revision>1 AND based_on=revision-1 AND reason_code<>'granted')),
  CHECK(expires_at>effective_at),
  CHECK(julianday(expires_at)-julianday(effective_at)<=366)
) STRICT;

-- Grant creation: an active owner of the tenant grants to an active non-owner member; never to themselves; never for
-- the reviewer's own worker subject; the creating audit row is exact. Owners are not reviewers (separation of duties).
CREATE TRIGGER c03_review_grant_insert BEFORE INSERT ON c03_review_grants
WHEN NOT EXISTS(SELECT 1 FROM memberships m WHERE m.organisation_id=NEW.organisation_id AND m.user_id=NEW.granted_by AND m.role='owner' AND m.status='active')
  OR NOT EXISTS(SELECT 1 FROM memberships m WHERE m.organisation_id=NEW.organisation_id AND m.user_id=NEW.reviewer_user_id AND m.role IN ('admin','manager') AND m.status='active')
  OR EXISTS(SELECT 1 FROM c03_subjects s JOIN workers w ON w.organisation_id=s.organisation_id AND w.id=s.worker_id
    WHERE s.organisation_id=NEW.organisation_id AND s.subject_id=NEW.subject_id AND w.user_id=NEW.reviewer_user_id)
  OR EXISTS(SELECT 1 FROM c03_subjects s WHERE s.organisation_id=NEW.organisation_id AND s.subject_id=NEW.subject_id AND s.kind='organisation')
  OR NOT EXISTS(SELECT 1 FROM audit_logs a WHERE a.organisation_id=NEW.organisation_id AND a.id=NEW.created_audit_id
    AND a.module='c03' AND a.action='c03.review_grant_created' AND a.entity_type='c03_review_grant' AND a.entity_id=NEW.grant_id
    AND a.user_id=NEW.granted_by AND a.user_role='owner' AND length(a.event_hash)=64)
BEGIN SELECT RAISE(ABORT,'C03 review grant refused'); END;

-- Grant revisions: adjacent; the first is the grant itself by its granting owner; later revisions may only shorten or
-- revoke (never extend, re-scope or reactivate); revocation is terminal; the reviewer never revises their own grant;
-- the recording actor is an active owner (revocation for a membership change may also be recorded by an owner only).
CREATE TRIGGER c03_review_grant_revision_insert BEFORE INSERT ON c03_review_grant_revisions
WHEN NEW.revision<>(SELECT coalesce(max(revision),0)+1 FROM c03_review_grant_revisions WHERE organisation_id=NEW.organisation_id AND grant_id=NEW.grant_id)
  OR abs(julianday(NEW.recorded_at)-julianday('now'))*86400>300
  OR (NEW.revision=1 AND NEW.recorded_by<>(SELECT granted_by FROM c03_review_grants WHERE organisation_id=NEW.organisation_id AND grant_id=NEW.grant_id))
  OR NEW.recorded_by=(SELECT reviewer_user_id FROM c03_review_grants WHERE organisation_id=NEW.organisation_id AND grant_id=NEW.grant_id)
  OR NOT EXISTS(SELECT 1 FROM memberships m WHERE m.organisation_id=NEW.organisation_id AND m.user_id=NEW.recorded_by AND m.role='owner' AND m.status='active')
  OR EXISTS(SELECT 1 FROM c03_review_grant_revisions p WHERE p.organisation_id=NEW.organisation_id AND p.grant_id=NEW.grant_id AND p.revision=NEW.based_on
    AND (p.disposition='revoked' OR NEW.effective_at<>p.effective_at OR NEW.expires_at>p.expires_at
      OR (NEW.disposition='active' AND NEW.reason_code<>'shortened') OR (NEW.disposition='revoked' AND NEW.reason_code NOT LIKE 'revoked_%')
      OR (NEW.disposition='active' AND NEW.expires_at=p.expires_at)))
  OR NOT EXISTS(SELECT 1 FROM audit_logs a WHERE a.organisation_id=NEW.organisation_id AND a.id=NEW.audit_id
    AND a.module='c03' AND a.action='c03.review_grant_revised' AND a.entity_type='c03_review_grant' AND a.entity_id=NEW.grant_id
    AND a.user_id=NEW.recorded_by AND a.user_role='owner' AND length(a.event_hash)=64
    AND CASE WHEN json_valid(a.metadata_json) THEN json_extract(a.metadata_json,'$.revision')=NEW.revision ELSE 0 END)
BEGIN SELECT RAISE(ABORT,'C03 review grant revision refused'); END;

-- At most one currently active, unexpired grant per reviewer and exact scope tuple (overlap needs review, not stacking).
CREATE TRIGGER c03_review_grant_overlap BEFORE INSERT ON c03_review_grants
WHEN EXISTS(SELECT 1 FROM c03_review_grants g JOIN c03_review_grant_revisions r ON r.organisation_id=g.organisation_id AND r.grant_id=g.grant_id
  AND r.revision=(SELECT max(revision) FROM c03_review_grant_revisions x WHERE x.organisation_id=g.organisation_id AND x.grant_id=g.grant_id)
  WHERE g.organisation_id=NEW.organisation_id AND g.reviewer_user_id=NEW.reviewer_user_id AND g.subject_id=NEW.subject_id AND g.category=NEW.category
    AND g.country_code=NEW.country_code AND g.subdivision_code IS NEW.subdivision_code AND g.method=NEW.method
    AND r.disposition='active' AND r.expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now'))
BEGIN SELECT RAISE(ABORT,'C03 overlapping review grant requires review'); END;

-- Recorded review decisions bind the exact evidence revision, grant revision, reviewer and method. Conflicts are checked
-- against the whole evidence history at write time: the reviewer never authored any revision of the evidence, is not the
-- worker subject or the subject's linked user, did not grant the grant, and is not currently an owner. The grant must be
-- active, unexpired, in exact scope, and its latest revision must be the one cited.
CREATE TABLE c03_evidence_reviews (
  organisation_id TEXT NOT NULL,
  review_id TEXT NOT NULL,
  evidence_id TEXT NOT NULL,
  evidence_revision INTEGER NOT NULL,
  grant_id TEXT NOT NULL,
  grant_revision INTEGER NOT NULL,
  reviewer_user_id TEXT NOT NULL REFERENCES users(id),
  outcome TEXT NOT NULL CHECK(outcome IN ('verified_in_scope','unable_to_verify','rejected','contradictory','not_applicable','verification_revoked')),
  source_kind TEXT NOT NULL CHECK(source_kind IN ('public_official_register')),
  source_checked_at TEXT NOT NULL,
  conflict_declared_none INTEGER NOT NULL CHECK(conflict_declared_none=1),
  recorded_at TEXT NOT NULL,
  audit_id TEXT NOT NULL,
  PRIMARY KEY(organisation_id,review_id),
  UNIQUE(organisation_id,audit_id),
  FOREIGN KEY(organisation_id,evidence_id,evidence_revision) REFERENCES c03_evidence_revisions(organisation_id,evidence_id,revision),
  FOREIGN KEY(organisation_id,grant_id,grant_revision) REFERENCES c03_review_grant_revisions(organisation_id,grant_id,revision),
  FOREIGN KEY(organisation_id,audit_id) REFERENCES audit_logs(organisation_id,id)
) STRICT;

CREATE TRIGGER c03_evidence_review_insert BEFORE INSERT ON c03_evidence_reviews
WHEN NOT EXISTS(SELECT 1 FROM c03_review_grants g JOIN c03_evidence e ON e.organisation_id=g.organisation_id AND e.evidence_id=NEW.evidence_id
    JOIN c03_review_grant_revisions r ON r.organisation_id=g.organisation_id AND r.grant_id=g.grant_id AND r.revision=NEW.grant_revision
    WHERE g.organisation_id=NEW.organisation_id AND g.grant_id=NEW.grant_id AND g.reviewer_user_id=NEW.reviewer_user_id
      AND g.subject_id=e.subject_id AND g.category=e.category AND e.jurisdiction_status='declared'
      AND g.country_code=e.country_code AND g.subdivision_code IS e.subdivision_code
      AND r.disposition='active' AND r.effective_at<=NEW.recorded_at AND NEW.recorded_at<r.expires_at
      AND r.revision=(SELECT max(revision) FROM c03_review_grant_revisions x WHERE x.organisation_id=g.organisation_id AND x.grant_id=g.grant_id))
  OR abs(julianday(NEW.recorded_at)-julianday('now'))*86400>300
  OR NEW.evidence_revision<>(SELECT max(revision) FROM c03_evidence_revisions WHERE organisation_id=NEW.organisation_id AND evidence_id=NEW.evidence_id)
  OR (NEW.outcome<>'verification_revoked' AND NOT EXISTS(SELECT 1 FROM c03_evidence_revisions v WHERE v.organisation_id=NEW.organisation_id
    AND v.evidence_id=NEW.evidence_id AND v.revision=NEW.evidence_revision AND v.status='submitted'))
  OR EXISTS(SELECT 1 FROM c03_evidence_revisions v WHERE v.organisation_id=NEW.organisation_id AND v.evidence_id=NEW.evidence_id AND v.actor_id=NEW.reviewer_user_id)
  OR EXISTS(SELECT 1 FROM c03_evidence e JOIN c03_subjects s ON s.organisation_id=e.organisation_id AND s.subject_id=e.subject_id
    JOIN workers w ON w.organisation_id=s.organisation_id AND w.id=s.worker_id
    WHERE e.organisation_id=NEW.organisation_id AND e.evidence_id=NEW.evidence_id AND w.user_id=NEW.reviewer_user_id)
  OR EXISTS(SELECT 1 FROM c03_review_grants g WHERE g.organisation_id=NEW.organisation_id AND g.grant_id=NEW.grant_id AND g.granted_by=NEW.reviewer_user_id)
  OR NOT EXISTS(SELECT 1 FROM memberships m WHERE m.organisation_id=NEW.organisation_id AND m.user_id=NEW.reviewer_user_id AND m.role IN ('admin','manager') AND m.status='active')
  OR (NEW.outcome='verification_revoked' AND NOT EXISTS(SELECT 1 FROM c03_evidence_reviews p WHERE p.organisation_id=NEW.organisation_id
    AND p.evidence_id=NEW.evidence_id AND p.evidence_revision=NEW.evidence_revision AND p.outcome='verified_in_scope'))
  OR NOT EXISTS(SELECT 1 FROM audit_logs a WHERE a.organisation_id=NEW.organisation_id AND a.id=NEW.audit_id
    AND a.module='c03' AND a.action='c03.evidence_reviewed' AND a.entity_type='c03_evidence' AND a.entity_id=NEW.evidence_id
    AND a.user_id=NEW.reviewer_user_id AND length(a.event_hash)=64
    AND CASE WHEN json_valid(a.metadata_json) THEN json_extract(a.metadata_json,'$.evidence_revision')=NEW.evidence_revision ELSE 0 END)
BEGIN SELECT RAISE(ABORT,'C03 evidence review refused'); END;

CREATE TRIGGER c03_review_grants_no_update BEFORE UPDATE ON c03_review_grants BEGIN SELECT RAISE(ABORT,'C03 history is immutable'); END;
CREATE TRIGGER c03_review_grants_no_delete BEFORE DELETE ON c03_review_grants BEGIN SELECT RAISE(ABORT,'C03 history is immutable'); END;
CREATE TRIGGER c03_review_grant_revisions_no_update BEFORE UPDATE ON c03_review_grant_revisions BEGIN SELECT RAISE(ABORT,'C03 history is immutable'); END;
CREATE TRIGGER c03_review_grant_revisions_no_delete BEFORE DELETE ON c03_review_grant_revisions BEGIN SELECT RAISE(ABORT,'C03 history is immutable'); END;
CREATE TRIGGER c03_evidence_reviews_no_update BEFORE UPDATE ON c03_evidence_reviews BEGIN SELECT RAISE(ABORT,'C03 history is immutable'); END;
CREATE TRIGGER c03_evidence_reviews_no_delete BEFORE DELETE ON c03_evidence_reviews BEGIN SELECT RAISE(ABORT,'C03 history is immutable'); END;
