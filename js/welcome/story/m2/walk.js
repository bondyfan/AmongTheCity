import { INTERIOR, WALK } from '../../../config.js';
import { distance } from '../../kuba/route.js';
import { towardsCars } from './forecourt.js';
import { start as cars } from './drive/site.js';

function clearance(y) {
  return {interior:true,yLo:y+INTERIOR.stepUp-.06,yHi:y+INTERIOR.headroom,aboveY:y+.3};
}

export function besidePlayer({world,player},goal,side=-1,lead=0) {
  const p = player.pos;
  const d = distance(p,goal);
  const x = d ? (goal.x-p.x)/d : 1, z = d ? (goal.z-p.z)/d : 0;
  lead = Math.min(d,lead);
  const at = {x:p.x+x*lead-z*side,z:p.z+z*lead+x*side};
  // Keep the same clearance as the player at the stair railing and wall.
  world.collide?.(at,WALK.radius,clearance(player.y));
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

  function pose(dt,heading,step,height) {
    const angle = heading-body.heading;
    const turn = Math.atan2(Math.sin(angle),Math.cos(angle));
    body.heading += Math.sign(turn)*Math.min(Math.abs(turn),dt*5);
    body.y = height ?? floor(pos);
    mesh.position.set(pos.x,body.y,pos.z);
    mesh.rotation.y = body.heading;
    body.walkT += step*1.6;
    body.speed = step ? step/dt : 0;
    body._cit.walk(body.walkT,Math.min(1,body.speed/3.5),0,body.speed);
  }

  function move(dt,to,pace=WALK.walk,height) {
    const d = distance(pos,to);
    const step = d > .035 ? Math.min(d,pace*dt) : 0;
    const face = step ? to : player.pos;
    const heading = Math.atan2(pos.x-face.x,pos.z-face.z);
    if (step) {
      pos.x += (to.x-pos.x)*step/d;
      pos.z += (to.z-pos.z)*step/d;
    }
    pose(dt,heading,step,height);
    return d-step <= .035;
  }

  // In Pardubice, stay a pace ahead through the narrow station entrances.
  function follow(dt,goal) {
    const p = player.pos;
    if (!last || distance(last,p) > .08) {
      if (goal && distance(p,goal)>.5) {
        target = besidePlayer(ctx,goal,.9,1.25);
      } else if (!target || distance(target,p)>2) {
        const gap = distance(pos,p) || 1;
        target = {x:p.x+(pos.x-p.x)/gap,z:p.z+(pos.z-p.z)/gap};
      }
      last = {x:p.x,z:p.z};
      if (!trail.length || distance(last,trail.at(-1))>.6) trail.push(last);
    }
    // Follow the player's turns through the underpass.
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
  return {follow,move,wait,floor,platform:()=>platformWalk(ctx,body,pose)};
}

// In Přelouč the signposts guide the player. Kuba follows the path actually
// taken, including detours, with his own stride and time to notice a gap.
function platformWalk({player,world},body,pose) {
  const {pos} = body;
  const trail = [];
  let last = {x:player.pos.x,z:player.pos.z};
  let dx = 0, dz = 0, age = 0, sinceStep = 0;
  let pace = 0, reaction = 0, moving = false, hurry = false;
  let pause = 0, untilPause = 12, singleFile = 0, backingOff = false;

  function track() {
    const p = player.pos;
    const d = distance(p,last);
    if (d < .42) return;
    dx = (p.x-last.x)/d;
    dz = (p.z-last.z)/d;
    sinceStep = 0;
    // Double back without completing an abandoned loop.
    for (let i=trail.length-2;i>=0;i--) {
      if (distance(p,trail[i])<.55) {
        trail.length = i;
        break;
      }
    }
    trail.push(last);
    if (trail.length>256) trail.shift();
    last = {x:p.x,z:p.z};
  }

  // Use the player's clearance and substep length, including at the train,
  // station wall and parked cars. Never animate a stride blocked by a wall.
  function advance(dt,at) {
    const d = distance(pos,at);
    const length = Math.min(d,pace*dt);
    if (!length) return 0;
    const n = Math.ceil(length/(WALK.radius*.8));
    const sx = (at.x-pos.x)*length/d/n, sz = (at.z-pos.z)*length/d/n;
    let step = 0;
    for (let i=0;i<n;i++) {
      const next = {x:pos.x+sx,z:pos.z+sz};
      if (world.collide?.(next,WALK.radius,clearance(body.y))) singleFile = .85;
      const moved = distance(pos,next);
      if (moved>length/n+.001) break;
      step += moved;
      Object.assign(pos,next);
    }
    return step;
  }

  function update(dt) {
    const p = player.pos;
    const gap = distance(pos,p);
    if (!dt) return gap<3;
    age += dt;
    sinceStep += dt;
    singleFile -= dt;
    while (trail.length && distance(pos,trail[0])<1.15) trail.shift();
    if (gap<1.85) trail.length = 0;

    // A resumed or interrupted walk may have no samples across the station.
    // In that case recover the signed footway, never aim through the hall.
    if (!trail.length && gap>5 && towardsCars(p)===cars) {
      for (let at=towardsCars(pos);at!==cars && trail.length<5;at=towardsCars(at)) trail.push(at);
    }

    const x = pos.x-p.x, z = pos.z-p.z;
    const ahead = x*dx+z*dz;
    const passing = sinceStep<.38 && gap<3.6 && ahead>0;
    if (gap<.84 && !passing) backingOff = true;
    if (gap>1.4 || passing || (!pace && gap>=.84)) backingOff = false;
    if (gap>5.4) hurry = true;
    if (gap<3.6) hurry = false;
    if (gap>4.8) pause = 0;
    if (untilPause<=0 && moving && !hurry && gap<2.8 && !passing && sinceStep<.3) {
      pause = 1.05;
      untilPause = 17+4*Math.sin(age);
    }
    pause -= dt;
    if (gap<1.52 || passing || pause>0) moving = false;
    if (!moving) {
      reaction = gap>2 && !passing && pause<=0 ? reaction+dt : 0;
      if (reaction>.38+.09*Math.sin(age)) moving = true;
    }

    // Ordinary walking has a slow variation in tempo. Only a sustained
    // separation calls for a jog, with a different threshold to ease off.
    const stride = WALK.walk-.1+.15*Math.sin(age*1.35)+.09*Math.sin(age*.57);
    const walk = stride+Math.min(1.05,(gap-1.9)*.58);
    let want = moving ? (hurry ? Math.min(WALK.jog*1.05,2.1+gap*.52) : walk) : 0;
    let at = trail[0] ?? p;
    if (gap<3.4 && singleFile<=0) {
      // Keep a shoulder free. Give way on the side we're already on when
      // the player walks back past us instead of spinning around with them.
      const side = x*dz-z*dx;
      const offset = Math.min(1,(3.4-gap)*.78)*(.92+.09*Math.sin(age*.8));
      at = {x:p.x+dz*offset,z:p.z-dx*offset};
      if (passing) {
        const shift = (side<0 ? -1 : 1)*Math.max(0,1-Math.abs(side));
        at = {x:pos.x+dz*shift,z:pos.z-dx*shift};
        want = shift ? 1.65 : 0;
      } else if (backingOff) {
        at = gap>.04 ? {x:pos.x+x/gap,z:pos.z+z/gap} : {x:pos.x+1,z:pos.z};
        want = gap<.84 ? .95 : 0;
      }
    }
    pace += Math.max(-6*dt,Math.min(3.9*dt,want-pace));
    const fromX = pos.x, fromZ = pos.z;
    const step = advance(dt,at);
    const heading = step ? Math.atan2(fromX-pos.x,fromZ-pos.z) : Math.atan2(x,z);
    if (moving && !hurry) untilPause -= step;
    pose(dt,heading,step);
    pace = body.speed;
    return distance(pos,p)<3;
  }

  return {track,update};
}
