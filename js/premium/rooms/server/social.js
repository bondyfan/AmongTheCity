import { accountProxy } from '../../../../server-city/account-proxy.js';
import { localOrigin, verifiedAccountUid } from '../../billing/auth.js';

// Open a read-only subscription to the account Worker's accepted friendships.
// The room client never handles this ticket or supplies the social identity.
export async function watchFriends(request, env, WebSocket, signal) {
  if (!localOrigin(env.ACCOUNT_ORIGIN)) throw Error('local accounts required');
  const uid = await verifiedAccountUid(request, env);
  if (!uid || signal.aborted) throw Error('account required');
  const profile = new Request(env.GAME_ORIGIN + '/account/profile', {
    method: 'POST', body: JSON.stringify({ uid, social: true }), headers: {
      Origin: env.GAME_ORIGIN, Cookie: request.headers.get('cookie') || '', 'Content-Type': 'application/json',
    },
  });
  const result = await accountProxy(profile, 'profile', env.ACCOUNT_ORIGIN, env.GAME_ACCOUNTS);
  const { ticket } = await result.json();
  if (!result.ok || !/^[a-f0-9-]{36}$/.test(ticket) || signal.aborted) throw Error('friends unavailable');

  return new Promise((resolve, reject) => {
    const ws = new WebSocket(env.ACCOUNT_ORIGIN.replace(/^http/, 'ws') + '/social',
      ['atc-social-v2', ticket], { maxPayload: 65536, perMessageDeflate: false });
    let last = Date.now(), contacts = [], ready = false, closed = false, name;
    const link = {
      uid, contacts: () => contacts, checkSession: () => !closed && ws.readyState === 1 && Date.now() - last < 65000,
      close, changed: null, lost: null,
    };
    const timer = setInterval(() => {
      if (!link.checkSession()) return close();
      ws.send(JSON.stringify({ action: 'ping', stamp: Date.now() }));
    }, 25000);
    timer.unref?.();
    function close() {
      if (closed) return;
      closed = true;
      clearInterval(timer);
      signal.removeEventListener('abort', close);
      if (ws.readyState < 2) ws.terminate();
      reject(Error('friends unavailable'));
      link.lost?.();
    }
    signal.addEventListener('abort', close, { once: true });
    ws.on('error', close);
    ws.on('close', close);
    ws.on('message', data => {
      if (closed) return;
      let frame;
      try { frame = JSON.parse(data); } catch { return close(); }
      if (frame.type === 'pong') { last = Date.now(); return; }
      if (frame.type !== 'state') return;
      const s = frame.state;
      if (s?.uid !== uid || !Array.isArray(s.friends) || s.friends.length > 100 ||
          (ready && name !== s.username)) return close();
      name = s.username;
      contacts = s.friends.map(({ uid, username }) => ({ uid, username }));
      if (ready) link.changed?.();
      else {
        ready = true;
        link.name = name;
        resolve(link);
      }
    });
  });
}
