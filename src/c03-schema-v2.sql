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
  based_on INTEGER CHECK(revision=1 OR based_on IS NOT NULL),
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
  CHECK(effective_at IS strftime('%Y-%m-%dT%H:%M:%fZ',julianday(effective_at))),
  CHECK(expires_at IS strftime('%Y-%m-%dT%H:%M:%fZ',julianday(expires_at))),
  CHECK(recorded_at IS strftime('%Y-%m-%dT%H:%M:%fZ',julianday(recorded_at))),
  CHECK(round((julianday(expires_at)-julianday(effective_at))*86400000)<=31622400000)
) STRICT;

CREATE TRIGGER c03_review_grant_insert BEFORE INSERT ON c03_review_grants
WHEN NOT EXISTS(SELECT 1 FROM memberships m WHERE m.organisation_id=NEW.organisation_id AND m.user_id=NEW.granted_by AND m.role='owner' AND m.status='active')
  OR NOT EXISTS(SELECT 1 FROM memberships m WHERE m.organisation_id=NEW.organisation_id AND m.user_id=NEW.reviewer_user_id AND m.role IN ('admin','manager') AND m.status='active')
  OR EXISTS(SELECT 1 FROM c03_subjects s JOIN workers w ON w.organisation_id=s.organisation_id AND w.id=s.worker_id
    WHERE s.organisation_id=NEW.organisation_id AND s.subject_id=NEW.subject_id AND (w.user_id=NEW.reviewer_user_id OR w.status IN ('inactive','archived')))
  OR EXISTS(SELECT 1 FROM c03_subjects s WHERE s.organisation_id=NEW.organisation_id AND s.subject_id=NEW.subject_id AND s.kind='organisation')
  OR NOT EXISTS(SELECT 1 FROM audit_logs a WHERE a.organisation_id=NEW.organisation_id AND a.id=NEW.created_audit_id
    AND a.module='c03' AND a.action='c03.review_grant_created' AND a.entity_type='c03_review_grant' AND a.entity_id=NEW.grant_id
    AND a.user_id=NEW.granted_by AND a.user_role='owner' AND length(a.event_hash)=64)
BEGIN SELECT RAISE(ABORT,'C03 review grant refused'); END;

CREATE TRIGGER c03_review_grant_revision_insert BEFORE INSERT ON c03_review_grant_revisions
WHEN NEW.revision<>(SELECT coalesce(max(revision),0)+1 FROM c03_review_grant_revisions WHERE organisation_id=NEW.organisation_id AND grant_id=NEW.grant_id)
  OR (NEW.revision=1 AND EXISTS(SELECT 1 FROM c03_review_grants current
    JOIN c03_review_grants other ON other.organisation_id=current.organisation_id
      AND other.reviewer_user_id=current.reviewer_user_id AND other.subject_id=current.subject_id
      AND other.category=current.category AND other.country_code=current.country_code
      AND other.subdivision_code IS current.subdivision_code AND other.method=current.method
    JOIN c03_review_grant_revisions r ON r.organisation_id=other.organisation_id AND r.grant_id=other.grant_id
    WHERE current.organisation_id=NEW.organisation_id AND current.grant_id=NEW.grant_id
      AND r.revision=(SELECT max(x.revision) FROM c03_review_grant_revisions x
        WHERE x.organisation_id=r.organisation_id AND x.grant_id=r.grant_id)
      AND r.disposition='active' AND r.effective_at<NEW.expires_at AND NEW.effective_at<r.expires_at))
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


CREATE TABLE c03_review_commands (
  organisation_id TEXT NOT NULL,
  command_key TEXT NOT NULL,
  actor_id TEXT NOT NULL REFERENCES users(id),
  fingerprint_version INTEGER NOT NULL CHECK(fingerprint_version=1),
  fingerprint TEXT NOT NULL CHECK(length(fingerprint)=64),
  grant_id TEXT NOT NULL,
  revision INTEGER NOT NULL,
  PRIMARY KEY(organisation_id,command_key),
  FOREIGN KEY(organisation_id,grant_id,revision)
    REFERENCES c03_review_grant_revisions(organisation_id,grant_id,revision)
) STRICT;

CREATE TRIGGER c03_review_command_actor BEFORE INSERT ON c03_review_commands
WHEN NOT EXISTS(SELECT 1 FROM c03_review_grant_revisions r WHERE r.organisation_id=NEW.organisation_id
  AND r.grant_id=NEW.grant_id AND r.revision=NEW.revision AND r.recorded_by=NEW.actor_id)
BEGIN SELECT RAISE(ABORT,'C03 review receipt refused'); END;

CREATE TRIGGER c03_review_grants_no_update BEFORE UPDATE ON c03_review_grants
BEGIN SELECT RAISE(ABORT,'C03 history is immutable'); END;

CREATE TRIGGER c03_review_grants_no_delete BEFORE DELETE ON c03_review_grants
BEGIN SELECT RAISE(ABORT,'C03 history is immutable'); END;

CREATE TRIGGER c03_review_grant_revisions_no_update BEFORE UPDATE ON c03_review_grant_revisions
BEGIN SELECT RAISE(ABORT,'C03 history is immutable'); END;

CREATE TRIGGER c03_review_grant_revisions_no_delete BEFORE DELETE ON c03_review_grant_revisions
BEGIN SELECT RAISE(ABORT,'C03 history is immutable'); END;

CREATE TRIGGER c03_review_commands_no_update BEFORE UPDATE ON c03_review_commands
BEGIN SELECT RAISE(ABORT,'C03 history is immutable'); END;

CREATE TRIGGER c03_review_commands_no_delete BEFORE DELETE ON c03_review_commands
BEGIN SELECT RAISE(ABORT,'C03 history is immutable'); END;

CREATE TABLE c03_review_recusals (
  organisation_id TEXT NOT NULL,
  grant_id TEXT NOT NULL,
  evidence_id TEXT NOT NULL,
  grant_revision INTEGER NOT NULL,
  evidence_revision INTEGER NOT NULL,
  actor_id TEXT NOT NULL REFERENCES users(id),
  command_key TEXT NOT NULL,
  fingerprint TEXT NOT NULL CHECK(length(fingerprint)=64),
  reason_code TEXT NOT NULL CHECK(reason_code IN ('representative_interest','other_conflict')),
  audit_id TEXT NOT NULL,
  PRIMARY KEY(organisation_id,grant_id,evidence_id),
  UNIQUE(organisation_id,command_key),
  UNIQUE(organisation_id,audit_id),
  FOREIGN KEY(organisation_id,grant_id,grant_revision)
    REFERENCES c03_review_grant_revisions(organisation_id,grant_id,revision),
  FOREIGN KEY(organisation_id,evidence_id,evidence_revision)
    REFERENCES c03_evidence_revisions(organisation_id,evidence_id,revision),
  FOREIGN KEY(organisation_id,audit_id) REFERENCES audit_logs(organisation_id,id)
) STRICT;

CREATE TRIGGER c03_recusal_audit BEFORE INSERT ON c03_review_recusals
WHEN NOT EXISTS(SELECT 1 FROM c03_review_grants g JOIN c03_evidence e
  ON e.organisation_id=g.organisation_id AND e.subject_id=g.subject_id AND e.category=g.category
  AND e.jurisdiction_status='declared' AND e.country_code=g.country_code AND e.subdivision_code IS g.subdivision_code
  JOIN c03_review_grant_revisions r ON r.organisation_id=g.organisation_id AND r.grant_id=g.grant_id
    AND r.revision=NEW.grant_revision AND r.disposition='active'
  JOIN c03_evidence_revisions v ON v.organisation_id=e.organisation_id AND v.evidence_id=e.evidence_id
    AND v.revision=NEW.evidence_revision AND v.status='submitted'
  JOIN c03_subjects s ON s.organisation_id=e.organisation_id AND s.subject_id=e.subject_id
  JOIN workers w ON w.organisation_id=s.organisation_id AND w.id=s.worker_id
  JOIN audit_logs a ON a.organisation_id=g.organisation_id AND a.id=NEW.audit_id
  JOIN memberships m ON m.organisation_id=g.organisation_id AND m.user_id=g.reviewer_user_id
  WHERE g.organisation_id=NEW.organisation_id AND g.grant_id=NEW.grant_id AND e.evidence_id=NEW.evidence_id
    AND g.reviewer_user_id=NEW.actor_id AND m.status='active' AND m.role IN ('admin','manager')
    AND w.user_id IS NOT NEW.actor_id AND w.status NOT IN ('inactive','archived')
    AND r.effective_at<=strftime('%Y-%m-%dT%H:%M:%fZ','now') AND strftime('%Y-%m-%dT%H:%M:%fZ','now')<r.expires_at
    AND NOT EXISTS(SELECT 1 FROM c03_review_grant_revisions x WHERE x.organisation_id=r.organisation_id
      AND x.grant_id=r.grant_id AND x.revision>r.revision)
    AND NOT EXISTS(SELECT 1 FROM c03_evidence_revisions x WHERE x.organisation_id=v.organisation_id
      AND x.evidence_id=v.evidence_id AND (x.revision>v.revision OR x.actor_id=NEW.actor_id))
    AND a.module='c03' AND a.action='c03.review_recused' AND a.entity_type='c03_evidence'
    AND a.entity_id=NEW.evidence_id AND a.user_id=NEW.actor_id AND a.user_role=m.role
    AND length(a.event_hash)=64 AND CASE WHEN json_valid(a.metadata_json)
      THEN json_extract(a.metadata_json,'$.grant_revision')=NEW.grant_revision
       AND json_extract(a.metadata_json,'$.evidence_revision')=NEW.evidence_revision
      ELSE 0 END)
BEGIN SELECT RAISE(ABORT,'C03 review recusal refused'); END;

CREATE TRIGGER c03_review_recusals_no_update BEFORE UPDATE ON c03_review_recusals
BEGIN SELECT RAISE(ABORT,'C03 history is immutable'); END;

CREATE TRIGGER c03_review_recusals_no_delete BEFORE DELETE ON c03_review_recusals
BEGIN SELECT RAISE(ABORT,'C03 history is immutable'); END;
