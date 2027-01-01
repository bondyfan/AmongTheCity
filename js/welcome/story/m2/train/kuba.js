import { passenger as createPassenger } from '../../../kuba/passenger.js';
import { walking } from '../walk.js';
import { toWorld, toLocal, FLOOR, DOOR_OPEN } from '../../../../traindeck.js';
import { distance } from '../../../kuba/route.js';
import { doors, nearest, DESTINATION } from './station.js';

// The player sits at +v. In the opposite bank the regular passengers only
// take +u cushions, so the -u seat facing the player is always available.
export function pair(t,at) {
  const f = t.frames[at.i];
  const seat = f.spec.seats.reduce((a,b) => Math.abs(a-at.u) < Math.abs(b-at.u) ? a : b);
  const door = f.spec.doors.reduce((a,b) => Math.abs(a-at.u)<Math.abs(b-at.u) ? a : b);
  return { f, seat, door, u:seat-1.68, v:-.66 };
}

// One passenger for all three legs, including a restart on the platform.
export function companion(ctx,resume) {
  const {player} = ctx;
  const passenger = ctx.takeStationPassenger?.() ?? createPassenger(ctx,resume ?? {x:125,z:-73.7});
  const actor = passenger.body;
  const {pos,mesh:body,_cit:person} = actor;
  const walk = walking(ctx,actor);
  let cushion, seated = 0, age = 0, aisle, step, exit, platform;
  if (resume) walk.wait();

  // Capture an open door in world space. If the player steps out first,
  // the last steps still belong to Kuba after the train scene is released.
  function leave(door) {
    if (exit || !door) return;
    const {f,u,inside,outside} = door;
    const wait = toWorld(f,u-1.1,f.side*3.85);
    exit = {inside,outside,wait,deck:f.y+FLOOR,stage:step>0 ? 1 : 0};
    seated = 0;
    cushion = null;
  }
  function alight(dt) {
    const {inside,outside,wait,deck,stage} = exit;
    if (stage===0) {
      if (walk.move(dt,inside,2.35,deck)) exit.stage++;
    } else if (stage===1) {
      const floor = walk.floor(outside);
      const blend = Math.min(1,distance(pos,outside)/2);
      if (walk.move(dt,outside,2.35,floor+(deck-floor)*blend)) exit.stage++;
    } else if (walk.move(dt,wait)) exit.stage = 3;
  }
  function follow(dt,goal) {
    // Remember the player's turns even if Kuba is still on the steps.
    platform?.track();
    if (exit) {
      const byDoor = distance(player.pos,exit.outside)<1.45;
      if (exit.stage<3 || (byDoor && (!platform || distance(pos,player.pos)>.84))) {
        alight(dt);
        return false;
      }
      exit = null;
    }
    return platform ? platform.update(dt) : walk.follow(dt,goal);
  }
  function toCars(dt) {
    // Keep his pace when the keys scene takes over on the forecourt.
    platform ??= walk.platform();
    return follow(dt);
  }

  // Walk in the coach's frame. Forward motion and the change of side
  // between the two stations don't drag a passenger down the aisle.
  function ride(dt,seat) {
    const train = ctx.trains.riding;
    const leaving = train.stopName === DESTINATION && train.halted;
    if (exit && leaving) return alight(dt);
    // The WebGPU pass resolves the light from the moving deck at his feet.
    // A fixed hall profile would also follow him onto the platform.
    if (!cushion) {
      exit = null;
      cushion = seat;
      const at = toLocal(seat.f,pos.x,pos.z);
      step = Math.max(0,at.v*seat.f.side);
      aisle = at.u;
      walk.wait();
    }
    const { f,u,v,door } = cushion;
    age += dt;
    if (leaving) {
      seated = Math.max(0,seated-dt*1.25);
      if (!seated && train.closed<DOOR_OPEN) {
        leave(nearest(doors(train),player.pos));
        if (exit) return alight(dt);
      }
    } else if (step>0 || aisle!==u) {
      const old = toWorld(f,aisle,step*f.side);
      const move = dt*2.35;
      if (step>0 && aisle===door) step = Math.max(0,step-move);
      else {
        const goal = step>0 ? door : u;
        aisle = Math.abs(goal-aisle)<=move ? goal : aisle+Math.sign(goal-aisle)*move;
      }
      const p = toWorld(f,aisle,step*f.side);
      const d = distance(p,old);
      actor.y = f.y+FLOOR-Math.min(.7,Math.max(0,step-1.25)*.56);
      Object.assign(pos,p);
      body.position.set(p.x,actor.y,p.z);
      if (d) body.rotation.y = actor.heading = Math.atan2(old.x-p.x,old.z-p.z);
      actor.walkT += d*1.6;
      person.walk(actor.walkT,d ? .67 : 0,0,d ? 2.35 : 0);
      return;
    } else seated = Math.min(1,seated+dt*1.1);
    const k = seated*seated*(3-2*seated);
    const p = toWorld(f,u,v*k);
    Object.assign(pos,p);
    actor.y = f.y+FLOOR-.425*k;
    body.position.set(p.x,actor.y,p.z);
    body.rotation.y = actor.heading = Math.atan2(-f.c,-f.s) - .38*k;
    person.sitPose(k,0);
    if (person.parts?.head) {
      person.parts.head.rotation.y = k*(-.23+.085*Math.sin(age*.8));
      person.parts.head.rotation.x = k*.04*Math.sin(age*2.7);
    }
  }
  return {passenger,follow,toCars,ride,leave,move:walk.move,dispose:()=>passenger.dispose()};
}
