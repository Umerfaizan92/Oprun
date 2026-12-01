PRAGMA foreign_keys=ON;
PRAGMA recursive_triggers=ON;
CREATE TABLE worker(tenant TEXT, worker TEXT, PRIMARY KEY(tenant,worker)) STRICT;
CREATE TABLE witness(tenant TEXT, actor TEXT, period INTEGER, role TEXT, PRIMARY KEY(tenant,actor,period)) STRICT;
CREATE TABLE audit(tenant TEXT, id TEXT, actor TEXT, period INTEGER, action TEXT, entity TEXT, generation INTEGER,
 PRIMARY KEY(tenant,id), FOREIGN KEY(tenant,actor,period) REFERENCES witness) STRICT;
CREATE TABLE identity(tenant TEXT, id TEXT, birth TEXT,
 PRIMARY KEY(tenant,id), FOREIGN KEY(tenant,id,birth) REFERENCES decision(tenant,identity,id) DEFERRABLE INITIALLY DEFERRED) STRICT;
CREATE TABLE decision(tenant TEXT,id TEXT,worker TEXT,identity TEXT,requester TEXT,actor TEXT,period INTEGER,
 audit TEXT,generation INTEGER CHECK(generation>0),
 CHECK(requester<>actor), PRIMARY KEY(tenant,id), UNIQUE(tenant,identity,id), UNIQUE(tenant,worker,generation),
 FOREIGN KEY(tenant,worker) REFERENCES worker, FOREIGN KEY(tenant,identity) REFERENCES identity,
 FOREIGN KEY(tenant,audit) REFERENCES audit, FOREIGN KEY(tenant,actor,period) REFERENCES witness) STRICT;
CREATE TABLE head(tenant TEXT,worker TEXT,decision TEXT,generation INTEGER,PRIMARY KEY(tenant,worker)) STRICT;
CREATE TRIGGER decision_guard BEFORE INSERT ON decision WHEN
 NOT EXISTS(SELECT 1 FROM audit a JOIN witness w USING(tenant,actor,period)
 WHERE a.tenant=NEW.tenant AND a.id=NEW.audit AND a.actor=NEW.actor AND a.period=NEW.period
 AND a.action='confirm_distinct' AND a.entity=NEW.id AND a.generation=NEW.generation AND w.role IN ('admin','manager'))
 OR NEW.generation<>coalesce((SELECT generation+1 FROM head WHERE tenant=NEW.tenant AND worker=NEW.worker),1)
 BEGIN SELECT raise(ABORT,'decision evidence mismatch'); END;
CREATE TRIGGER project AFTER INSERT ON decision BEGIN
 INSERT INTO head VALUES(NEW.tenant,NEW.worker,NEW.id,NEW.generation)
 ON CONFLICT(tenant,worker) DO UPDATE SET decision=excluded.decision,generation=excluded.generation;
END;
CREATE TRIGGER no_reinsert BEFORE INSERT ON decision WHEN EXISTS(
 SELECT 1 FROM decision WHERE tenant=NEW.tenant AND id=NEW.id) BEGIN SELECT raise(ABORT,'duplicate decision'); END;
CREATE TRIGGER no_edit BEFORE UPDATE ON decision BEGIN SELECT raise(ABORT,'immutable decision'); END;
CREATE TRIGGER no_delete BEFORE DELETE ON decision BEGIN SELECT raise(ABORT,'immutable decision'); END;
CREATE TABLE member(tenant TEXT,actor TEXT,role TEXT,status TEXT,inception INTEGER,PRIMARY KEY(tenant,actor)) STRICT;
CREATE TABLE period(tenant TEXT,actor TEXT,generation INTEGER,ended INTEGER NOT NULL DEFAULT 0,
 PRIMARY KEY(tenant,actor,generation)) STRICT;
CREATE UNIQUE INDEX current_period ON period(tenant,actor) WHERE ended=0;
CREATE TRIGGER member_new AFTER INSERT ON member BEGIN
 INSERT INTO period SELECT NEW.tenant,NEW.actor,coalesce(max(generation),0)+1,0 FROM period
 WHERE tenant=NEW.tenant AND actor=NEW.actor;
END;
CREATE TRIGGER member_end AFTER DELETE ON member BEGIN
 UPDATE period SET ended=1 WHERE tenant=OLD.tenant AND actor=OLD.actor AND ended=0;
END;
CREATE TRIGGER member_change AFTER UPDATE ON member WHEN
 (NEW.tenant,NEW.actor,NEW.role,NEW.status,NEW.inception) IS NOT
 (OLD.tenant,OLD.actor,OLD.role,OLD.status,OLD.inception)
 BEGIN
 UPDATE period SET ended=1 WHERE tenant=OLD.tenant AND actor=OLD.actor AND ended=0;
 INSERT INTO period SELECT NEW.tenant,NEW.actor,coalesce(max(generation),0)+1,0 FROM period
 WHERE tenant=NEW.tenant AND actor=NEW.actor;
 END;
