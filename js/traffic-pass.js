import { sameLevel } from './levelsep.js';
import { laneSide } from './regions.js';

const SIDE = laneSide();
const WAIT = 10, INDICATE = 1.4, SPEED = 2.8;
export const footRoom = len => 6 + len*0.55;

// Reserve a straight stretch through the return, with extra room for the
// corners of the body while it is angled. Never plan through a junction.
function plan(sys, p, w, side) {
  const b = p.body, e = p.edge;
  const fx = -Math.sin(p.sh), fz = -Math.cos(p.sh);
  const ahead = (w.x-p.sx)*fx + (w.z-p.sz)*fz;
  const shift = (w.z-p.sz)*fx - (w.x-p.sx)*fz + side*(b.wid/2 + 1.25);
  const out = ahead - b.len/2 - 0.6;
  if (out < footRoom(b.len)-1.5 || shift*side < 0.3 || Math.abs(shift)>out*0.37) return;
  const back = ahead + b.len/2 + 3;
  const end = back + out;
  const reach = end + b.len/2 + 3;
  if (e.len-p.s < reach || p.routeEnd-p.sR < reach || e.road.rb ||
      (e.sig && e.sigStop>=p.s-1 && e.sigStop-p.s<reach) ||
      p.stops?.some(st=>st.arc>=p.sR-2 && st.arc-p.sR<reach)) return;
  const kerb = sys.kerbOf?.(e.road);
  const slack = b.wid/2 + 0.25 + Math.abs(shift)*b.len*0.35/out;
  const edge = e.road.w/2 - slack;
  const lane = p.laneOff*SIDE;
  for (const offset of [lane,lane+shift]) {
    const intrusion = kerb === -e.offSign*Math.sign(offset) ? sys.kerbIntrudes : 0;
    if (Math.abs(offset)>edge-intrusion) return;
  }
  for (let k=p.seg; k<e.pts.length-1 && e.cum[k]-p.s<reach; k++) {
    const a=e.pts[k], c=e.pts[k+1], d=e.cum[k+1]-e.cum[k];
    if (((c[0]-a[0])*fx+(c[1]-a[1])*fz)<0.999*d) return;
  }
  return {x:p.sx,z:p.sz,fx,fz,side,shift,out,back,end,id:w.id,signal:0,
    lo:Math.min(0,shift)-slack,hi:Math.max(0,shift)+slack};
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
    return overlaps(x,z,y,(Math.abs(a)*c.len+b*c.wid)/2,
      (Math.abs(a)*c.wid+b*c.len)/2+0.4,speed*a);
  }
  for (const c of sys.cars) {
    const o=c.ai;
    if (o && o!==p && vehicle(c,o.sx,o.sz,o.sy,o.sh,c.speed)) return false;
  }
  for (const c of sys.parkedHulls ?? [])
    if (vehicle(c,c.x,c.z,c.y,c.heading,0)) return false;
  for (let i=0; i<sys._obst.length; i+=4) {
    if (sys._footIds[i]===m.id) continue;
    const a=sys._obst;
    if (overlaps(a[i],a[i+1],a[i+3],a[i+2],sys._footIds[i]!=null ? 0.7 : 1.5)) return false;
  }
  for (const group of [sys.people,sys.walkers]) if (group)
    for (const w of group) if (overlaps(w.x,w.z,w.y,1,0.8)) return false;
  return true;
}

export function passSpeed(sys,p,index,allowed,dt) {
  const a=sys._obst, id=sys._footIds[index], b=p.body;
  let m=p.pass;
  if (!m?.moving) {
    if (index<0 || !allowed || b.speed>0.08) {
      p.pass=p.footWait=null;
      return Infinity;
    }
    let w=p.footWait;
    if (!w || w.id!==id || Math.hypot(w.x-a[index],w.z-a[index+1])>0.35) {
      p.footWait={id,x:a[index],z:a[index+1],time:0};
      p.pass=null;
      return 0;
    }
    w.time+=dt;
    if (w.time<WAIT) return 0;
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
  const d=(p.sx-m.x)*m.fx+(p.sz-m.z)*m.fz;
  if (d>=m.end+1) { p.pass=null; return Infinity; }
  m.d=d;
  if (!clear(sys,p,m,d)) return 0;
  return SPEED;
}

// Shift the existing front-axle reference along a cosine taper. Its tangent
// and curvature feed the same steering controller as a normal bend.
export function passFoot(m,ft) {
  const d=(ft.x-m.x)*m.fx+(ft.z-m.z)*m.fz;
  const returning=d>=m.back;
  const u=Math.max(0,Math.min(1,(returning ? m.end-d : d)/m.out));
  const k=Math.PI/m.out, a=Math.PI*u;
  const r=m.shift*0.5*(1-Math.cos(a));
  const slope=m.shift*0.5*k*Math.sin(a)*(returning ? -1 : 1);
  const scale=1/Math.sqrt(1+slope*slope);
  ft.x-=m.fz*r; ft.z+=m.fx*r;
  ft.dx=(m.fx-m.fz*slope)*scale; ft.dz=(m.fz+m.fx*slope)*scale;
  ft.k=u>0 && u<1 ? m.shift*0.5*k*k*Math.cos(a)*scale**3 : 0;
}
