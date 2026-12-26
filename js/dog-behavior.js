// Detached dogs pursue only the author of the blow. Their owner can have
// lost the walking schedule or left in an ambulance before the next tick.
import { makeDog, rnd } from './dogwalk.js';
import { DOG_BREEDS, DOG_TINTS } from './pedprops.js';

const distance = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);
const small = d => d.breed.key === 'small';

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
  d.bark = Math.max(0,d.bark - dt*4.4);
  d.bite = Math.max(0,d.bite - dt*4.8);
}

function face(d, dx, dz, dt) {
  if (Math.abs(dx)+Math.abs(dz) < .001) return;
  const angle = Math.atan2(-dx,-dz) - d.h;
  d.h += Math.atan2(Math.sin(angle),Math.cos(angle)) * Math.min(1,dt*13);
}

function stride(d, dt, travel) {
  const speed = travel / (dt || 1);
  d.phase = (d.phase + travel*6.6/(d.breed.size*(.6+.4*d.breed.leg)) / Math.max(1,speed*.39)) % (2*Math.PI);
  d.reach += (Math.min(.86,speed*.47)-d.reach) * Math.min(1,dt*13);
  d.sit *= Math.max(0,1-dt*7);
  d.wag += (.09-d.wag) * Math.min(1,dt*8);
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

function trot(d, dt, dx, dz, speed, stop, env) {
  const length = Math.hypot(dx,dz);
  face(d,dx,dz,dt);
  d.v = Math.min(d.v + dt*13,speed);
  const step = Math.min(Math.max(0,length-stop),d.v*dt);
  if (!step) return 0;
  const x = d.x+dx*step/length, z = d.z+dz*step/length;
  if (!clear(d,x,z,env)) { d.v = 0; return 0; }
  d.x = x; d.z = z;
  return step;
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
    const range = .29 + .59*d.breed.size;
    travel = trot(d,dt,dx,dz,small(d) ? 5.3 : 6.7,range-.085,env);
    event.stuck = !travel && gap>range ? event.stuck+dt : 0;
    // Keep checking through the lunge. A step away, a closed door or
    // getting into a car before the jaws close cancels the damage.
    const facing = -Math.sin(d.h)*dx - Math.cos(d.h)*dz;
    if (now >= event.nextBite && target.bite && gap <= range && facing >= gap*.68 &&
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
  stride(d,dt,travel);
}

export function yardDog({id,seed,points}) {
  const breed = DOG_BREEDS[(seed >>> 0)%DOG_BREEDS.length];
  const d = makeDog(seed,breed,{x:0,z:0,h:0,side:1});
  d.id = id;
  d.tint = DOG_TINTS[(seed >>> 6)%DOG_TINTS.length];
  d.mode = 'patrol';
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

export function patrol(d,dt,now,env,peds,walker) {
  if (d.dead) return;
  if (now>=d.pause) d.barksLeft = 0;
  if (now>=d.nextWatch) watch(d,now,env,peds,walker);
  if (d.barksLeft && now>=d.nextBark) {
    d.barksLeft--;
    d.bark = 1;
    env.sound(d,'yard');
    d.nextBark = now+.38+rnd(d)*.38;
  }
  if (now<d.pause) {
    if (d.watchX != null) face(d,d.watchX-d.x,d.watchZ-d.z,dt);
    d.head += ((d.watchX == null ? -.75 : .19)-d.head)*Math.min(1,6*dt);
    stride(d,dt,0);
    return;
  }
  d.watchX = null;
  d.head *= Math.max(0,1-dt*6);
  const point = d.route[d.index], dx = point.x-d.x, dz = point.z-d.z;
  const length = Math.hypot(dx,dz), step = Math.min(d.rate*dt,length);
  face(d,dx,dz,dt);
  if (length <= step) {
    d.x = point.x; d.z = point.z;
    if (d.index===0 || d.index===d.route.length-1) {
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
