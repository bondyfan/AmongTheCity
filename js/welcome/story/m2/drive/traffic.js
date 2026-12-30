import { nearestLane, policeNear } from '../../../../roadlaw.js';
import { distance } from '../../../kuba/route.js';
import { offset } from './site.js';

// Project onto the current tangent at the nose. A crossing bus presents
// its length to this lane, a car in the opposite lane only its width.
export function traffic(ctx,lead,car,road) {
  const near=ctx.traffic?.edgesNear?.bind(ctx.traffic);
  const lane={};
  let age=0, signal=null, limit=Infinity, room=Infinity, passing=false, police=false;
  let blockedBy=null;
  function sample(s) {
    const fx=-Math.sin(lead.heading), fz=-Math.cos(lead.heading);
    const match=near && nearestLane(near,lead.x,lead.z,fx,fz,lane,lead.y,ctx.world.terrain);
    const e=match?.e;
    signal=e?.sig && match.aligned && e.sigStop>=match.s-1 && ctx.traffic.lightOf(e)===2
      ? Math.max(0,e.sigStop-match.s-1) : null;
    limit=room=Infinity;
    blockedBy=null;
    police=policeNear(car.x,car.z,105,ctx.traffic,ctx.police,car.y);
    passing=road.straights.some(([a,b])=>s>a && s<b-340) && !police && signal==null;
    for (const other of ctx.vehicles.cars) {
      if (other===lead || other.gone || other.mesh.visible===false) continue;
      const x=other.x-lead.x, z=other.z-lead.z;
      const ahead=x*fx+z*fz, side=z*fx-x*fz;
      if (ahead< -80 || ahead>410 || Math.abs(side)>12) continue;
      if (other!==car && passing && side<1.6 && side> -8 &&
          (ahead<100 || Math.cos(other.heading-lead.heading)<.6)) passing=false;
      if (ahead<=0 || ahead>88 || Math.abs(other.y-lead.y)>3.6) continue;
      const along=Math.cos(other.heading-lead.heading), across=Math.sin(other.heading-lead.heading);
      const halfWidth=(Math.abs(across)*other.len+Math.abs(along)*other.wid)/2;
      if (Math.abs(side)>lead.wid/2+halfWidth+.2) continue;
      const gap=ahead-(lead.len+Math.abs(along)*other.len+Math.abs(across)*other.wid)/2;
      const speed=Math.max(0,along*other.speed);
      const target=Math.max(0,speed+(gap-2.1-.95*speed)*.65);
      if (target<limit) { limit=target; blockedBy=other; }
      room=Math.min(room,Math.max(0,gap-1));
    }
    if (signal!=null) {
      limit=Math.min(limit,Math.sqrt(9*signal));
      room=Math.min(room,signal);
    }
  }
  return {
    scan(dt,s) {
      age-=dt;
      if (age<=0) { sample(s); age=.1; }
    },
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
