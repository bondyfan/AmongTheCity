// One server-owned ballot per room. Only the active socket can vote for its
// seat. The serial doubles as a precondition for competing proposal packets.
import { MSG } from './protocol.js';

const seasons = ['auto', 'spring', 'summer', 'autumn', 'winter'];
function choice(kind, value) {
  if (kind === 'season' && seasons.includes(value)) return { kind, value };
  if (kind === 'time' && Number.isInteger(value) && value >= 0 && value < 1440) return { kind, value };
  return null;
}

export class RoomDay {
  constructor(room) {
    this.room = room;
    this.state = { serial: 0, season: 'auto', clock: null, poll: null };
  }

  restore(state, now) {
    if (!state) return;
    this.state = state;
    if (state.poll && !this.sameSeats()) this.cancel();
    else this.expire(now);
  }

  sameSeats() {
    const seats = this.state.poll.seats;
    return seats.length === this.room.size && seats.every(uid => {
      const ws = this.room.players.get(uid)?.ws;
      return ws && !ws.dead && ws.readyState === 1;
    });
  }

  publish(result) {
    this.save?.(this.state);
    this.room.broadcast({ t: MSG.DAY, day: this.state, result });
  }

  cancel(reason = 'membership') {
    if (!this.state.poll) return;
    this.state.poll = null;
    this.publish(reason);
  }

  expire(now) {
    if (this.state.poll && now >= this.state.poll.until) this.cancel('timeout');
  }

  handle(conn, m, now) {
    const uid = conn.uid;
    if (this.room.players.get(uid)?.ws !== conn) return;
    this.expire(now);
    const day = this.state;
    if (m.t === MSG.PROPOSE) {
      const change = choice(m.kind, m.value);
      if (!change || !conn.dev) return;
      if (day.poll || m.serial !== day.serial) {
        this.room.sendTo(uid, { t: MSG.DAY, day, result: 'busy' });
        return;
      }
      // A packet sent before the question was issued must never be a vote.
      day.serial++;
      const id = globalThis.crypto?.randomUUID() ?? now + '-' + Math.random();
      day.poll = { id, ...change, until: now + 30000,
        name: conn.player?.nm || 'Hráč', seats: [...this.room.players.keys()], yes: [uid] };
    } else {
      const poll = day.poll;
      if (!poll || m.id !== poll.id || typeof m.yes !== 'boolean' ||
          !poll.seats.includes(uid) || poll.yes.includes(uid)) return;
      if (!m.yes) return this.cancel('rejected');
      poll.yes.push(uid);
    }
    if (!this.sameSeats()) return this.cancel();
    const poll = day.poll;
    if (poll.yes.length !== poll.seats.length) return this.publish('pending');
    if (poll.kind === 'time') day.clock = { minute: poll.value, at: now };
    else day.season = poll.value;
    day.poll = null;
    this.publish('accepted');
  }
}
