import { TRAFFIC } from './config.js';
import { laneSide } from './regions.js';
import { canFollow } from './rescue-route.js';
import { laneAt, curveCap } from './ailane.js';
import { blockedResponse, edgeRoom, laneChange, responsePlan, responseSpeed } from './emergency-lane.js';

const side=laneSide();
const clamp=(v,max)=>Math.max(-max,Math.min(v,max));
const wrap=v=>Math.atan2(Math.sin(v),Math.cos(v));

export function rescueLane(tr,e,w=1.9) {
  return Math.min(TRAFFIC.laneOffsetK*(e.road?.w ?? 6),TRAFFIC.laneOffsetMax,edgeRoom(tr,e,w));
}

// Preserve the entry until the back axle clears the rounded junction.
// The medical job owns its remaining directed edges. Consume them only
// after the proposed pose passes the swept hull test.
export function planVan(service,u) {
  const tr=service.traffic, route=[];
  if (u.prevEdge) route.push({e:u.prevEdge,base:-u.prevEdge.len});
  const index=route.length;
  let e=u.edge, end=0;
  for (let i=0;i<12;i++) {
    route.push({e,base:end});
    end+=e.len;
    if (end-u.s>100) break;
    const nx=u.path ? u.path[i] : service._pickNext(e,u.tx,u.tz);
    if (!canFollow(e,nx)) break;
    e=nx;
  }
  const normal=rescueLane(tr,u.edge,u.car.wid);
  const plan=u.onCall && !u.escape && responsePlan(tr,u.car,route,index,u.s,u.path ? u.remaining : Infinity);
  const off=plan?.offset ?? normal;
  const curve=curveCap(route,index,u.s,Math.max(28,u.speed**2/9+8),3.7,4.5,u.laneOff*side,6,5,2);
  const cap=Math.min(curve,Math.sqrt(Math.max(0,9*(end-u.s))),
    responseSpeed(tr,u.car,plan,u.bypass ? side*u.bypass.target : normal));
  return {route,index,end,off,cap};
}

export function advanceVan(service,u,dt,guide) {
  const {route,index,end,off}=guide;
  const lane=u.bypass?.target ?? off*side;
  const travel=Math.max(0,u.speed*dt);
  const {shift,angle,forward}=laneChange(travel,dt,lane-u.laneOff,u.laneYaw,!!u.bypass);
  const desired=u.laneOff+shift;
  const at=laneAt(route,index,u.seg,u.s,u.laneOff*side,{},6);
  const arc=Math.min(end,u.s+forward/Math.max(.7,at.sp));
  const q=laneAt(route,index,u.seg,arc,desired*side,{},6);
  const yaw=Math.atan2(-q.dx,-q.dz)-angle;
  const heading=u.heading+clamp(wrap(yaw-u.heading),Math.min(1.05*dt,.23*travel));
  // A shunt or a changed route can put the reference several metres away.
  // Never recover that error in one update.
  const dx=q.x-u.x,dz=q.z-u.z;
  const k=Math.min(1,travel*1.025/(Math.hypot(dx,dz)||1));
  const x=u.x+k*dx,z=u.z+k*dz;
  if (blockedResponse(service.traffic,u.car,{x,z,heading})) {
    u.speed=u.car.speed=0;
    return;
  }
  if (u.path) u.remaining-=arc-u.s;
  if (u.hospital && u.homeTravel!=null) u.homeTravel+=arc-u.s;
  if (q.i>index) {
    u.prevEdge=route[q.i-1].e;
    if (u.path) u.path.splice(0,q.i-index);
  }
  u.edge=route[q.i].e;
  u.seg=q.seg; u.s=arc-route[q.i].base;
  u.x=x; u.z=z; u.laneOff=desired; u.laneYaw=angle; u.heading=wrap(heading);
  u.y=service._roadY(u);
  service._write(u,dt);
  return arc>=end;
}
