CREATE TABLE c03_grant_authority_events (
  organisation_id TEXT NOT NULL,
  grant_id TEXT NOT NULL,
  event TEXT NOT NULL CHECK(event IN ('bound','invalidated')),
  PRIMARY KEY(organisation_id,grant_id,event),
  FOREIGN KEY(organisation_id,grant_id) REFERENCES c03_review_grants(organisation_id,grant_id)
) STRICT;

CREATE TRIGGER c03_authority_no_update BEFORE UPDATE ON c03_grant_authority_events
BEGIN SELECT RAISE(ABORT,'C03 history is immutable'); END;

CREATE TRIGGER c03_authority_no_delete BEFORE DELETE ON c03_grant_authority_events
BEGIN SELECT RAISE(ABORT,'C03 history is immutable'); END;

CREATE VIEW c03_current_grant_authority AS
SELECT g.organisation_id,g.grant_id
FROM c03_review_grants g
JOIN c03_grant_authority_events b USING(organisation_id,grant_id)
WHERE b.event='bound' AND NOT EXISTS(
  SELECT 1 FROM c03_grant_authority_events x WHERE x.organisation_id=g.organisation_id
  AND x.grant_id=g.grant_id AND x.event='invalidated'
)
AND EXISTS(SELECT 1 FROM memberships m JOIN users u ON u.id=m.user_id
  WHERE m.organisation_id=g.organisation_id AND m.user_id=g.granted_by
  AND m.role='owner' AND m.status='active' AND u.status='active')
AND EXISTS(SELECT 1 FROM memberships m JOIN users u ON u.id=m.user_id
  WHERE m.organisation_id=g.organisation_id AND m.user_id=g.reviewer_user_id
  AND m.role IN ('admin','manager') AND m.status='active' AND u.status='active');

CREATE VIEW c03_review_conflicts AS
SELECT g.organisation_id,g.reviewer_user_id,g.subject_id
FROM c03_review_recusals r JOIN c03_review_grants g USING(organisation_id,grant_id)
UNION
SELECT g.organisation_id,g.reviewer_user_id,g.subject_id
FROM c03_review_grant_revisions r JOIN c03_review_grants g USING(organisation_id,grant_id)
WHERE r.disposition='revoked' AND r.reason_code='revoked_conflict';

CREATE TRIGGER c03_authority_bind AFTER INSERT ON c03_review_grants
BEGIN INSERT INTO c03_grant_authority_events VALUES (NEW.organisation_id,NEW.grant_id,'bound'); END;

CREATE TRIGGER c03_conflict_grant BEFORE INSERT ON c03_review_grants
WHEN EXISTS(SELECT 1 FROM c03_review_conflicts c WHERE c.organisation_id=NEW.organisation_id
  AND c.reviewer_user_id=NEW.reviewer_user_id AND c.subject_id=NEW.subject_id)
BEGIN SELECT RAISE(ABORT,'C03 recorded conflict'); END;

CREATE TRIGGER c03_authority_memberships_insert AFTER INSERT ON memberships
BEGIN
  INSERT INTO c03_grant_authority_events
  SELECT g.organisation_id,g.grant_id,'invalidated' FROM c03_review_grants g
  WHERE ((g.organisation_id=NEW.organisation_id AND NEW.user_id IN (g.reviewer_user_id,g.granted_by)))
    AND NOT EXISTS(SELECT 1 FROM c03_grant_authority_events e
      WHERE e.organisation_id=g.organisation_id AND e.grant_id=g.grant_id AND e.event='invalidated');
END;

CREATE TRIGGER c03_authority_memberships_update AFTER UPDATE ON memberships
WHEN OLD.organisation_id IS NOT NEW.organisation_id OR OLD.user_id IS NOT NEW.user_id OR OLD.role IS NOT NEW.role OR OLD.status IS NOT NEW.status OR OLD.created_at IS NOT NEW.created_at
BEGIN
  INSERT INTO c03_grant_authority_events
  SELECT g.organisation_id,g.grant_id,'invalidated' FROM c03_review_grants g
  WHERE ((g.organisation_id=OLD.organisation_id AND OLD.user_id IN (g.reviewer_user_id,g.granted_by)) OR (g.organisation_id=NEW.organisation_id AND NEW.user_id IN (g.reviewer_user_id,g.granted_by)))
    AND NOT EXISTS(SELECT 1 FROM c03_grant_authority_events e
      WHERE e.organisation_id=g.organisation_id AND e.grant_id=g.grant_id AND e.event='invalidated');
END;

CREATE TRIGGER c03_authority_memberships_delete AFTER DELETE ON memberships
BEGIN
  INSERT INTO c03_grant_authority_events
  SELECT g.organisation_id,g.grant_id,'invalidated' FROM c03_review_grants g
  WHERE ((g.organisation_id=OLD.organisation_id AND OLD.user_id IN (g.reviewer_user_id,g.granted_by)))
    AND NOT EXISTS(SELECT 1 FROM c03_grant_authority_events e
      WHERE e.organisation_id=g.organisation_id AND e.grant_id=g.grant_id AND e.event='invalidated');
END;

CREATE TRIGGER c03_authority_users_insert AFTER INSERT ON users
BEGIN
  INSERT INTO c03_grant_authority_events
  SELECT g.organisation_id,g.grant_id,'invalidated' FROM c03_review_grants g
  WHERE ((NEW.id IN (g.reviewer_user_id,g.granted_by)))
    AND NOT EXISTS(SELECT 1 FROM c03_grant_authority_events e
      WHERE e.organisation_id=g.organisation_id AND e.grant_id=g.grant_id AND e.event='invalidated');
END;

CREATE TRIGGER c03_authority_users_update AFTER UPDATE ON users
WHEN OLD.id IS NOT NEW.id OR OLD.status IS NOT NEW.status
BEGIN
  INSERT INTO c03_grant_authority_events
  SELECT g.organisation_id,g.grant_id,'invalidated' FROM c03_review_grants g
  WHERE ((OLD.id IN (g.reviewer_user_id,g.granted_by)) OR (NEW.id IN (g.reviewer_user_id,g.granted_by)))
    AND NOT EXISTS(SELECT 1 FROM c03_grant_authority_events e
      WHERE e.organisation_id=g.organisation_id AND e.grant_id=g.grant_id AND e.event='invalidated');
END;

CREATE TRIGGER c03_authority_users_delete AFTER DELETE ON users
BEGIN
  INSERT INTO c03_grant_authority_events
  SELECT g.organisation_id,g.grant_id,'invalidated' FROM c03_review_grants g
  WHERE ((OLD.id IN (g.reviewer_user_id,g.granted_by)))
    AND NOT EXISTS(SELECT 1 FROM c03_grant_authority_events e
      WHERE e.organisation_id=g.organisation_id AND e.grant_id=g.grant_id AND e.event='invalidated');
END;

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
      AND EXISTS(SELECT 1 FROM c03_current_grant_authority a
        WHERE a.organisation_id=other.organisation_id AND a.grant_id=other.grant_id)
      AND r.disposition='active' AND r.effective_at<NEW.expires_at AND NEW.effective_at<r.expires_at))
  OR (NEW.disposition='active' AND NOT EXISTS(SELECT 1 FROM c03_current_grant_authority a
    WHERE a.organisation_id=NEW.organisation_id AND a.grant_id=NEW.grant_id))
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
  JOIN c03_current_grant_authority ca ON ca.organisation_id=g.organisation_id AND ca.grant_id=g.grant_id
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
