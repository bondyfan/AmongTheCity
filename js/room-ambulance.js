// The patient picks a path once. Streamed road graphs and traffic differ
// at the edges of two players' views, so send the lane, including elevation.
import { approach } from './rescue-route.js';
import { RescueCrew } from './rescue-crew.js';
import { lostPartner } from './rescue-retreat.js';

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

// Follow the shared clock, with a constant cruising speed and a braking
// segment over the final fifth of the journey. Arrival is exact at eta.
export function vanPose(path,elapsed,duration) {
  const {points,length}=path, t=Math.min(1,Math.max(0,elapsed/duration));
  const s=length*(t<.8 ? t/.9 : 1-(1-t)**2/.36);
  let i=1;
  while (i<points.length-1 && s>points[i].s) i++;
  const a=points[i-1], b=points[i], k=(s-a.s)/(b.s-a.s);
  const x=a.x+k*(b.x-a.x), y=a.y+k*(b.y-a.y), z=a.z+k*(b.z-a.z);
  const heading=Math.atan2(a.x-b.x,a.z-b.z);
  return {x,y,z,heading,speed:length/(duration*.9)*Math.min(1,(1-t)*5)};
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
      r={id:call.id,path,patient:{x:p.x,y:p.y,z:p.z,heading:p.h},ticks:0};
      this.active.set(uid,r);
    }
    const duration=Math.max(4,r.path.length/11);
    if (r.unit && (lostPartner(r.unit.crew) || r.unit.car.damage>=1 || r.unit.car._rammedT>0)) {
      if (r.unit.crew) this.service.retreatResponse(r.unit);
      else this.service.withdraw(r.unit);
      r.unit=null;
      r.done=false;
      r.ticks=0;
      r.retries=(r.retries ?? 0)+1;
      // Reuse the same fall and approach. Never catch up the replacement's
      // care clock from the first crew's ETA or revive with a missing crew.
      r.eta=now+(3+duration)*1000;
    }
    if (r.retries>3) return;
    const age=(now-(r.eta ?? call.eta))/1000;
    if (age < -duration) return;
    const pose=vanPose(r.path,age+duration,duration);
    const u=r.unit ??= this.service.respond(r.patient,pose);
    if (!u) return;
    this.service.moveResponse(u,pose,dt);
    if (age<0) return;
    if (!u.crew) {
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
