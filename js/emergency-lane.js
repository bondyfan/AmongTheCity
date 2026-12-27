// A flashing light bar can belong to a parked car or a player. Only the
// driver holding a live route can request a corridor. Bases are road metres
// in the responder's route, independent of the civilian timetable.
import { sameLevel } from './levelsep.js';
import { laneSide } from './regions.js';
import { laneAt } from './ailane.js';
import { AI, kinStep } from './aidriver.js';
import { bodyGap } from './traffic-clearance.js';

const side=laneSide();
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const point={};
const length=c=>c.len ?? 4.7;
const width=c=>c.wid ?? 1.9;

// Traffic supplies actual cars, wrapped parked hulls and compact markers
// for people walking across the carriageway, bicycles and tram sections.
function obstacle(tr,group,item) {
  if (group===tr.walkers) {
    const size=item.body ? 1.8 : .85;
    return {x:item.x,y:item.y,z:item.z,len:size,wid:size};
  }
  if (group!==tr.blockers) return item;
  if (item.hull || !item.half || item.len) return item.hull ?? item;
  return {x:item.x,y:item.y,z:item.z,len:item.half*2,wid:item.tram ? 2.7 : .85};
}

export function edgeRoom(tr,e,w,sign=1) {
  const parked=tr.kerbOf?.(e.road)===-side*sign*(e.offSign ?? 1);
  return Math.max(0,((e.road?.w ?? 6)-w)/2-(parked ? (tr.kerbIntrudes ?? 0)+.35 : .16));
}

export function endResponse(tr,car) {
  tr?.responses?.delete(car);
}

// Two services can select the same approach in the same frame, before
// Traffic has refreshed its blockers. Only look upstream, on this edge,
// and choose the space before creating either the vehicle or its crew.
export function departure(service,u,e,start,offset,poseOn) {
  for (const back of [0,18,26,34,10,7]) {
    const s=start-back;
    if (back && (s<3 || e.mw)) continue;
    const pose=poseOn(e,s,0);
    u.edge=e; u.s=s; u.seg=pose.seg;
    u.heading=Math.atan2(-pose.dx,-pose.dz);
    u.x=pose.x-pose.dz*offset;
    u.z=pose.z+pose.dx*offset;
    u.y=service._roadY(u);
    if (e.mw || !blockedResponse(service.traffic,u,u,true)) return true;
  }
  u.edge=null;
  return false;
}

// Same directed edge, its actual reverse, or a shared junction. A car on
// the far side of the junction can leave it. Do not stop a car in the box.
function conflict(r,p) {
  const e=p.edge;
  if (!e || e.mw || !r.route || Math.abs(p.sx-r.car.x)>120 || Math.abs(p.sz-r.car.z)>120) return;
  const near=Math.hypot(p.sx-r.car.x,p.sz-r.car.z);
  if (!sameLevel(p.sy,r.car.y,near)) return;
  let crossing;
  for (let i=r.index;i<r.route.length;i++) {
    const {e:leg,base}=r.route[i];
    const start=base-r.arc;
    if (start>r.reach || leg.mw) break;
    const end=start+leg.len;
    if (leg===e || leg.twin===e) {
      const s=p.s+Math.max(0,(p.bArc ?? 0)-(p.sR ?? 0));
      const along=leg===e ? start+s : end-s;
      const against=leg!==e;
      if (along<-(length(r.car)+p.body.len)/2-2 || along>r.reach+(against ? Math.min(24,p.body.speed*1.6) : 0)
          || along>r.left+4) return;
      return {along,against};
    }
    if (leg.b && leg.b===e.b && end>=-5 && end<Math.min(r.reach,r.left+1) && sameLevel(p.sy,r.car.y,Math.min(near,18))) {
      const line=e.len-p.s-p.body.len/2-Math.max(4.5,(leg.road?.w ?? 6)/2+1);
      if (line>=-.6 && line<Math.max(14,p.body.speed**2/7+8) && end<Math.max(26,r.car.speed*4+10))
        crossing={line};
    }
  }
  return crossing;
}

// One short-lived latch per civilian. A second responder renews it even
// while the first one's rear bumper is already on the next graph edge.
export function giveWay(tr,p,dt) {
  if (p.edge.mw || p.pass?.moving) { p.refuge=null; return; }
  let out=false,cap=Infinity;
  if (tr.responses?.size) for (const r of tr.responses.values()) {
    const q=conflict(r,p);
    if (!q) continue;
    if (q.line!=null) {
      cap=Math.min(cap,Math.sqrt(7*Math.max(0,q.line-.3)));
      continue;
    }
    // Opposing drivers only need to move if the responder needs the middle.
    if (q.against && !r.middle && (p.edge.road?.w ?? 6)>5.5) continue;
    out=true;
    // Slow down, retaining enough rolling speed to steer out of the way.
    cap=Math.min(cap,Math.max(2.6,p.body.speed-3.4*dt));
  }
  if (out || cap<Infinity) {
    const y=p.refuge ??= {out:false,hold:0};
    p.reverse=p.boxed=0;
    // Signal before rolling. A short driver-specific reaction time also
    // lets the first gaps open naturally in a closely spaced queue.
    if (out && !y.out && p.body.speed<.2) y.react=.12+((p.seed>>>0)*37%13)*.026;
    if (y.react>0) {
      y.react-=dt;
      cap=0;
    }
    y.out ||= out;
    y.hold=.88;
    y.cap=cap;
  } else if (p.refuge) {
    const y=p.refuge;
    y.hold-=dt;
    y.cap=y.hold>0 ? 0 : 3.5;
    if (!y.out && y.hold<=0) p.refuge=null;
  }
  return p.refuge;
}

// The shoulder is a steering target only. Allow a tyre just over the edge
// on a clear verge, keeping the normal margins at parking, bridges and walls.
export function refugeOffset(tr,p,normal,dt) {
  const y=p.refuge,b=p.body,e=p.edge;
  const parked=tr.kerbOf?.(e.road)===-side*(e.offSign ?? 1);
  const verge=!parked && !e.road.br && !e.road.tun && e.road.w>=4.5;
  const room=edgeRoom(tr,e,b.wid)+(verge ? .28 : 0);
  const out=y.hold>0;
  const goal=out ? Math.min(room,Math.max(normal,2.7)) : normal;
  laneAt(p.route,p.ri,p.seg,p.bArc ?? p.sR,goal,point,b.r0);
  const lateral=(b.z-point.z)*point.dx-(b.x-point.x)*point.dz;
  const angle=Math.atan2(-point.dx,-point.dz)-b.heading;
  // Leave the return indicator on until the car has unwound its turn.
  // Otherwise a stopped queue can leave it pointing across its own lane.
  const aligned=Math.abs(lateral)<.04 && Math.cos(angle)>(out ? .999 : .9998);
  y.blink=(out ? 1 : -1)*side;
  if (out) {
    y.settled=aligned || (y.settled && Math.abs(lateral)<.08);
    if (y.settled) y.cap=Math.min(y.cap,Math.max(0,b.speed-3.4*dt));
    else if (b.speed<2.8) y.cap=Math.min(y.cap,Math.max(.9,Math.sqrt(16*Math.abs(lateral)+16*Math.abs(Math.sin(angle)))));
  } else {
    y.settled=false;
    if (aligned) p.refuge=null;
  }
  return goal;
}

// Allow a stopped queue to inch forward only within the free section
// before its stop line. Its timetable and the next intersection stay put.
export function refugeRoom(p,arc) {
  if (p.atStop>=0 || p.ndone || p.stops?.length) return 0;
  const e=p.edge,base=p.route[p.ri].base;
  const line=e.len-p.body.len/2-Math.max(5.5,e.ctlBack ?? 0,e.road.w/2+1.5);
  return Math.max(0,Math.min(p.routeEnd-.5,base+line,
    e.sig ? base+e.sigStop-.25 : Infinity)-arc);
}

// Pursue a point ahead of the car along the offset lane. Only the bicycle
// integrator moves the body. At rest the wheel may turn but the car cannot.
export function steerRefuge(p,v,dt,aLat) {
  const b=p.body,L=b.len*AI.WHEELBASE;
  // On the return, aim a little closer to finish straightening before
  // reaching the last responder parked beyond the queue.
  const look=Math.max(1.95,L*(p.refuge.hold>0 ? .85 : .7))+Math.max(0,v-2.6)*.52;
  laneAt(p.route,p.ri,p.seg,(p.bArc ?? p.sR)+look,p.laneOff,point,b.r0);
  const x=point.x-b.x,z=point.z-b.z;
  const cross=x*Math.cos(b.heading)-z*Math.sin(b.heading);
  const lock=Math.min(AI.LOCK,Math.atan(aLat*L/Math.max(1,v*v)));
  const target=clamp(Math.atan2(2*L*cross,x*x+z*z),-lock,lock);
  const rate=dt*(b.len>6 ? 1.25 : 1.85);
  const steer=b.steer+clamp(target-b.steer,-rate,rate);
  b.phys=false;
  const throttle=1.85+((p.seed>>>0)*13%7)*.09;
  kinStep(b,Math.tan(steer)/L,clamp(v,0,Math.max(0,b.speed+throttle*dt)),dt,aLat);
}

// Emergency vehicles have their own route samplers. Resolve the distance
// travelled along the new heading, with steering limited by turning radius.
// Neither the heading nor the offset can change while waiting for a gap.
export function laneChange(travel,dt,error,previous=0,bypass=false) {
  const d=Math.abs(travel);
  const limit=Math.min(bypass ? .48 : .26,1.45*dt/Math.max(.001,d));
  const wanted=clamp(error/(bypass ? 1.4 : 2.4),-limit,limit);
  const turn=Math.min(.85*dt,.2*d);
  const angle=previous+clamp(wanted-previous,-turn,turn);
  const mid=(previous+angle)*.5;
  return {angle,shift:d*Math.sin(mid),forward:d*Math.cos(mid)};
}

// Choose the strip between the two queues using actual widths. A single
// queue on a narrow road can leave space in the empty opposing lane. When
// both sides are occupied the braking and hull tests below still apply.
export function responsePlan(tr,car,route,index,arc,left=Infinity) {
  const e=route[index].e;
  if (e.mw) { endResponse(tr,car); return; }
  const fleet=tr.responses ??= new Map();
  const old=fleet.get(car);
  const r={car,route,index,arc,left,reach:clamp(48+(car.speed ?? 0)*2.7,48,92),middle:false,cap:Infinity};
  fleet.set(car,r);
  let lo=-edgeRoom(tr,e,width(car),-1),hi=edgeRoom(tr,e,width(car));
  for (const other of tr.cars ?? []) {
    const p=other.ai;
    if (!p?.body || p.wreck || other.driver?.dead) continue;
    const q=conflict(r,p);
    if (!q || q.line!=null || q.along>Math.max(35,(car.speed ?? 0)*2.8+10)) continue;
    // On a short straight run-out a patrol needs to start unwinding as
    // its front clears the last car. The queue still waits for the tail.
    if (car.pursuit?.cordon && left<24 && !q.against && q.along<0 && e===p.edge &&
        Math.abs(Math.cos(car.heading)*(other.x-car.x)-Math.sin(car.heading)*(other.z-car.z))
          >(width(car)+width(other))/2+.65) continue;
    const margin=edgeRoom(tr,p.edge,width(other))-(width(car)+width(other))/2-.35;
    if (q.against) lo=Math.max(lo,-margin);
    else { hi=Math.min(hi,margin); r.middle=true; }
  }
  // Release only when the tail has cleared the last car, even across a
  // short link or while a crossing briefly breaks the queue.
  if (r.middle) r.until=1;
  else if (old?.until>0) {
    r.until=old.until-Math.hypot(car.x-old.x,car.z-old.z);
    r.middle=true;
    hi=Math.min(hi,old.offset);
  }
  r.x=car.x; r.z=car.z;
  if (r.middle) {
    r.offset=clamp(Math.min(0,hi),Math.min(0,lo),edgeRoom(tr,e,width(car)));
    r.cap=lo>hi ? 4 : Math.abs(r.offset)>.3 ? 7 : 12;
  }
  return r;
}

// Compare with the lane tangent, not the nose while steering into the gap.
// Use bumper distances even for buses, and brake before the contact guard.
export function responseSpeed(tr,car,plan,normal) {
  if (!plan) return Infinity;
  const {route,index,arc}=plan;
  const off=plan.offset ?? normal;
  let cap=plan.cap;
  const speed=car.speed ?? 0;
  const reach=12+speed*speed/8+speed;
  for (const group of [tr.cars,tr.parkedHulls,tr.responses.keys(),tr.blockers,tr.walkers]) if (group)
    for (const item of group) {
      if (Math.abs(item.x-car.x)>reach+12 || Math.abs(item.z-car.z)>reach+12) continue;
      const o=obstacle(tr,group,item);
      if (o===car) continue;
      const dx=o.x-car.x,dz=o.z-car.z;
      let d=-dx*Math.sin(car.heading)-dz*Math.cos(car.heading);
      if (d<0 || d>reach || !sameLevel(car.y,o.y,d)) continue;
      const q=o.ai?.body && conflict(plan,o.ai);
      if (q?.along!=null) d=q.along;
      if (d<0) continue;
      const lane=laneAt(route,index,0,arc+d,off,point);
      const h=Math.atan2(-lane.dx,-lane.dz),a=(o.heading ?? h)-h;
      const wide=Math.abs(Math.cos(a))*width(o)+Math.abs(Math.sin(a))*length(o);
      const lat=Math.abs((o.z-lane.z)*lane.dx-(o.x-lane.x)*lane.dz);
      if (lat>(width(car)+wide)/2+.21) continue;
      const gap=d-(length(car)+length(o))/2-1.6;
      const v=Math.max(0,(o.speed ?? 0)*Math.cos(a));
      // Finish the last centimetres of braking instead of creeping
      // indefinitely towards a stationary pedestrian or a closed gap.
      if (v<.05 && gap<.25) return 0;
      cap=Math.min(cap,Math.sqrt(Math.max(0,v*v+8*gap)),Math.max(0,v+gap*1.2));
    }
  return cap;
}

// A responder sees both the presented pose and the completed fixed step.
// For a vehicle pushed into an existing overlap allow separating moves only.
export function blockedResponse(tr,car,next,spawn=false) {
  const dh=Math.atan2(Math.sin(next.heading-car.heading),Math.cos(next.heading-car.heading));
  const dx=next.x-car.x,dz=next.z-car.z;
  const n=Math.max(1,Math.ceil((Math.hypot(dx,dz)+Math.abs(dh)*length(car)*.6)/.16));
  const spawning=spawn && tr.vehicles?.cars;
  for (const group of [tr.cars,tr.parkedHulls,tr.responses?.keys(),tr.blockers,tr.walkers,spawning]) if (group)
    for (const item of group) {
      if (Math.abs(next.x-item.x)>22+Math.abs(dx) || Math.abs(next.z-item.z)>22+Math.abs(dz)) continue;
      const c=obstacle(tr,group,item);
      if (c===car || !sameLevel(car.y,c.y)) continue;
      for (let o=c;o;o=o===c && c.ai?.body!==c ? c.ai?.body : null) {
        const gap=t=>bodyGap(car.x+dx*t,car.z+dz*t,car.heading+dh*t,length(car),width(car),
          o.x,o.z,o.heading ?? car.heading,length(c),width(c));
        const start=gap(0);
        if (spawn && start<1) return true;
        if (start>.2+n*.16) continue;
        for (let i=1;i<=n;i++) if (gap(i/n)<Math.min(.2,start)-1e-6) return true;
      }
    }
  return false;
}
