import { INTERIOR, WALK } from '../../../config.js';
import { distance } from '../../kuba/route.js';

export function besidePlayer({world,player},goal,side=0) {
  const p = player.pos;
  const d = distance(p,goal);
  const x = d ? (goal.x-p.x)/d : 1, z = d ? (goal.z-p.z)/d : 0;
  const lead = side ? Math.min(d,1.25) : 1;
  const at = {x:p.x+x*lead-z*side,z:p.z+z*lead+x*side};
  // Keep the same clearance as the player at the stair railing and wall.
  world.collide?.(at,WALK.radius,{interior:true,yLo:player.y+INTERIOR.stepUp-.06,
    yHi:player.y+INTERIOR.headroom,aboveY:player.y+.3});
  return at;
}

// Keep the passenger's physical and rendered positions together. The same
// Player will use the Nissan's door controller after the walk.
export function walking(ctx,body) {
  const {pos,mesh} = body;
  const {world,player} = ctx;
  const trail = [];
  let last, target;

  // Use the same raised paving, stairs and tunnel floor as the player.
  function floor(at) {
    return world.supportY(at.x,at.z,body.y+INTERIOR.stepUp);
  }

  function move(dt,to,pace=WALK.walk,height) {
    const d = distance(pos,to);
    const step = d > .035 ? Math.min(d,pace*dt) : 0;
    const face = step ? to : player.pos;
    const angle = Math.atan2(pos.x-face.x,pos.z-face.z)-body.heading;
    const turn = Math.atan2(Math.sin(angle),Math.cos(angle));
    body.heading += Math.sign(turn)*Math.min(Math.abs(turn),dt*5);
    if (step) {
      pos.x += (to.x-pos.x)*step/d;
      pos.z += (to.z-pos.z)*step/d;
    }
    body.y = height ?? floor(pos);
    mesh.position.set(pos.x,body.y,pos.z);
    mesh.rotation.y = body.heading;
    body.walkT += step*1.6;
    body.speed = step ? step/dt : 0;
    body._cit.walk(body.walkT,Math.min(1,body.speed/3.5),0,body.speed);
    return d-step <= .035;
  }

  // Aim only a pace ahead of the player. A change of signpost or a train
  // arriving while the player stands still must not start another walk.
  function follow(dt,goal) {
    const p = player.pos;
    if (!last || distance(last,p) > .08) {
      if (goal && distance(p,goal)>.5) {
        target = besidePlayer(ctx,goal,.9);
      } else if (!target || distance(target,p)>2) {
        const gap = distance(pos,p) || 1;
        target = {x:p.x+(pos.x-p.x)/gap,z:p.z+(pos.z-p.z)/gap};
      }
      last = {x:p.x,z:p.z};
      if (!trail.length || distance(last,trail.at(-1))>.6) trail.push(last);
    }
    // When the player runs ahead, follow their turns through the underpass
    // and around the building instead of cutting across the corner.
    const gap = distance(pos,p);
    if (gap < 2.2) trail.length = 0;
    while (trail.length && (trail.length>96 || distance(pos,trail[0])<1.1)) trail.shift();
    const pace = Math.min(WALK.jog,Math.max(WALK.walk,player.speed || 0)+Math.max(0,gap-1));
    move(dt,trail[0] ?? target,pace);
    return distance(pos,p)<3;
  }

  function wait() {
    trail.length = 0;
    last = {x:player.pos.x,z:player.pos.z};
    target = {x:pos.x,z:pos.z};
  }
  return {follow,move,wait,floor};
}
