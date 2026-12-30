import { once } from 'node:events';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { randomBytes, randomUUID } from 'node:crypto';
import { attachRooms } from '../js/premium/rooms/server/socket.js';
import { PATH, PROTOCOL } from '../js/premium/rooms/protocol.js';

const { WebSocket, WebSocketServer } = createRequire(new URL('../server-city/package.json', import.meta.url))('ws');
const dummy = name => ({ name, uid: 'p' + randomBytes(16).toString('hex'),
  secret: randomBytes(32).toString('hex') + '.' + randomBytes(16).toString('hex') });
const listen = async server => {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return 'http://127.0.0.1:' + server.address().port;
};

// Only the account responses and friendship stream are fixtures. The socket,
// cookie proxy, entitlement verifier and all room decisions are real modules.
export async function localRooms(t, vite) {
  const account = createServer(), host = dummy('Karel'), guest = dummy('Janek');
  const passes = new Map(), sockets = new Map();
  const social = new WebSocketServer({ server: account, path: '/social' });
  social.on('connection', (ws, req) => {
    const [protocol, ticket] = req.headers['sec-websocket-protocol'].split(/, */);
    const user = passes.get(ticket);
    passes.delete(ticket);
    if (!user || protocol !== 'atc-social-v2') return ws.close(4001);
    sockets.set(user.uid, ws);
    const other = user === host ? guest : host;
    ws.send(JSON.stringify({ type: 'state', state: { uid: user.uid, username: user.name,
      friends: [{ uid: other.uid, username: other.name }] } }));
    ws.on('message', () => ws.send(JSON.stringify({ type: 'pong' })));
  });
  const accountURL = await listen(account);
  const server = vite?.httpServer ?? createServer();
  const origin = vite ? 'http://127.0.0.1:' + server.address().port : await listen(server);
  const env = {
    GAME_ORIGIN: origin, ACCOUNT_ORIGIN: accountURL,
    GAME_ACCOUNTS: { async fetch(req) {
      const me = [host, guest].find(row => 'Bearer ' + row.secret === req.headers.get('authorization'));
      if (!me || req.url !== accountURL + '/account/profile') return Response.json({}, { status: 401 });
      const data = await req.json();
      if (!data.social) return Response.json({ uid: me.uid });
      if (data.uid !== me.uid) return Response.json({}, { status: 409 });
      const ticket = randomUUID();
      passes.set(ticket, me);
      return Response.json({ ticket });
    } },
    PREMIUM_ACCOUNTS: { getByName: uid => ({ status: () => ({ uid, mode: 'test',
      active: uid === host.uid, plan: 'monthly', expiresAt: Date.now() + 600000 }) }) },
  };
  let dispose;
  const clients = new Set();
  t.after(async () => {
    dispose?.();
    for (const ws of clients) ws.terminate();
    for (const ws of social.clients) ws.terminate();
    social.close();
    if (!vite) await new Promise(resolve => server.close(resolve));
    await new Promise(resolve => account.close(resolve));
  });
  const attach = vite ? (await vite.ssrLoadModule('/js/premium/rooms/server/socket.js')).attachRooms : attachRooms;
  dispose = attach(server, env, process.cwd());
  function client(user, options = {}) {
    const headers = user ? { Cookie: '__Secure-atc=' + user.secret } : {};
    const ws = new WebSocket(origin.replace('http:', 'ws:') + PATH, PROTOCOL, { origin, headers, ...options });
    clients.add(ws);
    const frames = [];
    let seq = 0;
    ws.on('message', data => frames.push(JSON.parse(data)));
    ws.on('error', () => {});
    return {
      ws,
      send(packet) { ws.send(JSON.stringify({ seq: ++seq, ...packet })); },
      async take(fn) {
        const signal = AbortSignal.timeout(6000);
        while (!frames.some(fn)) await once(ws, 'message', { signal });
        return frames.splice(frames.findIndex(fn), 1)[0];
      },
    };
  }
  return { host, guest, sockets, client, origin, env };
}
