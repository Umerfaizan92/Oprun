-- Standalone synthetic Boundary A ledger. Application startup must never execute this file.
PRAGMA user_version = 2;
PRAGMA application_id = 1329873970;

CREATE TABLE registry_identity (
  id TEXT PRIMARY KEY NOT NULL CHECK(length(id)=36)
) STRICT;

CREATE TABLE registry_events (
  stream TEXT NOT NULL,
  revision INTEGER NOT NULL CHECK(revision BETWEEN 1 AND 9007199254740991),
  predecessor INTEGER,
  event TEXT NOT NULL CHECK(event IN ('draft','abandoned','published','withdrawn')),
  actor TEXT NOT NULL CHECK(actor GLOB 'fixture-*' AND length(actor)>8),
  capability TEXT NOT NULL CHECK(capability IN ('registry_author','registry_reviewer')),
  session_epoch TEXT NOT NULL CHECK(session_epoch GLOB 'fixture-*' AND length(session_epoch)>8),
  recorded_at TEXT NOT NULL,
  target INTEGER,
  supersedes INTEGER,
  replaces_withdrawn INTEGER,
  paired_withdrawal INTEGER,
  specification TEXT NOT NULL CHECK(json_valid(specification) AND json_type(specification)='object'),
  source_sha TEXT NOT NULL CHECK(length(source_sha)=64 AND source_sha NOT GLOB '*[^0-9a-f]*'),
  reason TEXT,
  attestation TEXT,
  competence TEXT,
  competence_expires TEXT,
  conflict_declared_none INTEGER,
  PRIMARY KEY(stream,revision),
  FOREIGN KEY(stream,predecessor) REFERENCES registry_events(stream,revision),
  FOREIGN KEY(stream,target) REFERENCES registry_events(stream,revision),
  FOREIGN KEY(stream,supersedes) REFERENCES registry_events(stream,revision),
  FOREIGN KEY(stream,replaces_withdrawn) REFERENCES registry_events(stream,revision),
  FOREIGN KEY(stream,paired_withdrawal) REFERENCES registry_events(stream,revision) DEFERRABLE INITIALLY DEFERRED,
  CHECK(CASE WHEN revision=1 THEN predecessor IS NULL ELSE predecessor IS revision-1 END),
  CHECK(event='published' OR supersedes IS NULL),
  CHECK(CASE WHEN event='abandoned' THEN coalesce(reason,'') IN
    ('author_cancelled','review_declined','abandoned_by_withdrawal') ELSE reason IS NULL END),
  CHECK(CASE WHEN reason IS 'author_cancelled' THEN capability='registry_author'
    WHEN event='abandoned' THEN capability='registry_reviewer' ELSE true END),
  CHECK(CASE WHEN event='draft' THEN target IS NULL ELSE target IS NOT NULL AND target<revision END),
  CHECK(CASE WHEN reason IS 'abandoned_by_withdrawal'
    THEN paired_withdrawal IS revision+1 ELSE paired_withdrawal IS NULL END),
  CHECK(CASE WHEN capability='registry_reviewer'
    THEN coalesce(attestation,'') GLOB 'fixture-?*' AND coalesce(competence,'') GLOB 'fixture-?*' AND competence_expires IS NOT NULL
      AND competence_expires>recorded_at AND conflict_declared_none IS 1
    ELSE attestation IS NULL AND competence IS NULL AND competence_expires IS NULL
      AND conflict_declared_none IS NULL END)
) STRICT;

CREATE INDEX registry_event_lookup ON registry_events(stream,event,revision);

CREATE VIEW registry_state AS
SELECT h.stream,h.revision AS head,
       CASE WHEN terminal.event='published' THEN terminal.revision END AS active,
       CASE WHEN terminal.event='withdrawn' THEN terminal.revision END AS withdrawal,
       CASE WHEN h.event='draft' THEN h.revision END AS draft
FROM registry_events h LEFT JOIN registry_events terminal ON terminal.stream=h.stream AND terminal.revision=(
  SELECT max(revision) FROM registry_events WHERE stream=h.stream AND event IN ('published','withdrawn')
)
WHERE h.revision=(SELECT max(revision) FROM registry_events WHERE stream=h.stream);

CREATE TRIGGER registry_append BEFORE INSERT ON registry_events
WHEN
  registry_valid_spec(NEW.specification,NEW.source_sha,NEW.stream,NEW.replaces_withdrawn) IS NOT 1
  OR json_extract(NEW.specification,'$.source.kind') IS NOT 'synthetic'
  OR coalesce(json_extract(NEW.specification,'$.applicability'),'') NOT IN ('specified','unresolved')
  OR coalesce(json_extract(NEW.specification,'$.temporalMode'),'') NOT IN
    ('calendar_date_range','utc_timestamp_window','instrument_commencement_rule','unresolved_temporal')
  OR NEW.revision IS NOT 1+coalesce((SELECT head FROM registry_state WHERE stream=NEW.stream),0)
  OR EXISTS (SELECT 1 FROM registry_events p WHERE p.stream=NEW.stream AND p.revision=NEW.predecessor
    AND p.paired_withdrawal IS NOT NULL AND (NEW.event<>'withdrawn' OR NEW.actor<>p.actor
      OR NEW.attestation IS NOT p.attestation OR NEW.session_epoch<>p.session_epoch
      OR NEW.competence IS NOT p.competence OR NEW.competence_expires IS NOT p.competence_expires
      OR NEW.recorded_at<>p.recorded_at))
  OR (NEW.event='draft' AND (NEW.capability<>'registry_author' OR NEW.replaces_withdrawn IS NOT
    (SELECT withdrawal FROM registry_state WHERE stream=NEW.stream)))
  OR (NEW.event IN ('abandoned','published') AND NOT EXISTS (
    SELECT 1 FROM registry_events d WHERE d.stream=NEW.stream AND d.revision=NEW.predecessor
      AND d.event='draft' AND NEW.target IS d.revision AND d.specification=NEW.specification
      AND d.source_sha=NEW.source_sha AND d.replaces_withdrawn IS NEW.replaces_withdrawn))
  OR (NEW.event='abandoned' AND (
    NEW.paired_withdrawal IS NULL AND (NEW.capability='registry_author') IS NOT EXISTS (
      SELECT 1 FROM registry_events d WHERE d.stream=NEW.stream AND d.event='draft' AND d.actor=NEW.actor)
    OR (NEW.paired_withdrawal IS NOT NULL AND (NEW.capability<>'registry_reviewer' OR
      (SELECT active FROM registry_state WHERE stream=NEW.stream) IS NULL))))
  OR (NEW.event='published' AND (
    NEW.capability<>'registry_reviewer'
    OR json_extract(NEW.specification,'$.applicability') IS NOT 'specified'
    OR coalesce(json_extract(NEW.specification,'$.temporalMode'),'') NOT IN
      ('calendar_date_range','utc_timestamp_window','instrument_commencement_rule')
    OR NEW.supersedes IS NOT (SELECT active FROM registry_state WHERE stream=NEW.stream)
    OR EXISTS (SELECT 1 FROM registry_events d WHERE d.stream=NEW.stream AND d.event='draft' AND d.actor=NEW.actor)))
  OR (NEW.event='withdrawn' AND (
    NEW.capability<>'registry_reviewer'
    OR (SELECT draft FROM registry_state WHERE stream=NEW.stream) IS NOT NULL
    OR NEW.target IS NOT (SELECT active FROM registry_state WHERE stream=NEW.stream)
    OR NOT EXISTS (SELECT 1 FROM registry_events p WHERE p.stream=NEW.stream AND p.revision=NEW.target
      AND p.actor<>NEW.actor AND p.specification=NEW.specification AND p.source_sha=NEW.source_sha
      AND p.replaces_withdrawn IS NEW.replaces_withdrawn)))
BEGIN SELECT raise(ABORT,'invalid registry revision'); END;

CREATE TRIGGER registry_no_update BEFORE UPDATE ON registry_events
BEGIN SELECT raise(ABORT,'immutable registry revision'); END;
CREATE TRIGGER registry_no_delete BEFORE DELETE ON registry_events
BEGIN SELECT raise(ABORT,'immutable registry revision'); END;
CREATE TRIGGER registry_identity_insert BEFORE INSERT ON registry_identity
WHEN EXISTS (SELECT 1 FROM registry_identity)
BEGIN SELECT raise(ABORT,'immutable registry identity'); END;
CREATE TRIGGER registry_identity_update BEFORE UPDATE ON registry_identity
BEGIN SELECT raise(ABORT,'immutable registry identity'); END;
CREATE TRIGGER registry_identity_delete BEFORE DELETE ON registry_identity
BEGIN SELECT raise(ABORT,'immutable registry identity'); END;
