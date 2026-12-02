// SEC-01 F07 probe: the same stub (no deferred-notification parameter) against a given source tree.
// The applied-marker write fails once; on baseline the effect commits without the marker and is re-applied on retry.
import Database from 'better-sqlite3';
const { installTenantIntegrationWebhooks } = await import(process.argv[2] + '/src/integration-webhooks.js');
const db = new Database(':memory:');
db.exec("CREATE TABLE communication_deliveries(organisation_id,provider,provider_id); INSERT INTO communication_deliveries VALUES ('a','telnyx','m'); CREATE TABLE effect(v)");
const posts = new Map(); const app = { post: (p, ...h) => posts.set(p, h.at(-1)), get() {} };
installTenantIntegrationWebhooks(app, { db, credentials: () => ({ sms: { public_key: 'k' } }), verifyTelnyx: () => true, receipt: () => db.prepare("INSERT INTO effect VALUES ('x')").run() });
db.exec("CREATE TABLE fault(on_ INTEGER); INSERT INTO fault VALUES (1); CREATE TRIGGER t BEFORE UPDATE OF applied ON integration_tenant_receipt_events WHEN (SELECT on_ FROM fault)=1 BEGIN SELECT RAISE(ABORT,'synthetic marker failure'); END");
const hook = async () => { const res = { code: 200, status(c) { this.code = c; return this; }, json(v) { this.body = v; return this; } }; try { await posts.get('/api/webhooks/communications/telnyx/:organisationId')({ params: { organisationId: 'a' }, get: () => undefined, body: { data: { id: 'ev', event_type: 'message.finalized', payload: { id: 'm', to: [{ status: 'delivered' }] } } } }, res); } catch (e) { res.code = 'threw:' + e.message; } return res.code; };
const first = await hook(); const afterFailure = db.prepare('SELECT count(*) FROM effect').pluck().get();
db.exec('UPDATE fault SET on_=0'); const retry = await hook();
console.log(JSON.stringify({ tree: process.argv[2], first, effectsAfterFailedMarker: afterFailure, retry, effectsAfterRetry: db.prepare('SELECT count(*) FROM effect').pluck().get(), applied: db.prepare('SELECT applied FROM integration_tenant_receipt_events').pluck().get() }));
