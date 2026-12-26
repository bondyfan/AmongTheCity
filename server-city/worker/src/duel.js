import { LIMIT, START, validId } from '../../races/course.js';

export class Refusal extends Error {}
export function check(ok, message = 'Tahle akce už není dostupná.') {
  if (!ok) throw new Refusal(message);
}

function validPose(sample, elapsed, last) {
  if (!Array.isArray(sample) || sample.length !== 5 || !sample.every(Number.isSafeInteger)) return false;
  const [ms,x,z,y,h] = sample;
  if (ms < 0 || ms > LIMIT || ms > elapsed + 250 || ms < elapsed - 6000 ||
      Math.abs(x) > 120000 || Math.abs(z) > 120000 || y < 0 || y > 8000 || Math.abs(h) > 3142) return false;
  const dt = ms - (last?.[0] ?? 0);
  return (!last || dt > 0) && Math.hypot(x-(last?.[1] ?? START.x*10),z-(last?.[2] ?? START.z*10)) <= 30 + dt*.74 &&
    (!last || Math.abs(y-last[3]) <= 50+dt*.4);
}

export class Duels {
  constructor(hub) {
    this.hub = hub;
    this.byUser = new Map();
    for (const row of hub.sql.exec('SELECT data FROM duels')) {
      const match = JSON.parse(row.data);
      for (const uid of match.users) this.byUser.set(uid,match);
    }
  }
  schedule() {
    const store = this.hub.ctx.storage;
    let first = Infinity;
    for (const m of this.byUser.values()) first = Math.min(first,m.expiresAt);
    if (Number.isFinite(first)) store.setAlarm(first);
    else store.deleteAlarm();
  }
  save(m) {
    this.hub.sql.exec('INSERT OR REPLACE INTO duels VALUES(?,?)',m.id,JSON.stringify(m));
    this.schedule();
  }
  refresh(m) { for (const uid of m.users) this.hub.refresh(uid); }
  sockets(m) {
    return m.users.map((uid,i) => this.hub.sockets(uid).find(ws => this.hub.active(ws).sid === m.seats[i]));
  }
  both(m, event) {
    for (const ws of this.sockets(m)) this.hub.send(ws,{...event,id:m.id});
  }
  end(m, leaver) {
    if (leaver && m.seats[1]) this.both(m,{type:'left',uid:leaver});
    for (const uid of m.users) this.byUser.delete(uid);
    this.hub.sql.exec('DELETE FROM duels WHERE id=?',m.id);
    this.schedule();
    this.refresh(m);
  }
  unlink(a,b) {
    const m = this.byUser.get(a);
    if (m?.users.includes(b)) this.end(m,a);
  }
  gone({uid,sid}) {
    const m = this.byUser.get(uid);
    if (m && (m.seats.includes(sid) || !this.hub.sockets(uid).length)) this.end(m,uid);
  }
  expire() {
    for (const m of new Set(this.byUser.values())) {
      if (m.expiresAt <= Date.now()) this.end(m, m.users[m.runs[0] ? 1 : 0]);
    }
  }
  view({uid,sid}) {
    const m = this.byUser.get(uid);
    const view = {invite:null,match:null};
    if (!m) return view;
    const i = m.users.indexOf(uid), other = m.users[1-i];
    if (m.seats[i] && m.seats[i] !== sid) return view;
    const name = this.hub.person(other).name;
    if (m.seats[1]) view.match = {id:m.id,uid:other,name,role:i ? 'guest' : 'host'};
    else view.invite = {id:m.id,from:m.users[0],to:m.users[1],name,expiresAt:m.expiresAt};
    return view;
  }
  invite({uid,sid}, other) {
    check(!this.byUser.has(uid) && !this.byUser.has(other),'Jeden z jezdců už má pozvánku nebo závodí.');
    check(this.hub.sockets(other).length,'Přítel není připojený.');
    const m = {id:crypto.randomUUID(), users:[uid,other], seats:[sid,null], leads:[0,0],
      expiresAt:Date.now()+30000, runs:[null,null], goAt:null};
    for (const user of m.users) this.byUser.set(user,m);
    this.save(m);
    this.refresh(m);
    return {id:m.id};
  }
  async action(ws,seat,action,{id,leadMs,runId,ms}) {
    const {uid,sid} = seat;
    const m = this.byUser.get(uid);
    check(m && m.id === id && this.hub.friends(...m.users));
    const i = m.users.indexOf(uid);
    if (!m.seats[1]) {
      if (i === 0) {
        check(action === 'cancelInvite' && m.seats[0] === sid);
        return this.end(m,uid);
      }
      if (action === 'declineInvite') return this.end(m,uid);
      check(action === 'acceptInvite' && this.sockets(m)[0]);
      m.seats[1] = sid;
      m.expiresAt = Date.now()+90000;
      this.save(m);
      this.refresh(m);
      return {id};
    }
    check(m.seats[i] === sid);
    if (action === 'leave') return this.end(m,uid);
    if (action === 'ready') {
      check(!m.leads[i] && Number.isInteger(leadMs) && leadMs >= 3500 && leadMs <= 35000);
      m.leads[i] = leadMs;
      if (m.leads.every(Boolean)) {
        check(this.sockets(m).every(Boolean));
        m.goAt = Date.now()+Math.max(...m.leads)+1000;
        m.expiresAt = m.goAt+LIMIT+30000;
      }
      this.save(m);
      if (m.goAt) this.both(m,{type:'go',goAt:m.goAt});
      return {};
    }
    check(action === 'finish' && m.goAt && !m.runs[i] && validId(runId) &&
      Number.isSafeInteger(ms) && ms >= 60000 && ms <= LIMIT && Date.now()+250 >= m.goAt+ms);
    const rider = this.hub.person(uid).rider;
    const board = this.hub.env.RACES.getByName('dubina-v1');
    const owned = await board.ownedFinish(rider,runId,ms,m.goAt);
    // Another tab may have signed out, left or removed the friend during RPC.
    check(owned && this.hub.active(ws)?.sid === sid && this.byUser.get(uid) === m &&
      !m.runs[i] && m.expiresAt > Date.now() && this.hub.friends(...m.users) &&
      this.sockets(m).every(Boolean),'Dojezd se nepodařilo ověřit.');
    m.runs[i] = runId;
    this.both(m,{type:'finish',uid,ms,runId});
    if (m.runs.every(Boolean)) this.end(m);
    else this.save(m);
    return {};
  }
  pose(seat,{id,sample}) {
    const m = this.byUser.get(seat.uid), now = Date.now();
    if (!m || m.id !== id || !m.goAt || now < m.goAt || now >= m.expiresAt) return;
    const i = m.users.indexOf(seat.uid);
    if (m.seats[i] !== seat.sid || m.runs[i]) return;
    const prev = seat.pose?.id === id ? seat.pose : null;
    if (!validPose(sample,now-m.goAt,prev?.sample)) return;
    const stamps = (prev?.stamps || []).filter(t => t > now-1000);
    if (stamps.length >= 12) return;
    const sockets = this.sockets(m);
    if (!sockets.every(Boolean)) return;
    // A seat survives hibernation. Poses never become board records.
    seat.pose = {id,sample,stamps:[...stamps,now]};
    sockets[i].serializeAttachment(seat);
    this.hub.send(sockets[1-i],{type:'pose',id,sample});
  }
}
