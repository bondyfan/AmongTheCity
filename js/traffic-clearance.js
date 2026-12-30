import { pedestrianAtLevel, sameLevel } from './levelsep.js';

const BUFFER = 0.2;
export const BACK_OUT = 2;
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

// Signed separating distance on the four body axes. Positive means the
// rectangles are disjoint, including when a long tail swings across a lane.
export function bodyGap(x, z, h, len, wid, ox, oz, oh, olen, owid) {
  const dx = ox - x, dz = oz - z;
  const s = Math.sin(h), c = Math.cos(h), u = Math.sin(oh), v = Math.cos(oh);
  const a = Math.abs(s*u + c*v), b = Math.abs(s*v - c*u);
  return Math.max(
    Math.abs(dx*s + dz*c) - (len + a*olen + b*owid)/2,
    Math.abs(dx*c - dz*s) - (wid + b*olen + a*owid)/2,
    Math.abs(dx*u + dz*v) - (olen + a*len + b*wid)/2,
    Math.abs(dx*v - dz*u) - (owid + b*len + a*wid)/2);
}

export function occupied(sys, p, x, z, h, len, wid, y, speed=0) {
  if (!p.edge.mw && sys.responses?.size) for (const c of sys.responses.keys()) {
    if (Math.abs(c.x-x)>30 || Math.abs(c.z-z)>30 || !sameLevel(y,c.y)) continue;
    if (bodyGap(x,z,h,len,wid,c.x,c.z,c.heading,c.len ?? 4.7,c.wid ?? 1.9)<1.5) return true;
  }
  // The nominal pose is on a straight segment. A car materialising
  // inside a tight curve would start at cruising speed with zero lock.
  const leg=p.route[p.ri];
  if (speed>0 && !p.edge.mw && !p.fixed &&
      ((leg.turnIn>0.6 && p.s<len/2+5) ||
       (leg.turnOut>0.6 && p.edge.len-p.s<len/2+speed*speed/10))) return true;
  for (const c of sys.cars) {
    const o = c.ai;
    if (!o || o === p || Math.abs(o.sx-x)>65 || Math.abs(o.sz-z)>65 || !sameLevel(y,o.sy)) continue;
    const gap=bodyGap(x,z,h,len,wid,o.sx,o.sz,o.sh,c.len,c.wid);
    if (gap < BUFFER) return true;
    // Do not insert a new body inside a moving driver's stopping distance.
    const dx=o.sx-x, dz=o.sz-z;
    if (speed<=0 || p.edge.mw) continue;
    // Never start mid-turn in the middle of someone else's crossing.
    const node=p.edge.len-p.s<len/2+5 ? p.edge.b : p.s<len/2+5 ? p.edge.a : null;
    if (node?.deg>=3 && o.edge!==p.edge && (o.edge.b===node || o.edge.a===node) &&
        dx*dx+dz*dz<(12+c.speed)**2) return true;
    const cos=Math.cos(h-o.sh);
    if (Math.abs(cos)<0.85) {
      // A schedule can also arrive right across another lane. Defer
      // admission if the two bodies would meet before either can react.
      const vx=Math.sin(h)*speed-Math.sin(o.sh)*c.speed;
      const vz=Math.cos(h)*speed-Math.cos(o.sh)*c.speed;
      const t=Math.max(0,Math.min(1.5,-(dx*vx+dz*vz)/(vx*vx+vz*vz)));
      if (bodyGap(x,z,h,len,wid,o.sx+t*vx,o.sz+t*vz,o.sh,c.len,c.wid)<1) return true;
    } else if (cos>0 && Math.abs(Math.cos(h)*dx-Math.sin(h)*dz)<(wid+c.wid)/2+0.25) {
      const ahead=Math.sin(h)*dx+Math.cos(h)*dz<0;
      const v=ahead ? speed : c.speed, lead=ahead ? c.speed : speed;
      if (gap<2.5+v*1.1+Math.max(0,v*v-lead*lead)/10) return true;
    }
  }
  for (const c of sys.parkedHulls ?? []) {
    if (Math.abs(c.x-x)>20 || Math.abs(c.z-z)>20 || !sameLevel(y,c.y)) continue;
    if (bodyGap(x,z,h,len,wid,c.x,c.z,c.heading,c.len,c.wid) < BUFFER) return true;
  }
  return false;
}

// _step commits one driver at a time. Earlier drivers already checked their
// path against this stationary car. Check the joint interpolated path now,
// treating later drivers as stationary until their own turn. Sample spacing
// bounds relative corner travel to less than the clearance reserve.
function conflicts(p, ox, oz, oh, x, z, h, len, wid) {
  const b = p.body;
  const dx = b.x-p.sx, dz = b.z-p.sz, dh = wrap(b.heading-p.sh);
  const rx = x-ox, rz = z-oz, rh = wrap(h-oh);
  const travel = Math.hypot(dx-rx,dz-rz) + Math.abs(dh)*(b.len+b.wid)/2 + Math.abs(rh)*(len+wid)/2;
  const start = bodyGap(p.sx,p.sz,p.sh,b.len,b.wid,ox,oz,oh,len,wid);
  if (start > BUFFER+travel) return false;
  // At walking pace leave room to inch past a corner that is swinging
  // away. Fast approaches always have the full braking reserve.
  const buffer = !p.meet && !p.refuge?.out && travel<0.08 && Math.abs(b.speed)<1.6 ? 0.09 : BUFFER;
  const steps = Math.max(1,Math.ceil(travel/0.14));
  // An external impact can leave less room. Allow a separating move.
  const floor = Math.min(buffer,start);
  for (let i=1; i<=steps; i++) {
    const t = i/steps;
    if (bodyGap(p.sx+t*dx,p.sz+t*dz,p.sh+t*dh,b.len,b.wid,
      ox+t*rx,oz+t*rz,oh+t*rh,len,wid) < floor-1e-7) return true;
  }
  return false;
}

export function holdIfBlocked(sys, p, near) {
  const parked = sys.parkedHulls;
  const manoeuvring = (p.meet && p.body.speed!==0) || p.pass?.rejoin || p.body.speed<0 || p.reverse>0;
  let stop = false;
  for (const o of near) {
    if (conflicts(p,o.px,o.pz,o.ph,o.sx,o.sz,o.sh,o.body.len,o.body.wid)) {
      p.blocker=o;
      stop = true;
      break;
    }
  }
  if (!stop && parked) for (const c of parked) {
    if (Math.abs(c.x-p.sx)>22 || Math.abs(c.z-p.sz)>22 || !sameLevel(p.sy,c.y)) continue;
    if (conflicts(p,c.x,c.z,c.heading,c.x,c.z,c.heading,c.len,c.wid)) {
      stop = true;
      break;
    }
  }
  if (!stop && !p.edge.mw && sys.responses?.size) for (const c of sys.responses.keys()) {
    if (Math.abs(c.x-p.sx)>22 || Math.abs(c.z-p.sz)>22 || !sameLevel(p.sy,c.y)) continue;
    if (conflicts(p,c.x,c.z,c.heading,c.x,c.z,c.heading,c.len ?? 4.7,c.wid ?? 1.9)) {
      stop=true;
      break;
    }
  }
  // The walker we are passing can step into the bypass after we signalled.
  // Keep the body guard active even while the lane controller ignores them.
  if (!stop && (manoeuvring || p.pass?.moving || p.refuge?.out)) {
    const a=sys._obst;
    for (let i=0;i<a.length;i+=4) {
      const t=sys._targets[i];
      if (Math.abs(a[i]-p.sx)>22 || Math.abs(a[i+1]-p.sz)>22) continue;
      if ((!t && !manoeuvring) || !sameLevel(p.sy,a[i+3])) continue;
      const h=t?.h ?? 0, size=t ? 0 : a[i+2]*2;
      if (conflicts(p,a[i],a[i+1],h,a[i],a[i+1],h,t?.len ?? size,t?.wid ?? size)) { stop=true; break; }
    }
  }
  if (!stop && (manoeuvring || p.refuge?.out)) {
    const b=p.body;
    const passengers=sys.busPassengers?.people;
    for (const group of [sys.people,passengers,sys.walkers,sys.actors,sys.blockers]) if (group)
      for (const item of group) {
        const c=item.hull ?? item;
        if (Math.abs(c.x-b.x)>12 || Math.abs(c.z-b.z)>12) continue;
        const person=group===sys.people || group===passengers;
        if (!(person ? pedestrianAtLevel(c,p.sy) : sameLevel(c.y,p.sy))) continue;
        // A person can step behind a reversing car between two previews.
        const size=c.body===true ? 1.8 : p.meet ? 1.5 : 1;
        if (conflicts(p,c.x,c.z,c.heading ?? 0,c.x,c.z,c.heading ?? 0,c.len ?? size,c.wid ?? size)) {
          stop=true;
          break;
        }
      }
    if (!stop && sys.world?.buildingHitAt) {
      const x=Math.cos(b.heading),z=-Math.sin(b.heading);
      for (const d of [-b.len/2,0,b.len/2]) for (const w of [-b.wid/2,b.wid/2])
        if (sys.world.buildingHitAt(b.x+z*d+x*w,p.sy+1,b.z-x*d+z*w)) stop=true;
    }
  }
  if (!stop && sys.world && sys.bridgeContact && (manoeuvring || p.pass?.moving)) {
    const b=p.body;
    stop=sys.bridgeContact(sys.world,{x:b.x,z:b.z,y:p.sy,heading:b.heading,len:b.len,wid:b.wid},{});
  }
  if (stop) {
    const b = p.body;
    b.x=p.sx; b.z=p.sz; b.heading=p.sh;
    b.speed=b._lat=b.yaw=b.kappa=0;
  }
  return stop;
}

// Test the whole strip the body will occupy moving straight ahead, including
// the other driver's overhang. A neighbour alongside need not move at all.
export function forwardGap(p,o,distance) {
  const b=p.body, c=o.body;
  return bodyGap(p.sx-Math.sin(p.sh)*distance/2,p.sz-Math.cos(p.sh)*distance/2,
    p.sh,b.len+distance,b.wid,o.sx,o.sz,o.sh,c.len,c.wid);
}

function stand(b) {
  b.speed=b._lat=b.yaw=b.kappa=0;
  return true;
}

export function canBackOut(sys,p,near,fx,fz,distance) {
  const b={...p.body,speed:-1};
  const probe={body:b,sy:p.sy,edge:p.edge,sh:p.sh};
  for (let i=1;i<=distance*5;i++) {
    probe.sx=b.x; probe.sz=b.z;
    b.x=p.sx-fx*i/5; b.z=p.sz-fz*i/5;
    if (holdIfBlocked(sys,probe,near)) return false;
  }
  return true;
}

// A short, guarded reverse gives a driver already boxed in at a junction
// space to finish turning. Only the nose facing an obstruction backs up.
// Keep the route cursor: the driver will regain these metres before it moves.
export function makeRoom(sys,p,near,dt) {
  const b=p.body;
  const wait=p.gaveWay;
  if (wait) {
    const o=wait.driver;
    if (!near.includes(o) || p.bArc>wait.arc+2) {
      p.gaveWay=null;
      p.reverse=0;
    } else if (!p.reverse && !p.pass && b.speed<=.3 && forwardGap(p,o,wait.distance+.5)<BUFFER)
      return stand(b);
  }
  if (p.pass || p.footWait || p.edge.mw || p.atStop>=0 || b.speed>0.3 ||
      (!p.reverse && (p.nwait>0 || p.ctlHold))) {
    p.boxed=p.reverse=0;
    if (p.jamDriver) p.jamDriver=null;
    return;
  }
  const fx=-Math.sin(p.sh), fz=-Math.cos(p.sh);
  if (!p.reverse) {
    let jam=null, tight=false;
    for (const o of near) {
      if (!o.route || o.meet || o===p.gaveWay?.driver || o.gaveWay?.driver===p ||
          Math.abs(o.body.speed)>0.3 || (o.sx-p.sx)*fx+(o.sz-p.sz)*fz<0 ||
          Math.cos(p.sh-o.sh)>0.95) continue;
      // The passing driver can tell whether backing up will actually
      // open a usable return path. Wait for that result at any gap.
      if (o.pass?.moving && o.pass.d<o.pass.out) {
        if (o.pass.needsRoom===p) { jam=o; break; }
        continue;
      }
      if (p.sigQ || o.sigQ || o.nwait>0 || o.ctlHold || o.atStop>=0 || o.motion || o.wreck || o.car?.driver?.dead ||
          (p.nose===o && o.nose===p)) continue;
      const gap=bodyGap(p.sx,p.sz,p.sh,b.len,b.wid,o.sx,o.sz,o.sh,o.body.len,o.body.wid);
      // Closely spaced junctions can trap turning drivers between two
      // stop lines. Only give these turns extra room to back out.
      const short = Math.min(p.edge.len, o.edge.len) < 50;
      if (gap >= (short ? 0.95 : 0.42)) continue;
      // Check both paths. Backing a diagonal car away from a corner
      // may put its tail straight across the other driver's exit.
      if (Math.min(forwardGap(p,o,1),forwardGap(o,p,1))>=Math.min(gap-1e-4,BUFFER)) continue;
      const back=short ? 3 : BACK_OUT;
      const after={sx:p.sx-fx*back,sz:p.sz-fz*back,sh:p.sh,body:b};
      if (forwardGap(o,after,o.body.len)<BUFFER) continue;
      jam=o; tight=short; break;
    }
    if (p.jamDriver!==jam) { p.jamDriver=jam; p.boxed=0; }
    p.boxed=jam ? (p.boxed || 0)+dt : 0;
    if (p.boxed<1.2+(p.seed&7)*0.18) return;
    const distance=tight ? 3 : BACK_OUT;
    p.boxed=0;
    if (!canBackOut(sys,p,near,fx,fz,distance)) return stand(b);
    p.reverse=distance;
    // Keep the space open. Neither a timer nor backing out of contact
    // counts as having made it past the obstruction.
    p.gaveWay={driver:jam,arc:p.bArc,distance};
  }
  return backStep(sys,p,dt,fx,fz,p);
}

export function backStep(sys,p,dt,fx,fz,plan,limit=1.1) {
  const b=p.body;
  // A pedestrian can enter the safety margin during the manoeuvre.
  // Pause the remaining distance instead of consuming the only yield.
  const rear=b.len/2+1;
  function behind(x,z) {
    const d=(p.sx-x)*fx+(p.sz-z)*fz;
    return d>0 && d<rear+2 && Math.abs((x-p.sx)*fz-(z-p.sz)*fx)<b.wid/2+1;
  }
  for (const group of [sys.people,sys.busPassengers?.people,sys.walkers]) if (group)
    for (const w of group) if (behind(w.x,w.z) && pedestrianAtLevel(w,p.sy)) return stand(b);
  for (let i=0;i<sys._obst.length;i+=4)
    if (behind(sys._obst[i],sys._obst[i+1]) && sameLevel(p.sy,sys._obst[i+3])) return stand(b);
  // Brake the last forward creep before engaging reverse. Reserve enough
  // distance to stop again in discrete steps at the same acceleration.
  if (b.speed>0) {
    b.speed=Math.max(0,b.speed-2*dt);
    return true;
  }
  const d=reverseStep(plan.reverse,b.speed,dt,limit);
  b.x=p.sx-fx*d; b.z=p.sz-fz*d; b.heading=p.sh;
  b.speed=-d/dt; b.steer=b.kappa=b._lat=b.yaw=0;
  plan.reverse-=d;
  if (plan.reverse<1e-6) plan.reverse=0;
  return true;
}

// n braking steps at 2 m/s² cover n*dt*v - n*(n-1)*dt².
export function reverseStep(left,speed,dt,limit=1.1) {
  const n=Math.max(1,Math.ceil(Math.sqrt(.25+left/(dt*dt))-.5));
  const safe=left/(n*dt)+(n-1)*dt;
  return Math.min(left,dt*Math.min(limit,safe,Math.max(0,-speed+dt*2)));
}
