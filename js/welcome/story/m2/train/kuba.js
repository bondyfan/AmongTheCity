import { makeCitizen } from '../../../../citizen.js';
import { toWorld, FLOOR } from '../../../../traindeck.js';
import { indoorProfile } from '../../../../indoor-light/profiles.js';
import { distance } from '../../../kuba/route.js';
import { walkIn, platformPath, point, coords, doors, nearest, DESTINATION } from './station.js';

// The player sits at +v. In the opposite bank the regular passengers only
// take +u cushions, so the -u seat facing the player is always available.
export function pair(t,at) {
  const f = t.frames[at.i];
  const seat = f.spec.seats.reduce((a,b) => Math.abs(a-at.u) < Math.abs(b-at.u) ? a : b);
  const door = f.spec.doors.reduce((a,b) => Math.abs(a-at.u)<Math.abs(b-at.u) ? a : b);
  return { f, seat, door, u:seat-1.68, v:-.66 };
}

export function companion(ctx) {
  const person = makeCitizen({uid:'welcome-kuba'});
  const body = person.group;
  body.name = 'Kuba';
  ctx.scene.add(body);
  const pos = {x:125,z:-73.7};
  let index = 0, stride = 0, floor = ctx.world.walkY(pos.x,pos.z);
  body.position.set(pos.x,floor,pos.z);
  body.rotation.y = Math.atan2(pos.x-ctx.player.pos.x,pos.z-ctx.player.pos.z);
  let stairs, number, cushion, seated = 0, age = 0;
  let indoors = false, aisle, step;
  function walk(dt,to,below) {
    const d = distance(pos,to);
    const speed = d < .1 ? 0 : Math.min(d/dt, distance(pos,ctx.player.pos)>13 ? 3.9 : 2.45);
    if (speed) {
      body.rotation.y = Math.atan2(pos.x-to.x,pos.z-to.z);
      pos.x += (to.x-pos.x)*speed*dt/d;
      pos.z += (to.z-pos.z)*speed*dt/d;
    } else body.rotation.y = Math.atan2(pos.x-ctx.player.pos.x,pos.z-ctx.player.pos.z);
    const sp = ctx.world.stationPassages;
    const bottom = sp?.nearby(pos.x,pos.z)?.bottom;
    const limit = below && Number.isFinite(bottom) ? bottom + 1 : floor + .7;
    floor = sp?.floor(pos.x,pos.z,limit) ?? ctx.world.walkY(pos.x,pos.z);
    body.position.set(pos.x,floor,pos.z);
    stride += speed*dt*1.6;
    person.walk(stride,Math.min(1,speed/3.5),0,speed);
    return distance(pos,to)<.18;
  }
  function follow(dt,platform,train) {
    if (cushion) {
      // The player stepped straight back out in Pardubice.
      cushion = null;
      seated = 0;
      index = walkIn.length+(stairs?.length ?? 0);
      Object.assign(pos,(train && nearest(doors(train),ctx.player.pos)?.outside) || ctx.player.pos);
    }
    if (index < walkIn.length) {
      if (walk(dt,walkIn[index],false) && (index < walkIn.length-1 || platform)) index++;
      return;
    }
    if (!platform) return;
    if (platform.n !== number) {
      number = platform.n;
      stairs = platformPath(number);
      const {u,v} = coords(stairs.at(-1));
      stairs.push(point(u,v-3.5));
    }
    const step = index-walkIn.length;
    if (step < stairs.length) {
      if (walk(dt,stairs[step],step === 2)) index++;
      return;
    }
    const landing = stairs.at(-1), {u,v} = coords(landing);
    const door = train && nearest(doors(train),landing);
    const wait = door ? toWorld(door.f,door.u-1.2,door.f.side*4.05) : point(u+1.6,v);
    walk(dt,wait,false);
  }

  // Walk in the coach's frame. Forward motion and the change of side
  // between the two stations don't drag a passenger down the aisle.
  function ride(dt,seat) {
    if (!indoors) {
      indoorProfile(body,'hall-person');
      indoors = true;
    }
    if (!cushion) {
      cushion = seat;
      step = 2.95;
      aisle = seat.door;
    }
    const { f,u,v } = cushion;
    const train = ctx.trains.riding;
    const leaving = train.stopName === DESTINATION && train.halted;
    const door = leaving && !f.enabled?.[f.spec.doors.indexOf(cushion.door)]
      ? f.spec.doors.find((_,i)=>f.enabled?.[i]) : cushion.door;
    age += dt;
    if (leaving) seated = Math.max(0,seated-dt*1.25);
    if (!seated && (leaving && door != null || !leaving && (step>0 || aisle!==u))) {
      const old = toWorld(f,aisle,step*f.side);
      const move = dt*2.35;
      if (!leaving && step>0) step = Math.max(0,step-move);
      else if (leaving && aisle===door) {
        if (train.closed<.2) step = Math.min(3.65,step+move);
      } else {
        const goal = leaving ? door : u;
        aisle = Math.abs(goal-aisle)<=move ? goal : aisle+Math.sign(goal-aisle)*move;
      }
      const p = toWorld(f,aisle,step*f.side);
      const d = distance(p,old);
      body.position.set(p.x,f.y+FLOOR-Math.min(.7,Math.max(0,step-1.25)*.56),p.z);
      if (d) body.rotation.y = Math.atan2(old.x-p.x,old.z-p.z);
      stride += d*1.6;
      person.walk(stride,d ? .67 : 0,0,d ? 2.35 : 0);
      return;
    }
    if (!leaving) seated = Math.min(1,seated+dt*1.1);
    const k = seated*seated*(3-2*seated);
    const p = toWorld(f,u,v*k);
    body.position.set(p.x,f.y+FLOOR-.425*k,p.z);
    body.rotation.y = Math.atan2(-f.c,-f.s) - .38*k;
    person.sitPose(k,0);
    if (person.parts?.head) {
      person.parts.head.rotation.y = k*(-.23+.085*Math.sin(age*.8));
      person.parts.head.rotation.x = k*.04*Math.sin(age*2.7);
    }
  }
  return {follow,ride,dispose:()=>person.dispose()};
}
