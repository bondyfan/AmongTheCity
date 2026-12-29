// Both pursuit modes steer the same body. A route is a reference for the
// front axle. Changing the route never assigns a pose to the car.
import { AI, cornerR, kinStep, stanley } from './aidriver.js';
import { curveCap, laneFoot, lanePt } from './ailane.js';
import { TRAFFIC } from './config.js';
import { flatDrag } from './flat-tyres.js';
import { blockedMove } from './police-clearance.js';
import { edgeRoom, endResponse, responsePlan, responseSpeed } from './emergency-lane.js';

const LAT = 5.4; // m/s², dry pursuit
const clamp = (x,lo,hi) => Math.min(hi,Math.max(lo,x));
const wrap = a => Math.atan2(Math.sin(a),Math.cos(a));

export function takePatrol(tr,u,car) {
  const p=car.ai;
  // Traffic has already advanced and interpolated this frame. Its timetable
  // can be several metres behind the physical body at a junction or a pass.
  u.x=car.x; u.z=car.z; u.y=car.y ?? 0;
  u.heading=car.heading; u.speed=car.speed ?? 0;
  u.laneOff=p.laneOff ?? 0;
  u.edge=p.edge; u.seg=p.seg ?? 0; u.s=p.s;
  const route=p.route;
  if (route?.length && Number.isFinite(p.bArc)) {
    let i=p.ri;
    while (i+1<route.length && route[i+1].base<=p.bArc) i++;
    u.edge=route[i].e;
    u.s=clamp(p.bArc-route[i].base,0,u.edge.len);
    u.prevEdge=route[i-1]?.e;
    // Finish an already signalled or imminent turn on its original arm.
    if (p.turn || u.edge.len-u.s < Math.max(12,u.speed*u.speed/10+6))
      u.nextEdge=route[i+1]?.e;
    // A signalled exit can sit beyond several short junction links.
    if (p.turn) {
      const end=route.findIndex((leg,j)=>j>=i && leg.e===p.turn.exit);
      if (end>=i) u.committed=route.slice(i,end+1).map(leg=>leg.e);
    }
  }
  u.seed=p.seed;
  u.gen=p.gen;
  u.trip=p.trip;
  u.handoff=true;
  tr.steal(car);
}

export function through(e,n) {
  // A graph twin represents the opposite lane. Connecting the two at a
  // single vertex is never a driveable turnaround. Route via side streets.
  if (!n || n===e.twin || !(n.pts?.length>=2)) return false;
  if (e.ldx*n.fdx+e.ldz*n.fdz>-.55) return true;
  // Splitting a roundabout at a crossing can leave a sub-metre spur
  // reversed on both halves (Poděbradská). Check the actual approaches
  // on either side of that seam. Never connect opposite carriageways.
  if (!e.road.rb || !n.road.rb || e.b!==n.a || e.pts.length<3 || n.pts.length<3 ||
      e.len-e.cum.at(-2)>.5 || n.cum[1]>.5) return false;
  const [x,z]=e.pts.at(-3), [a,b]=n.pts[2];
  return (e.b.x-x)*(a-e.b.x)+(e.b.z-z)*(b-e.b.z)>0;
}

function leg(path,i,e,base) {
  const entry=path[i] ??= {};
  entry.e=e;
  entry.base=base;
}

export function lanePlan(pol,u,tx,tz,brake,dt) {
  const e=u.edge, tr=pol.traffic;
  const off=Math.min(TRAFFIC.laneOffsetK*e.road.w,TRAFFIC.laneOffsetMax,edgeRoom(tr,e,u.wid));
  const reach=Math.max(22,u.speed*u.speed/(2*brake)+12);
  const path=u.path;
  let count=0;
  if (u.prevEdge) leg(path,count++,u.prevEdge,-u.prevEdge.len);
  u.index=count;
  leg(path,count++,e,0);
  if (u.committed?.length===1 && u.s>5) u.committed=null;
  if (!u.committed) u.car.blink=0;
  let end=e.len, last=e, limit=Infinity;
  // Commit before braking. Do not select a different turn on the crossing
  // frame, even when the suspect has just passed or changed direction.
  const ahead=!u.release && !e.mw ? Math.max(85,reach+10) : reach+10;
  for(let i=0;i<20 && end-u.s<ahead;i++) {
    let nx=u.committed?.[i+1] ?? (i===0 ? u.nextEdge : null);
    if(!through(last,nx)) nx=u.cordon?.next.get(last) ?? u.search?.next.get(last) ?? pol._pickNext(last,tx,tz);
    if(!through(last,nx)) {
      limit=Math.sqrt(2*brake*Math.max(0,end-u.s-u.len/2-.5));
      break;
    }
    if(!i) u.nextEdge=nx;
    leg(path,count++,nx,end);
    end+=nx.len; last=nx;
  }
  path.length=count;
  if (e.mw) endResponse(tr,u.car);
  else {
    const stop=u.cordon?.stops?.get(e) ?? Infinity;
    const plan=u.release ? null : responsePlan(tr,u.car,path,u.index,u.s,stop-u.s);
    const target=plan?.offset ?? off;
    // On a short run-out, aim for our own lane as soon as the tail is
    // clear. Steering lock, wheel travel and tyre grip still limit the car.
    if (plan && !plan.middle && stop-u.s<25 && target>u.laneOff) u.laneOff=target;
    else {
      const rate=target>u.laneOff ? 1.65 : 1.45;
      u.laneOff+=clamp(target-u.laneOff,-rate*dt,rate*dt);
    }
    limit=Math.min(limit,responseSpeed(tr,u.car,plan,off));
  }
  const r=cornerR(u.len);
  const tolerance=!u.release && !u.cordon && pol.tier?.stars>=3 && e.road.w>=7 ? .12 : 0;
  return Math.min(limit,curveCap(path,u.index,u.s,reach,4.1,brake,u.laneOff,r,r,
    u.len*.3+Math.max(0,u.speed)*.18,tolerance));
}

export function driveLane(pol,u,dt) {
  const r=cornerR(u.len), fa=u.len*AI.WHEELBASE*.45;
  const f=laneFoot(u.path,u.index,u.seg,u.s+fa,u.x-Math.sin(u.heading)*fa,
    u.z-Math.cos(u.heading)*fa,u.laneOff,r,lanePt,u.s-2,u.s+fa+5);
  // Straighten during the last car length. Trying to recover every last
  // centimetre of lateral error at walking pace parks the patrol diagonally.
  const left=(u.cordon?.stops?.get(u.edge) ?? Infinity)-u.s;
  if (left<7 && Math.abs(f.k)<.025) {
    const fade=clamp((7-left)/3,0,1);
    f.x+=(u.x-Math.sin(u.heading)*fa-f.x)*fade;
    f.z+=(u.z-Math.cos(u.heading)*fa-f.z)*fade;
  }
  const steer=stanley(u,f,u.speed);
  if(!advance(pol,u,steer,dt)) return;
  // Project progress only AFTER the hull cleared the move. Keep the previous
  // edge through the exit so the rounded lane is still the same curve.
  const at=laneFoot(u.path,u.index,u.seg,u.s+u.speed*dt,u.x,u.z,u.laneOff,r,lanePt,
    Math.max(0,u.s-2),u.s+Math.abs(u.speed)*dt+4);
  if (at.i>u.index) {
    if (u.committed) {
      u.committed.splice(0,at.i-u.index);
      if (u.committed[0]!==u.path[at.i].e) u.committed=null;
    }
    u.prevEdge=u.path[at.i-1].e;
    u.edge=u.path[at.i].e;
    u.nextEdge=u.path[at.i+1]?.e;
  }
  u.s=clamp(at.arc-u.path[at.i].base,0,u.edge.len);
  u.seg=at.seg;
}

// Limit actual curvature by wheelbase, steering travel and tyre grip.
// kinStep integrates the centre on the midpoint heading, including at a
// missed frame. Zero distance gives zero rotation irrespective of lock.
export function advance(pol,u,steer,dt) {
  const car=u.car,L=u.len*AI.WHEELBASE;
  const lock=Math.min(AI.LOCK,Math.atan(L*LAT/Math.max(1,u.speed*u.speed)));
  const rate=2.1*dt;
  const wheel=clamp(steer,u.steer-rate,u.steer+rate);
  const k=Math.tan(clamp(wheel,-lock,lock))/L;
  u.kappa=clamp(u.kappa,-Math.tan(lock)/L,Math.tan(lock)/L);
  kinStep(u,k,u.speed,dt,LAT);
  if(car.flats) flatDrag(u,car.flats,dt);
  u.heading=wrap(u.heading);
  if(blockedMove(pol,car,u.x,u.z,u.heading)) {
    u.x=car.x; u.z=car.z; u.heading=car.heading;
    u.speed=u.yaw=u._lat=0;
    return false;
  }
  return true;
}
