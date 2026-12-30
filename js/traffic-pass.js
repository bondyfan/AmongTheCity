import { laneAt, laneFoot } from './ailane.js';
import { sameLevel } from './levelsep.js';
import { laneSide } from './regions.js';
import { bodyGap, forwardGap, canBackOut } from './traffic-clearance.js';
import { rejoinSpeed, PASS_SPEED as SPEED } from './traffic-rejoin.js';

const SIDE = laneSide();
const INDICATE = 1.4;
const runUp = len => 6 + len*0.55;

// Match by player or hull, never by the changing index in the obstacle list.
// The old braking half-length includes a buffer and is not the physical body.
export function addTarget(sys, obj, id, foot = false) {
  const i = sys._obst.length;
  const t = sys._targetPool[i] ??= {};
  t.id = id;
  t.hull = obj;
  t.len = foot ? 1.1 : obj.len ?? 2*(obj.half ?? 2.3);
  t.wid = foot ? 1.1 : obj.wid ?? t.len;
  t.h = foot ? 0 : obj.heading ?? 0;
  t.speed = foot ? 0 : obj.speed ?? 0;
  sys._targets[i] = t;
}

// Project a stopped vehicle onto the lane, including a car parked diagonally.
function bounds(t, heading) {
  const c = Math.abs(Math.cos(t.h-heading)), s = Math.abs(Math.sin(t.h-heading));
  return { long: (c*t.len+s*t.wid)/2, wide: (c*t.wid+s*t.len)/2 };
}

export function approachRoom(sys, obj, p, lat, fwd, reach) {
  const b = p.body;
  if (lat > b.wid/2 + (obj.len+obj.wid)/2 + 0.2) return Infinity;
  const { long, wide } = bounds(obj, p.sh);
  const gate = b.wid/2 + wide + 0.16;
  if (lat > gate || (fwd > b.len/2 + 2 &&
      sys._pathTo(p,obj.hull.x,obj.hull.z,gate,reach,p.laneOff*SIDE)<0)) return Infinity;
  // Use part of the ordinary passing run-up to steer towards the kerb.
  // Keep space for the actual pass once the last siren is gone.
  const reserve=p.refuge?.out && Math.abs(obj.speed)<.15 && b.len<6 ? 5.5 : runUp(b.len);
  return fwd - b.len/2 - long - reserve;
}

// The map cuts even a straight main road into short edges at side streets.
// Follow the driver's actual route until the rear can be back in lane.
function continuousRoad(sys,p,arc,reach,fx,fz,shift) {
  const end = arc + reach, lane = p.laneOff*SIDE;
  if (end > p.routeEnd || p.stops?.some(st=>st.arc>=arc-2 && st.arc<end)) return false;
  for (let i=p.ri; i<p.route.length; i++) {
    const {e,base} = p.route[i];
    if (e.mw || e.road.rb) return false;
    const line = base + e.sigStop;
    if (e.sig && line>=arc-1 && line<end+p.body.len/2) return false;
    if (base+e.len<end+20 && sys._ctlOf(e)) {
      const stop=base+e.len-(e.ctlBack ?? 0);
      if (stop>=arc-1 && stop<end+p.body.len/2) return false;
    }
    const kerb = sys.kerbOf?.(e.road);
    const edge = e.road.w/2 - p.body.wid/2 - 0.25;
    for (const offset of [lane,lane+shift]) {
      const intrusion = kerb === -e.offSign*Math.sign(offset) ? sys.kerbIntrudes : 0;
      if (Math.abs(offset)>edge-intrusion) return false;
    }
    for (let k=i===p.ri?p.seg:0; k<e.pts.length-1 && base+e.cum[k]<end; k++) {
      const a=e.pts[k], c=e.pts[k+1], d=e.cum[k+1]-e.cum[k];
      if ((c[0]-a[0])*fx+(c[1]-a[1])*fz<0.989*d) return false;
    }
    if (base+e.len>=end) return true;
  }
  return false;
}

function plan(sys, p, w, side) {
  const b = p.body;
  const guess = -(w.x-p.sx)*Math.sin(p.sh) - (w.z-p.sz)*Math.cos(p.sh);
  const arc = p.bArc ?? p.sR;
  const point = laneFoot(p.route,p.ri,p.seg,arc+guess,w.x,w.z,p.laneOff,b.r0,{});
  const {dx:fx,dz:fz}=point;
  const ahead = point.arc-arc;
  const { long, wide } = bounds(w,Math.atan2(-point.dx,-point.dz));
  const shift = (w.z-point.z)*point.dx - (w.x-point.x)*point.dz + side*(b.wid/2 + wide + 0.7);
  const out = ahead - long - b.len/2 - 0.6;
  const lateral = (p.sz-point.z)*fx-(p.sx-point.x)*fz;
  // A bus braking for a pedestrian by the kerb can have less than
  // 1.1 body lengths of run-up even for a shallow correction. Check
  // the peak curvature of the cosine taper before ruling that out.
  const gentle = out>=b.len && Math.abs(shift-lateral)*Math.PI**2*b.r0<2*out*out;
  const tight = out<7.5 || (out<b.len*1.1 && !gentle) || Math.abs(shift)>out*.43;
  if (shift*side < 0.3 || out<2.5 || (tight && (b.len>5.5 || Math.abs(shift-lateral)>out*0.72))) return;
  let back = ahead + long + b.len/2 + 3;
  let end = back + Math.max(7,out);
  if (!continuousRoad(sys,p,arc,end+b.len/2+3,fx,fz,shift)) {
    // At a turn just beyond the obstruction, rejoin at walking pace
    // before steering into the next road.
    back-=1.5;
    end=back+Math.max(4.5,b.len);
    if (!continuousRoad(sys,p,arc,end,fx,fz,shift)) return;
  }
  const slack = b.wid/2 + 0.25 + Math.abs(shift)*b.len*0.35/Math.max(6,out);
  let lo=Infinity, hi=-Infinity;
  for (let d=0; d<=end; d+=2) {
    laneAt(p.route,p.ri,p.seg,arc+d,p.laneOff,point,b.r0);
    const r=(point.z-p.sz)*fx-(point.x-p.sx)*fz;
    lo=Math.min(lo,r); hi=Math.max(hi,r);
  }
  return {x:p.sx,z:p.sz,fx,fz,arc,side,shift,out,back,end,tight,id:w.id,hull:w.hull,signal:0,
    lo:Math.min(0,lo+Math.min(0,shift))-slack,hi:Math.max(0,hi+Math.max(0,shift))+slack};
}

// The rectangular envelope spans BOTH lanes for the whole manoeuvre.
// A stationary vehicle can be in that box but clear of the return taper.
// Check the remaining curved path only on a hit, including the actual pose.
function inPassPath(p,m,d,x,z,h,len,wid) {
  const b=p.body;
  if (bodyGap(p.sx,p.sz,p.sh,b.len,b.wid,x,z,h,len,wid)<0.25) return true;
  const pt={};
  for (let s=d; s<m.end+1; s+=0.75) {
    laneAt(p.route,p.ri,p.seg,m.arc+s,p.laneOff,pt,b.r0);
    pt.arc=m.arc+s;
    passFoot(m,pt);
    if (bodyGap(pt.x,pt.z,Math.atan2(-pt.dx,-pt.dz),b.len,b.wid,x,z,h,len,wid)<0.6) return true;
  }
  return false;
}

// Oncoming drivers can see a manoeuvre already in progress. Give the
// passing driver space to rejoin instead of both braking nose to nose.
export function passYieldGap(p,m,driver) {
  const x=p.sx-m.x,z=p.sz-m.z;
  const along=x*m.fx+z*m.fz;
  if (Math.sin(p.sh)*m.fx+Math.cos(p.sh)*m.fz<0.96) return Infinity;
  // An oncoming vehicle already inside the taper cannot wait at its
  // far end. Stop short of the actual nose until the lane is free.
  if (along<m.end || m.rejoin) {
    if (!driver || along<m.d || forwardGap(p,driver,20)>.3) return Infinity;
    return Math.max(0,along-m.d-(p.body.len+driver.body.len)/2-1);
  }
  const r=z*m.fx-x*m.fz;
  if (r+p.body.wid/2<m.lo || r-p.body.wid/2>m.hi) return Infinity;
  return along-m.end-p.body.len/2-5;
}

// Project each obstacle onto the proposed corridor, including approaching
// traffic for the time it will take to get the whole car back into its lane.
function clear(sys,p,m,d,indicating=false) {
  const tail = d-p.body.len/2-0.6, nose = m.end+p.body.len/2+1;
  const horizon = (m.end-d)/SPEED + 2 + Math.max(0,INDICATE-m.signal);
  function overlaps(x,z,y,long,wide,v=0) {
    const u = (x-m.x)*m.fx+(z-m.z)*m.fz;
    const r = (z-m.z)*m.fx-(x-m.x)*m.fz;
    return u+long>=tail && u-long+Math.min(0,v)*horizon<=nose &&
      r+wide>=m.lo && r-wide<=m.hi && sameLevel(p.sy,y,Math.min(14,Math.abs(u-d)));
  }
  function vehicle(c,x,z,y,h,speed,parked=false) {
    const a=-Math.sin(h)*m.fx-Math.cos(h)*m.fz;
    const b=Math.abs(Math.sin(h)*m.fz-Math.cos(h)*m.fx);
    // Signal intent while a moving car in the other lane goes by.
    // Departure still requires the entire corridor to be clear.
    if (indicating && c.ai?.route && a< -0.8 && speed>1 &&
        (x-m.x)*m.fx+(z-m.z)*m.fz<24 &&
        Math.abs((z-p.sz)*m.fx-(x-p.sx)*m.fz)>(p.body.wid+c.wid)/2+0.5) return false;
    // A distant AI can slow down for a committed pass. Never assume
    // that a player, parked vehicle or close oncoming driver will yield.
    if (c.ai?.route && !c.ai.motion && !c.ai.edge.mw && a< -0.96 && !c.ai.pass) {
      const gap=passYieldGap(c.ai,m);
      if (gap<Infinity && gap>=(m.moving ? 0 : Math.max(4*speed,speed*speed/8+4))) return false;
    }
    // Once level with the return taper, leave the opposing lane free.
    // Two parallel cars already abreast need only their actual widths here.
    if (d>=m.back-0.5 && a< -0.99 && ((x-p.sx)*m.fx+(z-p.sz)*m.fz)<(c.len+p.body.len)/2 &&
        m.side*((z-p.sz)*m.fx-(x-p.sx)*m.fz)>(c.wid+b*c.len+p.body.wid)/2+0.18) return false;
    if (!overlaps(x,z,y,(Math.abs(a)*c.len+b*c.wid)/2,
        (Math.abs(a)*c.wid+b*c.len)/2+0.4,speed*a)) return false;
    // Keep moving traffic's full prediction and recheck every step.
    // Once committed we can finish merging in front of a stopped bus
    // if the nose, tail and all remaining poses have room.
    const stopped = m.moving && c.ai && Math.abs(speed)<0.05;
    return !(parked || stopped) || inPassPath(p,m,d,x,z,h,c.len,c.wid);
  }
  for (const c of sys.cars) {
    const o=c.ai;
    if (o && o!==p && c!==m.hull && vehicle(c,o.sx,o.sz,o.sy,o.sh,c.speed)) return false;
  }
  for (const c of sys.parkedHulls ?? [])
    if (c!==m.hull && vehicle(c,c.x,c.z,c.y,c.heading,0,true)) return false;
  for (let i=0; i<sys._obst.length; i+=4) {
    const t=sys._targets[i], a=sys._obst;
    if (t?.id===m.id) continue;
    if (t ? vehicle(t,a[i],a[i+1],a[i+3],t.h,t.speed,!t.speed && !!t.hull.len)
          : overlaps(a[i],a[i+1],a[i+3],a[i+2],1.5)) return false;
  }
  for (const group of [sys.people,sys.walkers]) if (group)
    for (const w of group) if (overlaps(w.x,w.z,w.gy ?? w.y,1,0.8)) return false;
  return true;
}

// A fist can reach a bonnet much closer than a car can steer around a
// person. Only back up on a straight, with a clear escape AND a clear rear.
function makeRunUp(sys,p,w,near,first) {
  const b=p.body, fx=-Math.sin(p.sh), fz=-Math.cos(p.sh);
  const ahead=(w.x-p.sx)*fx+(w.z-p.sz)*fz;
  const distance=Math.ceil((b.len/2+5.9-ahead)*5)/5;
  if (distance<.2 || distance>7 || b.len>5.5 || p.reverse || p.gaveWay ||
      p.s-p.edge.cum[p.seg]<distance+b.len/2+2 || p.edge.road.br) return;
  const backed={...p,sx:p.sx-fx*distance,sz:p.sz-fz*distance,bArc:p.bArc-distance};
  for (const side of [first,-first]) {
    const m=plan(sys,backed,w,side);
    if (!m || m.fx*fx+m.fz*fz<.998 || !clear(sys,p,m,0)) continue;
    if (canBackOut(sys,p,near,fx,fz,distance+.6)) {
      w.reverse=distance;
      p.car.provoked.backed=true;
    }
    return;
  }
}

export function passSpeed(sys,p,index,allowed,dt,near) {
  const a=sys._obst, target=sys._targets[index], b=p.body;
  let m=p.pass;
  if (!m?.moving) {
    if (!target || b.speed>0.08 || Math.abs(target.speed)>0.15) {
      p.pass=p.footWait=null;
      return Infinity;
    }
    let w=p.footWait;
    if (!w || w.id!==target.id || Math.abs(w.h-target.h)>0.05 || Math.hypot(w.x-a[index],w.z-a[index+1])>0.35) {
      // Shared seeds keep the wait consistent across clients.
      // A clearly driverless car cannot pull away. Start looking for a
      // gap sooner, with the usual full signal and clearance checks.
      const wait=target.hull.driver?.dead ? .75+((p.seed>>>0)%13)/10 : 5.1+((p.seed>>>0)%36)/10;
      p.footWait={...target,x:a[index],z:a[index+1],time:0,wait};
      p.pass=null;
      return 0;
    }
    w.time+=dt;
    const strike=p.car.provoked;
    const flee=strike && !strike.stop && !p.gunfire && w.id===strike.target;
    if (!allowed || !flee) w.reverse=0;
    if (!allowed) { p.pass=null; return Infinity; }
    if (w.reverse || w.time<(flee ? .45 : w.wait)) return 0;
    if (!m) {
      if ((w.retry=(w.retry??0)-dt)>0) return 0;
      w.retry=0.4;
      // When both routes fit, prefer the side away from the gun. Each
      // candidate still has to clear the kerbs, people and oncoming lane.
      const first=p.gunfire?.away || (flee && strike.away) || -SIDE;
      for (const side of [first,-first]) {
        const candidate=plan(sys,p,w,side);
        if (candidate && clear(sys,p,candidate,0,true)) { m=p.pass=candidate; break; }
      }
      if (!m) {
        if (flee && !strike.backed) makeRunUp(sys,p,w,near,first);
        return 0;
      }
    } else if (!clear(sys,p,m,0,true)) { p.pass=null; return 0; }
    m.signal+=dt;
    if (m.signal<INDICATE || !clear(sys,p,m,0)) return 0;
    m.moving=true;
    p.footWait=null;
  }
  const d=(p.bArc ?? p.sR)-m.arc;
  m.d=d;
  if (m.rejoin) return rejoinSpeed(sys,p,near,dt);
  // The wreck was taken just as we released the brake. Stay in lane
  // while still straight, otherwise finish the committed manoeuvre.
  if (d<.65 && !m.tight && m.hull?.driver?.dead && !sys.cars.has(m.hull)) {
    p.pass=null;
    return Infinity;
  }
  if (d>=m.end+1) { p.pass=null; return Infinity; }
  // Only abort on the way out. Once alongside the obstacle, wait for
  // the planned return taper to clear, keeping the original signal.
  if (!clear(sys,p,m,d)) return d<m.out ? rejoinSpeed(sys,p,near,dt) : 0;
  m.needsRoom=null;
  return (m.tight && d<m.out+2) || (m.end-m.back<7 && d>=m.back-2) ? 1.4 : SPEED;
}

// Shift the existing front-axle reference along a cosine taper. Its tangent
// and curvature feed the same steering controller as a normal bend.
export function passFoot(m,ft) {
  if (m.rejoin) return;
  const d=ft.arc-m.arc;
  const returning=d>=m.back;
  // With little run-up after turning, pre-steer towards the offset
  // lane at rest. A short cosine would unwind the wheel too early.
  const span=returning ? m.end-m.back : m.out;
  const u=m.tight && !returning ? 1 : Math.max(0,Math.min(1,(returning ? m.end-d : d)/span));
  const k=Math.PI/span, a=Math.PI*u;
  const r=m.shift*0.5*(1-Math.cos(a));
  const slope=m.shift*0.5*k*Math.sin(a)*(returning ? -1 : 1);
  const scale=1/Math.sqrt(1+slope*slope);
  const {dx,dz}=ft;
  ft.x-=dz*r; ft.z+=dx*r;
  ft.dx=(dx-dz*slope)*scale; ft.dz=(dz+dx*slope)*scale;
  if (u>0 && u<1) ft.k+=m.shift*0.5*k*k*Math.cos(a)*scale**3;
}
