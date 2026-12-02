import Database from 'better-sqlite3';
const { startServer } = await import(process.argv[2] + '/scripts/test-server.mjs');
const { seedOwner } = await import(process.argv[2] + '/scripts/visual/session.mjs');
const s = await startServer(process.argv[3] ? { NODE_ENV: process.argv[3] } : {});
try {
  const o = await seedOwner(s, { email: 'leak@sec04.example.test' });
  const call = (m, p, body) => s.call(m, p, { body, cookie: o.cookie });
  const c = (await call('POST', '/api/saas/customers', { name: 'Synthetic' })).json.id;
  const e = (await call('POST', '/api/saas/pipeline/enquiries', { title: 'Synthetic', customer_id: c })).json.id;
  const db = new Database(s.dbPath);
  db.exec("CREATE TRIGGER sec04_abort BEFORE UPDATE OF status ON tenant_documents WHEN OLD.kind='enquiry' BEGIN SELECT RAISE(ABORT,'synthetic enquiry transition failure'); END");
  const r = await call('POST', `/api/saas/pipeline/enquiries/${e}/quote`, { amount: 20, gst_applies: true });
  console.log(JSON.stringify({ tree: process.argv[2], node_env: process.argv[3] || 'test', status: r.status, body: r.text.slice(0, 300) }));
  db.close();
} finally { await s.stop(); }
