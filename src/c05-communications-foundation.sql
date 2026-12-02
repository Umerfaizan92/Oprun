-- Private synthetic audit ledger. No application database or startup installer.
CREATE TABLE c05_fixture_events (
  tenant TEXT NOT NULL,
  entity TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('consent','suppression','draft','approval')),
  stream TEXT NOT NULL,
  revision INTEGER NOT NULL CHECK(revision>0),
  command_key TEXT NOT NULL,
  fingerprint TEXT NOT NULL CHECK(length(fingerprint)=64),
  actor TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  event_json TEXT NOT NULL CHECK(json_valid(event_json) AND json_type(event_json)='object'),
  PRIMARY KEY(tenant,entity,kind,stream,revision),
  UNIQUE(tenant,entity,command_key)
) STRICT;

CREATE TRIGGER c05_fixture_adjacent BEFORE INSERT ON c05_fixture_events
WHEN NEW.revision IS NOT 1+coalesce((
  SELECT max(revision) FROM c05_fixture_events
  WHERE tenant=NEW.tenant AND entity=NEW.entity AND kind=NEW.kind AND stream=NEW.stream
),0)
BEGIN SELECT raise(ABORT,'invalid communications revision'); END;

CREATE TRIGGER c05_fixture_no_update BEFORE UPDATE ON c05_fixture_events
BEGIN SELECT raise(ABORT,'immutable communications evidence'); END;

CREATE TRIGGER c05_fixture_no_delete BEFORE DELETE ON c05_fixture_events
BEGIN SELECT raise(ABORT,'immutable communications evidence'); END;
