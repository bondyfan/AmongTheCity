import { nearestLane, policeNear } from '../../../../roadlaw.js';
import { pedestrianAtLevel, sameLevel } from '../../../../levelsep.js';
import { bodyGap } from '../../../../traffic-clearance.js';
import { distance } from '../../../kuba/route.js';
import { offset } from './site.js';

export function held(other) {
  const ai=other?.ai;
  return ai && (ai.sigQ || ai.ctlHold || ai.nwait>0 || ai.atStop>=0);
}

// Extra road users for a low-speed manoeuvre. Parked cars are already
// in vehicles.cars, and the traffic system also lists the Nissan itself.
export function* obstacles(ctx,lead,range,manoeuvre) {
  const t=ctx.traffic;
  function near(c) {
    return Math.abs(c.x-lead.x)<range && Math.abs(c.z-lead.z)<range;
  }
  for (const c of ctx.vehicles.cars) {
    if (c!==lead && !c.gone && c.mesh?.visible!==false && near(c) &&
        sameLevel(c.y,lead.y,Math.min(14,distance(c,lead)))) yield c;
  }
  if (!manoeuvre || !t) return;
  for (const group of [t.people,t.busPassengers?.people,t.walkers,t.blockers,t.actors]) {
    if (!group) continue;
    for (const item of group) {
      const c=item.hull ?? item;
      if (c===lead || !near(c) || ctx.vehicles.cars.has?.(c)) continue;
      if (group===t.people || group===t.busPassengers?.people || group===t.walkers) {
        if (!pedestrianAtLevel(c,lead.y)) continue;
      } else if (!sameLevel(c.y,lead.y)) continue;
      yield {x:c.x,z:c.z,heading:c.heading ?? 0,speed:c.speed ?? 0,len:c.len || 1,wid:c.wid || 1};
    }
  }
}

export function clearance(lead,p,c) {
  return bodyGap(p.x,p.z,p.h,lead.len,lead.wid,c.x,c.z,c.heading,c.len,c.wid);
}

// Share the sampled poses between neighbours. Following the actual arc
// sees a queue after a bend and lets a passing car clear the old lane.
function freePath(lead,other,at,reach) {
  const gap=d=>clearance(lead,at(d),other);
  for (let d=0,lo=0;d<=reach;) {
    const space=gap(d);
    if (space<.2) {
      let hi=d;
      for (let i=0;i<5;i++) {
        const mid=(lo+hi)/2;
        if (gap(mid)<.2) hi=mid; else lo=mid;
      }
      return lo;
    }
    // At a bend even the outside corner travels less than twice the
    // centre distance. Close to a body probe at half-metre intervals.
    lo=d;
    d+=Math.max(.5,Math.floor(space-.2)*.5);
  }
  return Infinity;
}

export function traffic(ctx,lead,car,road) {
  const near=ctx.traffic?.edgesNear?.bind(ctx.traffic);
  const lane={};
  let age=0, signal=null, limit=Infinity, room=Infinity, passing=false, police=false;
  let blockedBy=null;
  function sample(s,path) {
    const line=road.at(s);
    const fx=-Math.sin(line.h), fz=-Math.cos(line.h);
    const match=near && nearestLane(near,line.x,line.z,fx,fz,lane,lead.y,ctx.world.terrain);
    const e=match?.e;
    signal=e?.sig && match.aligned && e.sigStop>=match.s-1 && ctx.traffic.lightOf(e)===2
      ? Math.max(0,e.sigStop-match.s-1) : null;
    limit=room=Infinity;
    blockedBy=null;
    police=policeNear(car.x,car.z,105,ctx.traffic,ctx.police,car.y);
    passing=!path && road.straights.some(([a,b])=>s>a && s<b-340) && !police && signal==null;
    const poses=[], course=path ?? road;
    function at(d) {
      if (!Number.isInteger(2*d)) return course.at(s+d);
      return poses[2*d] ??= course.at(s+d);
    }
    const reach=Math.min(road.length-s,Math.max(24,lead.speed*lead.speed/7+12));
    for (const other of obstacles(ctx,lead,passing?420:reach+15,!!path)) {
      const x=other.x-lead.x, z=other.z-lead.z;
      const ahead=x*fx+z*fz, side=z*fx-x*fz;
      if (other!==car && passing && ahead> -80 && ahead<410 && side<1.6 && side> -8 &&
          (ahead<100 || Math.cos(other.heading-lead.heading)<.6)) passing=false;
      if (ahead<=0 || ahead>reach+12 || Math.abs(side)>reach+10) continue;
      const gap=freePath(lead,other,at,reach);
      if (!Number.isFinite(gap)) continue;
      const speed=Math.max(0,Math.cos(other.heading-at(gap).h)*other.speed);
      // Leave space to steer out of a long stop. Preserve the final
      // bumper clearance for the pair of bays on the station aisle.
      const reserve=road.length-s<40 ? 1.65 : !path && other!==car && speed<.5 ? 3.8 : 2;
      const target=Math.max(0,speed+(gap-reserve-.95*speed)*.65);
      if (target<limit) { limit=target; blockedBy=other; }
      room=Math.min(room,Math.max(0,gap-1));
    }
    if (signal!=null) {
      limit=Math.min(limit,Math.sqrt(9*signal));
      room=Math.min(room,signal);
    }
  }
  return {
    scan(dt,s,path) {
      age-=dt;
      if (age<=0 || path) { sample(s,path); age=.1; }
    },
    refresh(){age=0;},
    travel(d) {
      room=Math.max(0,room-d);
      if (signal!=null) signal=Math.max(0,signal-d);
    },
    get room(){return room;},get limit(){return limit;},
    get red(){return signal!=null;},get police(){return police;},
    get open(){return passing;},get blocker(){return blockedBy;},
  };
}

// Only rejoin well behind a player who has actually gone on ahead.
// The two cars can never switch places; the Mazda is never moved.
export function rejoin(ctx,road,car,s,progress,stuck) {
  const behind=stuck>8?85:165;
  if (progress.away>15 || progress.s-s<2*behind) return;
  for (let gap=behind;gap<behind+48;gap+=8) {
    const at=progress.s-gap, p=road.at(at);
    if (distance(p,car)<behind*.8) continue;
    let clear=true;
    for (const other of ctx.vehicles.cars) {
      if (distance(p,other)<12+other.len*.5) { clear=false; break; }
    }
    if (clear) return at;
  }
}

// The first trip may have left a player's car at the GPS pin. Locate the
// last available pair along the aisle, in front of any parked obstruction.
export function parking(ctx,road,lead,car,s) {
  let end=road.length;
  for (const other of ctx.vehicles.cars) {
    if (other===lead || other.gone || !other.mesh.visible || Math.abs(other.speed)>.5 ||
        other.x<116 || other.x>146 || Math.abs(other.z+75.7)>3.5) continue;
    const q=road.project(other);
    if (q.s<s || Math.abs(q.side)>2.15+1.25*Math.abs(Math.cos(other.heading))) continue;
    end=Math.min(end,q.s-4.5-other.len*.5);
  }
  end=Math.max(s,end);
  const p=road.at(end);
  const bay=offset(p,0,-7);
  // If the player arrived before Kuba, let them stay where they stopped.
  return {end,bay:car.x>p.x && distance(car,p)<12 ? {x:car.x,z:car.z}:bay};
}
