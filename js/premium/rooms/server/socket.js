import { createRequire } from 'node:module';
import { localOrigin } from '../../billing/auth.js';
import { MAX_FRAME, PATH, PROTOCOL } from '../protocol.js';
import { createRelay } from './relay.js';
import { watchFriends } from './social.js';

export function attachRooms(httpServer, env, root) {
  if (!localOrigin(env?.GAME_ORIGIN) || !localOrigin(env.ACCOUNT_ORIGIN)) return;
  // ws belongs to server-city. Do not bundle the Node adapter in the game.
  const { WebSocket, WebSocketServer } = createRequire(root + '/server-city/package.json')('ws');
  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_FRAME, perMessageDeflate: false });
  const relay = createRelay({ env });
  const waiting = new Set(), active = new Set();
  const sweep = setInterval(() => relay.sweep(), 5000);
  sweep.unref?.();
  let stopped = false;
  function upgrade(req, socket, head) {
    if (req.url?.split('?')[0] !== PATH) return;
    const origin = (req.socket.encrypted ? 'https://' : 'http://') + req.headers.host;
    if (stopped || req.url !== PATH || req.method !== 'GET' || origin !== env.GAME_ORIGIN ||
        req.headers.origin !== origin || req.headers['sec-websocket-protocol'] !== PROTOCOL ||
        waiting.size >= 8 || wss.clients.size >= 128) {
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, ws => {
      const controller = new AbortController();
      const timer = setTimeout(() => ws.terminate(), 8000);
      let session, social;
      waiting.add(ws);
      function close() {
        waiting.delete(ws);
        clearTimeout(timer);
        controller.abort();
        session?.close();
        if (social) active.delete(social.uid);
      }
      ws.on('close', close);
      ws.on('error', () => ws.terminate());
      ws.on('message', (data, binary) => {
        if (binary || !session) return ws.close(4000);
        session.receive(data.toString());
      });
      const request = new Request(origin + PATH, {
        headers: { Origin: origin, Cookie: req.headers.cookie || '' },
      });
      watchFriends(request, env, WebSocket, controller.signal).then(link => {
        waiting.delete(ws);
        clearTimeout(timer);
        if (stopped || ws.readyState !== 1 || !link.checkSession() || active.has(link.uid)) {
          link.close();
          return ws.close(4001);
        }
        social = link;
        active.add(link.uid);
        link.lost = () => { session?.close(); ws.close(4001); };
        session = relay.connect(ws, link);
        link.changed = session?.changed;
      }).catch(() => ws.close(4001));
    });
  }
  function dispose() {
    if (stopped) return;
    stopped = true;
    httpServer.off('upgrade', upgrade);
    httpServer.off('close', dispose);
    clearInterval(sweep);
    relay.close();
    for (const ws of wss.clients) ws.terminate();
    wss.close();
  }
  httpServer.on('upgrade', upgrade);
  httpServer.once('close', dispose);
  return dispose;
}
