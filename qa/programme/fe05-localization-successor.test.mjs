import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import test from 'node:test';
import Database from 'better-sqlite3';
import {MESSAGES,SELECTABLE_LOCALES,localeCatalogue,localeDirection,message} from '../../saas/locale-catalog.js';
import {startServer} from '../../scripts/test-server.mjs';
import {seedOwner} from '../../scripts/visual/session.mjs';

// FE-05R-O02 only. The historical catalogue-wide coverage contract remains separate.
const fe05Keys=`approved approved-plan approved-post call-history call-transcripts campaigns
chat-empty chat-error chat-info connections consent contacts content-plan email keypad
loading-status manage-connections no-calls phone phone-desc phone-error phone-number
phone-ready phone-setup plan-error queued recents receptionist receptionist-ready refresh
related retry-action search-contacts site-error team-chat team-error team-messages
thread-error thread-loading thread-select view-error`.split(/\s+/).map(key=>'fe05.'+key).sort();
const fullyCovered=['ar','en','en-AU','en-GB','en-US','hi','ur'];

test('the explicit FE-05 key inventory covers every supported locale with deterministic fallback',()=>{
  assert.equal(fe05Keys.length,41);
  assert.equal(SELECTABLE_LOCALES.length,197);
  assert.deepEqual(Object.keys(MESSAGES.en).filter(key=>key.startsWith('fe05.')).sort(),fe05Keys);
  const catalogue=localeCatalogue();
  assert.deepEqual(catalogue.map(row=>row.code).sort(),[...SELECTABLE_LOCALES].sort());
  const fullyPresent=[];
  for (const locale of SELECTABLE_LOCALES) {
    const dictionary=MESSAGES[new Intl.Locale(locale).language];
    if(fe05Keys.every(key=>Object.hasOwn(dictionary??{},key))) fullyPresent.push(locale);
    for(const key of Object.keys(MESSAGES.en)) {
      const actual=message(locale,key);
      assert.equal(actual,dictionary?.[key]??MESSAGES.en[key],`${locale} ${key}`);
      assert.equal(typeof actual,'string',`${locale} ${key}`);
      assert.ok(actual.trim() && actual!==key,`${locale} ${key}`);
    }
  }
  assert.deepEqual(fullyPresent.sort(),fullyCovered);
  assert.deepEqual(['ar','ur','hi','zh'].map(localeDirection),['rtl','rtl','ltr','ltr']);
  assert.ok(catalogue.every(row=>row.workspace_translation_certified===false));
});

test('English fallback does not grant consent, publication or staff authority',{timeout:30000},async t=>{
  const server=await startServer();
  t.after(()=>server.stop());
  const owner=await seedOwner(server);
  const worker=await seedOwner(server,{email:'locale-worker@example.test'});
  const db=new Database(server.dbPath);
  t.after(()=>db.close());
  db.prepare("UPDATE memberships SET role='worker' WHERE organisation_id=? AND user_id=?").run(worker.org,worker.uid);
  const now=new Date().toISOString();
  const draft=randomUUID();
  db.prepare(`INSERT INTO growth_calendar(id,organisation_id,plan_day,scheduled_at,platform,pillar,post_type,hook,created_at,updated_at)
    VALUES (?,?,1,?,'facebook','fixture','text','Synthetic draft',?,?)`).run(draft,owner.org,now,now,now);
  db.prepare(`INSERT INTO tenant_customers(id,organisation_id,name,email,created_at,updated_at)
    VALUES (?,?,'Synthetic customer','unconsented@example.test',?,?)`).run(randomUUID(),owner.org,now,now);
  const request=(actor,method,path,body)=>server.call(method,'/api/saas'+path,{cookie:actor.cookie,body});
  for(const locale of ['en','zh']){
    for(const actor of [owner,worker]){
      assert.equal((await request(actor,'PUT','/preferences/language',{locale})).status,200);
      const saved=await request(actor,'GET','/preferences/language');
      assert.equal(saved.json.locale,locale);
    }
    const audience=await request(owner,'GET','/growth/campaigns/audience/preview?channel=email');
    assert.equal(audience.status,200);
    assert.equal(audience.json.eligible,0);
    assert.equal(audience.json.excluded.no_consent,1);
    const path=`/growth/calendar/${draft}/publish`;
    assert.equal((await request(owner,'POST',path,{})).status,409);
    assert.equal((await request(worker,'POST',path,{})).status,403);
    assert.equal((await request(worker,'GET','/finance/overview')).status,403);
    assert.deepEqual(db.prepare('SELECT status,external_id,published_at FROM growth_calendar WHERE id=?').get(draft),
      {status:'draft',external_id:null,published_at:null});
  }
});
