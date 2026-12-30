import { WORLD_EPOCH_MS } from './config.js';
import { distPointToSegment } from './geo.js';
import { pedestrianAtLevel, sameLevel } from './levelsep.js';
import { laneSide } from './regions.js';

const SIDE = laneSide();
const finite = v => v && Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z);

// A source just outside the kerb may be on the pavement, or on an
// entirely separate carriageway. Only query the road grid in that fringe.
function otherStreet(tr,p,a,fx,fz) {
  let separate=false;
  tr.edgesNear(a.x,a.z,e=>{
    if (separate || e.offSign<0 || e.road===p.edge.road) return;
    for (let k=1;k<e.pts.length;k++) {
      const [x,z]=e.pts[k-1], [xx,zz]=e.pts[k];
      if (Math.abs((xx-x)*fx+(zz-z)*fz)<.92*(e.cum[k]-e.cum[k-1])) continue;
      if (distPointToSegment(a.x,a.z,x,z,xx,zz)<=e.road.w/2) { separate=true; return; }
    }
  });
  return separate;
}

// Sound alone carries along this street. A bullet that actually crosses
// another street can alarm its drivers too, but only along the finite shot.
function exposure(tr,p,a,end,hit) {
  const fx=-Math.sin(p.sh), fz=-Math.cos(p.sh);
  const x=a.x-p.sx, z=a.z-p.sz;
  const along=x*fx+z*fz, across=z*fx-x*fz;
  const centre=across+SIDE*p.laneOff, half=p.edge.road.w/2;
  if (end) {
    const dx=end.x-a.x, dz=end.z-a.z;
    const lateral=dz*fx-dx*fz;
    const crossing=lateral ? -across/lateral : -1;
    if (crossing>=0 && crossing<=1) {
      const ahead=along+crossing*(dx*fx+dz*fz);
      if (ahead>1 && ahead<Math.min(18,6+p.body.speed) &&
          sameLevel(p.sy+1,a.y+crossing*(end.y-a.y))) return 2;
    }
    const t=Math.max(0,Math.min(1,-(x*dx+z*dz)/(dx*dx+dz*dz || 1)));
    const u=x+t*dx, v=z+t*dz;
    if (u*u+v*v<5**2 && Math.abs(centre+t*lateral)<=half && sameLevel(p.sy+1,a.y+t*(end.y-a.y))) {
      // The line may already be behind the rear bumper. Keep going then.
      const nearest=u*fx+v*fz;
      return nearest>1 || (nearest>=-1 && along>1) ? 2 : 1;
    }
  }
  if (x*x+z*z<(hit ? 44 : 36)**2 && sameLevel(p.sy,a.y-(hit ? 0 : 1.2)) &&
      (Math.abs(centre)<=half || (!hit && Math.abs(centre)<=half+2.5 && !otherStreet(tr,p,a,fx,fz))))
    return along>1 ? 2 : 1;
  return 0;
}

function alertDrivers(tr,a,end,time,hit=false) {
  for (const car of tr.cars) {
    const p=car.ai;
    if (!p?.body || p.wreck || p.stolen || car.driver?.dead || car.rescue || (car===a && !car.driver.hp)) continue;
    const how=exposure(tr,p,a,end,hit);
    if (!how) continue;
    // Keep a burst one event, even when HP arrives before the shot packet.
    // A hit in front can still make a driver already fleeing hesitate once.
    const old=p.gunfire;
    const burst=old && time<old.until && time>=old.at-1;
    if (burst && (!old.hitOnly || hit || time>=old.start+.3)) {
      if (how===2 && time<old.start+.3) old.brake=true;
      continue;
    }
    const style=Math.imul(p.seed ^ Math.imul(p.gen,31),0x9e3779b1)>>>0;
    const start=time+.14+(style & 7)*.035;
    const side=(a.x-p.sx)*Math.cos(p.sh)-(a.z-p.sz)*Math.sin(p.sh);
    p.gunfire={
      at:time, hitOnly:hit, start, brake:how===2 || !!(burst && old.brake), release:start+.7+((style>>>4)&7)*.13,
      away:!hit && Math.abs(side)>1 ? -Math.sign(side) : 0,
      until:start+4+((style>>>8)&7)*.3,
      slow:1.6+((style>>>12)&7)*.48,
      accel:5+((style>>>16)&7)*.24,
    };
  }
}

export function hearGunfire(tr,event) {
  if (!finite(event) || !finite(event.end) || typeof event.id!=='string' || !event.id ||
      event.id.length>160 || !Number.isFinite(event.at)) return;
  const time=(event.at-WORLD_EPOCH_MS)/1000, age=tr.now()-time;
  if (age>2 || age<-.5) return;
  const ids=tr._heardShots ??= new Set();
  if (ids.has(event.id)) return;
  if (ids.size>=128) ids.delete(ids.values().next().value);
  ids.add(event.id);
  alertDrivers(tr,event,event.end,time);
}

// Observation only. Health, the rolling body and any report to the room
// belong exclusively to the confirmed hit, never to a gunfire notification.
export function witnessHit(tr,car) {
  alertDrivers(tr,car,null,tr.now(),true);
}

export function reaction(p,time) {
  const g=p.gunfire;
  if (time>=g.until || time<g.at-1) { p.gunfire=null; return; }
  if (time>=g.start && !p.pass?.moving) return g;
}

// Admission at the lane centre, after the actual model and deck are known.
// The old coarse test at the road centre blocked even the empty reverse lane.
export function wreckAhead(tr,p,len,wid,speed) {
  const fx=-Math.sin(p.sh), fz=-Math.cos(p.sh);
  for (const o of tr._ghosts) {
    const c=o.car;
    if (!c?.driver?.dead) continue;
    const x=o.sx-p.sx,z=o.sz-p.sz,d=x*fx+z*fz;
    if (d<0 || !sameLevel(p.sy,o.sy,Math.min(12,d))) continue;
    const u=Math.abs(Math.sin(o.sh-p.sh)),v=Math.abs(Math.cos(o.sh-p.sh));
    if (Math.abs(z*fx-x*fz)>(wid+v*c.wid+u*c.len)/2+.25) continue;
    if (d<(len+v*c.len+u*c.wid)/2+10+speed*speed/10) return true;
  }
  return false;
}

// A frightened walker can leave the zebra or enter a bypass unexpectedly.
// Include nearby people in the same swept check as cars (holdIfBlocked).
// The scratch list and proxies are reused after each driver's fixed step.
export function guardPedestrians(tr,p,fx,fz,near) {
  const b=p.body, reach=b.len/2+b.speed*b.speed/9+5;
  const pool=tr._personGuards ??= [];
  let cap=Infinity,n=0;
  for (const group of [tr.people,tr.walkers,tr.actors]) if (group)
    for (const w of group) {
      if ((group===tr.actors && w.footId==null) || !Number.isFinite(w.x) || !Number.isFinite(w.z)) continue;
      const x=w.x-p.sx,z=w.z-p.sz;
      if (Math.abs(x)>reach || Math.abs(z)>reach || !pedestrianAtLevel(w,p.sy)) continue;
      const along=x*fx+z*fz,across=Math.abs(z*fx-x*fz);
      const r=w.body===true || w.state==='dead' ? 1 : .5;
      if (across>b.wid/2+r+1 || along< -b.len/2-2 || along>reach) continue;
      const o=pool[n++] ??= {ph:0,sh:0,body:{}};
      o.px=o.sx=w.x; o.pz=o.sz=w.z;
      o.body.len=o.body.wid=2*r;
      near.push(o);
      if (along<b.len/2-.2 || across>b.wid/2+r+.14) continue;
      const gap=along-b.len/2-r-1;
      cap=Math.min(cap,Math.sqrt(9*Math.max(0,gap)));
    }
  p.personAhead=cap<Infinity;
  return cap;
}
