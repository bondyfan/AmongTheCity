import { bytes, plain } from '../rooms/protocol.js';

// All times are local. A suspended tab cannot prolong an invitation by
// supplying its own clock. Each invite is valid for one member and one stay.
const INVITE = 90000, RESPONSE = 20000, SILENCE = 18000;
const nonce = value => typeof value === 'string' && /^[a-f0-9-]{36}$/i.test(value);
const snapshot = data => plain(data) && bytes(JSON.stringify(data)) <= 10 * 1024;
const inside = row => row.phase === 'inside';
const failed = 'Návštěvu se nepodařilo otevřít.';
const expired = 'Pozvání už neplatí.';
const disconnected = 'Spojení s návštěvou se přerušilo.';

export function pose(raw) {
  if (!Array.isArray(raw) || raw.length !== 3 ||
      !raw.every(n => Number.isFinite(n) && Math.abs(n) <= 100)) return null;
  return raw.slice();
}

export function createSession({ rooms, site, hint, change, now = Date.now }) {
  // Host keeps one entry per invited player. A guest has only the host's entry.
  const entries = new Map();
  let room, profile, closed = false, roster = [];
  const member = id => room?.members.find(m => m.id === id);
  const owner = () => room && room.selfId === room.hostId;
  const live = row => entries.get(row.id) === row;
  const incoming = () => entries.get(room?.hostId);
  const guests = () => [...entries.values()].filter(inside);
  const canHost = row => owner() && room.isHost && site.canHost(row) && !site.busy();
  const update = (row, phase, duration = RESPONSE) => {
    row.phase = phase;
    row.until = now() + duration;
    change();
  };

  function send(row, type, data = {}) {
    // A null target means broadcast in rooms. Never use that form here.
    if (!row.id || !room || !member(row.id) || rooms.currentRoom()?.id !== room.id) return false;
    return rooms.sendRoomMessage('visits', { type, token:row.token, ...data }, row.id);
  }

  function remove(row, reason, notify = true) {
    if (!live(row)) return false;
    entries.delete(row.id);
    if (!owner()) roster = [];
    if (notify) send(row, 'end');
    row.controller.abort();
    change();
    if (reason) hint(reason);
    return true;
  }

  function clear(notify = true) {
    const any = entries.size > 0;
    for (const row of [...entries.values()]) remove(row, null, notify);
    return any;
  }

  function sync() {
    if (closed) return;
    const key = site.profile();
    const next = key && rooms.currentRoom();
    if (profile !== key || room?.id !== next?.id || room?.selfId !== next?.selfId ||
        room?.region !== next?.region || room?.hostId !== next?.hostId) {
      if (clear(false)) hint(disconnected);
    }
    profile = key;
    room = next || null;
    const time = now();
    for (const row of [...entries.values()]) {
      if (!member(row.id) || !site.valid(row, owner())) {
        remove(row, owner() ? null : 'Návštěva skončila.', !!member(row.id));
      } else if (row.until <= time) {
        remove(row, row.phase === 'invited' ? expired : disconnected);
      } else if (owner() && !inside(row) && !canHost(row)) {
        remove(row, expired);
      }
    }
    if (!owner()) roster = roster.filter(p => member(p.id));
  }

  function begin(id, token, place, home = null) {
    const row = { id, token, place, home, controller:new AbortController(), last:0 };
    entries.set(id, row);
    update(row, 'invited', INVITE);
    return row;
  }

  function deliver(row, type, data) {
    if (send(row, type, data)) return true;
    remove(row, disconnected, false);
    return false;
  }

  function invite(id) {
    sync();
    const venue = site.venue();
    if (!venue || !canHost(venue) || !member(id) || id === room.selfId || entries.has(id)) return false;
    const row = begin(id, crypto.randomUUID(), venue.place, venue.home);
    return deliver(row, 'invite', { place:row.place });
  }

  function accept() {
    sync();
    const row = incoming();
    if (row?.phase !== 'invited' || site.busy()) return false;
    update(row, 'accepted');
    return deliver(row, 'accept');
  }

  // Arrival is measured in the game. A route or an accepted invitation alone
  // is never a guest on the roster. A garage requires one more explicit action.
  function arrive() {
    sync();
    const row = incoming();
    if (row?.phase !== 'route' || site.busy() || !site.atDoor(row)) return false;
    update(row, 'knock');
    return deliver(row, 'knock');
  }

  async function admit(row) {
    update(row, 'loading');
    try {
      const data = await site.snapshot(row);
      sync();
      if (!live(row)) return;
      if (snapshot(data) && canHost(row) && site.nearby(row)) {
        update(row, 'opening');
        deliver(row, 'open', { data });
        return;
      }
    } catch { /* Missing or unloaded interior. Drop the pending entry. */ }
    remove(row, failed);
  }

  async function enter(row, data) {
    if (!snapshot(data) || site.busy() || !site.atDoor(row)) return remove(row, failed);
    update(row, 'loading');
    try {
      const ok = await site.enter(row, data, () => remove(row));
      sync();
      if (!live(row)) return;
      if (ok === true && !site.busy() && site.present(row)) {
        update(row, 'inside', SILENCE);
        if (deliver(row, 'inside')) hint('Jsi na návštěvě. Odejít můžeš i přes mobil.');
        return;
      }
    } catch { /* Cancellation and scene load failures share the exit path. */ }
    remove(row, failed);
  }

  function receiveHost(row, p) {
    if (p.type === 'accept' && row.phase === 'invited' && canHost(row)) {
      update(row, 'route', SILENCE);
      deliver(row, 'route', { homeId:row.home.id });
    } else if (p.type === 'knock' && row.phase === 'route' && canHost(row)) {
      // Peer movement and the knock travel independently.
      update(row, 'knock');
      if (site.nearby(row)) void admit(row);
    } else if (p.type === 'inside' && row.phase === 'opening' && site.nearby(row)) {
      update(row, 'inside', SILENCE);
      hint(member(row.id).name + ' je na návštěvě.');
    } else if (p.type === 'pulse' && (row.phase === 'route' || inside(row))) {
      row.until = now() + SILENCE;
      if (row.place === 'garage' && inside(row)) row.pose = pose(p.pose);
    }
  }

  function receiveGuest(row, p, verified) {
    if (verified && p.type === 'route' && row.phase === 'accepted') {
      const home = typeof p.homeId === 'string' && p.homeId.length <= 128 && site.lookup(p.homeId);
      if (!home || home.region !== room.region || site.busy()) return remove(row, failed);
      row.home = home;
      update(row, 'route', SILENCE);
      site.route(row);
    } else if (verified && p.type === 'open' && row.phase === 'knock') {
      void enter(row, p.data);
    } else if (p.type === 'pulse' && (row.phase === 'route' || inside(row))) {
      row.until = now() + SILENCE;
      if (!inside(row) || !Array.isArray(p.people)) return;
      const previous = roster.map(m => m.id);
      roster = room.members.filter(m => m.id !== room.selfId).map(m => {
        const sample = p.people.find(person => person?.id === m.id);
        return sample && { id:m.id, pose:pose(sample.pose) };
      }).filter(Boolean);
      if (previous.length !== roster.length || roster.some((m,i) => m.id !== previous[i])) change();
    }
  }

  function receive({ roomId, fromId, payload:p, isHost }) {
    sync();
    if (!room || room.id !== roomId || !member(fromId) || fromId === room.selfId ||
        !plain(p) || !nonce(p.token)) return;
    if (!owner() && fromId !== room.hostId) return;
    if (p.type === 'invite' && !owner() && isHost && !entries.size &&
        (p.place === 'home' || p.place === 'garage')) {
      begin(fromId, p.token, p.place);
      if (!site.busy()) hint('Nové pozvání v mobilu · Návštěvy');
      return;
    }
    const row = entries.get(fromId);
    if (!row || row.token !== p.token) return;
    if (p.type === 'end') {
      remove(row, row.phase === 'invited' ? 'Pozvání skončilo.' : 'Návštěva skončila.', false);
    } else if (owner()) receiveHost(row, p);
    else receiveGuest(row, p, isHost);
  }

  function tick() {
    sync();
    const guest = incoming();
    if (guest?.phase === 'route' && guest.place === 'home') arrive();
    let next;
    for (const row of entries.values()) {
      if (owner() && row.phase === 'knock' && site.nearby(row)) void admit(row);
      if (owner() && inside(row) && row.place === 'home') {
        // A dropped exit packet must not keep an absent guest on the list.
        if (site.nearby(row)) row.away = null;
        else if ((row.away ??= now()) + 3000 < now()) {
          remove(row);
          continue;
        }
      }
      if (!inside(row) && row.phase !== 'route') continue;
      const interval = inside(row) && row.place === 'garage' ? 250 : 3000;
      if (now() - row.last >= interval && (!next || row.last < next.last)) next = row;
    }
    // One targeted update per tick, leaving room for other apps on this socket.
    if (!next) return;
    next.last = now();
    const data = {};
    if (inside(next)) {
      const local = next.place === 'garage' ? pose(site.pose()) : null;
      if (owner()) data.people = [{ id:room.hostId, pose:local },
        ...guests().map(r => ({ id:r.id, pose:r.pose ?? null }))];
      else data.pose = local;
    }
    send(next, 'pulse', data);
  }

  function current() {
    if (!room || closed || !entries.size || site.profile() !== profile) return null;
    const local = owner() ? guests()[0] : incoming();
    if (!local || !inside(local)) return null;
    const ids = owner() ? guests().map(r => r.id) : [room.selfId, ...roster.map(p => p.id)];
    const people = room.members.filter(m => m.id !== room.hostId && ids.includes(m.id));
    return { roomId:room.id, hostId:room.hostId, selfId:room.selfId, isHost:room.isHost,
      place:local.place, guests:people.map(({ id, name }) => ({ id, name })) };
  }

  const off = rooms.onRoomMessage('visits', receive);
  const unwatch = rooms.onRoomChange(() => { sync(); change(); });
  sync();
  return {
    invite, accept, arrive, sync, tick, current, clear,
    get size() { return entries.size; },
    get guest() { return incoming(); },
    get room() { return room; },
    phase:id => entries.get(id)?.phase,
    peers:() => owner() ? guests() : roster,
    stop(id) { sync(); const row = entries.get(id); return row ? remove(row) : false; },
    dispose() { closed = true; off(); unwatch(); clear(); room = null; },
  };
}
