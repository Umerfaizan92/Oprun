import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import express from 'express';
import { installGrowth } from '../src/growth.js';

function fixture(t, scenario) {
  const dir = fs.mkdtempSync(
    path.join(os.tmpdir(), 'growth-security-')
  );

  const db = new Database(':memory:');

  t.after(() => {
    db.close();
    fs.rmSync(dir, {recursive:true,force:true});
  });

  db.exec(`
    CREATE TABLE audit_logs(
      id TEXT,organisation_id TEXT,user_id TEXT,
      user_name TEXT,user_role TEXT,action TEXT,
      module TEXT,entity_type TEXT,entity_id TEXT,
      ip_address TEXT,user_agent TEXT,
      metadata_json TEXT,created_at TEXT,
      retention_until TEXT,prev_hash TEXT,event_hash TEXT
    );
    CREATE TABLE tenant_media(
      id TEXT PRIMARY KEY,organisation_id TEXT,
      original_name TEXT,stored_name TEXT,mime_type TEXT,
      kind TEXT,size_bytes INTEGER,source TEXT,tags TEXT,
      created_by_user_id TEXT,created_at TEXT
    );
  `);

  const files = {
    p1:['photo','image/jpeg'],
    p2:['photo','image/png'],
    v1:['video','video/mp4']
  };

  for (const id of Object.keys(files)) {
    fs.writeFileSync(path.join(dir,id),'synthetic-'+id);
  }

  let active = true;
  let selected = true;
  const calls = [];

  const noop = (req,res,next) => next();

  const api = installGrowth(express(), {
    db,
    requireSaasUser:noop,
    requireSaasRole:()=>noop,
    saasAudit:()=>{},
    entitlements:{
      rules:()=>({growth_auto_publish:true})
    },
    channelAuthority:()=>active,
    connections:{
      load:()=>({
        row:{status:'connected'},
        settings:{
          account_confirmed:true,
          selected_resources:selected
            ? [{id:'page',type:'facebook_page'}]
            : []
        }
      }),
      fresh:async()=>({
        access_token:'synthetic-only'
      })
    },
    mediaFile:(org,id)=>{
      if(org!=='A'||!files[id]) return null;

      if(scenario==='missing-media'&&id==='p2')
        return null;

      return {
        path:path.join(dir,id),
        kind:files[id][0],
        mime:files[id][1],
        name:id
      };
    },
    fetchImpl:async(url,opt)=>{
      if(opt?.method!=='POST') {
        return {
          ok:true,
          json:async()=>({
            access_token:'synthetic-page-only'
          })
        };
      }

      const edge=url.split('/').pop();
      calls.push(edge);

      if(scenario==='revoke-after-upload'&&calls.length===1)
        active=false;

      if(scenario==='selection-after-upload'&&calls.length===1)
        selected=false;

      if(scenario==='revoke-after-feed'&&edge==='feed')
        active=false;

      if(scenario==='video-timeout'&&edge==='videos')
        throw new Error('Synthetic delivery timeout');

      if(scenario==='video-rejected'&&edge==='videos') {
        return {
          ok:false,
          status:400,
          json:async()=>({
            error:{message:'Synthetic rejection'}
          })
        };
      }

      return {
        ok:true,
        json:async()=>({id:`${edge}-${calls.length}`})
      };
    }
  });

  db.prepare(`
    INSERT INTO growth_calendar(
      id,organisation_id,plan_day,scheduled_at,
      platform,pillar,post_type,hook,body,status,
      approved_by,created_at,updated_at,media_json
    ) VALUES(
      'post','A',1,'2026-11-01T00:00:00Z',
      'facebook','Story','reel','Synthetic hook',
      'Synthetic content','approved','approver',
      '2026-11-01','2026-11-01',?
    )
  `).run(JSON.stringify(['p1','p2','v1']));

  return {
    api,db,calls,
    row:()=>db.prepare(
      "SELECT * FROM growth_calendar WHERE id='post'"
    ).get()
  };
}

test('Missing approved media refuses all provider POSTs',async t=>{
  const f=fixture(t,'missing-media');

  const result=await f.api.publishItem(
    'post',{actor:'approver'}
  );

  assert.equal(result.ok,false);
  assert.equal(f.calls.length,0);
  assert.notEqual(f.row().status,'published');
});

for(const scenario of [
  'revoke-after-upload',
  'selection-after-upload',
  'revoke-after-feed',
  'video-timeout',
  'video-rejected'
]){
  test(scenario+' preserves receipts and blocks retry',async t=>{
    const f=fixture(t,scenario);

    const result=await f.api.publishItem(
      'post',{actor:'approver'}
    );

    assert.equal(result.ok,false);
    assert.equal(result.status,'uncertain');
    assert.equal(f.row().status,'uncertain');

    const expected={
      'revoke-after-upload':['photos'],
      'selection-after-upload':['photos'],
      'revoke-after-feed':['photos','photos','feed'],
      'video-timeout':['photos','photos','feed','videos'],
      'video-rejected':['photos','photos','feed','videos']
    }[scenario];

    assert.deepEqual(f.calls,expected);
    assert.match(f.row().external_id,/photos-1/);

    if(expected.includes('feed')){
      assert.match(f.row().external_id,/feed-3/);
    }

    const audit=f.db.prepare(`
      SELECT * FROM audit_logs
      WHERE action='growth.post_delivery_uncertain'
    `).get();

    assert.ok(audit);
    assert.equal(audit.organisation_id,'A');

    const count=f.calls.length;

    assert.equal(
      (await f.api.publishItem(
        'post',{actor:'approver'}
      )).ok,false
    );

    await f.api.runDue();

    assert.equal(f.calls.length,count);
  });
}
