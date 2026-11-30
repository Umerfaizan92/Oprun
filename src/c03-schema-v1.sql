CREATE UNIQUE INDEX c03_worker_tenant ON workers(organisation_id,id);
CREATE UNIQUE INDEX c03_audit_tenant ON audit_logs(organisation_id,id);

CREATE TABLE c03_schema (
  component TEXT PRIMARY KEY CHECK(component='c03'),
  version INTEGER NOT NULL CHECK(version=1),
  installed_at TEXT NOT NULL
) STRICT;

CREATE TABLE c03_subjects (
  organisation_id TEXT NOT NULL REFERENCES organisations(id),
  subject_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('organisation','worker')),
  worker_id TEXT,
  PRIMARY KEY(organisation_id,subject_id),
  UNIQUE(organisation_id,worker_id),
  FOREIGN KEY(organisation_id,worker_id) REFERENCES workers(organisation_id,id),
  CHECK((kind='worker')=(worker_id IS NOT NULL)),
  CHECK((kind='organisation')=(subject_id=organisation_id)),
  CHECK(kind<>'worker' OR subject_id='worker:'||worker_id)
) STRICT;

CREATE TABLE c03_evidence (
  organisation_id TEXT NOT NULL,
  evidence_id TEXT NOT NULL,
  subject_id TEXT NOT NULL,
  category TEXT NOT NULL CHECK(category IN ('business_identity','licence','professional_registration',
    'insurance','training','competency','work_eligibility','operating_condition')),
  config_revision INTEGER NOT NULL,
  activity_key TEXT,
  location_key TEXT,
  jurisdiction_status TEXT NOT NULL CHECK(jurisdiction_status IN ('declared','unresolved')),
  country_code TEXT,
  subdivision_code TEXT,
  PRIMARY KEY(organisation_id,evidence_id),
  FOREIGN KEY(organisation_id,subject_id) REFERENCES c03_subjects(organisation_id,subject_id),
  FOREIGN KEY(organisation_id,config_revision) REFERENCES workspace_configuration_revisions(organisation_id,revision),
  CHECK(location_key IS NULL OR activity_key IS NOT NULL),
  CHECK((jurisdiction_status='declared')=(country_code IS NOT NULL)),
  CHECK(subdivision_code IS NULL OR country_code IS NOT NULL)
) STRICT;

CREATE TABLE c03_evidence_revisions (
  organisation_id TEXT NOT NULL,
  evidence_id TEXT NOT NULL,
  revision INTEGER NOT NULL CHECK(revision>0),
  based_on INTEGER,
  status TEXT NOT NULL CHECK(status IN ('not_supplied','declared','submitted')),
  issuer TEXT CHECK(length(issuer)<=150),
  masked_reference TEXT CHECK(length(masked_reference)<=16),
  issued_on TEXT, effective_on TEXT, expires_on TEXT,
  condition_codes TEXT NOT NULL CHECK(CASE WHEN json_valid(condition_codes) THEN json_type(condition_codes)='array' ELSE 0 END),
  method TEXT NOT NULL CHECK(method IN ('none','owner_declaration','owner_attestation')),
  source_ref TEXT CHECK(source_ref IN ('subscriber_statement','worker_statement_reported')),
  actor_id TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  reason_code TEXT NOT NULL,
  audit_id TEXT NOT NULL,
  PRIMARY KEY(organisation_id,evidence_id,revision),
  UNIQUE(organisation_id,audit_id),
  FOREIGN KEY(organisation_id,evidence_id) REFERENCES c03_evidence(organisation_id,evidence_id),
  FOREIGN KEY(organisation_id,evidence_id,based_on) REFERENCES c03_evidence_revisions(organisation_id,evidence_id,revision),
  FOREIGN KEY(organisation_id,audit_id) REFERENCES audit_logs(organisation_id,id),
  CHECK((revision=1 AND based_on IS NULL) OR (revision>1 AND based_on IS NOT NULL AND based_on=revision-1)),
  CHECK(expires_on IS NULL OR effective_on IS NULL OR expires_on>=effective_on),
  CHECK(expires_on IS NULL OR issued_on IS NULL OR expires_on>=issued_on),
  CHECK((status='not_supplied')=(method='none')),
  CHECK(status<>'not_supplied' OR (issuer IS NULL AND masked_reference IS NULL AND issued_on IS NULL
    AND effective_on IS NULL AND expires_on IS NULL AND condition_codes='[]' AND source_ref IS NULL)),
  CHECK(status<>'submitted' OR source_ref IS NOT NULL),
  CHECK(reason_code IN ('initial','metadata_corrected','metadata_submitted'))
) STRICT;

CREATE TABLE c03_commands (
  organisation_id TEXT NOT NULL,
  command_key TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  fingerprint_version INTEGER NOT NULL CHECK(fingerprint_version=1),
  fingerprint TEXT NOT NULL CHECK(length(fingerprint)=64),
  evidence_id TEXT NOT NULL,
  revision INTEGER NOT NULL,
  result_status INTEGER NOT NULL CHECK(result_status IN (200,201)),
  PRIMARY KEY(organisation_id,command_key),
  FOREIGN KEY(organisation_id,evidence_id,revision) REFERENCES c03_evidence_revisions(organisation_id,evidence_id,revision)
) STRICT;

CREATE TRIGGER c03_evidence_revision_sequence BEFORE INSERT ON c03_evidence_revisions
WHEN NEW.revision<>(SELECT coalesce(max(revision),0)+1 FROM c03_evidence_revisions
  WHERE organisation_id=NEW.organisation_id AND evidence_id=NEW.evidence_id)
 OR (NEW.revision>1 AND NEW.status='not_supplied')
 OR (NEW.status<>'submitted' AND EXISTS(SELECT 1 FROM c03_evidence_revisions WHERE organisation_id=NEW.organisation_id
  AND evidence_id=NEW.evidence_id AND revision=NEW.based_on AND status='submitted'))
BEGIN SELECT RAISE(ABORT,'invalid evidence revision'); END;

CREATE TRIGGER c03_evidence_revision_audit BEFORE INSERT ON c03_evidence_revisions
WHEN NOT EXISTS(SELECT 1 FROM audit_logs a WHERE a.organisation_id=NEW.organisation_id AND a.id=NEW.audit_id
  AND a.entity_type='c03_evidence' AND a.entity_id=NEW.evidence_id AND a.user_id=NEW.actor_id
  AND a.action='c03.evidence_revised' AND a.module='c03' AND a.user_role='owner'
  AND length(a.event_hash)=64
  AND CASE WHEN json_valid(a.metadata_json) THEN json_extract(a.metadata_json,'$.revision')=NEW.revision ELSE 0 END)
BEGIN SELECT RAISE(ABORT,'missing evidence audit association'); END;

CREATE TRIGGER c03_subjects_no_update BEFORE UPDATE ON c03_subjects
BEGIN SELECT RAISE(ABORT,'C03 history is immutable'); END;
CREATE TRIGGER c03_subjects_no_delete BEFORE DELETE ON c03_subjects
BEGIN SELECT RAISE(ABORT,'C03 history is immutable'); END;
CREATE TRIGGER c03_evidence_no_update BEFORE UPDATE ON c03_evidence
BEGIN SELECT RAISE(ABORT,'C03 history is immutable'); END;
CREATE TRIGGER c03_evidence_no_delete BEFORE DELETE ON c03_evidence
BEGIN SELECT RAISE(ABORT,'C03 history is immutable'); END;
CREATE TRIGGER c03_evidence_revisions_no_update BEFORE UPDATE ON c03_evidence_revisions
BEGIN SELECT RAISE(ABORT,'C03 history is immutable'); END;
CREATE TRIGGER c03_evidence_revisions_no_delete BEFORE DELETE ON c03_evidence_revisions
BEGIN SELECT RAISE(ABORT,'C03 history is immutable'); END;
CREATE TRIGGER c03_commands_no_update BEFORE UPDATE ON c03_commands
BEGIN SELECT RAISE(ABORT,'C03 history is immutable'); END;
CREATE TRIGGER c03_commands_no_delete BEFORE DELETE ON c03_commands
BEGIN SELECT RAISE(ABORT,'C03 history is immutable'); END;
