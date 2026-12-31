import test from 'node:test';
import assert from 'node:assert/strict';
import { zonedToUtc } from '../src/appointments.js';

test('Perth business time',()=>{
  assert.equal(
    zonedToUtc('2026-12-24',9,0,'Australia/Perth').toISOString(),
    '2026-12-24T01:00:00.000Z'
  );
});

test('Sydney summer time',()=>{
  assert.equal(
    zonedToUtc('2026-12-24',9,0,'Australia/Sydney').toISOString(),
    '2026-12-23T22:00:00.000Z'
  );
});

test('Sydney winter time',()=>{
  assert.equal(
    zonedToUtc('2026-07-01',9,0,'Australia/Sydney').toISOString(),
    '2026-06-30T23:00:00.000Z'
  );
});

test('Sydney nonexistent DST time refused',()=>{
  assert.throws(
    ()=>zonedToUtc('2026-10-04',2,30,'Australia/Sydney'),
    /does not exist/
  );
});

test('Sydney ambiguous DST time refused',()=>{
  assert.throws(
    ()=>zonedToUtc('2026-04-05',2,30,'Australia/Sydney'),
    /Ambiguous/
  );
});

test('DST business days have correct duration',()=>{
  const tz='Australia/Sydney';

  assert.equal(
    (zonedToUtc('2026-10-05',0,0,tz)-
     zonedToUtc('2026-10-04',0,0,tz))/3600000,
    23
  );

  assert.equal(
    (zonedToUtc('2026-04-06',0,0,tz)-
     zonedToUtc('2026-04-05',0,0,tz))/3600000,
    25
  );
});

test('Fractional timezone offset',()=>{
  assert.equal(
    zonedToUtc('2026-12-24',9,0,'Asia/Kathmandu').toISOString(),
    '2026-12-24T03:15:00.000Z'
  );
});

test('Invalid dates and times refused',()=>{
  for(const [date,h,m] of [
    ['2026-02-30',9,0],
    ['2026-13-01',9,0],
    ['2026-12-24',24,0],
    ['2026-12-24',9,60],
    ['2026-12-24',9.5,0]
  ]){
    assert.throws(()=>zonedToUtc(date,h,m,'Australia/Perth'));
  }
});

test('Leap day remains valid',()=>{
  assert.equal(
    zonedToUtc('2028-02-29',12,0,'Australia/Perth').toISOString(),
    '2028-02-29T04:00:00.000Z'
  );
});

test('Conversion independent of device timezone',()=>{
  const previous=process.env.TZ;
  try{
    for(const zone of [
      'UTC',
      'America/New_York',
      'Europe/London',
      'Australia/Perth'
    ]){
      process.env.TZ=zone;
      assert.equal(
        zonedToUtc('2026-12-24',9,0,'Australia/Sydney').toISOString(),
        '2026-12-23T22:00:00.000Z'
      );
    }
  }finally{
    if(previous===undefined)delete process.env.TZ;
    else process.env.TZ=previous;
  }
});
