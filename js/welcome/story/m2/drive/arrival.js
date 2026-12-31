import { WALK } from '../../../../config.js';
import { pose } from '../../../../bodymoves.js';
import { stopped } from '../../../../ignition.js';
import { parkMotion } from '../../../../carcontrol.js';
import { canInteract } from '../../../activity.js';
import { distance } from '../../../kuba/route.js';
import { offset } from './site.js';

const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
const free=input=>!input || !(input.moveX || input.moveZ || input.attackHeld || input.block ||
  input.mouse?.right || input.touch?.jump || input.keys?.has('Space') || input.keys?.has('KeyW') ||
  input.keys?.has('ArrowUp'));

function turn(body,h,dt) {
  const delta=wrap(h-body.heading);
  body.heading+=Math.max(-5*dt,Math.min(5*dt,delta));
  body.mesh.rotation.y=body.heading;
  return Math.abs(delta)<.08;
}

// The capsule and shoes stay outside the Mazda. Rest the hips against
// the rear wing, bending the knees to compensate for the weight shift.
function lean(player,time,look) {
  const person=player._cit, j=person.parts;
  const w=Math.min(1,time*1.8), k=w*w*(3-2*w);
  person.standPose();
  if (person.human) person.state.kind='proc';
  const back=.3*k/player.mesh.scale.x;
  const leg=-j.kneeL.position.y-j.footL.position.y;
  const angle=Math.asin(Math.min(.8,back/leg));
  j.body.position.z=back;
  j.body.position.y=leg*(Math.cos(angle)-1)-.018*k;
  pose(j,{llx:angle+.22*k,kl:-.44*k,fl:.22*k-angle,
    lrx:angle+.14*k,kr:-.28*k,fr:.14*k-angle});
  pose(j,{tx:.16+.013*Math.sin(2*time),ty:look*.22,hx:-.14,hy:look*.67,
    alx:-.26,alz:-.18,el:.34,arx:.31,arz:-.12,er:1.48},k);
}

export function firstArrival(ctx,car,lead,kuba,action) {
  const {player,world,storyCars}=ctx;
  const rest=offset(car,-car.wid/2-WALK.radius-.04,-1.15);
  const friend=offset(car,-2.05,-3.15);
  const walk={world,input:{keys:new Set(),moveX:0,moveZ:0},camYaw:0};
  let time=0, posing=false, released=false, shot=false, together=false, approach=0;

  function clear(p) {
    return Math.abs(world.walkY(p.x,p.z)-car.y)<.45 &&
      !world.collide({...p},WALK.radius,{yLo:car.y,aboveY:car.y+.3});
  }
  function release() {
    if (posing && !player.inCar && !player.boarding && !player.exiting && !player.ragdoll &&
        !player.vault && !player.cover && player.held==null) player._cit.standPose();
    if (shot) storyCars.camReset();
    posing=shot=false;
    time=0;
  }
  function stand() {
    released=true;
    release();
  }
  function idle() {
    return player.grounded && !player.inCar && !player.boarding && !player.exiting && !player.doorAnim &&
      !player.cover && !player.aimLock && !player.vault && !player.bike && !player.transitRide &&
      !ctx.footCombat?.armed && free(ctx.input) && player.speed<=.15;
  }
  function step(dt,mission) {
    if (!canInteract(ctx)) return;
    if (ctx.game.car===car) {
      release();
      if (player.inCar!==car || player.seat!==0 || player.doorAnim || !stopped(car) ||
          car.airborne || car._parkKick || !free(ctx.input))
        return mission.hint('Zůstaň stát a uvolni ovládání');
      if (!clear(rest) || !clear(offset(car,-car.wid/2-.85,-.35)))
        return mission.hint('Nech místo u dveří řidiče');
      if (!ctx.exitThroughDoor) return mission.hint('Vystup z Mazdy · '+action);
      parkMotion(car);
      car.ignition='off';
      ctx.exitThroughDoor(car);
      return;
    }
    if (released || together) return;
    if (!idle() || !stopped(car) || distance(player.pos,rest)>1.9) {
      if (posing || !free(ctx.input)) stand();
      return;
    }
    const d=distance(player.pos,rest);
    if (d>.02) {
      const k=Math.min(1,dt*1.5/d);
      const next={x:player.pos.x+(rest.x-player.pos.x)*k,z:player.pos.z+(rest.z-player.pos.z)*k};
      if (!clear(next)) return release();
      turn(player,Math.atan2(player.pos.x-rest.x,player.pos.z-rest.z),dt);
      Object.assign(player.pos,next);
      player.y=world.walkY(next.x,next.z);
      player.mesh.position.set(next.x,player.y,next.z);
      player.walkT+=d*k*1.6;
      player._cit.walk(player.walkT,.5,0,1.5);
      return;
    }
    if (!turn(player,car.heading+Math.PI/2,dt)) return;
    posing=true;
    time+=dt;
    const p=kuba.body.inCar ? lead : kuba.body.pos;
    const angle=Math.atan2(rest.x-p.x,rest.z-p.z);
    lean(player,time,Math.max(-1.25,Math.min(1.25,wrap(angle-player.heading))));
  }
  // Walk along the driver's side on the live street, with the same
  // collision and ground checks as the player's normal on-foot movement.
  function join(dt) {
    const body=kuba.body;
    if (body.inCar || body.exiting || body.doorAnim) {
      kuba.update(dt,false);
      return false;
    }
    const p=body.pos, d=distance(p,friend);
    approach+=dt;
    // A parked obstruction can close the last step. Let the player come
    // to the actual driver, but never start a conversation across the lot.
    const blocked=approach>5 && distance(p,player.pos)<3.5;
    walk.camYaw=Math.atan2(p.x-friend.x,p.z-friend.z);
    walk.input.moveZ=d>.25 && !blocked ? -Math.min(.88,d) : 0;
    body.update(dt,walk);
    const gap=distance(p,player.pos);
    if ((!blocked && d>.45) || body.speed>.1 || gap>3.5 || Math.abs(player.y-body.y)>1) return false;
    const h=Math.atan2(p.x-player.pos.x,p.z-player.pos.z);
    const facing=turn(body,h,dt);
    if (!canInteract(ctx) || !player.grounded || player.vault || player.doorAnim || player.speed>.15) return false;
    together=true;
    if (posing) {
      time=Math.max(0,Math.min(time,.56)-1.7*dt);
      lean(player,time,1.25);
      if (time) return false;
      stand();
    }
    return (!idle() || turn(player,h+Math.PI,dt)) && facing;
  }
  function frame() {
    if (!posing || !canInteract(ctx)) return;
    const eye=offset(car,-5.1,-4.25);
    const focus=offset(car,-.95,-1.65);
    ctx.camera.position.set(eye.x,car.y+1.68,eye.z);
    ctx.camera.lookAt(focus.x,car.y+.91,focus.z);
    ctx.camera.updateMatrixWorld(true);
    shot=true;
  }
  return {step,join,frame,release,stand,get posing(){return posing;}};
}
