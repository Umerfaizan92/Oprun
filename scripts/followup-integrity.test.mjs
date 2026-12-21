import test from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { installFollowups } from '../src/followups.js';

test('Follow-up edits preserve database integrity', () => {
  const db = new Database(':memory:');
  try {
    db.exec("CREATE TABLE organisations (id TEXT PRIMARY KEY)");
    db.exec("INSERT INTO organisations VALUES ('org-test')");

    const routes = new Map();
    const app = {};
    for (const method of ['get', 'post', 'patch']) {
      app[method] = (path, ...handlers) => {
        routes.set(method + ' ' + path, handlers);
      };
    }

    installFollowups(app, {
      db,
      env: {},
      requireAdmin: () => {},
      generateAiText: () => { throw new Error('Unexpected AI call'); },
      profile: () => null
    });

    const insert = db.prepare(`
      INSERT INTO operator_followups
      (id,organisation_id,subject,body,source,status,created_at)
      VALUES (?,'org-test','Original subject','Original message body',
      'template',?,?)
    `);

    for (const status of ['draft','sent','discarded']) {
      insert.run(status,status,new Date().toISOString());
    }

    const handler = routes.get('patch /api/admin/followups/:id').at(-1);
    const read = id => db.prepare(
      'SELECT * FROM operator_followups WHERE id=?'
    ).get(id);

    function edit(id, body) {
      const res = {
        code: 200,
        status(code) { this.code = code; return this; },
        json(data) { this.data = data; return this; }
      };
      handler({params:{id},body},res);
      return res;
    }

    const invalid = [
      {},
      {subject:'x',body:'Valid message body'},
      {subject:'Valid subject',body:'short'},
      {subject:'   ',body:'Valid message body'},
      {subject:'\u0001\u0002\u0003',body:'Valid message body'},
      {subject:'Valid subject',body:'\u0001'.repeat(15)},
      {subject:'x'.repeat(151),body:'Valid message body'},
      {subject:'Valid subject',body:'x'.repeat(3001)}
    ];

    for (const body of invalid) {
      const before = read('draft');
      assert.equal(edit('draft',body).code,400);
      assert.deepEqual(read('draft'),before);
      console.log('PASS invalid input preserves draft');
    }

    const valid = {
      subject:'Updated subject',
      body:'Updated message body'
    };

    for (const id of ['sent','discarded','missing']) {
      const before = read(id);
      assert.equal(edit(id,valid).code,400);
      assert.deepEqual(read(id),before);
      console.log('PASS protected record',id);
    }

    assert.equal(edit('draft',valid).code,200);
    assert.equal(read('draft').subject,valid.subject);
    assert.equal(read('draft').body,valid.body);
    assert.equal(read('draft').status,'draft');
    console.log('PASS valid draft update');
  } finally {
    db.close();
  }
});

test('Founder compatibility drafts never invoke external AI', async () => {
  const db = new Database(':memory:');
  try {
    db.exec("CREATE TABLE organisations (id TEXT PRIMARY KEY)");
    db.exec("INSERT INTO organisations VALUES ('org-test')");
    const routes = new Map();
    const app = {};
    let aiCalls = 0;

    for (const method of ['get','post','patch']) {
      app[method] = (path,...handlers) => {
        routes.set(method + ' ' + path,handlers);
      };
    }

    installFollowups(app,{
      db,
      env:{},
      requireAdmin:()=>{},
      generateAiText:async()=>{
        aiCalls++;
        return {text:JSON.stringify({
          subject:'Synthetic AI subject',
          body:'This is a simulated AI response for local qualification only.'
        })};
      },
      profile:()=>({
        business:{
          business:'Test Business',
          plan_name:'Operations',
          status:'active'
        },
        owner:{name:'Test Owner',email:'owner@example.test'},
        usage:[],
        channels:[]
      })
    });

    const handler = routes.get(
      'post /api/admin/subscribers/:id/followups'
    ).at(-1);

    async function create(path) {
      const res = {
        code:200,
        status(code){this.code=code;return this;},
        json(data){this.data=data;return this;}
      };
      await handler({
        path,
        params:{id:'org-test'},
        body:{topic:'Friendly check-in'}
      },res);
      return res;
    }

    const local = await create(
      '/api/operator/legacy/subscribers/org-test/followups'
    );
    assert.equal(local.code,201);
    assert.equal(local.data.followup.source,'template');
    assert.equal(aiCalls,0);
    console.log('PASS Founder draft uses local template with zero AI calls');

    const historical = await create(
      '/api/admin/subscribers/org-test/followups'
    );
    assert.equal(historical.code,201);
    assert.equal(historical.data.followup.source,'ai');
    assert.equal(aiCalls,1);
    console.log('PASS historical AI generation preserved');

    const rows = db.prepare(
      'SELECT source,status FROM operator_followups ORDER BY rowid'
    ).all();

    assert.deepEqual(rows,[
      {source:'template',status:'draft'},
      {source:'ai',status:'draft'}
    ]);
    console.log('PASS both drafts retain database integrity');
  } finally {
    db.close();
  }
});
