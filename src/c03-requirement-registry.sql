-- Standalone synthetic registry schema v1. Never installed into an application database.
CREATE TABLE c03_registry_revisions (
  requirement_id TEXT NOT NULL,
  revision INTEGER NOT NULL CHECK(revision>0),
  predecessor INTEGER,
  event TEXT NOT NULL CHECK(event IN ('draft','published','withdrawn')),
  actor TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  supersedes INTEGER,
  specification TEXT NOT NULL CHECK(json_valid(specification) AND json_type(specification)='object'),
  PRIMARY KEY(requirement_id,revision),
  FOREIGN KEY(requirement_id,predecessor) REFERENCES c03_registry_revisions(requirement_id,revision),
  FOREIGN KEY(requirement_id,supersedes) REFERENCES c03_registry_revisions(requirement_id,revision),
  CHECK((revision=1 AND predecessor IS NULL) OR
        (revision>1 AND predecessor IS NOT NULL AND predecessor=revision-1)),
  CHECK(event='published' OR supersedes IS NULL),
  CHECK(supersedes IS NULL OR supersedes<predecessor)
) STRICT;

CREATE TRIGGER c03_registry_append BEFORE INSERT ON c03_registry_revisions
WHEN NEW.revision<>1+coalesce((SELECT max(revision) FROM c03_registry_revisions WHERE requirement_id=NEW.requirement_id),0)
  OR (NEW.event<>'draft' AND NOT EXISTS (
    SELECT 1 FROM c03_registry_revisions previous
    WHERE previous.requirement_id=NEW.requirement_id AND previous.revision=NEW.predecessor
      AND previous.event=CASE NEW.event WHEN 'published' THEN 'draft' ELSE 'published' END
      AND previous.actor<>NEW.actor AND previous.specification=NEW.specification
  ))
  OR (NEW.event='published' AND NEW.supersedes IS NOT (
    SELECT max(revision) FROM c03_registry_revisions
    WHERE requirement_id=NEW.requirement_id AND event='published'
  ))
BEGIN SELECT raise(ABORT,'invalid requirement revision'); END;

CREATE TRIGGER c03_registry_no_update BEFORE UPDATE ON c03_registry_revisions
BEGIN SELECT raise(ABORT,'immutable requirement revision'); END;

CREATE TRIGGER c03_registry_no_delete BEFORE DELETE ON c03_registry_revisions
BEGIN SELECT raise(ABORT,'immutable requirement revision'); END;

PRAGMA user_version=1;
