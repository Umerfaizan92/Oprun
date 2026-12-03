import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
const root = resolve(process.argv[2]);
const { startServer } = await import(root + '/scripts/test-server.mjs');
const { seedOwner } = await import(root + '/scripts/visual/session.mjs');
const s = await startServer();
try {
  const owner = await seedOwner(s);
  const post = (path, body, key = randomUUID()) => s.call('POST', path, {cookie: owner.cookie, headers: {'Idempotency-Key': key}, body});
  const enquiry = await post('/api/saas/pipeline/enquiries', {title: 'Fixture enquiry', customer: {name: 'Fixture customer'}});
  const stock = await post('/api/saas/stock/items', {name: 'Fixture stock', unit: 'each'});
  for (const [url, body] of [
    [`/api/saas/pipeline/enquiries/${enquiry.json.id}/quote`, {amount: 10}],
    [`/api/saas/stock/items/${stock.json.id}/move`, {kind: 'in', qty: 3}]
  ]) {
    const key = randomUUID();
    const a = await post(url, body, key);
    const b = await post(url, body, key);
    console.log(JSON.stringify({statuses: [a.status,b.status], sameQuote: a.json.id ? a.json.id === b.json.id : undefined, onHand: a.json.on_hand === undefined ? undefined : [a.json.on_hand,b.json.on_hand]}));
  }
} finally { await s.stop(); }
