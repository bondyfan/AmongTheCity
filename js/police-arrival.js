// Final approach to a slow target. Keep the chosen road through bends.
// Once lined up, stop along the car's own heading, even in the opposite lane.
import { projectArc, laneAt } from './ailane.js';
import { cornerR } from './aidriver.js';
import { sameLevel } from './levelsep.js';
import { advance } from './patrol-drive.js';
import { bodyGap } from './traffic-clearance.js';

export const ARRIVE_V = 3; // m/s, shared with the officers' return to the car
export const DEPLOY_R = 26;
const point = {};
const ahead = (u,x,z) => (u.x-x)*Math.sin(u.heading)+(u.z-z)*Math.cos(u.heading);
const junction = n => n?.deg >= 3 || n?.out?.length >= 3;
const PULL_UP_R = 30, RECOVER_R = 45;
const TANK_GAP = 19;

function extent(car, h) {
  const angle = (car.heading ?? h)-h;
  return (Math.abs(Math.cos(angle))*(car.len ?? 4.6) + Math.abs(Math.sin(angle))*(car.wid ?? 1.8))/2;
}

function gap(u,P) {
  if (u.kind === 'tank') return TANK_GAP;
  return P.car ? u.len/2 + extent(P.car,u.heading) + 3.2 : 10;
}

// Follow a warned driver on the road. Compare the distance both vehicles
// would travel under braking, including an immediate full pedal by the player.
// The gap grows by a second of travel at speed and meets the pull-up gap at rest.
export function warningSpeed(u,P,d) {
  if ((!u.sees && !u.release && d>20) || !sameLevel(u.y,P.y,d)) return Infinity;
  const forward = ahead(u,P.x,P.z);
  if (forward<=0) return Infinity;
  const side = (P.x-u.x)*Math.cos(u.heading)-(P.z-u.z)*Math.sin(u.heading);
  const angle = P.heading-u.heading;
  const speed = P.car.speed ?? 0;
  const along = speed*Math.cos(angle);
  const width = u.wid/2 + extent(P.car,u.heading+Math.PI/2) + .55;
  if (Math.abs(side)>width) {
    // Let an oncoming car in its own lane pass. Yield if the paths cross.
    const closing = u.speed-along;
    if (closing<=0) return Infinity;
    const time = Math.min(2.5,forward/closing);
    if (Math.abs(side-speed*Math.sin(angle)*time)>width) return Infinity;
  }
  const room = Math.max(0,forward-gap(u,P));
  const lead = Math.max(0,along);
  const safe = Math.sqrt(2*10*(room+lead*lead/(2*18)));
  return Math.min(safe,lead*.2+room*.8);
}

// If the intended stop straddles the crossing, pull up before the junction.
// A player farther down a side street needs the actual turn first.
function beforeCrossing(u,left) {
  const n = u.edge?.b;
  if (!junction(n)) return left;
  const line = ahead(u,n.x,n.z);
  const buffer = u.len/2 + (u.edge.road?.w ?? 8)/2 + 1;
  if (line > 0 && Math.abs(line-left)<buffer) return line-buffer;
  return left;
}

export function approach(u,P,d) {
  if (!u.sees || !sameLevel(u.y,P.y,d)) return null;
  const standOff = gap(u,P);
  let left = d-standOff;
  let pullUp = false;
  const forward = ahead(u,P.x,P.z);
  if (d <= PULL_UP_R || (d<=RECOVER_R && forward<0)) {
    const arc = projectArc(u.path,u.index,u.s,P.x,P.z,u.heading,d+12,0);
    const stop = Math.max(u.s,arc-standOff);
    const q = laneAt(u.path,u.index,u.seg,stop,u.laneOff,point,cornerR(u.len));
    const alignment = -q.dx*Math.sin(u.heading)-q.dz*Math.cos(u.heading);
    const lateral = Math.abs((q.x-u.x)*Math.cos(u.heading)-(q.z-u.z)*Math.sin(u.heading));
    // Keep using the rounded lane if the remaining drive actually bends.
    // Once abreast of the target there is no useful turn left to make.
    const crossing = beforeCrossing(u,stop-u.s);
    if (crossing < stop-u.s) {
      left = crossing;
    } else if (forward < 3 || (lateral < 1.2 && alignment > .97)) {
      left = beforeCrossing(u,forward-standOff);
      pullUp = !u.committed;
    } else left = stop-u.s;
  }
  // Plan at 5 m/s². When the driver stops inside the normal envelope use
  // the existing emergency brake immediately, including on the motorway.
  return {pullUp, limit:Math.sqrt(10*Math.max(0,left)), hard:u.speed*u.speed > 14*left};
}

// Remaining travel of the centre before the leading bumper reaches a
// vehicle or a wall. Check the rear bumper instead during a recovery.
function room(pol,u,dir,left) {
  if (left<=0) return 0;
  const fx = -Math.sin(u.heading)*dir, fz = -Math.cos(u.heading)*dir;
  const tr = pol.traffic;
  for (const group of [pol._pool,tr.cars,tr.parkedHulls,tr.blockers,tr.walkers]) {
    if (!group) continue;
    for (const item of group) {
      const o = group === pol._pool ? item.car : item.hull ?? item;
      if (!o || o===u.car || Math.abs(o.x-u.x)>left+15 || Math.abs(o.z-u.z)>left+15) continue;
      const x = o.x-u.x, z = o.z-u.z, along = x*fx+z*fz;
      if (along<=0 || !sameLevel(o.y,u.y,along)) continue;
      const walker = group===tr.walkers;
      const half = walker ? .5 : o.half ?? extent(o,u.heading);
      const width = walker ? .5 : o.half ?? extent(o,u.heading+Math.PI/2);
      if (Math.abs(x*fz-z*fx)>u.wid/2+width+.75) continue;
      left = Math.min(left,along-u.len/2-half-1.6);
      if (left<=0) return 0;
    }
  }
  if (pol.city?.buildingAt) {
    const side = u.wid/2+.1;
    const look = Math.min(left+1,3+u.speed*u.speed/10);
    for (let s=.5;s<=look;s+=.75) {
      const x = u.x+fx*(s+u.len/2), z = u.z+fz*(s+u.len/2);
      if (pol._blocked(x,z) || pol._blocked(x-fz*side,z+fx*side) || pol._blocked(x+fz*side,z-fx*side)) {
        left = Math.max(0,s-1.2);
        break;
      }
    }
    // A gap can fit the body but leave the crew trapped between walls.
    // Prefer a nearby earlier stop with at least one usable side.
    if (u.kind!=='tank') {
      const door = u.wid/2+.45;
      for (let i=0;i<5 && left>0;i++) {
        const x = u.x+fx*left, z = u.z+fz*left;
        if (!pol._blocked(x-fz*door,z+fx*door) || !pol._blocked(x+fz*door,z-fx*door)) break;
        left=Math.max(0,left-1.5);
      }
    }
  }
  return left;
}

// Back only along the straight we just drove. No reverse through a
// junction, around a bend or on a motorway. Otherwise walk the last part.
function canBack(u,forward,d) {
  const e = u.edge;
  if (!e || e.mw || d>RECOVER_R || forward>=-16 || d*d-forward*forward>64) return false;
  if (u.kind==='tank' && forward>=-TANK_GAP-4) return false;
  if (!e.pts?.[u.seg+1]) return false;
  const p = e.pts[u.seg], q = e.pts[u.seg+1];
  const run = ahead(u,q[0],q[1])-ahead(u,p[0],p[1]);
  return run > .98*Math.hypot(q[0]-p[0],q[1]-p[1]) &&
    ahead(u,p[0],p[1]) < forward && ahead(u,q[0],q[1]) >= 0;
}

export function pullUp(pol,u,P,dt,d) {
  const f = ahead(u,P.x,P.z);
  if (!u.sees || !sameLevel(u.y,P.y,d)) return false;
  if (d>PULL_UP_R && f>0 && u.sub !== 'reverse') return false;
  const backing = u.sub==='reverse';
  const dir = backing ? -1 : 1;
  // Dismount to chase a runner instead of matching a walking pace forever.
  let travel = beforeCrossing(u,f-gap(u,P));
  if (P.onFoot && d<16) travel=0;
  if (backing) travel=P.car ? -f-(u.kind==='tank' ? TANK_GAP : 11) : 0;
  const left = room(pol,u,dir,travel);
  const cap = backing ? 3 : u.car.flats ? 9/u.car.flats.count : 15;
  const target = left<.12 ? 0 : Math.min(cap, Math.sqrt(10*left), left*2.5);
  const v = dir*u.speed;
  const brake = v*v>14*left ? 15 : 10;
  u.speed = dir*(v < target ? Math.min(target,v+(backing ? 2.5 : 5.2)*dt) : Math.max(target,v-brake*dt));
  advance(pol,u,0,dt);
  u.y = pol._freeY(u);
  pol._write(u);
  if (u.speed===0) {
    if (!backing && P.car && canBack(u,f,d) && room(pol,u,-1,4)>=4) u.sub='reverse';
    else {
      u.sub='stop';
      u.stall=d>DEPLOY_R;
    }
  }
  return true;
}

// Use the other side or a rear door if the kerb side is tight. Keep the
// local offset with the officer so they can return even if the car is pushed.
function occupied(x,z,y,c) {
  if (!c || Math.abs(c.x-x)>12 || Math.abs(c.z-z)>12 || !sameLevel(c.y,y)) return false;
  return bodyGap(x,z,0,.62,.62,c.x,c.z,c.heading ?? 0,c.len ?? 4.6,c.wid ?? 1.8)<0;
}

export function exitDoors(pol,u,count) {
  const doors = [];
  const fx = -Math.sin(u.heading), fz = -Math.cos(u.heading);
  for (const along of [.35,-.85]) for (const side of [-1,1]) {
    const across = side*(u.wid/2+.45);
    const x = u.x+fx*along-fz*across, z = u.z+fz*along+fx*across;
    if (pol._blocked(x,z) || occupied(x,z,u.y,pol.P.car)) continue;
    if (pol._pool.some(o=>o!==u && !o.free && occupied(x,z,u.y,o.car))) continue;
    let blocked = false;
    for (const group of [pol.traffic.cars,pol.traffic.parkedHulls]) {
      for (const c of group ?? []) {
        if (c!==u.car && occupied(x,z,u.y,c)) { blocked = true; break; }
      }
    }
    if (!blocked) doors.push({along,across});
    if (doors.length===count) return doors;
  }
  return doors;
}
