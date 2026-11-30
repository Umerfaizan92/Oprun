CREATE TABLE c02_schema (component TEXT PRIMARY KEY CHECK(component='c02'), version INTEGER NOT NULL CHECK(version=5), installed_at TEXT NOT NULL) STRICT;
CREATE TABLE c02_remedy_revisions (
  organisation_id TEXT NOT NULL,
  case_id TEXT NOT NULL,
  revision INTEGER NOT NULL CHECK(revision>0),
  recorded_by TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  reported_defect TEXT NOT NULL CHECK(length(reported_defect) BETWEEN 1 AND 1000),
  requested_outcome TEXT NOT NULL CHECK(length(requested_outcome) BETWEEN 1 AND 500),
  private_notes TEXT NOT NULL CHECK(length(private_notes)<=4000),
  PRIMARY KEY(organisation_id,case_id,revision),
  FOREIGN KEY(organisation_id,case_id) REFERENCES c02_remedy_cases(organisation_id,id)
) STRICT;
CREATE TRIGGER c02_remedy_revision_update
BEFORE UPDATE ON c02_remedy_revisions
BEGIN
  SELECT RAISE(ABORT,'C02 remedy history is immutable');
END;
CREATE TRIGGER c02_remedy_revision_delete
BEFORE DELETE ON c02_remedy_revisions
BEGIN
  SELECT RAISE(ABORT,'C02 remedy history is immutable');
END;
CREATE TRIGGER c02_remedy_revision_insert
BEFORE INSERT ON c02_remedy_revisions
WHEN EXISTS (
  SELECT 1 FROM c02_remedy_revisions r
  WHERE r.organisation_id=NEW.organisation_id AND r.case_id=NEW.case_id AND r.revision>=NEW.revision
) OR NOT EXISTS (
  SELECT 1 FROM c02_remedy_cases c WHERE c.organisation_id=NEW.organisation_id AND c.id=NEW.case_id
    AND c.revision=NEW.revision AND c.reported_defect=NEW.reported_defect
    AND c.requested_outcome=NEW.requested_outcome AND c.private_notes=NEW.private_notes
)
BEGIN
  SELECT RAISE(ABORT,'C02 remedy revision conflicts with case history');
END;
