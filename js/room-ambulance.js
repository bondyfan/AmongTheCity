// The patient picks a path once. Streamed road graphs and traffic differ
// at the edges of two players' views, so send the lane, including elevation.
import { approach } from './rescue-route.js';
import { RescueCrew } from './rescue-crew.js';
import { lostPartner } from './rescue-retreat.js';
import { projectEdge } from './roadlaw.js';
import { sameLevel } from './levelsep.js';
import { laneSide } from './regions.js';
import { blockedResponse, endResponse, laneChange, responsePlan, responseSpeed } from './emergency-lane.js';
import { rescueLane } from './rescue-drive.js';

const gap = (p,q) => Math.hypot(p.x-q.x,p.z-q.z);

function road(service, p) {
  const r = approach(service.traffic,p);
  if (!r) return [];
  const edges = [r.e,...r.path], points = [];
  let s = r.s, i = 0, left = r.length;
  for (;;) {
    while (s > edges[i].len && i < edges.length-1) s -= edges[i++].len;
    const q = service.roadPoint(edges[i],s);
    // Stop short of a patient lying in our lane.
    if (left < 12 && gap(q,p)<4) break;
    points.push(q);
    if (!left) break;
    const step = Math.min(5,left);
    s += step;
    left -= step;
  }
  return points;
}

// No connected road in the tile. Use the longest open approach to the
// scene, checking from the patient outwards for a building in the way.
function offRoad(service,p) {
  let best = [];
  for (let i=0;i<16;i++) {
    const angle = i*Math.PI/8, points = [];
    for (let d=5;d<=65;d+=3) {
      const x=p.x+Math.sin(angle)*d, z=p.z+Math.cos(angle)*d;
      const y=service.peds.groundAt(x,z);
      if (points.length>=2 && (Math.abs(points.at(-1).y-y)>1.5 ||
          service.traffic.world?.buildingHitAt?.(x,y+1,z))) break;
      points.push({x,y,z});
    }
    if (points.length>best.length) best=points;
    if (best.length===21) break;
  }
  return best.reverse();
}

export function approachLine(service,p) {
  const pack=pts=>pts.flatMap(q=>[q.x-p.x,q.y-p.y,q.z-p.z].map(v=>Math.round(v*10) || 0));
  const line=pack(road(service,p));
  return readLine(line,p) ? line : pack(offRoad(service,p));
}

export function readLine(line,p) {
  if (!Array.isArray(line) || line.length<6 || line.length>120 || line.length%3 ||
      !line.every((n,i)=>Number.isInteger(n) && Math.abs(n)<=(i%3===1 ? 30000 : 3600))) return null;
  let length=0;
  const points=[];
  for (let i=0;i<line.length;i+=3) {
    const q={x:p.x+line[i]/10,y:p.y+line[i+1]/10,z:p.z+line[i+2]/10};
    if (points.length) {
      const d=gap(q,points.at(-1));
      if (!d) continue;
      length+=d;
    }
    points.push({...q,s:length});
  }
  if (length<1 || length>360 || gap(points.at(-1),p)>130) return null;
  return {points,length};
}

// The wire format and the nominal arrival time are shared. Associate each
// sample with its local directed lane once. Missing tiles, a different deck
// or an off-road approach must never claim priority on the nearest street.
function matchRoads(service,path) {
  const {traffic:tr}=service,legs=[];
  for (let i=0;i<path.points.length;i++) {
    const p=path.points[i],next=path.points[i+1];
    if (!next) break;
    let best=2;
    const offer=e=>{
      if (!e?.road || !e.pts?.length || !e.cum) return;
      const q=projectEdge(e,p.x,p.z,{});
      if (q.d>e.road.w/2+.5 || q.dx*(next.x-p.x)+q.dz*(next.z-p.z)<.72*(next.s-p.s)) return;
      const lane=service.roadPoint(e,q.s),d=gap(p,lane);
      if (!sameLevel(p.y,lane.y) || d>=best) return;
      best=d;
      p.edge=e;
      p.roadS=q.s;
    };
    if (tr.edgesNear) tr.edgesNear(p.x,p.z,offer);
    else tr.edges?.forEach(offer);
    if (!p.edge) continue;
    if (p.edge!==legs.at(-1)?.e) legs.push({e:p.edge,base:p.s-p.roadS});
    p.leg=legs.length-1;
  }
  path.legs=legs;
}

export function vanPose(path,elapsed,duration) {
  const {points,length}=path, t=Math.min(1,Math.max(0,elapsed/duration));
  const s=length*(t<.8 ? t/.9 : 1-(1-t)**2/.36);
  let i=1;
  while (i<points.length-1 && s>points[i].s) i++;
  const a=points[i-1], b=points[i], k=(s-a.s)/(b.s-a.s);
  const x=a.x+k*(b.x-a.x), y=a.y+k*(b.y-a.y), z=a.z+k*(b.z-a.z);
  const heading=Math.atan2(a.x-b.x,a.z-b.z);
  return {x,y,z,heading,speed:length/(duration*.9)*Math.min(1,(1-t)*5),s,segment:i-1};
}

// Local traffic can delay the shared journey. Charge that delay to care
// too, so no rescuer gets out in the queue or catches up through a car.
function follow(service,r,age,dt,duration) {
  const tr=service.traffic,u=r.unit,car=u.car;
  const path=r.path,from=path.points[u.segment];
  const elapsed=age-r.age;
  if (elapsed<=0) return elapsed;
  const step=Math.min(.1,elapsed);
  let delay=0,shift=0;
  if (from?.edge && r.age<0) {
    const plan=responsePlan(tr,car,path.legs,from.leg,u.s,path.length-u.s);
    const off=rescueLane(tr,from.edge,car.wid);
    if (plan?.middle) shift=laneSide()*(plan.offset-off);
    const speed=responseSpeed(tr,car,plan,off);
    const nominal=vanPose(path,r.age+duration,duration).speed;
    const target=Math.min(u.speed+4.2*step,speed);
    const v=Math.max(u.speed-6*step,target);
    // The network clock can jump while a local lane remains blocked.
    // Use the time actually travelled, never replay the skipped seconds.
    if (nominal>0) delay=elapsed-step*Math.min(1,v/nominal);
  } else endResponse(tr,car);
  const pose=vanPose(path,age+duration-delay,duration);
  const travel=Math.max(0,pose.s-u.s);
  const change=laneChange(travel,step,shift-r.shift,r.laneYaw);
  const offset=r.shift+change.shift;
  pose.x+=Math.cos(pose.heading)*offset;
  pose.z-=Math.sin(pose.heading)*offset;
  const h=pose.heading-change.angle-car.heading;
  const turn=Math.min(1.1*step,.23*travel);
  pose.heading=car.heading+Math.max(-turn,Math.min(turn,Math.atan2(Math.sin(h),Math.cos(h))));
  if (blockedResponse(tr,car,pose)) {
    u.speed=car.speed=0;
    return elapsed;
  }
  if (delay && step) pose.speed*=Math.min(1,(elapsed-delay)/step);
  r.shift=offset;
  r.laneYaw=change.angle;
  service.moveResponse(u,pose,dt,age-delay<0);
  return delay;
}

export class RoomAmbulances {
  constructor(service) {
    this.service=service;
    this.active=new Map();
  }

  drop(uid) {
    const r=this.active.get(uid);
    if (r?.unit) this.service.withdraw(r.unit);
    this.active.delete(uid);
  }

  draw(uid,p,call,now,dt) {
    let r=this.active.get(uid);
    if (r?.id!==call.id) {
      this.drop(uid);
      const path=readLine(call.line,p);
      if (!path) return;
      matchRoads(this.service,path);
      r={id:call.id,path,patient:{x:p.x,y:p.y,z:p.z,heading:p.h},ticks:0};
      this.active.set(uid,r);
    }
    const duration=Math.max(4,r.path.length/11);
    if (r.unit && (lostPartner(r.unit.crew) || r.unit.car.damage>=1 || r.unit.car._rammedT>0)) {
      if (r.unit.crew) this.service.retreatResponse(r.unit);
      else this.service.withdraw(r.unit);
      r.unit=null;
      r.delay=0;
      r.done=false;
      r.ticks=0;
      r.retries=(r.retries ?? 0)+1;
      // Reuse the same fall and approach. Never catch up the replacement's
      // care clock from the first crew's ETA or revive with a missing crew.
      r.eta=now+(3+duration)*1000;
    }
    if (r.retries>3) return;
    let age=(now-(r.eta ?? call.eta))/1000-(r.delay ?? 0);
    if (age < -duration) return;
    if (!r.unit) {
      if (r.waiting!=null) {
        r.delay=(r.delay ?? 0)+age-r.waiting;
        age=r.waiting;
      }
      const pose=vanPose(r.path,age+duration,duration);
      if (blockedResponse(this.service.traffic,pose,pose,true)) {
        r.waiting=age;
        return;
      }
      r.waiting=null;
      r.unit=this.service.respond(r.patient,pose);
      if (!r.unit) return;
      this.service.moveResponse(r.unit,pose,dt,age<0);
      r.shift=0;
      r.laneYaw=0;
    } else if (!r.unit.crew) {
      const delay=follow(this.service,r,age,dt,duration);
      r.delay=(r.delay ?? 0)+delay;
      age-=delay;
    }
    r.age=age;
    const u=r.unit;
    if (age<0) return;
    if (!u.crew) {
      endResponse(this.service.traffic,u.car);
      u.crew=new RescueCrew(this.service,u);
      const ground=u.crew.ground;
      u.crew.ground=(x,z)=>Math.hypot(x-p.x,z-p.z)<1.6 ? p.y : ground(x,z);
    }
    // A joining viewer starts at the same treatment phase. Stop as soon
    // as both medics finish, even if a background tab resumes much later.
    const ticks=Math.min(Math.floor(age*30),r.ticks+30*60);
    while (!r.done && r.ticks<ticks) {
      r.ticks++;
      r.done=u.crew.update(1/30);
    }
    return r.done ? 'done' : u.crew.phase;
  }

  clear() {
    for (const uid of this.active.keys()) this.drop(uid);
  }
}
