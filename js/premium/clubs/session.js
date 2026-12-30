import { clubData, duration, lounges } from './model.js';

const length = 30 * 60_000;
const responseTime = 10_000;
const disconnected = 'Spojení se světem není dostupné.';
const occupied = 'Počkej na konec programu.';
const atVenue = 'Postav se v salonku na volné místo a zastav se.';
const active = b => b?.role === 'host' || b?.role === 'guest';
const member = (r, id) => r?.members.some(m => m.id === id);
const sameWorld = (a, b) => a?.id === b?.id && a?.hostId === b?.hostId &&
  a?.selfId === b?.selfId && a?.region === b?.region;
const validVenue = key => typeof key === 'string' && Object.hasOwn(lounges, key);

// One host, one time slot per world. Club identity and guest lists never go
// to the public game. Membership is scoped to this booking and this room.
export function createSession({ rooms, now, premium, valid, available, canDance, notify,
  newId = () => crypto.randomUUID() }) {
  let room = rooms.currentRoom(), booking = null, disposed = false;
  const guests = new Map();
  const host = () => !disposed && valid() && premium() &&
    (!room || room.region === 'cz' && room.isHost && room.hostId === room.selfId);
  function reset() {
    booking = null;
    guests.clear();
  }

  function sync() {
    const next = rooms.currentRoom();
    if (disposed || !valid() || !sameWorld(room, next)) reset();
    if (room !== next && next) {
      for (const id of guests.keys()) if (!member(next, id)) guests.delete(id);
      if (booking?.run) {
        for (const id of booking.run.ids) if (!member(next, id)) booking.run.ids.delete(id);
      }
    }
    room = next;
    if (!booking) return null;
    const time = now();
    if (booking.run && time >= booking.run.end) booking.run = null;
    if (booking.until <= time && !booking.run) {
      reset();
      notify('Rezervace salonku skončila.');
    } else if (booking.role === 'pending' && time >= booking.waitUntil) {
      booking.role = 'invite';
      notify('Hostitel účast nepotvrdil. Zkus to znovu.');
    }
    return booking;
  }

  function send(type, to, fields) {
    return rooms.sendRoomMessage('clubs', { v: 1, type, id: booking.id, ...fields }, to);
  }

  function reserve(club, venue) {
    sync();
    const card = clubData(club);
    if (!host() || !available()) return 'Salonek může rezervovat hostitel s aktivním Premium ve volné hře.';
    if (!card || !validVenue(venue)) return 'Nejdřív si ulož vlastní klub a vyber salonek.';
    if (booking) return 'Jednu rezervaci už máš.';
    booking = { id: newId(), role: 'host', club: card, venue, until: Math.floor(now()) + length };
  }

  function invite(id) {
    const b = sync();
    if (b?.role !== 'host' || !room || !host() || !available() ||
        !member(room, id) || id === room.selfId || b.until <= now()) return 'Pozvat můžeš hráče ve svém soukromém světě.';
    if (b.run) return occupied;
    const prev = guests.get(id);
    if (prev?.status === 'guest' || prev?.status === 'ready') return 'Host už je na seznamu.';
    if (prev && now() - prev.sent < 15_000) return 'Pozvánka už byla odeslána.';
    if (!send('invite', id, { club: b.club, venue: b.venue, until: b.until })) return disconnected;
    guests.set(id, { status: 'invited', sent: now() });
  }

  function accept() {
    const b = sync();
    if (b?.role !== 'invite' || !room || !available()) return 'Pozvánku teď nelze přijmout.';
    b.role = 'pending';
    b.waitUntil = now() + responseTime;
    if (!send('join', room.hostId)) {
      b.role = 'invite';
      return disconnected;
    }
  }

  function ready() {
    const b = sync();
    if (b?.role !== 'guest' || !room || b.run) return 'Připravenost potvrď před začátkem programu.';
    if (!b.ready && !canDance(lounges[b.venue])) return atVenue;
    if (!send('ready', room.hostId, { value: !b.ready }) && !b.ready) return disconnected;
    b.ready = !b.ready;
  }

  function start() {
    const b = sync();
    if (b?.role !== 'host' || !host()) return 'Program spouští hostitel s aktivním Premium.';
    if (b.run) return occupied;
    const lounge = lounges[b.venue];
    if (!canDance(lounge)) return atVenue;
    const time = Math.ceil(now() + 1500);
    if (time >= b.until) return 'Rezervace končí. Zarezervuj nový termín.';
    const ids = [...guests].filter(([, g]) => g.status === 'ready').map(([id]) => id);
    const joined = [...guests].filter(([, g]) => g.status === 'guest' || g.status === 'ready');
    // At most seven recipients in an eight-person room. One packet per
    // attendee for the whole routine, including those just watching.
    let delivered = 0;
    for (const [id, g] of joined) {
      if (send('start', id, { time, ids })) delivered++;
      g.status = 'guest';
    }
    if (joined.length && !delivered) return disconnected;
    b.run = { time, end: time + duration(lounge), ids: new Set(ids), dancing: true };
    if (delivered < joined.length) notify('Některým hostům se nepodařilo poslat začátek programu.');
  }

  function stopDance() {
    const b = booking;
    if (!b?.run?.dancing) return;
    b.run.dancing = false;
    if (room) send('stop', null, { time: b.run.time });
  }

  function leave() {
    const b = sync();
    if (!b) return;
    if (room) {
      if (b.role === 'host') send('end', null);
      else {
        stopDance();
        send('leave', room.hostId);
      }
    }
    reset();
  }

  function receive({ roomId, fromId, isHost, payload: msg }) {
    const b = sync();
    if (disposed || !valid() || !room || room.id !== roomId || room.region !== 'cz' ||
        !member(room, fromId) || room.selfId === fromId || msg?.v !== 1 ||
        typeof msg.id !== 'string' || !/^[a-zA-Z0-9_-]{8,64}$/.test(msg.id)) return;
    const boss = fromId === room.hostId;
    if (msg.type === 'invite' && boss && isHost && !b) {
      const club = clubData(msg.club);
      if (!club || !validVenue(msg.venue) || !Number.isSafeInteger(msg.until) ||
          msg.until <= now() || msg.until > now() + length + 5000) return;
      booking = { id: msg.id, role: 'invite', club, venue: msg.venue, until: msg.until };
      notify('Pozvánka do klubu ' + club.name + ' · Mobil › Kluby');
      return;
    }
    if (!b || b.id !== msg.id) return;
    if (msg.type === 'stop' && b.run && b.run.time === msg.time) {
      b.run.ids.delete(fromId);
      return;
    }
    if (b.role === 'host') {
      const guest = guests.get(fromId);
      if (!guest) return;
      if (msg.type === 'leave') {
        guests.delete(fromId);
        b.run?.ids.delete(fromId);
      } else if (msg.type === 'join' && host() && b.until > now() && !b.run &&
          (guest.status === 'invited' || guest.status === 'guest' && now() >= guest.retryAt)) {
        if (send('admitted', fromId)) {
          guest.status = 'guest';
          guest.retryAt = now() + responseTime;
        }
      } else if (msg.type === 'ready' && !b.run && typeof msg.value === 'boolean' &&
          (guest.status === 'guest' || guest.status === 'ready')) {
        guest.status = msg.value ? 'ready' : 'guest';
      }
      return;
    }
    if (!boss) return;
    if (msg.type === 'end') {
      reset();
      notify('Hostitel ukončil rezervaci.');
    } else if (isHost && msg.type === 'admitted' && b.role === 'pending') {
      b.role = 'guest';
      notify('Jsi na seznamu hostů · ' + b.club.name);
    } else if (isHost && msg.type === 'start' && b.role === 'guest' && !b.run) {
      const { time, ids } = msg, lounge = lounges[b.venue];
      if (!Number.isSafeInteger(time) || time > now() + 3000 || time < now() - 4000 ||
          time >= b.until || time <= (b.lastStart ?? 0) || !Array.isArray(ids) ||
          ids.length >= room.members.length || new Set(ids).size !== ids.length ||
          !ids.every(id => id !== room.hostId && member(room, id))) return;
      b.lastStart = time;
      const selected = ids.includes(room.selfId);
      b.run = { time, end: time + duration(lounge), ids: new Set([room.hostId, ...ids]), dancing: selected };
      b.run.ids.delete(room.selfId);
      if (selected && (!b.ready || !canDance(lounge))) stopDance();
      b.ready = false;
      notify(b.run.dancing ? 'Program začíná. Pohybem přestaneš tančit.' : 'Program začíná. Můžeš se dívat.');
    }
  }

  const offChange = rooms.onRoomChange(sync);
  const offMessages = rooms.onRoomMessage('clubs', receive);
  return {
    sync, reserve, invite, accept, ready, start, stopDance, leave, guests,
    get room() { return room; },
    get booking() { return booking; },
    get attending() { return active(booking); },
    dispose() {
      if (disposed) return;
      offMessages();
      offChange();
      leave();
      disposed = true;
    },
  };
}
