// The shared timetable alone misses temporary queues, unscheduled stops and
// people outside the other camera's cone. The longest-connected player on the
// street supplies motion samples. Only known local schedules can gain a body.
// No remote models, route definitions, player cars or account data on this lane.
const REACH = 360, RANGE = 265, LIMIT = 192;
const q = n => Math.round(n * 100);
const dist2 = (a,b) => (a.x-b.x)**2 + (a.z-b.z)**2;
const before = (a,b) => a.joined < b.joined || (a.joined === b.joined && a.uid < b.uid);
const eligible = p => p && !p.wreck && !p.stolen && !(p.car?._rammedT > 0);

export function streetFrame(pos, traffic, peds, cyclists, time) {
  const x = Math.round(pos.x), z = Math.round(pos.z);
  const rows = [];
  const speeds = [90,14,27];
  function add(type, s, b, speed, arc) {
    const dx = q(b.x-x), dz = q(b.z-z);
    if (dx*dx + dz*dz > (RANGE*100)**2) return;
    const heading = Math.atan2(Math.sin(b.heading), Math.cos(b.heading));
    const max = speeds[type];
    const row = [type,s.key,s.gen,dx,dz,q(heading),q(Math.min(max,Math.max(-max,speed))),q(arc)];
    if (!type) row.push(q(b.y),s.atStop ?? -1,q(s.standT || 0),s.fixed?.startCall ?? -1);
    rows.push(row);
  }
  for (const b of traffic.cars) if (eligible(b.ai)) add(0,b.ai,b,b.speed,b.ai.sR);
  for (const b of peds.peds) if (b.sch && b.state === 'walk') add(1,b.sch,b,b.speed,b.rush);
  for (const b of cyclists?.riders ?? []) if (b.s && !b.ghost) add(2,b.s,b,b.v,b.arc);
  // Only a COMPLETE inner disk can retire bodies. Never infer absence from
  // a truncated frame (for instance at a densely populated station).
  let radius = RANGE;
  if (rows.length > LIMIT) {
    const d = a => a[3]**2+a[4]**2;
    rows.sort((a,b) => d(a)-d(b));
    radius = Math.max(0, Math.floor(Math.sqrt(d(rows[LIMIT]))/100)-1);
    rows.length = LIMIT;
  }
  return { type:'street', time, x, z, radius, rows };
}

export function readStreet(ev, peer, now) {
  if (!peer || !Number.isFinite(ev.time) || ev.time < now-1 || ev.time > now+0.25 ||
      !Number.isInteger(ev.x) || !Number.isInteger(ev.z) || !(dist2(peer,ev) < 100**2) ||
      !Number.isInteger(ev.radius) || ev.radius < 0 || ev.radius > RANGE ||
      !Array.isArray(ev.rows) || ev.rows.length > LIMIT) return null;
  const sets = [new Map(),new Map(),new Map()];
  for (const a of ev.rows) {
    if (!Array.isArray(a) || a.length !== (a[0]===0 ? 12 : 8)) return null;
    const [type,key,gen,dx,dz,h,v,arc,y,stop,stand,first] = a;
    if (!Number.isInteger(type) || !sets[type] || typeof key !== 'string' || !key || key.length > 72 ||
        !a.slice(2).every(Number.isSafeInteger) || sets[type].has(key) ||
        dx*dx+dz*dz > (RANGE*100)**2 || Math.abs(h)>640 || Math.abs(v)>[9000,1400,2700][type] ||
        Math.abs(arc)>2000000 || (type===1 && Math.abs(arc)>6000) ||
        (!type && (Math.abs(y)>400000 || stop < -1 || stop > 500 || first < -1 || first > 500 || stand < 0 || stand > 6000))) return null;
    sets[type].set(key,{gen,x:ev.x+dx/100,z:ev.z+dz/100,h:h/100,v:v/100,arc:arc/100,
      y:y/100,stop,stand:stand/100,first,time:ev.time});
  }
  return {sets,x:ev.x,z:ev.z,radius:ev.radius,time:ev.time,from:ev.from};
}

export class StreetRoom {
  receive(ev,net,now) {
    if (!Number.isFinite(ev.time) || ev.from !== this.source || (this.frame && ev.time <= this.frame.time)) return;
    const frame = readStreet(ev,net.remotes.get(ev.from),now);
    if (frame) this.frame = frame;
  }
  // Elect by server arrival order, independently in each area. A pair in Brno
  // shares traffic even while the world host is in Pardubice or on Mahé.
  begin(net,pos,now) {
    if (!net?.remotes.size) {
      this.source = this.frame = this.publish = null;
      return;
    }
    const me = {uid:net.uid, joined:net.net.joined, x:pos.x, z:pos.z};
    const group = [me];
    let first = me;
    for (const r of net.remotes.values()) {
      if (!Number.isFinite(r.state?.joined) || dist2(r,pos) > (2*REACH)**2) continue;
      const p = {uid:r.uid,joined:r.state.joined,x:r.x,z:r.z};
      group.push(p);
      if (dist2(p,me) <= REACH**2 && before(p,first)) first = p;
    }
    this.source = first === me ? null : first.uid;
    if (this.frame && (this.frame.from !== this.source || now-this.frame.time > 0.85)) this.frame = null;
    this.publish = group.some(r => r!==me && dist2(me,r)<=REACH**2 &&
      !group.some(p => before(p,me) && dist2(p,r)<=REACH**2));
  }
  end(net,pos,traffic,peds,cyclists) {
    if (!this.publish) return;
    const time = traffic.now();
    // Send just after each shared quarter-second population update. A
    // free-running timer could report an empty slot just before a rider
    // appeared and leave the other player waiting for the next packet.
    const sweep = (cyclists?.enabled && cyclists._streetSweep != null)
      ? cyclists._streetSweep : Math.floor(time * 4);
    if (time >= this.sent && (sweep === this.sentSweep || time-this.sent < 0.16)) return;
    this.sentSweep = sweep;
    this.sent = time;
    net.net.sendEvent(streetFrame(pos,traffic,peds,cyclists,time));
  }
  covers(type, s, pos) {
    const f = this.frame;
    return f && !f.sets[type].has(s.key) && dist2(pos,f)<(Math.max(0,f.radius-8))**2;
  }
  // Apply once on receipt, before physics and render. Local simulation keeps
  // running between packets and takes over immediately if the peer leaves.
  reconcile(sys,type,wt,pos) {
    const f = this.frame;
    if (!f || sys._lastStreet === f) return;
    sys._lastStreet = f;
    const map = f.sets[type];
    const remove = (s,b) => this.covers(type,s,b);
    const ghosts = type===0 ? new Map() : null;
    if (type === 0) {
      for (const s of sys._ghosts) if (s.fixed) ghosts.set(s.key,s);
      for (const b of sys.cars) {
        const s = b.ai;
        if (!eligible(s)) continue;
        // Preserve the actual vehicle through a trip rollover. Its slot
        // changes name for the next generation while this one drives on.
        if (!s.ghost && map.has(s.key+'#g'+s.gen)) {
          sys._toGhost(s,1);
        }
        if (remove(s,b)) {
          sys._detach(s);
          if (s.ghost) sys._ghosts.delete(s);
        } else if (s.ghost) ghosts.set(s.key,s);
      }
    } else {
      const bodies = type===1 ? sys.peds : sys.riders;
      for (let i=bodies.length-1;i>=0;i--) {
        const b=bodies[i], s=type===1 ? b.sch : b.s;
        if (s && !b.ghost && (type===2 || b.state==='walk') && remove(s,b)) sys._drop(i);
      }
    }
    // Give the few visible late-joiners priority over the outlying
    // schedules a cold client would otherwise build first.
    let budget = type === 1 ? 18 : 5;
    for (const [key,m] of map) {
      if (dist2(m,pos)>340**2) continue;
      let s = sys._pool.get(key) || ghosts?.get(key);
      if (!s && budget>0) {
        const match = /^(-?\d+,-?\d+)\/(-?\d+)(?:#g(\d+))?$/.exec(key);
        if (!match) continue;
        const cell = match[1], k = +match[2];
        if (type===0) {
          s=sys.streetSchedule(key,cell,k,m.gen,wt,match[3]);
        } else {
          const c = sys._cells.get(cell);
          if (!c || k<0 || k>=sys._slots(c) || key!==cell+'/'+k || (type===2 && sys._dud.get(key)>wt)) continue;
          sys._birth(key,c,k,wt);
          s=sys._pool.get(key);
        }
        budget--;
      }
      if (!s || s.gen !== m.gen || s.held || s.stolen) continue;
      if (type === 0) {
        if (!eligible(s) || !s.route?.length || sys._standIn.get(key)?.car) continue;
        s.dead=0;
        if (!s.car) {
          sys._nomTo(s,wt);
          const pose = sys._nomPose(s,wt);
          if (!pose || (!s.ghost && !s.fixed && dist2(pose,m)>400**2)) continue;
          sys._attach(s,wt,pose);
        }
        if (Math.abs(s.sy-m.y)>40 || (!s.ghost && !s.fixed && dist2(s.car,m)>400**2)) continue;
        const offset = (s.fixed?.startCall ?? -1) - m.first;
        const stop = m.stop-offset;
        if (!offset) sys._setRendered(s,m.arc);
        s.bArc=s.sR;
        s.tI=s.ri;
        s.tSeg=0;
        if (s.stops && (m.stop===-1 || (stop>=0 && stop<s.stops.length))) {
          if (m.stop>=0) s.stand=stop;
          s.atStop=m.stop===-1 ? -1 : stop;
          s.standT=m.stand;
        }
        s.motion=m;
      } else {
        const b=s.body || sys._attach(s,wt);
        if (type===1 && b.state==='walk') { b.rush=m.arc; b.motion=m; }
        if (type===2) { b.arc=m.arc; b.v=m.v; b.motion=m; }
      }
    }
  }
}

export function followCar(p,car,wt) {
  const m=p.motion;
  if (!m || wt-m.time>0.6 || !eligible(p)) return;
  const ds=m.v*Math.max(0,Math.min(0.35,wt-m.time));
  const b=p.body;
  b.x=p.px=p.sx=car.x=m.x-Math.sin(m.h)*ds;
  b.z=p.pz=p.sz=car.z=m.z-Math.cos(m.h)*ds;
  p.py=p.sy=car.y=m.y;
  b.heading=p.ph=p.sh=car.heading=m.h;
  b.speed=car.speed=m.v;
}
