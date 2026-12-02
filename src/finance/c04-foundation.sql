-- Synthetic review ledger. This schema is never loaded by application startup.
CREATE TABLE c04_fixture_records (
  tenant TEXT NOT NULL,
  entity TEXT NOT NULL,
  command_key TEXT NOT NULL,
  fingerprint TEXT NOT NULL,
  actor TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('owner','accountant')),
  kind TEXT NOT NULL CHECK(kind IN ('profile','snapshot','purchase','adjustment')),
  reference TEXT NOT NULL,
  revision INTEGER NOT NULL CHECK(revision>0),
  recorded_at TEXT NOT NULL,
  contents TEXT NOT NULL CHECK(json_valid(contents)),
  PRIMARY KEY(tenant,command_key),
  UNIQUE(tenant,entity,kind,reference,revision)
) STRICT;
CREATE TRIGGER c04_fixture_no_update BEFORE UPDATE ON c04_fixture_records
BEGIN SELECT raise(ABORT,'immutable commerce evidence'); END;
CREATE TRIGGER c04_fixture_no_delete BEFORE DELETE ON c04_fixture_records
BEGIN SELECT raise(ABORT,'immutable commerce evidence'); END;
