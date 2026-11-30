// Diagnostic (not counted): what a test sees when the chosen port is occupied before the server child binds it.
import net from 'node:net';
import { startServer } from '/home/claude/cand526/scripts/test-server.mjs';
const hold = net.createServer(); await new Promise((r) => hold.listen(0, '127.0.0.1', r));
try { await startServer({ PORT: String(hold.address().port) }); console.log('unexpected: server started'); }
catch (e) { console.log(JSON.stringify({ eaddrinuse: /EADDRINUSE/.test(e.message), first_line: e.message.split('\n')[0], excerpt: (e.message.match(/.*EADDRINUSE.*/) || [''])[0].slice(0, 160) })); }
hold.close();
