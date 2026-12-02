import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import Database from 'better-sqlite3';
import {createSyntheticCommerceFoundation} from '../src/finance/c04-foundation.js';

const profile={
  kind:'profile',data:{expectedRevision:0,effectiveOn:'2026-01-01',jurisdiction:'fixture-au',registration:'registered',
    accountingBasis:'accrual',entityEvidence:'fixture-entity-review',registrationEvidence:'fixture-status-review',
    reviewEvidence:'fixture-owner-approval',currency:'AUD',rateBps:1000},
};
const document={
  kind:'snapshot',data:{document:'fixture-invoice',date:'2026-02-01',currency:'AUD',profileRevision:1,
    supply:'mixed',supplyReview:'fixture-reviewed-apportionment',lines:[
      {id:'fixture-taxable',classification:'taxable',evidence:'fixture-tax-review',amountMinor:11000,priceBasis:'inclusive'},
      {id:'fixture-free',classification:'gst_free',evidence:'fixture-free-review',amountMinor:10000,priceBasis:'exclusive'},
    ]},
};
const owner={tenant:'fixture-a',entity:'fixture-entity',actor:'fixture-owner',role:'owner'};
const accountant={...owner,actor:'fixture-accountant',role:'accountant'};
function fixture(t) {
  const grants=new Map([['owner',owner],['accountant',accountant],['other',{...owner,tenant:'fixture-b'}],
    ['entity',{...owner,entity:'fixture-other'}],['worker',{...owner,role:'worker'}]]);
  const ledger=createSyntheticCommerceFoundation((context,action)=>
    context==='accountant'&&action==='profile'?null:grants.get(context));
  t.after(()=>ledger.close());
  return {ledger,grants};
}

test('C04-01/14/15 tenant and entity isolation and live authority before replay',t=>{
  const {ledger,grants}=fixture(t);
  ledger.execute('owner','fixture-p',profile);
  assert.throws(()=>ledger.execute('accountant','fixture-other',profile),/authority denied/);
  assert.throws(()=>ledger.execute('worker','fixture-p',profile),/authority denied/);
  assert.equal(ledger.read('other','profile','fixture-entity'),null);
  assert.equal(ledger.read('entity','profile','fixture-entity'),null);
  assert.throws(()=>ledger.preview('other',document.data),/effective profile/);
  const issued=ledger.execute('accountant','fixture-i',document);
  assert.equal(issued.role,'accountant');
  grants.delete('accountant');
  assert.throws(()=>ledger.execute('accountant','fixture-i',document),/authority denied/);
  assert.equal(ledger.read('other','snapshot','fixture-invoice'),null);
});

test('C04-03/05/10/13/18 adjacent profiles, mixed snapshots and exact duplicate commands',t=>{
  const {ledger}=fixture(t);
  const first=ledger.execute('owner','fixture-p',profile);
  assert.deepEqual(ledger.execute('owner','fixture-p',profile),first);
  assert.throws(()=>ledger.execute('owner','fixture-p',{...profile,data:{...profile.data,rateBps:2000}}),/command conflict/);
  const old=ledger.execute('owner','fixture-i',document);
  assert.equal(old.contents.grossMinor,21000);
  assert.equal(old.contents.taxMinor,1000);
  const next={kind:'profile',data:{...profile.data,effectiveOn:'2026-07-01',expectedRevision:1,rateBps:2000}};
  ledger.execute('owner','fixture-q',next);
  assert.throws(()=>ledger.execute('owner','fixture-stale',next),/revision/);
  assert.deepEqual(ledger.read('owner','profile','fixture-entity',1),first);
  assert.deepEqual(ledger.read('owner','snapshot','fixture-invoice'),old);
  assert.deepEqual(ledger.execute('owner','fixture-i',document),old);
  assert.throws(()=>ledger.execute('owner','fixture-duplicate-document',document),/immutable/);
  assert.throws(()=>ledger.preview('owner',{...document.data,date:'2026-07-01'}),/effective profile/);
  assert.equal(ledger.preview('owner',{...document.data,date:'2026-07-01',profileRevision:2}).profile.rateBps,2000);
  assert.equal(ledger.preview('owner',document.data).profile.rateBps,1000);
});

test('C04-02/04/06/07 unknown classifications and reviews block the snapshot while unregistered tax stays zero',t=>{
  const {ledger}=fixture(t);
  ledger.execute('owner','fixture-p',{...profile,data:{...profile.data,registration:'unregistered'}});
  assert.equal(ledger.preview('owner',document.data).taxMinor,0);
  const missing={...document.data,supplyReview:null,lines:[{...document.data.lines[0],classification:'unresolved',evidence:null}]};
  assert.deepEqual(ledger.preview('owner',missing).reasons,['classification_review_required','supply_review_required']);
  assert.throws(()=>ledger.execute('owner','fixture-retry',{kind:'snapshot',data:missing}),/tax review required/);
  assert.equal(ledger.read('owner','snapshot','fixture-invoice'),null);
  assert.equal(ledger.execute('owner','fixture-retry',document).contents.taxMinor,0);
  const composite={...document.data,supply:'composite'};
  assert.deepEqual(ledger.preview('owner',composite).reasons,['composite_classification_conflict']);
  const nonTaxable=['input_taxed','outside_scope'].map((classification,i)=>({...document.data.lines[i],classification}));
  ledger.execute('owner','fixture-p2',{...profile,data:{...profile.data,expectedRevision:1,effectiveOn:'2026-03-01'}});
  assert.equal(ledger.preview('owner',{...document.data,date:'2026-03-01',profileRevision:2,lines:nonTaxable}).taxMinor,0);
});

test('C04-09 preserves AUD, JPY and KWD fixture minor-unit scale and exact rounding',t=>{
  const {ledger}=fixture(t);
  for(const [i,currency,digits] of [[0,'AUD',2],[1,'JPY',0],[2,'KWD',3]]){
    const effectiveOn=`2026-0${i+1}-01`;
    ledger.execute('owner',`fixture-profile-${i}`,{...profile,data:{...profile.data,currency,effectiveOn,expectedRevision:i}});
    const input={...document.data,currency,date:effectiveOn,profileRevision:i+1,lines:[
      {...document.data.lines[0],amountMinor:5,priceBasis:'exclusive'},
    ]};
    const result=ledger.preview('owner',input);
    assert.equal(result.minorDigits,digits);
    assert.equal(result.taxMinor,1);
    assert.equal(result.grossMinor,6);
    assert.throws(()=>ledger.preview('owner',{...input,lines:[{...input.lines[0],amountMinor:0.005}]}));
    assert.throws(()=>ledger.preview('owner',{...input,lines:[{...input.lines[0],amountMinor:Number.MAX_SAFE_INTEGER}]}),/safe minor units/);
  }
});

test('C04-11/17 credit evidence is separately linked and D2 purchase tax and valuation remain unresolved',t=>{
  const {ledger}=fixture(t);
  ledger.execute('owner','fixture-p',profile);
  const original=ledger.execute('owner','fixture-i',document);
  const adjustment={kind:'adjustment',data:{reference:'fixture-credit',originalDocument:'fixture-invoice',
    currency:'AUD',kind:'credit',reviewEvidence:'fixture-credit-review',proposedMinor:200}};
  assert.throws(()=>ledger.execute('other','fixture-c',adjustment),/original/);
  assert.equal(ledger.execute('accountant','fixture-c',adjustment).contents.status,'review_only');
  assert.deepEqual(ledger.read('owner','snapshot','fixture-invoice'),original);
  const purchase={kind:'purchase',data:{movement:'fixture-move',supplier:'fixture-supplier',
    sourceDocument:'fixture-purchase',sourceLine:'fixture-purchase-line',currency:'AUD',date:'2026-02-01',
    recordedCostMinor:90,quantityAtoms:8,quantityScale:1,unit:'fixture-unit',
    amountBasis:'unresolved',taxTreatment:'unresolved',valuation:'unresolved'}};
  assert.throws(()=>ledger.execute('owner','fixture-cost',{...purchase,data:{...purchase.data,valuation:'recognised'}}));
  assert.deepEqual(ledger.execute('owner','fixture-cost',purchase).contents,purchase.data);
  assert.deepEqual(Object.keys(ledger).sort(),['close','execute','preview','read']);
});

test('C04 fixture schema refuses update, deletion and replacement of original records',t=>{
  const db=new Database(':memory:');
  t.after(()=>db.close());
  db.pragma('recursive_triggers=ON');
  db.exec(readFileSync(new URL('../src/finance/c04-foundation.sql',import.meta.url),'utf8'));
  const row=['a','e','k','fp','actor','owner','snapshot','invoice',1,'now','{}'];
  db.prepare('INSERT INTO c04_fixture_records VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(...row);
  assert.throws(()=>db.exec("UPDATE c04_fixture_records SET contents='null'"),/immutable/);
  assert.throws(()=>db.exec('DELETE FROM c04_fixture_records'),/immutable/);
  assert.throws(()=>db.prepare('INSERT OR REPLACE INTO c04_fixture_records VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(...row),/immutable/);
  assert.equal(db.pragma('integrity_check',{simple:true}),'ok');
});
