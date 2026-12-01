// Development fixture only: loopback, native browser sockets, token-protected controls.
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {join, basename} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash, randomBytes} from 'node:crypto';

const [root, modules] = process.argv.slice(2);
if (!root || !modules) throw new Error('Pass exported Rust fixture directory and scoped node_modules');
const {WebSocketServer} = await import(pathToFileURL(join(modules, 'ws/wrapper.mjs')));
const token = randomBytes(24).toString('hex');
const manifest = JSON.parse(await readFile(join(root, 'assets/frontend.provenance.json'), 'utf8'));
for (const [name, expected] of Object.entries(manifest.assets)) {
  const bytes = await readFile(join(root, 'assets', name));
  if (createHash('sha256').update(bytes).digest('hex') !== expected) throw new Error('Rust asset API bytes differ from build inventory: ' + name);
}
let state;
const clients = new Set();
const reset = () => { state = {online: false, attempts: 0, opens: 0, closes: 0, received: 0, sent: 0, sequence: 0}; };
reset();
const sockets = new WebSocketServer({noServer: true, maxPayload: 4096});
let origin;
const server = createServer(async (request, response) => {
  try {
    const url = new URL(request.url, origin);
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:");
    if (url.pathname === '/favicon.ico') { response.writeHead(204); response.end(); }
    else if (url.pathname === '/state') {
      response.setHeader('Content-Type', 'application/json');
      response.end(JSON.stringify({...state, active: clients.size}));
    } else if (url.pathname === '/control' && request.method === 'POST') {
      if (request.headers['x-ui-fixture'] !== token) { response.writeHead(403); response.end(); return; }
      const mode = url.searchParams.get('mode');
      if (mode === 'reset') {
        if (clients.size) { response.writeHead(409); response.end(); return; }
        reset();
      } else if (mode === 'online') state.online = true;
      else if (mode === 'offline') {
        state.online = false;
        for (const socket of clients) socket.close(1012, 'fixture offline');
      } else { response.writeHead(400); response.end(); return; }
      response.end('ok');
    } else if (url.pathname === '/' || url.pathname === '/default') {
      const name = url.pathname === '/default' ? 'default' : url.searchParams.get('charts') === '1' ? 'charts' : 'minimal';
      response.setHeader('Content-Type', 'text/html; charset=utf-8');
      response.end((await readFile(join(root, name + '.html'), 'utf8')).replace('FIXTURE_CONTROL', token));
    } else if (url.pathname === '/lexical.js') {
      response.setHeader('Content-Type', 'text/javascript');
      const bindings = [...'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ', '__defProp', '__name', '__getOwnPropNames', '__commonJS', '__toESM', '__copyProps'];
      response.end('const ' + bindings.map(name => name + ' = "domain"').join(',') + '; window.__lexicalProof = [' + bindings.join(',') + '].every(value => value === "domain"); window.__lexicalBindingCount = ' + bindings.length + ';');
    } else if (url.pathname === '/empty') {
      response.setHeader('Content-Type', 'text/html; charset=utf-8');
      response.end('<p>Socket subtree removed</p>');
    } else if (url.pathname.startsWith('/assets/ui/')) {
      const name = url.pathname.slice('/assets/ui/'.length);
      if (basename(name) !== name || (!Object.hasOwn(manifest.assets, name) && name !== 'frontend.provenance.json')) {
        response.writeHead(404); response.end(); return;
      }
      response.setHeader('Content-Type', name.endsWith('.js') ? 'text/javascript' : name.endsWith('.css') ? 'text/css' : name.endsWith('.json') ? 'application/json' : 'text/plain');
      response.end(await readFile(join(root, 'assets', name)));
    } else { response.writeHead(404); response.end(); }
  } catch (error) { console.error(error); response.writeHead(500); response.end(); }
});
server.on('upgrade', (request, socket, head) => {
  const url = new URL(request.url, origin);
  if (url.pathname !== '/ws' || request.headers.origin !== origin) { socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n'); return; }
  state.attempts++;
  if (!state.online) { socket.end('HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\n\r\n'); return; }
  sockets.handleUpgrade(request, socket, head, connection => sockets.emit('connection', connection, request));
});
sockets.on('connection', (socket, request) => {
  clients.add(socket);
  state.opens++;
  const charts = new URL(request.url, origin).searchParams.get('charts') === '1';
  const send = async () => {
    const sequence = ++state.sequence;
    if (sequence > 3) throw new Error('Fixture sent more than the three qualified batches');
    const body = await readFile(join(root, 'batch-' + sequence + '-' + (charts ? 'charts' : 'minimal') + '.html'), 'utf8');
    if (socket.readyState === 1) { socket.send(body); state.sent++; }
  };
  socket.on('close', () => { clients.delete(socket); state.closes++; });
  socket.on('error', error => console.error(error));
  socket.on('message', bytes => {
    const message = JSON.parse(bytes.toString());
    if (message.message !== 'client') throw new Error('Unexpected native form message');
    state.received++;
    void send();
  });
  void send();
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
origin = 'http://127.0.0.1:' + server.address().port;
console.log(JSON.stringify({origin, control: token, fixture: root}));
const close = () => {
  for (const client of clients) client.terminate();
  sockets.close();
  server.close();
};
process.on('SIGINT', close);
process.on('SIGTERM', close);