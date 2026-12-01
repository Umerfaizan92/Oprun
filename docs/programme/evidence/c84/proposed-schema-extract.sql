CREATE TABLE wi_identities (
  organisation_id TEXT NOT NULL REFERENCES organisations(id),
  identity_id TEXT NOT NULL CHECK(length(identity_id)=36),
  created_audit_id TEXT NOT NULL,
  PRIMARY KEY (organisation_id,identity_id),
  UNIQUE (organisation_id,created_audit_id),
  FOREIGN KEY (organisation_id,created_audit_id)
    REFERENCES audit_logs(organisation_id,id)
) STRICT;

CREATE TABLE wi_record_reviews (
  organisation_id TEXT NOT NULL,
  worker_id TEXT NOT NULL,
  revision INTEGER NOT NULL CHECK(revision BETWEEN 1 AND 9007199254740991),
  previous_revision INTEGER,
  disposition TEXT NOT NULL CHECK(disposition IN
    ('unresolved','confirmed_continuity','confirmed_distinct','disputed','erased')),
  identity_id TEXT,
  requester_id TEXT NOT NULL REFERENCES users(id),
  adjudicator_id TEXT REFERENCES users(id),
  reason_code TEXT NOT NULL CHECK(reason_code IN
    ('initial_unresolved','reviewed_continuity','reviewed_distinct','link_disputed','erasure_authorised')),
  candidate_digest TEXT CHECK(length(candidate_digest)=64 AND candidate_digest NOT GLOB '*[^0-9a-f]*'),
  command_key TEXT NOT NULL CHECK(length(command_key)=36),
  fingerprint TEXT NOT NULL CHECK(length(fingerprint)=64 AND fingerprint NOT GLOB '*[^0-9a-f]*'),
  audit_id TEXT NOT NULL,
  PRIMARY KEY (organisation_id,worker_id,revision),
  UNIQUE (organisation_id,command_key),
  UNIQUE (organisation_id,audit_id),
  FOREIGN KEY (organisation_id,worker_id) REFERENCES workers(organisation_id,id),
  FOREIGN KEY (organisation_id,identity_id) REFERENCES wi_identities(organisation_id,identity_id),
  FOREIGN KEY (organisation_id,worker_id,previous_revision)
    REFERENCES wi_record_reviews(organisation_id,worker_id,revision),
  FOREIGN KEY (organisation_id,audit_id) REFERENCES audit_logs(organisation_id,id),
  CHECK((revision=1 AND previous_revision IS NULL) OR
    (revision>1 AND previous_revision IS NOT NULL AND previous_revision=revision-1)),
  CHECK(adjudicator_id IS NULL OR adjudicator_id<>requester_id),
  CHECK((disposition='unresolved' AND identity_id IS NULL AND adjudicator_id IS NULL AND candidate_digest IS NULL AND reason_code='initial_unresolved')
     OR (disposition='confirmed_continuity' AND identity_id IS NOT NULL AND adjudicator_id IS NOT NULL AND candidate_digest IS NOT NULL AND reason_code='reviewed_continuity')
     OR (disposition='confirmed_distinct' AND identity_id IS NOT NULL AND adjudicator_id IS NOT NULL AND candidate_digest IS NOT NULL AND reason_code='reviewed_distinct')
     OR (disposition='disputed' AND identity_id IS NULL AND adjudicator_id IS NULL AND candidate_digest IS NULL AND reason_code='link_disputed')
     OR (disposition='erased' AND identity_id IS NULL AND adjudicator_id IS NOT NULL AND candidate_digest IS NULL AND reason_code='erasure_authorised'))
) STRICT;

CREATE TRIGGER wi_review_sequence BEFORE INSERT ON wi_record_reviews
WHEN NEW.revision<>(SELECT coalesce(max(revision),0)+1 FROM wi_record_reviews
  WHERE organisation_id=NEW.organisation_id AND worker_id=NEW.worker_id)
  OR (NEW.revision=1 AND NEW.disposition<>'unresolved')
  OR (NEW.revision>1 AND NEW.disposition='unresolved')
  OR EXISTS(SELECT 1 FROM wi_record_reviews WHERE organisation_id=NEW.organisation_id
    AND worker_id=NEW.worker_id AND disposition='erased')
  OR (NEW.disposition IN ('confirmed_distinct','confirmed_continuity')
    AND NOT EXISTS(SELECT 1 FROM wi_record_reviews WHERE organisation_id=NEW.organisation_id
      AND worker_id=NEW.worker_id AND revision=NEW.previous_revision AND disposition IN ('unresolved','disputed')))
  OR (NEW.disposition='confirmed_distinct' AND EXISTS(SELECT 1 FROM wi_record_reviews
    WHERE organisation_id=NEW.organisation_id AND identity_id=NEW.identity_id))
  OR (NEW.disposition='confirmed_continuity' AND NOT EXISTS(SELECT 1 FROM wi_record_reviews
    WHERE organisation_id=NEW.organisation_id AND identity_id=NEW.identity_id
      AND worker_id<>NEW.worker_id AND disposition IN ('confirmed_continuity','confirmed_distinct')))
BEGIN SELECT RAISE(ABORT,'Worker identity sequence refused'); END;

CREATE TRIGGER wi_identities_no_update BEFORE UPDATE ON wi_identities
BEGIN SELECT RAISE(ABORT,'Worker identity history is immutable'); END;
CREATE TRIGGER wi_identities_no_delete BEFORE DELETE ON wi_identities
BEGIN SELECT RAISE(ABORT,'Worker identity history is immutable'); END;
CREATE TRIGGER wi_reviews_no_update BEFORE UPDATE ON wi_record_reviews
BEGIN SELECT RAISE(ABORT,'Worker identity history is immutable'); END;
CREATE TRIGGER wi_reviews_no_delete BEFORE DELETE ON wi_record_reviews
BEGIN SELECT RAISE(ABORT,'Worker identity history is immutable'); END;
