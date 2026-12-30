import { INTERIOR, WALK } from './config.js';
import { hullContains, hullPushOut, hullReach } from './carhull.js';

const REACH = 1.15, GAP = WALK.radius + .05, SLIDE = 1.65;
const WAIST = .76, SHOULDER = 1.4;
const clamp = (x, bound) => Math.max(-bound, Math.min(bound, x));
const wrap = a => Math.atan2(Math.sin(a),Math.cos(a));

// Probe the same solids and height bands as the walker. Keep moving vehicles
// out of the wall search, since we check their rounded hulls and speed directly.
const skipVehicles = { has: () => true };
const band = { interior:true, waterEntry:true };
const probe = { x:0, z:0 };
function push(world, x, z, radius, lo, hi, wallsOnly = false) {
  probe.x = x;
  probe.z = z;
  band.yLo = band.aboveY = lo;
  band.yHi = hi;
  band.vehiclePairs = wallsOnly ? skipVehicles : null;
  world.collide(probe, radius, band);
  return Math.hypot(probe.x-x, probe.z-z);
}

function stationary(car, y) {
  return Math.abs(car.speed ?? 0) < .35 && Math.abs(car._lat ?? 0) < .35 &&
    Math.abs((car.y ?? y)-y) < .8 && !car.airborne;
}

// (x,z) lies on the contact plane, not at the player's feet. Test a little
// outside the face so a thin door cannot push the probe out the opposite way.
function solid(world, face, x, z, y, along = 0, height = WAIST, radius = .14) {
  const { nx, nz, car } = face;
  x += nx*.09 + nz*along;
  z += nz*.09 - nx*along;
  if (car) return hullContains(car, x, z, radius-.01);
  push(world, x, z, radius, y+height, y+height+.2, true);
  return (probe.x-x)*nx + (probe.z-z)*nz > .01;
}

export function canCover(p) {
  return p.grounded && p.held == null && !p.ragdoll && !p.bike && !p.inCar &&
    !p.boarding && !p.exiting && !p.doorAnim && !p.vault && !p.swimming &&
    !p.huntLoad && (p.landT ?? -1) < 0;
}

export function takeCover(p, world, input) {
  if (p.cover || !canCover(p)) return false;
  const { x, z } = p.pos, y = p.y;
  let best = null, nearest = REACH;
  function candidate(px, pz, radius, car = null) {
    const dx = probe.x-px, dz = probe.z-pz, length = Math.hypot(dx,dz);
    if (length < .001) return;
    const nx = dx/length, nz = dz/length;
    const gap = radius-length + (x-px)*nx + (z-pz)*nz;
    if (gap < WALK.radius-.08 || gap > nearest) return;
    const fx = x-nx*gap, fz = z-nz*gap;
    const face = { nx, nz, car, plane:fx*nx+fz*nz };
    // At least one shoulder needs backing. Allow rounded bumpers and pillars,
    // but not lamp posts or the very tip of a wall.
    if (!solid(world,face,fx,fz,y) ||
        !(solid(world,face,fx,fz,y,.31,WAIST,.2) || solid(world,face,fx,fz,y,-.31,WAIST,.2))) return;
    const tx = fx+nx*GAP, tz = fz+nz*GAP;
    if (push(world,tx,tz,WALK.radius,y+INTERIOR.stepUp-.06,y+INTERIOR.headroom) > .05 ||
        Math.abs(world.supportY(tx,tz,y+INTERIOR.stepUp)-y) > INTERIOR.stepUp) return;
    face.low = !!car || !solid(world,face,fx,fz,y,0,SHOULDER);
    best = face;
    nearest = gap;
  }
  // The expanding circle usually finds one face. Inside a corner two walls
  // can push at once, so try smaller offset circles to separate their normals.
  if (push(world,x,z,REACH,y+WAIST,y+WAIST+.2,true) > .001) {
    candidate(x,z,REACH);
    if (!best) for (let i=0; i<8; i++) {
      const px = x + .56*Math.cos(i*Math.PI/4), pz = z + .56*Math.sin(i*Math.PI/4);
      push(world,px,pz,.6,y+WAIST,y+WAIST+.2,true);
      candidate(px,pz,.6);
    }
  }
  // carHulls() is a shared scratch list, refreshed by every world.collide.
  const cars = world.carHulls?.();
  if (cars) for (const car of cars.slice()) {
    if (!stationary(car,y) || Math.hypot(x-car.x,z-car.z) > hullReach(car)+REACH) continue;
    probe.x = x;
    probe.z = z;
    if (hullPushOut(probe,REACH,car)) candidate(x,z,REACH,car);
  }
  if (!best) return false;
  const { nx, nz, low } = best;
  best.runningIn = input?.keys.has('ShiftLeft') || input?.keys.has('ShiftRight');
  if (best.car) {
    // The avatar faces local -Z. Keep the contact normal pointing out of
    // the car for collision and movement, even while turning to shoot.
    best.rest = Math.atan2(-nx,-nz);
    best.entry = wrap(p.heading-best.rest);
    best.shoulder = (x-best.car.x)*nz - (z-best.car.z)*nx < 0 ? -1 : 1;
    best.look = 0;
  }
  p._coverFace = best;
  p.cover = { nx, nz, low, blend:0, move:0, peek:0, side:0 };
  p.speed = 0;
  p.sprinting = p.coverTrigger = false;
  return true;
}

export function leaveCover(p, input) {
  if (!p.cover) return;
  p.cover = p._coverFace = null;
  p.coverTrigger = false;
  p.speed = 0;
  // A held click from behind the wall must not turn into a free punch or shot.
  input?.cancelCombat?.();
}

export function lostVehicle(p, world) {
  const car = p._coverFace?.car;
  return !!car && (!stationary(car,p.y) || !world.carHulls?.().includes(car));
}

// Project camera-relative movement onto the wall. Feed the resulting velocity
// back through Player's normal substeps, collision response and floor solver.
export function moveInCover(p, world, dt, wx, wz, input) {
  const face = p._coverFace, c = p.cover;
  const { x, z } = p.pos, { nx, nz } = face;
  const gap = x*nx + z*nz - face.plane;
  const fx = x - gap*nx, fz = z - gap*nz;
  // Arriving at a wall at a run should not count as an immediate escape.
  const shift = input.keys.has('ShiftLeft') || input.keys.has('ShiftRight');
  if (!shift) face.runningIn = false;
  const sprint = shift && !face.runningIn && (wx || wz);
  if (sprint || gap < .25 || gap > REACH+.08 || lostVehicle(p,world) || !solid(world,face,fx,fz,p.y)) {
    leaveCover(p,input);
    return false;
  }
  const axis = (wx*nz - wz*nx)/Math.max(1,Math.hypot(wx,wz));
  const target = Math.abs(axis) < .16 ? 0 : axis;
  let along = (c.move + clamp(target-c.move,dt*9))*SLIDE;
  if (along && !solid(world,face,fx,fz,p.y,along*dt + Math.sign(along)*.19)) along = 0;
  const approach = Math.abs(GAP-gap) < .001 ? 0 : clamp((GAP-gap)/Math.max(dt,.001), 3.6);
  p.speed = Math.hypot(along,approach);
  if (p.speed > 0) {
    p._dirX = (along*nz + approach*nx)/p.speed;
    p._dirZ = (-along*nx + approach*nz)/p.speed;
  }
  face.x = x;
  face.z = z;
  face.targetGap = gap + approach*dt;
  return true;
}

function openSide(world, x, z, y, nx, nz, sign) {
  // Check both the opening through the plane and the room to lean into it.
  const sx = x + sign*nz*.5, sz = z - sign*nx*.5;
  return push(world,sx+nx*.04,sz+nz*.04,.15,y+1.1,y+1.75) < .002 &&
    push(world,sx+nx*.29,sz+nz*.29,.18,y+1.1,y+1.75) < .002;
}

export function finishCoverStep(p, world, dt, input, armed, camYaw) {
  const face = p._coverFace, c = p.cover;
  const { x, z } = p.pos, { nx, nz } = face;
  const gap = x*nx + z*nz - face.plane;
  const fx = x - gap*nx, fz = z - gap*nz;
  if (!p.grounded || Math.abs(gap-face.targetGap) > .05) {
    leaveCover(p,input);
    return;
  }
  const dx = x-face.x, dz = z-face.z;
  p.speed = dt > 0 ? Math.hypot(dx,dz)/dt : 0;
  c.move = dt > 0 ? clamp((dx*nz-dz*nx)/(SLIDE*dt),1) : 0;
  c.blend = Math.min(1,c.blend+dt*(face.car ? 3.4 : 6));
  const low = !!face.car || !solid(world,face,fx,fz,p.y,0,SHOULDER);
  const side = low ? 0 : openSide(world,fx,fz,p.y,nx,nz,1) ? 1 :
    openSide(world,fx,fz,p.y,nx,nz,-1) ? -1 : 0;
  if (!armed || c.side !== side || low !== c.low) c.peek = 0;
  c.side = side;
  c.low = low;
  if (!armed) p.coverTrigger = false;
  const aim = armed && (input.mouse?.right || input.attackHeld || input.leftPressed || p.coverTrigger);
  const peek = aim && (low || side) && Math.abs(gap-GAP) < .12;
  if (face.car) {
    // Hold the chosen shoulder through a turn, including across +/- pi.
    // At either endpoint the next turn can start on the nearer side.
    const yaw = camYaw-face.rest;
    const reference = c.peek > 0 && c.peek < 1 ? face.turn :
      c.blend < 1 ? face.entry : face.look*.45 + .08;
    face.turn = reference + wrap(yaw-reference);
    if (Math.abs(c.move) > .3) face.shoulder = Math.sign(c.move);
    const look = clamp(.29*face.shoulder + .68*c.move + .65*Math.sin(yaw),1);
    face.look += (look-face.look)*(1-Math.exp(-dt*11));
    c.peek = peek ? Math.min(c.blend,c.peek+dt*3.5) : Math.max(0,c.peek-dt*3.7);
    face.approach = face.entry*(1-c.blend)**2*(1+2*c.blend);
    if (!armed) p.heading = wrap(face.rest+face.approach);
  } else {
    if (!armed) p.heading = Math.atan2(nx,nz);
    c.peek = peek ? Math.min(c.blend,c.peek+dt*7) : Math.max(0,c.peek-dt*9);
  }
}
