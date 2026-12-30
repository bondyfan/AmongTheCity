// The shared timetable alone misses temporary queues, unscheduled stops and
// people outside the other camera's cone. The longest-connected player on the
// street supplies motion samples. Only known local schedules can gain a body.
// No remote models, route definitions, player cars or account data on this lane.
import { readFright, writeFright } from './pedestrian-gunfire.js';
import { readPasses, writePasses } from './street-pass.js';

// Leave space for the actual street around a listener (the same 96 m as
// roomFocus). A third player outside the disk cannot silence a closer pair.
const RANGE = 265, REACH = RANGE-8, LIMIT = 192;
const MAX_BYTES = 14*1024-128; // reserve the event envelope, region and sender
const encoder = new TextEncoder();
const distance = a => a[3]**2+a[4]**2;
const q = n => Math.round(n * 100);
const dist2 = (a,b) => (a.x-b.x)**2 + (a.z-b.z)**2;
const before = (a,b) => a.joined < b.joined || (a.joined === b.joined && a.uid < b.uid);
const trip = (key,gen) => key.replace(/#g-?\d+$/, '')+'#g'+gen;
const eligible = p => p && !p.stolen;

function sourceFor(group,viewer) {
  // Keep the full overlap available to a lone pair farther apart. Where
  // several people share a corner, the sender must also cover the queue.
  const close=group.some(p=>p!==viewer && dist2(p,viewer)<=96**2);
  const reach=close ? RANGE-96 : REACH;
  let first=viewer;
  for (const p of group) if (dist2(p,viewer)<=reach**2 && before(p,first)) first=p;
  return first;
}

function validRow(a) {
  if (!Array.isArray(a) || a.length !== (a[0]===0 ? 12 : 8)) return false;
  const [type,key,gen,dx,dz,h,v,arc,y,stop,stand,first]=a;
  for (let i=2;i<a.length;i++) if (!Number.isSafeInteger(a[i])) return false;
  if (!Number.isInteger(type) || type<0 || type>2 || typeof key!=='string' || !key || key.length>72 ||
      dx*dx+dz*dz>(RANGE*100)**2 || Math.abs(h)>640 || Math.abs(v)>[9000,1400,2700][type] ||
      Math.abs(arc)>2000000 || (type===1 && Math.abs(arc)>6000)) return false;
  return type!==0 || (Math.abs(y)<=400000 && stop>=-1 && stop<=500 && first>=-1 && first<=500 &&
    stand>=0 && stand<=6000 && (!key.includes('#g') || key===trip(key,gen)));
}

// Removing a single distant pedestrian does not truncate the car disk. Never
// treat an omitted car as proof of absence, even on a tie at the cut.
function truncate(f,n) {
  for (const row of f.rows.splice(n)) {
    const r=Math.max(0,Math.floor(Math.sqrt(distance(row))/100)-1);
    f.radius=Math.min(f.radius,r);
    if (!row[0]) f.carRadius=Math.min(f.carRadius,r);
  }
  for (const name of ['indicators','impacts','drivers','fright','passes']) {
    if (f[name]) f[name]=f[name].filter(a=>a[0]<n && (name!=='passes' || a[1]<n));
  }
}

function fit(frame) {
  const size=()=>encoder.encode(JSON.stringify(frame)).byteLength;
  let bytes=size();
  for (const name of ['inside','talk','fright','boats']) {
    if (bytes<=MAX_BYTES) return frame;
    if (frame[name]) { delete frame[name]; bytes=size(); }
  }
  while (bytes>MAX_BYTES && frame.rows.length) {
    truncate(frame,Math.floor(frame.rows.length*MAX_BYTES/bytes));
    bytes=size();
  }
  return frame;
}

export function streetFrame(pos, traffic, peds, cyclists, time) {
  const x = Math.round(pos.x), z = Math.round(pos.z);
  const rows = [];
  const frame={type:'street',time,x,z,radius:RANGE,carRadius:RANGE,rows};
  const collisions=new Map(), indicators=new Map(), drivers=new Map(), priority=new Set();
  const speeds = [90,14,27], passing=[];
  function add(type, s, b, speed, arc) {
    const dx = q(b.x-x), dz = q(b.z-z);
    if (dx*dx + dz*dz > (RANGE*100)**2) return;
    const heading = Math.atan2(Math.sin(b.heading), Math.cos(b.heading));
    const max = speeds[type];
    const row = [type,s.key,s.gen,dx,dz,q(heading),q(Math.min(max,Math.max(-max,speed))),q(arc)];
    if (!type) row.push(q(b.y),s.atStop ?? -1,q(Math.max(0,Math.min(60,s.standT || 0))),s.fixed?.startCall ?? -1);
    // A partially initialised body must not poison the entire street. The
    // rest are still useful poses, but absence is no longer conclusive.
    if (!validRow(row)) {
      frame.radius=0;
      if (!type) frame.carRadius=0;
      return;
    }
    if (!type && (s.wreck || s.shotQueue || s.pass?.moving || s.gunfire?.until>time)) priority.add(row);
    if (!type && s.pass?.moving && s.pass.hull?.driver?.dead) passing.push([row,s.pass]);
    if (!type && b.driver?.hp<100) drivers.set(row,b.driver.dead ? 0 : Math.max(1,Math.round(b.driver.hp)));
    if (!type && (s.wreck || b._rammedT>0)) collisions.set(row,s.wreck?-1:q(b._rammedT));
    if (!type && b.blink) indicators.set(row,b.blink);
    rows.push(row);
  }
  for (const b of traffic.cars) if (eligible(b.ai)) add(0,b.ai,b,b.speed,b.ai.sR);
  for (const b of peds.peds) if (b.sch && b.state === 'walk') add(1,b.sch,b,b.speed,b.rush);
  for (const b of cyclists?.riders ?? []) if (b.s && !b.ghost) add(2,b.s,b,b.v,b.arc);
  // Keep the entire queue together in a crowd, including new arrivals.
  if (rows.length>128) rows.sort((a,b)=>priority.has(b)-priority.has(a) ||
    (a[0]!==0)-(b[0]!==0) || distance(a)-distance(b));
  if (rows.length>LIMIT) truncate(frame,LIMIT);
  if (indicators.size) frame.indicators=rows.flatMap((r,i)=>indicators.has(r)?[[i,indicators.get(r)]]:[]);
  if (collisions.size) frame.impacts=rows.flatMap((r,i)=>collisions.has(r)?[[i,collisions.get(r)]]:[]);
  if (drivers.size) frame.drivers=rows.flatMap((r,i)=>drivers.has(r)?[[i,drivers.get(r)]]:[]);
  if (passing.length) writePasses(frame,passing);
  writeFright(frame,rows,peds,time);
  return frame;
}

export function readStreet(ev, peer, now) {
  if (!peer || !Number.isFinite(ev.time) || ev.time < now-1 || ev.time > now+0.25 ||
      !Number.isInteger(ev.x) || !Number.isInteger(ev.z) || !(dist2(peer,ev) < 100**2) ||
      !Number.isInteger(ev.radius) || ev.radius < 0 || ev.radius > RANGE ||
      !Array.isArray(ev.rows) || ev.rows.length > LIMIT) return null;
  const trips = new Map();
  const sets = [new Map(),new Map(),new Map()];
  for (const a of ev.rows) {
    if (!validRow(a)) return null;
    const [type,key,gen,dx,dz,h,v,arc,y,stop,stand,first] = a;
    if (sets[type].has(key) && (type || sets[type].get(key).gen!==gen)) return null;
    if (!type) {
      const id=trip(key,gen);
      // Older senders could include the original slot as well as its
      // overtime alias. Resolve that one conflict without losing the crowd.
      if (trips.has(id)) {
        if (key!==id) continue;
        sets[0].delete(trips.get(id));
      }
      trips.set(id,key);
    }
    sets[type].set(key,{gen,x:ev.x+dx/100,z:ev.z+dz/100,h:h/100,v:v/100,arc:arc/100,
      y:y/100,stop,stand:stand/100,first,time:ev.time,from:ev.from});
  }
  if (Array.isArray(ev.indicators) && ev.indicators.length<=ev.rows.length) {
    for (const pair of ev.indicators) {
      if (!Array.isArray(pair)) continue;
      const [i,side]=pair,a=Number.isInteger(i) && ev.rows[i];
      if (a?.[0]!==0 || (side!==1 && side!==-1)) continue;
      const m=sets[0].get(a[1]);
      if (m && m.gen===a[2]) m.blink=side;
    }
  }
  if (Array.isArray(ev.impacts) && ev.impacts.length<=ev.rows.length) {
    for (const pair of ev.impacts) {
      if (!Array.isArray(pair)) continue;
      const [i,t]=pair,a=Number.isInteger(i) && ev.rows[i];
      if (a?.[0]!==0 || !Number.isInteger(t) || t< -1 || t>600) continue;
      const m=sets[0].get(a[1]);
      if (m && m.gen===a[2]) m.impact=t;
    }
  }
  if (Array.isArray(ev.drivers) && ev.drivers.length<=ev.rows.length) {
    for (const pair of ev.drivers) {
      if (!Array.isArray(pair)) continue;
      const [i,hp]=pair,a=Number.isInteger(i) && ev.rows[i];
      if (a?.[0]!==0 || !Number.isInteger(hp) || hp<0 || hp>99) continue;
      const m=sets[0].get(a[1]);
      if (m && m.gen===a[2] && (hp || m.impact===-1)) m.hp=hp;
    }
  }
  readFright(ev,sets[1]);
  readPasses(ev,sets[0]);
  const carRadius=Number.isInteger(ev.carRadius) && ev.carRadius>=ev.radius && ev.carRadius<=RANGE ? ev.carRadius : ev.radius;
  return {sets,trips,boats:ev.boats,inside:ev.inside,talk:Array.isArray(ev.talk),x:ev.x,z:ev.z,radius:ev.radius,carRadius,time:ev.time,from:ev.from};
}

export class StreetRoom {
  // The shooter may be the only peer with this trip attached. Offer just
  // that hull on the region/distance-filtered lane until the source sees
  // it. A report alone never creates a death or moves an existing car.
  reports=new Map();
  missing=new Map();
  reportWreck(c,time) {
    if (this.reports.size>=12) this.reports.delete(this.reports.keys().next().value);
    this.reports.set(c.ai.trip,{c,until:time+2});
  }
  expectWreck(id,from,time) {
    if (this.missing.size>=12) this.missing.delete(this.missing.keys().next().value);
    this.missing.set(id,{from,until:time+2});
  }
  receive(ev,net,now) {
    if (!Number.isFinite(ev.time)) return;
    if (ev.report || ev.from!==this.source) {
      if (!this.missing.size || !ev.drivers || (ev.report && ev.rows?.length>12)) return;
      const f=readStreet(ev,net.remotes.get(ev.from),now);
      if (f) for (const [id,p] of this.missing) {
        const key=f.trips.get(id), m=f.sets[0].get(key);
        if (p.from===ev.from && m?.hp===0 && m.impact===-1 && (!p.m || m.time>p.m.time)) {
          p.key=key; p.m=m;
        }
      }
      return;
    }
    if (this.frame && ev.time<=this.frame.time) return;
    const frame = readStreet(ev,net.remotes.get(ev.from),now);
    if (frame) {
      this.frame = frame;
      for (const id of this.reports.keys())
        if (frame.sets[0].get(frame.trips.get(id))?.hp===0) this.reports.delete(id);
      if (now-frame.time<.6) this.chat?.hear(ev.talk);
    }
  }
  // Elect by server arrival order, independently in each area. A pair in Brno
  // shares traffic even while the world host is in Pardubice or on Mahé.
  begin(net,pos,now) {
    // The WELCOME ping can sit behind the initial city load for seconds.
    // Take two bounded samples once traffic is running, before the next
    // 25 s heartbeat. The clock still chooses the lowest round-trip time.
    const joined=net?.net?.joined;
    if (Number.isFinite(joined) && this.clockJoin!==joined) {
      this.clockJoin=joined;
      this.clockCheck=now+1.5;
      net.net._pingOnce?.();
    } else if (Number.isFinite(joined) && now>=this.clockCheck) {
      this.clockCheck=Infinity;
      net.net._pingOnce?.();
    }
    if (!net?.remotes.size) {
      this.source = this.frame = this.publish = null;
      this.missing.clear();
      this.reports.clear();
      return;
    }
    const me = {uid:net.uid, joined:net.net.joined, x:pos.x, z:pos.z};
    const group = [me];
    for (const r of net.remotes.values()) {
      if (!Number.isFinite(r.state?.joined) || dist2(r,pos) > (2*REACH)**2) continue;
      const p = {uid:r.uid,joined:r.state.joined,x:r.x,z:r.z};
      group.push(p);
    }
    const first=sourceFor(group,me);
    this.source = first === me ? null : first.uid;
    for (const [id,p] of this.reports) if (!this.source || now>p.until || p.c.ai?.trip!==id) this.reports.delete(id);
    for (const [id,p] of this.missing) if (now>p.until || !net.remotes.has(p.from)) this.missing.delete(id);
    if (this.frame && (this.frame.from !== this.source || now-this.frame.time > 0.85)) this.frame = null;
    this.publish=group.some(r=>r!==me && dist2(me,r)<=REACH**2 && sourceFor(group,r)===me);
  }
  end(net,pos,traffic,peds,cyclists) {
    if (!this.publish) {
      if (this.chat) this.chat.pending.length=0;
      if (!this.reports.size) return;
    }
    const time = traffic.now();
    // Send just after each shared quarter-second population update. A
    // free-running timer could report an empty slot just before a rider
    // appeared and leave the other player waiting for the next packet.
    const sweep = (cyclists?.enabled && cyclists._streetSweep != null)
      ? cyclists._streetSweep : Math.floor(time * 4);
    if (time >= this.sent && (sweep === this.sentSweep || time-this.sent < 0.16)) return;
    this.sentSweep = sweep;
    this.sent = time;
    if (!this.publish) {
      const cars=Array.from(this.reports.values(),p=>p.c);
      const report=streetFrame(pos,{cars},{peds:[]},null,time);
      report.radius=report.carRadius=0;
      report.report=1;
      if (report.rows.length) net.net.sendEvent(report);
      return;
    }
    const frame=streetFrame(pos,traffic,peds,cyclists,time);
    if (this.water) frame.boats=this.water.packet();
    if (this.residents) {
      const inside=this.residents.packet(frame.x,frame.z);
      if (inside.length && (frame.rows.length<155 || JSON.stringify(frame).length<13000)) frame.inside=inside;
    }
    if (this.chat?.enabled) frame.talk=this.chat.pending.splice(0);
    net.net.sendEvent(fit(frame));
  }
  tracks(s) {
    const f=this.frame;
    if (!f || !s.motion) return false;
    const key=f.trips.get(s.trip);
    if (key) return f.sets[0].get(key)===s.motion;
    // A partial update is not a handover. Let the previous pose finish
    // its short lease, never past the next owner or a complete absence.
    return f.from===s.motion.from && f.time-s.motion.time<.6 && !this.covers(0,s,s.motion);
  }
  covers(type, s, pos) {
    const f = this.frame;
    if (!f) return false;
    const present = type ? f.sets[type].get(s.key)?.gen===s.gen : f.trips.has(s.trip || trip(s.key,s.gen));
    const radius=type ? f.radius : f.carRadius ?? f.radius;
    return !present && dist2(pos,f)<(Math.max(0,radius-8))**2;
  }
  // Apply once on receipt, before physics and render. A tracked car follows
  // the sample until it expires or the source leaves.
  reconcile(sys,type,wt,pos) {
    const f = this.frame;
    if (!type) for (const [id,p] of this.missing) {
      if (sys._liveTrips.has(id)) { this.missing.delete(id); continue; }
      if (!p.m || wt-p.m.time>.6 || dist2(pos,p.m)>RANGE**2 || sys.sharedDriverHealth?.(id)!==0) continue;
      const s=schedule(sys,p.key,p.m,wt,true);
      if (s && adopt(sys,s,p.m,wt)) this.missing.delete(id);
    }
    if (!f || sys._lastStreet === f) return;
    sys._lastStreet = f;
    const map = f.sets[type];
    const remove = (s,b) => this.covers(type,s,b);

    if (type === 0) {
      for (const b of sys.cars) {
        const s = b.ai;
        if (!eligible(s)) continue;
        // Preserve the actual vehicle through a trip rollover. Its slot
        // changes name for the next generation while this one drives on.
        if (!s.ghost && map.has(s.key+'#g'+s.gen)) {
          sys._toGhost(s,1);
        }
        if (remove(s,b) && !(b._rammedT>0) && !this.reports.has(s.trip)) {
          sys._detach(s);
          if (s.ghost) sys._ghosts.delete(s);
        }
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
      if (!type) {
        const s=schedule(sys,key,m,wt,budget>0);
        if (!s) continue;
        if (!s.car) budget--;
        adopt(sys,s,m,wt);
        continue;
      }
      let s=sys._pool.get(key);
      if (!s && budget>0) {
        const match=/^(-?\d+,-?\d+)\/(-?\d+)$/.exec(key);
        if (!match) continue;
        const cell=match[1], k=+match[2], c=sys._cells.get(cell);
        if (!c || k<0 || k>=sys._slots(c) || key!==cell+'/'+k || (type===2 && sys._dud.get(key)>wt)) continue;
        sys._birth(key,c,k,wt);
        s=sys._pool.get(key);
        budget--;
      }
      if (!s || s.gen!==m.gen || s.held || s.stolen) continue;
      if (!s.body && sys.sharedHealth) {
        sys.sharedHealth(s);
        if (s.held) continue;
      }
      const b=s.body || sys._attach(s,wt);
      if (!b) continue;
      if (type===1 && b.state==='walk') { b.rush=m.arc; b.motion=m; }
      if (type===2) { b.arc=m.arc; b.v=m.v; b.motion=m; }
    }
    if (!type) for (const [id,key] of f.trips) {
      const m=map.get(key);
      if (!m.pass) continue;
      const s=sys._liveTrips.get(id);
      if (s?.motion!==m) continue;
      const hull=sys._liveTrips.get(m.pass.trip)?.car;
      s.pass={...m.pass,hull,id:hull};
    }
  }
}

// Resolve both spellings before considering a birth. A delayed base slot
// must never replace a different generation, even after an authority change.
function schedule(sys,key,m,wt,allowBirth) {
  const id=trip(key,m.gen), live=sys._liveTrips.get(id);
  if (live) return live;
  const base=key.replace(/#g-?\d+$/,''), slot=sys._pool.get(base);
  if (slot?.gen===m.gen) {
    if (slot.stolen || slot.held) return;
    return slot;
  }
  if (!allowBirth || (slot && key===base)) return;
  const match=/^(-?\d+,-?\d+)\/(-?\d+)(?:#g(-?\d+))?$/.exec(key);
  if (!match) return;
  const wreck=m.hp===0 && m.impact===-1 && sys.sharedDriverHealth?.(id)===0;
  return sys.streetSchedule(key,match[1],+match[2],m.gen,wt,match[3],wreck);
}

function adopt(sys,s,m,wt) {
  if (!eligible(s) || s.held || !s.route?.length) return false;
  s.dead=0;
  if (!s.car) {
    sys._nomTo(s,wt);
    const pose=sys._nomPose(s,wt);
    if (!pose || (!s.ghost && !s.fixed && dist2(pose,m)>400**2)) return false;
    sys._attach(s,wt,pose,m);
    if (!s.car) return false;
  }
  const car=s.car;
  if (Math.abs(s.sy-m.y)>40 || (!s.ghost && !s.fixed && dist2(car,m)>400**2)) return false;
  if (m.hp!=null && m.hp<(car.driver?.hp??100)) sys.driverHealth(car,m.hp,undefined,true);
  if (car.driver?.dead) {
    if (m.impact!==-1) return false;
    car.driver.gasTime=0;
  }
  const offset=(s.fixed?.startCall ?? -1)-m.first, stop=m.stop-offset;
  if (!offset) sys._setRendered(s,m.arc);
  s.bArc=s.sR;
  s.tI=s.ri;
  s.tSeg=0;
  if (s.stops && (m.stop===-1 || (stop>=0 && stop<s.stops.length))) {
    if (m.stop>=0) s.stand=stop;
    s.atStop=m.stop===-1 ? -1 : stop;
    s.standT=m.stand;
  }
  if (m.impact===-1 && !s.wreck) sys._wreck(s);
  else if (s.wreck && m.impact!==-1 && !car.driver?.dead && !(car._rammedT>0)) {
    // A speculative local collision cannot leave a permanent obstacle
    // underneath an authoritative moving vehicle.
    s.wreck=0;
    const base=s.trip.replace(/#g-?\d+$/,'');
    if (sys._standIn.get(base)===s) sys._standIn.delete(base);
  }
  if (m.impact>0) car._rammedT=m.impact/100;
  else if (s.motion?.impact>0 || m.impact===-1) car._rammedT=0;
  s.pass=s.footWait=null;
  s.motion=m;
  // Install the hull before obstacle collection. _absorbHits must not turn
  // a network correction into another collision or shove.
  if (!(car._rammedT>0 && !m.impact)) {
    followCar(s,car,wt);
    s.rx=car.x; s.rz=car.z; s.rh=car.heading; s.rv=car.speed;
  }
  return true;
}

export function followCar(p,car,wt) {
  const m=p.motion;
  if (!m || wt-m.time>0.6 || !eligible(p) || (car._rammedT>0 && !m.impact)) return;
  const ds=m.v*Math.max(0,Math.min(m.impact ? .35 : .5,wt-m.time));
  const b=p.body;
  b.x=p.px=p.sx=car.x=m.x-Math.sin(m.h)*ds;
  b.z=p.pz=p.sz=car.z=m.z-Math.cos(m.h)*ds;
  p.py=p.sy=car.y=m.y;
  b.heading=p.ph=p.sh=car.heading=m.h;
  car.blink=m.blink ?? 0;
  b.speed=car.speed=m.v;
}
