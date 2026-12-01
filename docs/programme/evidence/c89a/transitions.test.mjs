import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';

// The fixture enumerates representative CP087A head/case edges separately from
// the real-world evidentiary predicates and the future coordinated batch writer.
const edges = [
  ['U','none','receive','U','intake'], ['C','none','receive','C','intake'],
  ['D','open','join','D','open'],
  ['U','intake','admit_assessment','U','open'],
  ['U','open','continuity','C','resolved'], ['U','open','distinct','C','resolved'],
  ['C','intake','admit_dispute','D','open'], ['D','open','repeat_dispute','D','open'],
  ['D','open','reaffirm','C','resolved'], ['D','open','correct','C','resolved'],
  ['U','intake','withdraw','U','withdrawn'], ['C','intake','withdraw','C','withdrawn'],
  ['U','open','withdraw','U','withdrawn'], ['D','open','withdraw','D','open'],
  ['U','intake','inadmissible','U','inadmissible'], ['C','intake','inadmissible','C','inadmissible'],
];
for (const head of ['U','C','D']) for (const status of ['none','intake','open','resolved','withdrawn','inadmissible'])
  edges.push([head,status,'privacy','E',status]);

test('V2 head/case edge whitelist and complement', () => {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE edge(head TEXT, status TEXT, event TEXT, next_head TEXT, next_status TEXT, PRIMARY KEY(head,status,event));
    CREATE TABLE attempt(head TEXT,status TEXT,event TEXT,next_head TEXT,next_status TEXT);
    CREATE TRIGGER guard BEFORE INSERT ON attempt WHEN NOT EXISTS(
      SELECT 1 FROM edge WHERE (head,status,event,next_head,next_status)=
      (NEW.head,NEW.status,NEW.event,NEW.next_head,NEW.next_status))
      BEGIN SELECT raise(ABORT,'transition denied'); END;`);
  const seed = db.prepare('INSERT INTO edge VALUES(?,?,?,?,?)');
  for (const edge of edges) seed.run(...edge);
  const apply = db.prepare('INSERT INTO attempt VALUES(?,?,?,?,?)');
  const events = new Set(edges.map(row => row[2]));
  events.add('override');
  for (const head of ['U','C','D','E']) for (const status of ['none','intake','open','resolved','withdrawn','inadmissible'])
    for (const event of events) {
      const allowed = edges.find(row => row[0]===head && row[1]===status && row[2]===event);
      if (allowed) apply.run(...allowed);
      assert.throws(() => apply.run(head,status,event,allowed?.[3]==='U' ? 'D' : 'U',allowed?.[4] ?? 'resolved'), /denied/);
    }
  assert.equal(db.prepare('SELECT count(*) n FROM attempt').get().n, edges.length);
  db.close();
});
