import { laneAt, laneFoot } from './ailane.js';
import { sameLevel } from './levelsep.js';
import { laneSide } from './regions.js';

const SIDE = laneSide();
const INDICATE = 1.4, SPEED = 2.8;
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
  return fwd - b.len/2 - long - runUp(b.len);
}

// Reserve a gently curving stretch through the return, with extra room for the
// corners of the body while it is angled. Never plan through a junction.
function plan(sys, p, w, side) {
  const b = p.body, e = p.edge;
  const fx = -Math.sin(p.sh), fz = -Math.cos(p.sh);
  const guess = (w.x-p.sx)*fx + (w.z-p.sz)*fz;
  const arc = p.bArc ?? p.sR;
  const point = laneFoot(p.route,p.ri,p.seg,arc+guess,w.x,w.z,p.laneOff,b.r0,{});
  const ahead = point.arc-arc;
  const { long, wide } = bounds(w,Math.atan2(-point.dx,-point.dz));
  const shift = (w.z-point.z)*point.dx - (w.x-point.x)*point.dz + side*(b.wid/2 + wide + 0.7);
  const out = ahead - long - b.len/2 - 0.6;
  if (out < Math.max(5.4,b.len*0.9) || shift*side < 0.3 || Math.abs(shift)>out*0.43) return;
  const back = ahead + long + b.len/2 + 3;
  const end = back + out;
  const reach = end + b.len/2 + 3;
  if (e.len-p.s < reach || p.routeEnd-p.sR < reach || e.road.rb ||
      (e.sig && e.sigStop>=p.s-1 && e.sigStop-p.s<reach) ||
      p.stops?.some(st=>st.arc>=p.sR-2 && st.arc-p.sR<reach)) return;
  const kerb = sys.kerbOf?.(e.road);
  const slack = b.wid/2 + 0.25 + Math.abs(shift)*b.len*0.35/out;
  // The maximum yaw occurs mid-shift. At either end the car is straight.
  const edge = e.road.w/2 - b.wid/2 - 0.25;
  const lane = p.laneOff*SIDE;
  for (const offset of [lane,lane+shift]) {
    const intrusion = kerb === -e.offSign*Math.sign(offset) ? sys.kerbIntrudes : 0;
    if (Math.abs(offset)>edge-intrusion) return;
  }
  for (let k=p.seg; k<e.pts.length-1 && e.cum[k]-p.s<reach; k++) {
    const a=e.pts[k], c=e.pts[k+1], d=e.cum[k+1]-e.cum[k];
    if (((c[0]-a[0])*fx+(c[1]-a[1])*fz)<0.989*d) return;
  }
  let lo=0, hi=0;
  for (let d=0; d<=reach; d+=2) {
    laneAt(p.route,p.ri,p.seg,arc+d,p.laneOff,point,b.r0);
    const r=(point.z-p.sz)*fx-(point.x-p.sx)*fz;
    lo=Math.min(lo,r); hi=Math.max(hi,r);
  }
  return {x:p.sx,z:p.sz,fx,fz,arc,side,shift,out,back,end,id:w.id,hull:w.hull,signal:0,
    lo:lo+Math.min(0,shift)-slack,hi:hi+Math.max(0,shift)+slack};
}

// Project each obstacle onto the proposed corridor, including approaching
// traffic for the time it will take to get the whole car back into its lane.
function clear(sys,p,m,d) {
  const tail = d-p.body.len/2-0.6, nose = m.end+p.body.len/2+1;
  const horizon = (m.end-d)/SPEED + 2 + Math.max(0,INDICATE-m.signal);
  function overlaps(x,z,y,long,wide,v=0) {
    const u = (x-m.x)*m.fx+(z-m.z)*m.fz;
    const r = (z-m.z)*m.fx-(x-m.x)*m.fz;
    return u+long>=tail && u-long+Math.min(0,v)*horizon<=nose &&
      r+wide>=m.lo && r-wide<=m.hi && sameLevel(p.sy,y,Math.min(14,Math.abs(u-d)));
  }
  function vehicle(c,x,z,y,h,speed) {
    const a=-Math.sin(h)*m.fx-Math.cos(h)*m.fz;
    const b=Math.abs(Math.sin(h)*m.fz-Math.cos(h)*m.fx);
    // Once level with the return taper, leave the opposing lane free.
    // Two parallel cars already abreast need only their actual widths here.
    if (d>=m.back-0.5 && a< -0.99 && ((x-p.sx)*m.fx+(z-p.sz)*m.fz)<(c.len+p.body.len)/2 &&
        m.side*((z-p.sz)*m.fx-(x-p.sx)*m.fz)>(c.wid+b*c.len+p.body.wid)/2+0.18) return false;
    return overlaps(x,z,y,(Math.abs(a)*c.len+b*c.wid)/2,
      (Math.abs(a)*c.wid+b*c.len)/2+0.4,speed*a);
  }
  for (const c of sys.cars) {
    const o=c.ai;
    if (o && o!==p && c!==m.hull && vehicle(c,o.sx,o.sz,o.sy,o.sh,c.speed)) return false;
  }
  for (const c of sys.parkedHulls ?? [])
    if (c!==m.hull && vehicle(c,c.x,c.z,c.y,c.heading,0)) return false;
  for (let i=0; i<sys._obst.length; i+=4) {
    const t=sys._targets[i], a=sys._obst;
    if (t?.id===m.id) continue;
    if (t ? vehicle(t,a[i],a[i+1],a[i+3],t.h,t.speed)
          : overlaps(a[i],a[i+1],a[i+3],a[i+2],1.5)) return false;
  }
  for (const group of [sys.people,sys.walkers]) if (group)
    for (const w of group) if (overlaps(w.x,w.z,w.y,1,0.8)) return false;
  return true;
}

export function passSpeed(sys,p,index,allowed,dt) {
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
      const wait=5.1+((p.seed>>>0)%36)/10;
      p.footWait={...target,x:a[index],z:a[index+1],time:0,wait};
      p.pass=null;
      return 0;
    }
    w.time+=dt;
    if (!allowed) { p.pass=null; return Infinity; }
    if (w.time<w.wait) return 0;
    if (!m) {
      if ((w.retry=(w.retry??0)-dt)>0) return 0;
      w.retry=0.4;
      for (const side of [-SIDE,SIDE]) {
        const candidate=plan(sys,p,w,side);
        if (candidate && clear(sys,p,candidate,0)) { m=p.pass=candidate; break; }
      }
      if (!m) return 0;
    }
    if (!clear(sys,p,m,0)) { p.pass=null; return 0; }
    m.signal+=dt;
    if (m.signal<INDICATE) return 0;
    m.moving=true;
    p.footWait=null;
  }
  const d=(p.bArc ?? p.sR)-m.arc;
  if (d>=m.end+1) { p.pass=null; return Infinity; }
  m.d=d;
  if (!clear(sys,p,m,d)) return 0;
  return SPEED;
}

// Shift the existing front-axle reference along a cosine taper. Its tangent
// and curvature feed the same steering controller as a normal bend.
export function passFoot(m,ft) {
  const d=ft.arc-m.arc;
  const returning=d>=m.back;
  const u=Math.max(0,Math.min(1,(returning ? m.end-d : d)/m.out));
  const k=Math.PI/m.out, a=Math.PI*u;
  const r=m.shift*0.5*(1-Math.cos(a));
  const slope=m.shift*0.5*k*Math.sin(a)*(returning ? -1 : 1);
  const scale=1/Math.sqrt(1+slope*slope);
  const {dx,dz}=ft;
  ft.x-=dz*r; ft.z+=dx*r;
  ft.dx=(dx-dz*slope)*scale; ft.dz=(dz+dx*slope)*scale;
  if (u>0 && u<1) ft.k+=m.shift*0.5*k*k*Math.cos(a)*scale**3;
}
