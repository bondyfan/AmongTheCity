// Detached dogs pursue only the author of the blow. Their owner can have
// lost the walking schedule or left in an ambulance before the next tick.
import { followFence } from './dog-fence.js';
import { gaitStep } from './dog-gait.js';
import { makeDog, rnd } from './dogwalk.js';
import { DOG_BREEDS, DOG_TINTS } from './pedprops.js';
import { yardDepth, yardClear, yardStep } from './dog-yard-path.js';

const distance = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);
const small = d => d.breed.key === 'small';
const biteRange = d => .29+.59*d.breed.size;

export function defend(d, target, now, choose = Math.random) {
  if (d.dead || !target || !Number.isFinite(target.x + target.z)) return;
  if (d.incident?.target === target) return;
  if (now < d.restUntil || (d.incident && !target.bite)) return;
  const action = d.breed.key === 'low' ? 'flee' : choose() < .5 ? 'chase' : 'bark';
  const distant = distance(d,target) >= 35;
  d.incident = {target, action, distant, until:now + (distant ? 2 : action === 'chase' ? 13 : 6),
    nextBark:now, nextBite:now+.48, windup:0, stuck:0, x:d.x, z:d.z};
  d.loose = true;
  d.mode = action;
  d.v = 0;
  d.taut = 0;
}

export function collapse(d, sound) {
  if (d.dead) return false;
  d.dead = d.loose = true;
  d.incident = null;
  d.mode = 'dead';
  d.v = d.reach = d.wag = d.bite = d.bark = d.fall = 0;
  sound(d,'yelp');
  return true;
}

export function stepSignals(d, dt) {
  if (d.dead) d.fall = Math.min(1,d.fall + dt/.41);
  d.bark = Math.max(0,d.bark - dt*3.35);
  d.bite = Math.max(0,d.bite - dt*4.8);
}

function face(d, dx, dz, dt) {
  if (Math.abs(dx)+Math.abs(dz) < .001) return;
  const angle = Math.atan2(-dx,-dz) - d.h;
  const limit=dt*(6.9-.41*Math.min(6,d.v));
  const delta=Math.atan2(Math.sin(angle),Math.cos(angle))*Math.min(1,dt*(d.follow?.active ? 17 : 10));
  d.h += Math.max(-limit,Math.min(limit,delta));
}

function stride(d, dt, travel) {
  gaitStep(d,dt,travel);
  d.sit *= Math.max(0,1-dt*7);
  const alert=d.inside || d.follow?.active || d.incident;
  const wag=alert ? .24 : d.head<-.4 ? .35 : .16;
  d.wag += (wag-d.wag) * Math.min(1,dt*6);
}

// A sweep with overlapping paw-sized probes. City.collide includes live
// panels, doors, vehicle hulls and both kinds of garden fence. Never commit
// its push-out position on the far side of a thin object.
function clear(d, x, z, env) {
  const world = env.world;
  if (!world) return true;
  const dx = x-d.x, dz = z-d.z, steps = Math.max(1,Math.ceil(Math.hypot(dx,dz)/.105));
  const at = {}, band = {interior:true};
  const radius = .09 + .08*d.breed.size;
  let y = env.groundY(d.x,d.z);
  for (let i=1;i<=steps;i++) {
    at.x = d.x+dx*i/steps;
    at.z = d.z+dz*i/steps;
    const floor = env.groundY(at.x,at.z);
    if (Math.abs(floor-y) > .29) return false;
    y = floor;
    band.yLo = y+.04;
    band.yHi = y+.64*d.breed.size;
    band.aboveY = y+.3;
    if (world.collide?.(at,radius,band)) return false;
    if (!world.collide && (world.solidAt?.(at.x,band.yHi,at.z) ||
        world.buildingHitAt?.(at.x,band.yHi,at.z) ||
        world.gardens?.contacts?.collide(at,radius,band) ||
        world.gardenContacts?.collide(at,radius,band))) return false;
  }
  return true;
}

// A kick interrupts the lunge and buys space. Keep the lead, the current
// incident and the yard boundary intact when normal movement resumes.
export function stepRecoil(d, dt, env, owner) {
  const r = d.recoil;
  if (!r) return false;
  const travel = t => {
    const k = Math.min(1,t/.225);
    return .54*k*k*(3-2*k);
  };
  const step = travel(r.t+dt)-travel(r.t);
  const x = d.x+r.x*step, z = d.z+r.z*step;
  const slack = !owner || Math.hypot(x-owner.hx,z-owner.hz) <= d.breed.lead;
  const move = step && slack && (!d.yard || yardClear(d,x,z)) && clear(d,x,z,env);
  if (move) { d.x=x; d.z=z; r.travel+=step; }
  r.t += dt;
  d.head = -.52*Math.sin(Math.PI*Math.min(1,r.t/.44));
  stride(d,dt,move ? step : 0);
  if (r.t >= .62) d.recoil = null;
  return true;
}

function trot(d, dt, dx, dz, speed, stop, env) {
  const length = Math.hypot(dx,dz);
  face(d,dx,dz,dt);
  if (d.yard && length) {
    const facing=(-Math.sin(d.h)*dx-Math.cos(d.h)*dz)/length;
    speed*=Math.max(0,facing)**2;
    speed=Math.min(speed,Math.sqrt(21*Math.max(0,length-stop)));
  }
  d.v = Math.min(d.v + dt*13,speed);
  const step = Math.min(Math.max(0,length-stop),d.v*dt);
  if (!step) return 0;
  let x = d.x+dx*step/length, z = d.z+dz*step/length;
  // Carve the turn on the approach. A rapidly passing runner can move
  // the intercept across our path faster than the shoulders can rotate.
  if (d.follow?.active && !d.nav.route.length) {
    const diff=Math.atan2(-dx,-dz)-d.h;
    const h=d.h+Math.max(-.21,Math.min(.21,Math.atan2(Math.sin(diff),Math.cos(diff))));
    x=d.x-Math.sin(h)*step;
    z=d.z-Math.cos(h)*step;
  }
  if (d.yard) {
    const n=Math.ceil(step/.1);
    for (let i=1;i<=n;i++) {
      if (!yardClear(d,d.x+(x-d.x)*i/n,d.z+(z-d.z)*i/n)) { d.v=0; return 0; }
    }
  }
  if (!clear(d,x,z,env)) {
    // Learn only live obstructions. Marking the space beyond a known
    // corner can accidentally close the passage we are rounding it for.
    if (d.nav) {
      d.nav.avoid.push({x:d.x+dx*.58/length,z:d.z+dz*.58/length});
      if (d.nav.avoid.length>6) d.nav.avoid.shift();
    }
    d.v = 0;
    return 0;
  }
  d.x = x; d.z = z;
  return step;
}

function tryBite(d,event,target,dt,now,env,dx=target.x-d.x,dz=target.z-d.z) {
  // Keep checking through the lunge. A step away, a closed door or
  // getting into a car before the jaws close cancels the damage.
  const gap = Math.hypot(dx,dz), facing = -Math.sin(d.h)*dx - Math.cos(d.h)*dz;
  if (now >= event.nextBite && target.bite && gap <= biteRange(d) && facing >= gap*.68 &&
      Math.abs(target.y-env.groundY(d.x,d.z)) < .47 && clear(d,target.x,target.z,env)) {
    event.windup += dt;
    d.bite = Math.min(1,event.windup/.17);
    d.head = -.38;
    if (event.windup >= .17) {
      event.windup = 0;
      event.nextBite = now + (small(d) ? 1.34 : 1.12);
      target.bite(small(d) ? 5 : d.breed.key === 'medium' ? 11 : 14);
      env.sound(d,'bite');
    }
  } else event.windup = 0;
}

function finish(d,now) {
  d.incident = null;
  d.mode = 'return';
  d.restUntil = now+3;
  d.v = 0;
}

export function stepLoose(d, owner, dt, now, env) {
  if (d.dead) return;
  const event = d.incident;
  d.head += (.1-d.head)*Math.min(1,dt*8);
  if (!event) {
    if (!owner || owner.carried) { stride(d,dt,0); return; }
    const gap = distance(d,owner);
    if (gap < .94 && clear(d,owner.x,owner.z,env)) {
      d.loose = false;
      d.mode = 'stay';
      d.still = 0;
      return;
    }
    stride(d,dt,trot(d,dt,owner.x-d.x,owner.z-d.z,4.6,.72,env));
    return;
  }
  const {target,action} = event;
  const gap = distance(d,target);
  if (now >= event.until || target.gone || !Number.isFinite(gap) ||
      (!event.distant && gap >= 35) || distance(d,event)>25 || event.stuck>1.8) {
    finish(d,now);
    stride(d,dt,0);
    return;
  }
  const dx = target.x-d.x, dz = target.z-d.z;
  if (now >= event.nextBark && !event.windup && d.bite === 0) {
    d.bark = 1;
    env.sound(d,'bark');
    event.nextBark = now + .62 + rnd(d)*1.45;
  }
  let travel = 0;
  if (action === 'flee') {
    if (distance(d,event) < 10) {
      if (now<event.turnUntil) travel = trot(d,dt,event.sideX,event.sideZ,4.4,0,env);
      else travel = trot(d,dt,gap ? -dx : Math.sin(d.h),gap ? -dz : Math.cos(d.h),4.4,0,env);
      // If the escape line meets a wall, try running along it.
      if (!travel && gap>.01) for (const sign of [1,-1]) {
        event.sideX = sign*dz/gap; event.sideZ = -sign*dx/gap;
        if (!clear(d,d.x+event.sideX*.3,d.z+event.sideZ*.3,env)) continue;
        event.turnUntil = now+.66;
        break;
      }
    } else face(d,dx,dz,dt);
  } else if (action === 'bark' || event.distant) {
    face(d,dx,dz,dt);
  } else {
    const range = biteRange(d);
    travel = trot(d,dt,dx,dz,small(d) ? 5.3 : 6.7,range-.085,env);
    event.stuck = !travel && gap>range ? event.stuck+dt : 0;
    tryBite(d,event,target,dt,now,env,dx,dz);
  }
  stride(d,dt,travel);
}

export function yardDog(yard) {
  const {id,seed,points}=yard;
  const breed = DOG_BREEDS[(seed >>> 0)%DOG_BREEDS.length];
  const d = makeDog(seed,breed,{x:0,z:0,h:0,side:1});
  d.id = id;
  d.tint = DOG_TINTS[(seed >>> 6)%DOG_TINTS.length];
  d.mode = 'patrol';
  d.yard = yard.ring ? yard : null;
  // Same split as defending an owner, fixed per address across visits
  // and clients. The dachshund always keeps its distance.
  d.aggressive = breed.key!=='low' && !!(seed & 0x10000);
  d.windup = d.nextBite = d.nextCallAt = 0;
  d.route = points;
  d.index = Math.floor(rnd(d)*(points.length-1))+1;
  d.dir = 1;
  const a = points[d.index-1], b = points[d.index], u = rnd(d);
  d.x = a.x+(b.x-a.x)*u; d.z = a.z+(b.z-a.z)*u;
  d.h = Math.atan2(a.x-b.x,a.z-b.z);
  d.pause = 0;
  d.nextWatch = 0;
  d.rate = .66+rnd(d)*.69;
  return d;
}

// Only a new arrival rolls for a response. A dog pacing near the
// detection boundary must not keep rediscovering a stationary player.
function watch(d, now, env, peds, walker) {
  const hour = env.hourOf(), night = hour<6 || hour>=21;
  const pass = walker && (distance(d,walker) < (night ? 16 : 12) ||
    (d.playerNear && Math.hypot(walker.x-d.arrivalX,walker.z-d.arrivalZ)<3));
  let nearest = null, near = night ? 12 : 8, crowd = 0;
  for (const p of peds) {
    if (p.state !== 'walk') continue;
    const gap = distance(d,p);
    if (gap<20) crowd++;
    if (p.speed>.2 && gap<near) { near = gap; nearest = p; }
  }
  const visitor = pass ? walker : nearest;
  const enter = visitor && (!d.present || (pass && !d.playerNear));
  if (pass && !d.playerNear) { d.arrivalX=walker.x; d.arrivalZ=walker.z; }
  d.present = !!visitor;
  d.playerNear = !!pass;
  d.nextWatch = now+.49;
  if (!enter || now<d.silentUntil || now<env.quietUntil) return;
  const calm = hour>=13 && hour<18 && crowd<=3;
  const chance = night ? .81 : calm ? .56 : .14;
  if (rnd(d) >= chance*(pass ? 1 : .53)) return;
  d.watchX = visitor.x; d.watchZ = visitor.z;
  d.pause = now+1.6+rnd(d)*1.3;
  d.silentUntil = now+30+rnd(d)*46;
  env.quietUntil = now+5+rnd(d)*5;
  d.barksLeft = rnd(d)<.48 ? 2 : 1;
  d.nextBark = now;
}

// Run an arc around the intruder, reversing at a wall or on a change
// of mind. A biting dog also breaks away briefly between lunges.
function circle(d,walker,now) {
  if (d.turn && now<d.turn.until && distance(d,d.turn)>.28 && distance(d.turn,walker)<4)
    return d.turn;
  const angle=Math.atan2(d.z-walker.z,d.x-walker.x);
  if (rnd(d)<.23) d.side*=-1;
  for (let i=0;i<8;i++) {
    const theta=angle+d.side*(.68+rnd(d)*.78);
    const radius=(d.aggressive ? 1.18 : 1.85)+rnd(d)*(i<4 ? 1.12 : .36);
    const x=walker.x+Math.cos(theta)*radius, z=walker.z+Math.sin(theta)*radius;
    if (yardClear(d,x,z)) return d.turn={x,z,until:now+.62+rnd(d)*.61};
    d.side*=-1;
  }
}

function guard(d,dt,now,env,walker) {
  const depth=walker ? yardDepth(d.yard.ring,walker.x,walker.z) : -Infinity;
  const epsilon=1e-6, inside=depth>epsilon;
  // Hysteresis applies only to the greeting, never to permission to bite.
  const close=depth>=-(d.atFence ? 2.55 : 2)-epsilon;
  const arrived=close && !d.atFence;
  if (arrived) {
    d.barksLeft=0;
    d.warningsLeft=2;
    d.pause=now+1.65;
    d.nextCallAt=Math.min(d.nextCallAt,now+.52);
  }
  d.atFence=close;
  if (inside!==!!d.inside) {
    d.inside=inside;
    d.nav=d.turn=null;
    d.warningsLeft=d.pause=d.windup=d.bite=d.v=0;
    d.watchX=d.follow=null;
    if (inside) {
      d.home ??= {x:d.x,z:d.z};
      d.nextBite=Math.max(d.nextBite,now+.48);
      d.side=rnd(d)<.5 ? -1 : 1;
      d.mode=d.aggressive ? 'chase' : 'circle';
    } else d.mode='return';
  }
  if (close && (inside || (d.warningsLeft && now<d.pause)) && now>=d.nextCallAt && !d.windup && !d.bite) {
    if (env.sound(d,'yard')===false) {
      // Another dog can own the spatial voice for a fraction of a second.
      d.nextCallAt=now+.21+rnd(d)*.15;
    } else {
      d.bark=1;
      d.nextCallAt=now+(inside ? .64+rnd(d)*1.37 : .52+rnd(d)*.26);
      if (!inside) d.warningsLeft--;
    }
  }
  if (inside) {
    d.watchX=walker.x; d.watchZ=walker.z;
    const gap=distance(d,walker);
    const lunging=d.aggressive && now>=d.nextBite-.49;
    const turn=!lunging && gap<4.2 && circle(d,walker,now);
    const goal=turn || walker;
    const stop=turn ? 0 : d.aggressive ? biteRange(d)-.085 : 1.8;
    const travel=yardStep(d,goal,stop,lunging ? (small(d) ? 5.3 : 6.7) : 3.9,dt,now,env,trot);
    d.head+=(.14-d.head)*Math.min(1,dt*8);
    if (lunging) tryBite(d,d,walker,dt,now,env);
    stride(d,dt,travel);
    return true;
  }
  const f=d.mode!=='return' && followFence(d,walker,depth,dt,now,arrived);
  if (f) {
    d.watchX=walker.x; d.watchZ=walker.z;
    d.head+=(.16-d.head)*(1-Math.exp(-dt*12));
    let travel=0;
    if (now<f.launch || distance(d,f)<.14) {
      face(d,walker.x-d.x,walker.z-d.z,dt);
      d.v=0;
    } else {
      const speed=4.2+2.45*d.breed.size;
      travel=yardStep(d,f,.09,speed,dt,now,env,trot);
    }
    stride(d,dt,travel);
    return true;
  }
  if (d.home) {
    d.watchX=null;
    d.head*=Math.max(0,1-dt*6);
    const travel=yardStep(d,d.home,0,3.8,dt,now,env,trot);
    stride(d,dt,travel);
    if (distance(d,d.home)<.001) {
      d.x=d.home.x; d.z=d.home.z;
      d.nav=d.home=null;
      d.mode='patrol';
      d.v=0;
    }
    return true;
  }
  return false;
}

export function patrol(d,dt,now,env,peds,walker) {
  if (d.dead) return;
  if (d.yard && guard(d,dt,now,env,walker)) return;
  if (now>=d.pause) d.barksLeft = 0;
  if (!d.atFence && now>=d.nextWatch) watch(d,now,env,peds,d.yard ? null : walker);
  if (d.barksLeft && now>=d.nextBark) {
    d.barksLeft--;
    d.bark = 1;
    env.sound(d,'yard');
    d.nextBark = now+.38+rnd(d)*.38;
  }
  if (now<d.pause) {
    if (d.watchX != null) face(d,d.watchX-d.x,d.watchZ-d.z,dt);
    d.v=0;
    d.head += ((d.watchX == null ? -.94 : .19)-d.head)*Math.min(1,6*dt);
    stride(d,dt,0);
    return;
  }
  d.watchX = null;
  d.head *= Math.max(0,1-dt*6);
  const point = d.route[d.index], dx = point.x-d.x, dz = point.z-d.z;
  const length = Math.hypot(dx,dz);
  face(d,dx,dz,dt);
  const facing=length ? (-Math.sin(d.h)*dx-Math.cos(d.h)*dz)/length : 0;
  d.v=Math.min(d.v+dt*4,d.rate*Math.max(0,facing)**2,Math.sqrt(8*length));
  const step=Math.min(d.v*dt,length);
  if (length <= step) {
    d.x = point.x; d.z = point.z;
    if (d.index===0 || d.index===d.route.length-1) {
      d.v=0;
      d.dir *= -1;
      d.pause = now+1.2+rnd(d)*4;
    }
    d.index += d.dir;
  } else {
    d.x += dx*step/length;
    d.z += dz*step/length;
  }
  stride(d,dt,step);
}
