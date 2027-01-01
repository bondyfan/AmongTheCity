import { nearestLane, policeNear } from '../../../../roadlaw.js';
import { pedestrianAtLevel, sameLevel } from '../../../../levelsep.js';
import { bodyGap } from '../../../../traffic-clearance.js';
import { distance } from '../../../kuba/route.js';
import { departure, offset } from './site.js';

export function held(other) {
  const ai=other?.ai;
  return ai && (ai.sigQ || ai.ctlHold || ai.nwait>0 || ai.atStop>=0);
}

// Extra road users during manoeuvres. Parked cars are already
// in vehicles.cars, and the traffic system also lists the Nissan itself.
export function* obstacles(ctx,lead,range,manoeuvre,gradeReach=14) {
  const t=ctx.traffic;
  function near(c) {
    return Math.abs(c.x-lead.x)<range && Math.abs(c.z-lead.z)<range;
  }
  for (const c of ctx.vehicles.cars) {
    if (c!==lead && !c.gone && c.mesh?.visible!==false && near(c) &&
        sameLevel(c.y,lead.y,Math.min(gradeReach,distance(c,lead)))) yield c;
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

// Leave 0.4 s for the next scan and the pedal response. Ease out the
// last few metres so the hard distance guard never has to stop the car.
function stopSpeed(metres) {
  return Math.min(metres,Math.sqrt(8*metres+1.6**2)-1.6);
}

export function traffic(ctx,lead,car,road) {
  const near=ctx.traffic?.edgesNear?.bind(ctx.traffic);
  const exit=departure(road,lead);
  const lane={};
  let age=0, signal=null, limit=Infinity, room=Infinity, passing=false, police=false;
  let blockedBy=null, posted=0, scannedPath;
  function sample(s,path) {
    const line=road.at(s);
    const fx=-Math.sin(line.h), fz=-Math.cos(line.h);
    const match=near && nearestLane(near,line.x,line.z,fx,fz,lane,lead.y,ctx.world.terrain);
    const e=match?.e;
    posted=match?.aligned && e.speed>0 ? Math.min(line.limit,e.speed) : line.limit;
    signal=e?.sig && match.aligned && e.sigStop>=match.s-1 && ctx.traffic.lightOf(e)===2
      ? Math.max(0,e.sigStop-match.s-1) : null;
    limit=room=Infinity;
    blockedBy=null;
    // At twice the limit, allow room to brake into the patrol's vicinity.
    // The Mazda and Nissan can be on opposite sides of a speed sign.
    police=policeNear(lead.x,lead.z,95+posted**2/3,ctx.traffic,ctx.police,lead.y);
    passing=!path && road.straights.some(([a,b])=>s>a && s<b-340) && !police && signal==null &&
      !policeNear(car.x,car.z,105,ctx.traffic,ctx.police,car.y);
    const poses=[], course=path ?? road;
    function at(d) {
      if (!Number.isInteger(2*d)) return course.at(s+d);
      return poses[2*d] ??= course.at(s+d);
    }
    const reach=Math.min(road.length-s,Math.max(24,lead.speed*lead.speed/7+12));
    // A red light can be on the next graph edge. Look far enough ahead
    // to brake before crossing onto that edge at cruising speed.
    if (near && lead.speed>12) for (let d=12;d<reach;d+=12) {
      const p=road.at(s+d);
      const q=nearestLane(near,p.x,p.z,-Math.sin(p.h),-Math.cos(p.h),lane,lead.y,ctx.world.terrain);
      if (!q?.aligned || q.e===e || q.d>(q.e.road?.w ?? 6)/2) continue;
      if (q.e.sig && q.e.sigStop>=q.s-1 && ctx.traffic.lightOf(q.e)===2) {
        signal=Math.min(signal ?? Infinity,d+q.e.sigStop-q.s-1);
        passing=false;
        break;
      }
    }
    const entering=!path && s<=exit.stop;
    let yieldToTraffic=false;
    // Jaselská rises by five metres on this approach. A short deck
    // check would hide the oncoming driver until the last braking metre.
    const range=entering ? 200 : passing ? 420 : reach+15;
    for (const other of obstacles(ctx,lead,range,!!path,entering ? range : 14)) {
      if (entering && other!==car && exit.conflict(s,other)) yieldToTraffic=true;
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
      const space=gap-reserve-.95*speed;
      // Only the difference in stopping distances matters for a moving
      // leader. Keep the hard step guard independent of its velocity.
      const target=Math.max(0,Math.min(speed+space*.65,Math.sqrt(speed**2+7*Math.max(0,space))));
      if (target<limit) { limit=target; blockedBy=other; }
      room=Math.min(room,Math.max(0,gap-1));
    }
    if (signal!=null || yieldToTraffic) {
      const stop=Math.min(signal ?? Infinity,yieldToTraffic ? exit.stop-s : Infinity);
      const speed=stopSpeed(stop);
      if (speed<limit) {
        limit=speed;
        blockedBy=null;
      }
      room=Math.min(room,stop);
    }
  }
  return {
    scan(dt,s,path) {
      age-=dt;
      if (age<=0 || path!==scannedPath || (path && lead.speed<5)) {
        sample(s,path);
        scannedPath=path;
        age=path ? .05 : .1;
      }
    },
    refresh(){age=0;},
    travel(d) {
      room=Math.max(0,room-d);
      if (signal!=null) signal=Math.max(0,signal-d);
    },
    get room(){return room;},get limit(){return limit;},
    get posted(){return posted;},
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
  let end=road.length, free=road.length;
  for (const other of ctx.vehicles.cars) {
    if (other===lead || other.gone || !other.mesh.visible || Math.abs(other.speed)>.5 ||
        other.x<116 || other.x>146 || Math.abs(other.z+75.7)>3.5 ||
        !sameLevel(other.y,ctx.world.surfaceY(other.x,other.z).y)) continue;
    const q=road.project(other);
    if (q.s<s || Math.abs(q.side)>2.15+1.25*Math.abs(Math.cos(other.heading))) continue;
    const stop=q.s-4.5-other.len*.5;
    end=Math.min(end,stop);
    if (other!==car) free=Math.min(free,stop);
  }
  end=Math.max(s,end);
  const p=road.at(end);
  const bay=offset(p,0,-7);
  // When the Mazda is first, guide it to the front of the free pair.
  // Its own bumper limits the Nissan, never its own destination.
  const front=road.at(Math.min(road.length-7,free));
  return {end,front,bay:car.x>p.x && distance(car,p)<12 ? {x:car.x,z:car.z}:bay};
}
