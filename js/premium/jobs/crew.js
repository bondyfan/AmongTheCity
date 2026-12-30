import { distance, isRole, isRoute, puzzle, RADIUS, stopAt } from './contract.js';

const token = () => crypto.randomUUID().replaceAll('-', '');
const validToken = s => typeof s === 'string' && /^[a-f0-9]{32}$/.test(s);
const member = (room, id) => room?.members.some(m => m.id === id);
const sameRoom = (a, b) => a && b && a.id === b.id && a.selfId === b.selfId && a.hostId === b.hostId;

export function homeVisit(room, visits) {
  const v = visits.currentVisit();
  return room?.region === 'cz' && v?.place === 'home' && v.roomId === room.id &&
    v.selfId === room.selfId && v.hostId === room.hostId && v.isHost === room.isHost ? v : null;
}

function readRoster(list, room) {
  if (!Array.isArray(list) || list.length < 2 || list.length > 3) return null;
  const roster = new Map(), roles = new Set();
  for (const m of list) {
    if (!m || !isRole(m.role) || typeof m.done !== 'boolean' || !member(room, m.id) ||
        roles.has(m.role) || roster.has(m.id)) return null;
    roles.add(m.role);
    roster.set(m.id, { role: m.role, done: m.done });
  }
  return roster;
}

// Private, ephemeral crew. Only a host can advance the group. A snapshot never
// counts as the local player's solution, creates an entitlement or pays anyone.
export class Crew {
  constructor(rooms, visits, homeId, invite = null) {
    this.rooms = rooms;
    this.visits = visits;
    this.homeId = homeId;
    this.owner = !invite;
    this.id = invite?.id ?? token();
    this.room = invite ? rooms.currentRoom() : null;
    this.pass = invite?.pass;
    this.role = invite ? null : 0;
    this.route = invite?.route ?? 0;
    this.taken = invite?.taken ?? [];
    this.leader = invite?.leader;
    this.others = new Map();
    this.confirmed = false;
    this.leg = -1;
    this.rev = 0;
    this.trace = '';
    this.solved = false;
    this.paid = false;
    this.notice = '';
  }

  static invited(rooms, visits, { roomId, isHost, fromId, payload: p }) {
    const room = rooms.currentRoom();
    if (!room || room.id !== roomId || !isHost || room.hostId !== fromId || room.selfId === fromId ||
        !homeVisit(room, visits) || p?.type !== 'invite' || p.v !== 1 || !validToken(p.id) ||
        !validToken(p.pass) || !isRoute(p.route) || !isRole(p.leader) ||
        !Array.isArray(p.taken) || !p.taken.includes(p.leader) || p.taken.length > 2 ||
        !p.taken.every(isRole)) return null;
    return new Crew(rooms, visits, null, p);
  }

  get target() { return stopAt(this.route, this.leg); }
  get board() { return puzzle(this.id, this.leg, this.role); }
  get active() { return this.leg === 0 || this.leg === 1; }
  get linked() { return !!this.room; }

  visitors() {
    const room = this.rooms.currentRoom();
    if (!this.owner || !room?.isHost || room.selfId !== room.hostId) return [];
    return (homeVisit(room, this.visits)?.guests ?? []).filter(g => g.id !== room.selfId && member(room, g.id));
  }

  send(to, type, extra = {}) {
    const r = this.room;
    if (!sameRoom(this.rooms.currentRoom(), r)) return false;
    const pass = this.owner ? this.others.get(to)?.pass : this.pass;
    const ok = pass && this.rooms.sendRoomMessage('jobs', { v: 1, id: this.id, pass, type, ...extra }, to);
    if (!ok) this.notice = 'Spojení vypadlo. Zkus zprávu poslat znovu.';
    return ok;
  }

  invite(id) {
    if (this.leg !== -1 || !this.visitors().some(g => g.id === id)) return;
    const old = this.others.get(id);
    if (old ? old.role !== null : this.others.size >= 2) return;
    this.room = this.rooms.currentRoom();
    if (!old) this.others.set(id, { pass: token(), role: null, done: false });
    this.sendInvite(id);
  }

  sendInvite(id) {
    const taken = [this.role, ...Array.from(this.others.values(), m => m.role).filter(isRole)];
    this.send(id, 'invite', { route: this.route, leader: this.role, taken });
  }

  join(role) {
    if (this.owner || this.leg !== -1 || this.confirmed || !isRole(role) || this.taken.includes(role)) return;
    if (!homeVisit(this.rooms.currentRoom(), this.visits) || (this.role !== null && role !== this.role)) return;
    this.role = role;
    this.send(this.room.hostId, 'join', { role });
  }

  withdraw(id) {
    if (!this.owner || this.leg !== -1 || !this.others.has(id)) return;
    this.send(id, 'leave');
    this.others.delete(id);
    if (!this.others.size) this.room = null;
    this.publish();
  }

  start() {
    if (!this.owner || this.leg !== -1 || this.linked && !this.rooms.currentRoom()?.isHost ||
        [...this.others].some(([id, m]) => !isRole(m.role) || !this.visitors().some(g => g.id === id))) return false;
    this.leg = 0;
    this.publish();
    return true;
  }

  publish(only) {
    if (!this.owner || !this.room) return;
    const roster = [{ id: this.room.selfId, role: this.role, done: this.solved }];
    for (const [id, m] of this.others) {
      if (m.role !== null) roster.push({ id, role: m.role, done: m.done });
    }
    const rev = ++this.rev;
    for (const [id, m] of this.others) {
      if (m.role !== null && (!only || id === only)) this.send(id, 'state', { leg: this.leg, rev, roster });
    }
  }

  sync() {
    if (!this.room) return;
    if (this.owner) this.publish();
    else if (this.solved) this.send(this.room.hostId, 'solve', { leg: this.leg, trace: this.trace });
    else if (this.leg < 0 && !this.confirmed) this.join(this.role);
    else this.send(this.room.hostId, 'sync');
  }

  next() {
    this.leg++;
    this.solved = false;
    this.trace = '';
    this.notice = '';
    for (const m of this.others.values()) m.done = false;
  }

  advance() {
    if (this.active && this.solved && [...this.others.values()].every(m => m.done)) this.next();
    this.publish();
  }

  tap(n) {
    if (!this.active || this.solved || !Number.isInteger(n) || n < 1 || n > 9) return;
    this.trace += n;
    const { solution } = this.board;
    if (!solution.startsWith(this.trace)) {
      this.trace = '';
      this.notice = 'Stopa zhasla. Zkus to znovu od začátku.';
    } else if (solution === this.trace) {
      this.solved = true;
      if (this.owner || !this.room) this.advance();
      else this.sync();
    }
  }

  // End just the shared session. A started run may still be finished locally,
  // by the same profile, without being able to host or restart as a guest.
  split(notify = true) {
    if (notify && this.room) {
      if (this.owner) for (const id of this.others.keys()) this.send(id, 'leave');
      else this.send(this.room.hostId, 'leave');
    }
    this.room = null;
    this.others.clear();
    if (this.active) {
      if (this.solved) this.next();
      this.notice = 'Parta se rozdělila. Pokračuješ sólo.';
    }
  }

  reconcile() {
    if (!this.room) return true;
    const room = this.rooms.currentRoom();
    // Rooms permits the original host to finish this exact run after expiry.
    // No new invitations or starts are allowed without the live role.
    if (!sameRoom(room, this.room) || room.region !== 'cz' || (this.owner && this.leg < 0 && !room.isHost)) {
      this.split(false);
      return this.owner || this.leg >= 0;
    }
    if (this.leg === -1 && !this.owner && !homeVisit(room, this.visits)) return false;
    if (!this.owner) return true;
    let changed = false;
    const present = this.leg === -1 ? this.visitors() : null;
    for (const id of this.others.keys()) {
      if (!member(room, id) || (present && !present.some(g => g.id === id))) {
        if (member(room, id)) this.send(id, 'leave');
        this.others.delete(id);
        changed = true;
      }
    }
    if (!this.others.size) this.room = null;
    if (changed) this.advance();
    return true;
  }

  receive({ roomId, isHost, fromId, payload: p }, canPlan) {
    const r = this.rooms.currentRoom();
    if (!sameRoom(r, this.room) || roomId !== r.id || fromId === r.selfId ||
        !member(r, fromId) || p?.v !== 1 || p.id !== this.id) return;
    if (this.owner) {
      const guest = this.others.get(fromId);
      if (!guest || isHost || p.pass !== guest.pass) return;
      if (p.type === 'leave') {
        this.others.delete(fromId);
        if (!this.others.size) this.room = null;
        this.advance();
      } else if (guest.role !== null && (p.type === 'sync' || p.type === 'join')) {
        // A lost confirmation can arrive as a repeated join after launch.
        // Resend only this player's view, never change an accepted role.
        this.publish(fromId);
      } else if (p.type === 'join' && this.leg === -1 && canPlan && isRole(p.role) &&
          this.visitors().some(g => g.id === fromId)) {
        if (p.role === this.role || [...this.others.values()].some(m => m.role === p.role)) {
          return this.sendInvite(fromId);
        }
        guest.role = p.role;
        this.publish();
      } else if (guest.role !== null && p.type === 'solve') {
        const peer = this.rooms.roomPeer(fromId);
        const pos = peer?.state ?? peer;
        if (this.active && !guest.done && p.leg === this.leg && p.trace === puzzle(this.id, this.leg, guest.role).solution &&
            !pos?.veh && distance(pos, this.target) <= RADIUS + 5) {
          guest.done = true;
          this.advance();
        } else this.publish(fromId);
      }
      return;
    }
    if (fromId !== r.hostId || p.pass !== this.pass) return;
    if (p.type === 'leave') {
      this.split(false);
      return;
    }
    if (!isHost || this.leg === 2) return;
    if (p.type === 'invite' && this.leg === -1 && !this.confirmed &&
        Crew.invited(this.rooms, this.visits, { roomId, isHost, fromId, payload: p })) {
      this.taken = p.taken;
      if (this.taken.includes(this.role)) {
        this.role = null;
        this.notice = 'Tuhle roli už má spoluhráč. Vyber jinou.';
      }
      return;
    }
    if (p.type !== 'state' || this.role === null || !Number.isSafeInteger(p.rev) || p.rev <= this.rev ||
        !Number.isInteger(p.leg) || p.leg < this.leg || p.leg > this.leg + 1 ||
        (p.leg > this.leg && this.active && !this.solved)) return;
    const roster = readRoster(p.roster, r);
    if (roster?.get(r.selfId)?.role !== this.role || roster.get(r.hostId)?.role !== this.leader) return;
    if (p.leg > this.leg) this.next();
    this.rev = p.rev;
    this.confirmed = true;
    if (this.active && this.solved) this.notice = roster.get(r.selfId).done ? '' : 'Vrať se k cíli a odešli řešení znovu.';
    roster.delete(r.selfId);
    this.others = roster;
  }
}
