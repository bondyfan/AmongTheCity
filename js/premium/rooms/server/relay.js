import { REGIONS } from '../../../regions.js';
import { isAccountUid, verifiedPremium } from '../../billing/entitlement.js';
import { CAPACITY, MAX_FRAME, bytes, plain, settings, validId, validMessage } from '../protocol.js';
import { motion } from '../motion.js';

const TTL = 5 * 60000;
const id = () => crypto.randomUUID();
const handle = value => typeof value === 'string' && /^[\p{L}\p{N}][\p{L}\p{N}._-]{2,19}$/u.test(value);
const check = (condition, code = 'unavailable') => { if (!condition) throw Error(code); };
const errors = new Set(['premium', 'invalid', 'full', 'limit', 'busy', 'region', 'unavailable']);
const allowed = (p, key, max, now) => {
  const times = p[key] ??= [];
  while (times.length && times[0] <= now - 1000) times.shift();
  if (times.length >= max) return false;
  times.push(now);
  return true;
};

// One local process owns all private sessions. No public Room, Hub, authority
// transfer, profile position write or socket lookup by a client-supplied uid.
export function createRelay({ env, now = Date.now }) {
  const online = new Map(), worlds = new Set(), invites = new Map();
  const live = p => online.get(p.uid) === p;
  const joined = (p, room) => live(p) && !!room && p.room === room && worlds.has(room);
  const member = p => ({ id: p.id, name: p.name });
  const friends = (p, uid) => p.contacts().some(f => f.uid === uid);
  const send = (p, frame) => {
    if (!live(p)) return;
    try {
      if (p.socket.readyState === 1 && !(p.socket.bufferedAmount > 128 * 1024)) {
        p.socket.send(JSON.stringify(frame));
        return;
      }
    } catch {}
    // Drop a stalled reader without recursively broadcasting during a send.
    queueMicrotask(() => drop(p, 4008));
  };

  function view(p, reason) {
    if (!p || !live(p)) return;
    const r = p.room, inbox = [], waiting = [];
    for (const [key, inv] of invites) {
      if (inv.until <= now()) continue;
      if (!r && inv.uid === p.uid) inbox.push({ key, name: inv.room.host.name, region: inv.room.region });
      if (r?.host === p && r === inv.room) waiting.push({ key, uid: inv.uid });
    }
    const room = r ? { id: r.id, region: r.region, hostId: r.host.id, selfId: p.id,
      members: [...r.members.values()].map(member), settings: r.settings,
      isHost: r.host === p && r.enabled } : null;
    const contacts = r?.host === p ? p.contacts().filter(f => isAccountUid(f.uid) && handle(f.username) &&
      online.get(f.uid)?.room !== r).map(f => ({ uid: f.uid, name: f.username })) : [];
    send(p, { type: 'view', uid: p.uid, now: now(), room, inbox, waiting, contacts, reason });
  }
  function refresh(r) { for (const p of r.members.values()) view(p); }

  function cancel(key) {
    const inv = invites.get(key);
    if (!inv) return;
    invites.delete(key);
    view(online.get(inv.uid));
    view(inv.room.host);
  }
  function leave(p, reason) {
    const r = p.room;
    if (!r) return;
    if (r.host === p) {
      worlds.delete(r);
      for (const m of r.members.values()) {
        m.room = null;
        view(m, m === p ? reason : 'ended');
      }
      r.members.clear();
      for (const [key, inv] of invites) if (inv.room === r) cancel(key);
    } else {
      r.members.delete(p.id);
      p.room = null;
      view(p, reason);
      refresh(r);
    }
  }
  function drop(p, code) {
    if (!live(p)) return;
    online.delete(p.uid);
    leave(p);
    try { p.socket.close(code); } catch {}
  }
  async function session(p) {
    let ok = false;
    try { ok = await p.checkSession() === true; } catch {}
    if (!ok) drop(p, 4001);
    check(ok && live(p));
  }
  // Capture the expiry of the exact status checked by billing. Message
  // bursts reuse that short authorization, never for a management action.
  async function verify(p) {
    let expiresAt = 0;
    const binding = { getByName: uid => ({
      async status(account) {
        const status = await env.PREMIUM_ACCOUNTS.getByName(uid).status(account);
        expiresAt = status?.expiresAt;
        return status;
      },
    }) };
    const valid = await verifiedPremium({ PREMIUM_ACCOUNTS: binding }, p.uid);
    return valid ? Math.min(Date.now() + 30000, expiresAt) : 0;
  }
  async function host(p, r) {
    check(joined(p, r) && r.host === p);
    const until = await verify(p);
    const valid = until > Date.now();
    check(joined(p, r) && r.host === p);
    r.until = until;
    if (valid !== r.enabled) {
      r.enabled = valid;
      view(p);
    }
    check(valid, 'premium');
  }

  function enter(p, r) {
    check(live(p) && !p.room && worlds.has(r));
    check(r.members.size < CAPACITY, 'full');
    p.id = id();
    p.job = null;
    p.room = r;
    r.members.set(p.id, p);
    refresh(r);
  }

  async function control(p, m) {
    const r = p.room;
    if (m.type === 'leave') {
      check(r && m.roomId === r.id);
      return leave(p);
    }
    await session(p);
    if (m.type === 'decline' || m.type === 'join') {
      const inv = invites.get(m.key);
      check(!p.room && inv && inv.uid === p.uid && inv.until > now());
      if (m.type === 'decline') return cancel(m.key);
      const target = inv.room;
      check(m.region === target.region, 'region');
      await session(target.host);
      await host(target.host, target);
      check(friends(target.host, p.uid) && friends(p, target.host.uid));
      // A host can revoke or leave during either asynchronous check.
      check(invites.get(m.key) === inv && inv.until > now() && live(p) && !p.room);
      enter(p, target);
      cancel(m.key);
      return;
    }
    if (m.type === 'create') {
      const rules = settings(m.settings);
      check(!r && rules && validId(m.region) && Object.hasOwn(REGIONS, m.region), 'invalid');
      const until = await verify(p);
      check(until > Date.now(), 'premium');
      check(live(p) && !p.room);
      check(worlds.size < 32, 'full');
      const room = { id: id(), host: p, enabled: true, until, settings: rules, region: m.region, members: new Map() };
      worlds.add(room);
      enter(p, room);
      return;
    }
    check(r && r.host === p && m.roomId === r.id);
    // Removing access stays possible even if billing is temporarily down.
    if (m.type === 'revoke') {
      check(invites.get(m.key)?.room === r);
      return cancel(m.key);
    }
    if (m.type === 'kick') {
      const guest = r.members.get(m.toId);
      check(guest && guest !== p);
      return leave(guest, 'removed');
    }
    if (m.type === 'invite') {
      check(isAccountUid(m.uid) && m.uid !== p.uid);
      await host(p, r);
      check(friends(p, m.uid));
      check(online.get(m.uid)?.room !== r);
      const pending = [...invites.values()].filter(i => i.room === r);
      check(!pending.some(i => i.uid === m.uid));
      check(r.members.size + pending.length < CAPACITY, 'full');
      check([...invites.values()].filter(i => i.uid === m.uid).length < 16, 'limit');
      invites.set(id(), { room: r, uid: m.uid, until: now() + TTL });
      view(online.get(m.uid));
      view(p);
      return;
    }
    check(m.type === 'settings' && settings(m.settings), 'invalid');
    await host(p, r);
    r.settings = settings(m.settings);
    refresh(r);
  }

  async function message(p, m, r) {
    check(joined(p, r) && r.id === m.roomId && validMessage(m.channel, m.payload), 'invalid');
    const target = m.toId === null ? null : r.members.get(m.toId);
    check(m.toId === null || (target && target !== p));
    const { type, id, pass, leg } = m.payload;
    if (r.host === p) {
      // Only a previously started job, an existing visit heartbeat or a
      // teardown can outlive billing. No fresh invitation or rule change.
      const progress = m.channel === 'jobs' && type === 'state' && target &&
        Number.isInteger(leg) && leg >= 0 && leg <= 2 && validId(id) && validId(pass);
      const continuing = progress && target.job?.id === id && target.job.pass === pass && leg >= target.job.leg;
      const cleanup = (m.channel === 'visits' && ['pulse', 'end'].includes(type)) ||
        (m.channel === 'clubs' && ['stop', 'end'].includes(type)) || (m.channel === 'jobs' && type === 'leave');
      if (!continuing && !cleanup) {
        check(r.enabled, 'premium');
        if (r.until <= Date.now()) await host(p, r);
      }
      if (target) check(r.members.get(m.toId) === target);
      if (continuing || (progress && leg === 0)) target.job = { id, pass, leg };
      if (m.channel === 'jobs' && type === 'leave' && target) target.job = null;
    } else check(m.channel !== 'challenges');
    const frame = { type: 'message', roomId: r.id, fromId: p.id, isHost: r.host === p,
      channel: m.channel, payload: m.payload };
    if (target) send(target, frame);
    else for (const peer of r.members.values()) if (peer !== p) send(peer, frame);
  }

  function receive(p, data) {
    if (!live(p)) return;
    const time = now();
    if (typeof data !== 'string' || bytes(data) > MAX_FRAME || !allowed(p, 'frames', 40, time))
      return drop(p, 4008);
    let m;
    try { m = JSON.parse(data); } catch { return drop(p, 4000); }
    if (!plain(m)) return drop(p, 4000);
    p.seen = time;
    const r = p.room;
    if (m.type === 'ping') return send(p, { type: 'pong' });
    if (m.type === 'motion') {
      if (!r || r.id !== m.roomId || data.length > 2048 || !allowed(p, 'motion', 14, time)) return;
      const state = motion(m.state, r.region, p.name);
      if (state) for (const peer of r.members.values()) {
        if (peer !== p) send(peer, { type: 'motion', roomId: r.id, fromId: p.id, state });
      }
      return;
    }
    const chat = m.type === 'message';
    const reply = error => send(p, { type: 'reply', seq: m.seq, error });
    if (!chat && !Number.isSafeInteger(m.seq)) return;
    if (p.pending >= 10 || !allowed(p, chat ? 'chat' : 'actions', chat ? 8 : 5, time))
      return chat ? undefined : reply('limit');
    p.pending++;
    // Serialize writes per sender. Pending jobs from an earlier room cannot
    // mutate a later stay, even if a friend accepts while a lookup is running.
    p.chain = p.chain.then(async () => {
      if (!live(p)) return;
      try {
        if (chat) await message(p, m, r);
        else { await control(p, m); reply(); }
      } catch (e) {
        if (!chat) reply(errors.has(e.message) ? e.message : 'unavailable');
      } finally { p.pending--; }
    });
    return p.chain;
  }

  function reconcile(p) {
    if (!live(p)) return;
    const r = p.room;
    if (r?.host === p) {
      for (const [key, inv] of invites) if (inv.room === r && !friends(p, inv.uid)) cancel(key);
      for (const guest of r.members.values())
        if (guest !== p && !friends(p, guest.uid)) leave(guest, 'removed');
      view(p);
    } else if (r && !friends(p, r.host.uid)) leave(p, 'removed');
  }

  async function audit(p) {
    try {
      await session(p);
      const r = p.room;
      if (r?.host === p) await host(p, r);
      reconcile(p);
    } catch { /* Stale sessions are dropped. Expired hosts retain their current game. */ }
  }

  return {
    connect(socket, { uid, name, checkSession, contacts }) {
      if (!isAccountUid(uid) || !handle(name) || typeof checkSession !== 'function' || typeof contacts !== 'function' ||
          online.has(uid) || online.size >= 128) {
        socket.close(4001);
        return null;
      }
      const p = { uid, socket, name, contacts, checkSession, seen: now(), audited: now(),
        chain: Promise.resolve(), pending: 0, room: null };
      online.set(uid, p);
      view(p);
      return { receive: data => receive(p, data), changed: () => reconcile(p), close: () => drop(p, 1000) };
    },
    async sweep() {
      const time = now(), work = [];
      for (const [key, inv] of invites) if (time >= inv.until) cancel(key);
      for (const p of online.values()) {
        if (time - p.seen > 75000) drop(p, 4008);
        else if (time - p.audited >= 30000 && !p.auditing) {
          p.audited = time;
          p.auditing = audit(p).finally(() => { p.auditing = null; });
          work.push(p.auditing);
        }
      }
      await Promise.all(work);
    },
    close() { for (const p of online.values()) drop(p, 1001); },
  };
}
