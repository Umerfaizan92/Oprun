// CP096A supplement: raw link_event insertion with a valid actor (adversarial LC probe used an invalid actor and hit the FK).
import { open } from '../c95a/publication.mjs';
import { schema } from '../c95a/lifecycle.mjs';
const db = open(':memory:'); schema(db);
db.exec("INSERT INTO identity VALUES('forged')");
let r; try { db.exec("INSERT INTO link_event VALUES('raw','x',1,'C','forged','a')"); r = 'accepted'; } catch (e) { r = 'refused: ' + e.message; }
console.log(JSON.stringify({ node: process.version, rawConfirmedLinkWithoutCaseOrTransition: r, relianceForX: db.prepare("SELECT i FROM reliance WHERE worker='x'").get()?.i ?? null }));
