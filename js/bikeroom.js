// The relay already broadcasts opaque player state. Bicycles travel outside
// veh, which would otherwise claim a car seat and spawn a network car.
// One version per machine. A mount and a park each advance it. The smaller
// uid breaks a simultaneous claim. Re-advertise one parked change per packet
// for late arrivals, never the city's entire stock of parked bikes.
import { BIKES } from './bikemodel.js';
import { makeCyclePose } from './cycle-pose.js';
import { MX, YZ } from './motocross/spec.js';
import { makeMotoPose, releaseRider } from './motocross/rider.js';
import { helmet } from './motocross/helmet.js';
import { spawnedBike, trackBikes } from './bike-spawn.js';
import { expired, newLife, validLife } from './world-repairs.js';
import { nowMs } from './worldclock.js';
import { RearSeat, sitBehind } from './motocross/passenger.js';

export function poseBike(c, b, dt = 0, speed = b.v ?? 0) {
  const mx = b.type === MX;
  if (b.rider !== c || b.riderType !== b.type) {
    releaseRider(c);
    b.rider = c;
    b.riderType = b.type;
    helmet(c, b.type === MX);
    c.actStop?.();
    b.ridePose = mx ? makeMotoPose(c) : makeCyclePose(c,BIKES[b.type]);
    b.scale = c.group.scale.y * -c.parts.kneeL.position.y / 0.415;
  }
  // Walking or seat transitions can overwrite the base on a mounted
  // character. Never mix idle arm gestures back into a hand on a grip.
  if (c.human && c.state.kind!=='proc') c.sitPose(1,1,true);
  c.group.position.set(b.x, b.y, b.z);
  c.group.rotation.set(b.pitch, b.heading, -b.roll, 'YXZ');
  if (mx) {
    b.ridePose(b, dt, speed);
    c.fist?.(.76);
  } else b.ridePose(b.steer,b.stand,b.crank,b.roll);
}

export function standUp(c, h) {
  releaseRider(c);
  helmet(c, false);
  c.group.rotation.set(0, h, 0, 'XYZ');
  c.actStop?.();
  c.standPose();
}

const round = x => Math.round(x * 1000) / 1000;
const key = b => [b.id, b.rev, b.type, b.paint];
function valid(a) {
  return Array.isArray(a) && a.length === 10 && typeof a[0] === 'string'
    && a[0].length <= 50 && Number.isInteger(a[2])
    && (a[2] !== MX || a[3] === YZ.paint)
    && (spawnedBike(a[0], a[2]) || (a[2] === MX ? trackBikes.some(b => b.id === a[0])
      : [0, 1, 2].includes(a[2]) && /^rack:-?\d+:-?\d+$/.test(a[0])))
    && Number.isSafeInteger(a[1]) && a[1] > 0 && a[1] < 1e9
    && Number.isInteger(a[3]) && a[3] >= 0 && a[3] <= 0xffffff
    && a.slice(4).every(v => Number.isFinite(v) && Math.abs(v) < 1e6);
}

function parkedPacket(o) {
  const a=[...key(o),round(o.x),round(o.y),round(o.z),round(o.heading),round(o.crank),round(o.pitch)];
  if (o.spawnLife) a.push(o.spawnLife);
  return a;
}

function validPark(a) {
  return Array.isArray(a) && (spawnedBike(a[0])
    ? a.length===11 && validLife(a[10]) && valid(a.slice(0,10))
    : valid(a));
}

export class BikeRoom {
  constructor() {
    this.rear = new RearSeat(this);
    this.parked = new Map();
    this.taken = new Map();
    this.own = [];
    this.next = 0;
  }

  share(changes) {
    this.changes=changes;
    changes.register('bike',(id,a)=>a.length ? a[0]===id && validPark(a) : spawnedBike(id),
      (id,a)=>a.length ? this.receive(a) : this.parked.delete(id));
  }

  receive(a) {
    if (!validPark(a)) return;
    const [id,rev,type,paint,x,y,z,heading,crank,pitch,spawnLife]=a;
    const previous=this.parked.get(id);
    if (previous ? previous.rev>=rev : this.parked.size>=4096) return;
    this.parked.set(id,{id,rev,type,paint,x,y,z,heading,crank,pitch,
      steer:0,roll:-.08,spin:0,scale:.9,lit:false,spawnLife});
  }

  park(b) {
    // Timed spawns travel only through the stamped ledger. An old periodic
    // packet could otherwise resurrect a bike after its removal.
    if (!b.spawnLife) {
      if (!this.own.includes(b.id)) this.own.push(b.id);
      this.next = this.own.indexOf(b.id);
    }
    this.parked.set(b.id, b);
    this.changes?.put('bike',b.id,parkedPacket(b));
  }

  expireSpawns(player, active, now=nowMs()) {
    for (const [id,b] of this.parked) {
      const life=b.spawnLife;
      if (!life) continue;
      if (active?.id===id || this.taken.has(id)) {
        life.used=true;
        life.away=null;
      } else if (expired(life,b,player,this.changes?.net.remotes,now)) {
        this.parked.delete(id);
        this.changes?.put('bike',id,[]);
      }
    }
  }

  packet(b) {
    const data = {};
    this.rear.packet(data,b);
    if (b?.pillion) b = null;
    if (b) data.bike = [...key(b), round(b.pitch), round(b.roll), round(b.steer),
      round(b.crank % (2 * Math.PI)), round(b.stand), round(b.cadence)];
    if (b?.type === MX && b.brake > .05) data.bikeBrake = true;
    if (this.own.length) {
      const o = this.parked.get(this.own[this.next++ % this.own.length]);
      if (o && o !== b && !this.taken.has(o.id))
        data.bikePark = parkedPacket(o);
    }
    return data;
  }

  sync(peers, active, uid) {
    if (peers && this.changes) for (const [id,r] of this.taken) {
      if (peers.has(r.uid) || !r.mount) continue;
      const [,rev,type,paint,pitch,,,crank]=r.mount;
      const a=[id,rev+1,type,paint,r.x,r.y,r.z,r.h,crank,pitch];
      if (spawnedBike(id)) {
        const life=this.parked.get(id)?.spawnLife ?? newLife();
        a.push({...life,used:true,away:null});
      }
      if (validPark(a)) { this.receive(a); this.changes.put('bike',id,a); }
    }
    this.taken.clear();
    if (!peers) return false;
    for (const r of peers.values()) {
      if (r.bikePacket === r.state) continue;
      r.bikePacket = r.state;
      if (!spawnedBike(r.state?.bikePark?.[0])) this.receive(r.state?.bikePark);
      const m = r.state?.bike;
      r.mount = !r.state?.veh && valid(m) && m.slice(4, 7).every(v => Math.abs(v) < 1)
        && (m[2] === MX ? m[7] >= 0 && m[7] <= 1 && m[9] === 0 : Math.abs(m[7]) < 7)
        && m[8] >= 0 && m[8] <= 1 && m[9] >= 0 && m[9] <= 40 ? m : null;
    }
    for (const [peer, r] of peers) {
      const m = r.mount;
      if (!m || m[1] <= (this.parked.get(m[0])?.rev ?? 0)) continue;
      const old = this.taken.get(m[0]);
      if (old && (old.mount[1] > m[1] || (old.mount[1] === m[1] && old.uid < peer))) continue;
      if (active?.id === m[0] && (active.rev > m[1] || (active.rev === m[1] && uid < peer))) continue;
      this.taken.set(m[0], r);
    }
    return !!active && (this.taken.has(active.id) || (this.parked.get(active.id)?.rev ?? 0) > active.rev);
  }

  pose(r, dt) {
    if (r.backSeat) {
      if (r.state.back && !r.state.veh && !r.mount && !r.state.water) return true;
      standUp(r.cit,r.h);
      r.backSeat = r.seated = false;
    }
    const m = r.mount;
    if (!m || this.taken.get(m[0]) !== r) {
      if (r.cycle) { standUp(r.cit, r.h); r.cycle = null; }
      return false;
    }
    const [id, rev, type, paint, pitch, roll, steer, crank, stand, cadence] = m;
    const b = r.cycle ??= { spin: 0, crank, x: r.x, z: r.z };
    const ds = Math.hypot(b.x - r.x, b.z - r.z);
    const decay = b.id === id ? Math.exp(-22 * dt) : 0;
    b.id = id; b.rev = rev; b.type = type; b.paint = paint;
    b.x = r.x; b.y = r.y; b.z = r.z; b.heading = r.h;
    b.stand = stand; b.pitch = pitch;
    b.lit = true;
    b.brake = type === MX && r.state.bikeBrake === true ? 1 : 0;
    b.roll = roll + ((b.roll ?? roll) - roll) * decay;
    b.steer = steer + ((b.steer ?? steer) - steer) * decay;
    const delta = crank - b.crank;
    if (type === MX) b.crank = crank;
    else b.crank += cadence * dt + Math.atan2(Math.sin(delta), Math.cos(delta)) * Math.min(1, dt * 9);
    poseBike(r.cit, b, dt, dt > 0 ? ds / dt : 0);
    b.spin += ds / ((type === MX ? YZ : BIKES[type]).wheelR * b.scale);
    r.seated = false;
    return true;
  }

  passengers(peers, poseWeapon) {
    for (const r of peers.values()) {
      if (!r.cit || !r.near || (!r.state?.back && !r.backSeat)) continue;
      const b = this.rear.resolve(r);
      if (!b) {
        if (r.backSeat) {
          helmet(r.cit,false);
          if (!r.state?.down) standUp(r.cit,r.h);
          r.backSeat = r.seated = false;
        }
        continue;
      }
      r.hands?.restore();
      r.hands?.hide();
      sitBehind(r.cit,b);
      r.x=b.x; r.y=b.y; r.z=b.z; r.h=b.heading; r.tagY=b.y+2;
      r.backSeat = r.seated = true;
      poseWeapon?.(r);
    }
  }
}
