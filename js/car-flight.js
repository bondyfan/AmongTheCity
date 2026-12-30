import { wheelPoint } from './ground-contact.js';

const G = 9.81;
const CLEARANCE = .05;
const MAX_LAUNCH = 9;
const HEAVE_SOAK = .85;
const clamp = (x, limit) => Math.max(-limit, Math.min(limit, x));

function seat(car, y) {
  car.y = car._surf = y;
  car._vy = car.air = car._sag = car._gp = car._gr = 0;
  car._heave = car._heaveV = car._wVy = car._thump = 0;
  car._landing = null;
  car._pivot = null;
  if (car._ride) {
    car._ride.refresh = 0;
    car._ride.support = 15;
  }
}

// A save/teleport can reuse the car, even during a fall. Check the pose
// before integrating, so a long legitimate step never looks like a warp.
export function beginDrive(car, world) {
  const first = car._endY == null;
  const moved = !first && Math.hypot(car.x-car._endX, car.z-car._endZ) > .35;
  // An external launch can supply a pose above the ground with air
  // already set. A vertical restore instead places us on a surface.
  const restored = !first && Math.abs(car.y-car._endY) > .6 &&
    (!car.air || Math.abs(height(world,car.x,car.z,car.y)-car.y) < .35);
  if (moved || restored) {
    car._roadContact = {};
    seat(car, world.surfaceY ? world.surfaceY(car.x, car.z, car.y, car._roadContact).y
      : world.heightAt(car.x, car.z));
  } else if (first && !car.air && car._surf == null) {
    // Sample before the first movement as well. Loading directly beside
    // the lip must not swallow a real drop on the first frame.
    const level = height(world,car.x,car.z,car.y);
    if (car.y == null || Math.abs(car.y-level)>1.35) seat(car,level);
    else car._surf = level;
  }
  car._endX = car.x;
  car._endZ = car.z;
}

// Keep world momentum and angular velocity even under full lock or braking.
// Speed and lateral speed live in a rotating basis.
export function coastInAir(car, dt) {
  const a = (car.yaw ?? 0)*dt, c = Math.cos(a), s = Math.sin(a);
  const u = car.speed, v = car._lat ?? 0, h = car.heading;
  car.x += (v*Math.cos(h) - u*Math.sin(h))*dt;
  car.z -= (u*Math.cos(h) + v*Math.sin(h))*dt;
  car.heading += a;
  car.speed = u*c - v*s;
  car._lat = v*c + u*s;
  car._aLat = car._aLong = car.driveLoad = 0;
}

const height = (world,x,z,near) => world.surfaceY ? world.surfaceY(x,z,near).y : world.heightAt(x,z);

// Repeat the previous contact at its original level. A spatial edge is
// still there behind us. Streaming a different profile moves BOTH samples.
// The centre track can already be null on the last 60 cm of a shoulder.
function changedData(car, world, surf, dt) {
  const old = car._surf;
  if (old == null) return !car.air && Math.abs(car.y-surf) > 1.35;
  const delta = surf-old;
  if (Math.abs(delta) <= .4 + 2*car.vGround*dt) return false;
  if (delta > 0 && !car.air) return true;
  if (world.terrain?.ready?.(car.x,car.z) === false) return true;
  return Math.abs(height(world,car._endX,car._endZ,old)-old) > .4;
}

// At a lip, test the actual wheel centres without advancing their track
// histories. The remaining tyres can support one end while the body tips.
// Limit that phase by suspension travel, including at a crawl.
const probe = {};
function support(car, world, level, rx, rz) {
  let mask = 0;
  for (let i=0; i<4; i++) {
    wheelPoint(probe,car,i,rx,rz);
    if (Math.abs(height(world,probe.x,probe.z,level)-level) < .55) mask |= 1<<i;
  }
  return mask;
}

// Impulse response of a damped spring (17 rad/s, damping ratio 0.5).
// Peak compression at 71 ms, 16% rebound. Only the sprung body moves,
// so the return stroke cannot launch the car or trigger another impact.
export function settleLanding(car, dt) {
  const spring = car._landing;
  if (!spring) {
    car._sag = 0;
    return;
  }
  spring.age += dt;
  const t = spring.age;
  if (t >= .64) {
    car._landing = null;
    car._sag = 0;
  } else {
    car._sag = spring.strength * 1.94 * Math.exp(-8.5*t) * Math.sin(14.72*t);
  }
}

export function suspension(car, surf, dt, world) {
  const y0 = car.y ?? surf;
  const reset = changedData(car, world, surf, dt);
  car._endX = car.x; car._endZ = car.z;
  if (reset) {
    seat(car,surf);
    car._endY = surf;
    return;
  }
  const dSurf = surf - (car._surf ?? surf);
  car._surf = surf;
  const fx = -Math.sin(car.heading), fz = -Math.cos(car.heading);
  const rx = -fz, rz = fx;
  const hl = car.len*.5, hw = car.wid*.5;
  // A downhill start on a normal grade already has a downward velocity.
  // At low frame rates it can cover more than the clearance in one tick.
  const descent = !car.air && !car._pivot && dSurf<0 && -dSurf<=.22*car.vGround*dt;
  let vy = descent && !(car._vy>0) ? dSurf/dt : car._vy ?? 0;
  let y = y0 + (vy - .5*G*dt)*dt;
  const falling = car.air > 0;
  let pitch, roll, mask = 15;
  // A fixed five centimetres per tick would let the tyres chase a
  // 6 m/s drop at 120 Hz. Bound the separation speed as well.
  // Keep the takeoff threshold while the gap is still widening. At
  // 144 Hz the car can spend two rising frames within five centimetres.
  const closing = y - y0 <= dSurf;
  const clearance = falling && closing ? CLEARANCE : Math.min(CLEARANCE,3*dt);
  if (y > surf + clearance) {
    if (!car.air && y0-surf > .65) {
      const pivot = car._pivot ??= {level:y0};
      if (pivot.level-y0 < .24) mask = support(car,world,pivot.level,rx,rz);
      else mask = 0;
    } else mask = 0;
    // Partial support reduces the acceleration of the centre of mass.
    const g = mask ? .55*G : G;
    y = y0 + (vy - .5*g*dt)*dt;
    vy -= g*dt;
    if (!mask) {
      car._pivot = null;
      car.air = (car.air ?? 0) + dt;
    }
    const speed = Math.max(6,car.vGround);
    const angle = Math.atan2(vy,speed);
    pitch = angle*car.speed/speed;
    roll = angle*(car._lat ?? 0)/speed;
  } else {
    const landed = car.air || car._pivot;
    y = surf;
    // A lower road seen beyond a bumper is neither a slope nor a ramp.
    const front = height(world,car.x+fx*hl,car.z+fz*hl,surf);
    const rear = height(world,car.x-fx*hl,car.z-fz*hl,surf);
    const right = height(world,car.x+rx*hw,car.z+rz*hw,surf);
    const left = height(world,car.x-rx*hw,car.z-rz*hw,surf);
    const edge = Math.min(front,rear,left,right) < surf-1.35;
    if (edge) mask = support(car,world,surf,rx,rz);
    // Measure closing speed along the landing plane's normal. Don't
    // differentiate the height jump from the old deck or reuse the
    // takeoff ramp's wheel velocity as an upward kick on touchdown.
    if (landed) {
      const grade = edge ? 0 : (front-rear)/car.len;
      const bank = edge ? 0 : (right-left)/car.wid;
      const rise = car.speed*grade + (car._lat ?? 0)*bank;
      car._wVy = rise;
      const impact = (rise + .5*G*dt - vy) / Math.sqrt(1 + grade*grade + bank*bank);
      if (car.air >= .08 && impact > 1.2) {
        const strength = Math.min(1, impact / 8);
        // Approximate contact at mid-step, then advance with the frame below.
        car._landing = { strength, age: -.5*dt };
        car._thump = strength;
      }
    } else if (dt > 0) {
      const wVy = dSurf/dt;
      car._heaveV = (car._heaveV ?? 0) - (wVy - (car._wVy ?? wVy))*HEAVE_SOAK;
      car._wVy = wVy;
    }
    car._pivot = null;
    car.air = 0;
    const climb = edge ? dSurf/Math.max(dt,.001) : (surf-rear)*car.speed/hl;
    vy = clamp(Math.abs(car.speed)<4 ? Math.min(0,climb) : climb,MAX_LAUNCH);
    pitch = edge ? (car._gp ?? 0) : Math.atan2(front-rear,car.len);
    roll = edge ? (car._gr ?? 0) : Math.atan2(right-left,car.wid);
  }
  if (car._ride) car._ride.support = mask;
  car._endY = car.y = y;
  car._vy = vy;
  settleLanding(car, dt);
  const k = 1-Math.exp(-dt*(car.air ? 7 : 4));
  car._gp = (car._gp ?? 0) + (clamp(pitch,.7)-(car._gp ?? 0))*k;
  car._gr = (car._gr ?? 0) + (clamp(roll,.5)-(car._gr ?? 0))*k;
  // The leading wheel reaches the landing first. Limit the remaining
  // tilt to the clearance under the axle as the centre comes down.
  if (falling && (vy<0 || !car.air)) {
    // Allow the leading axle to compress before the other one lands.
    // Use the impact strength, independent of the first frame's travel.
    const gap = y-surf+.045 + (car.air ? 0 : .05*(car._landing?.strength ?? 0));
    const basePitch = car.air ? 0 : pitch, baseRoll = car.air ? 0 : roll;
    const dp = car._gp-basePitch, dr = car._gr-baseRoll;
    const reach = Math.abs(dp)*car.len*.3 + Math.abs(dr)*car.wid*.42;
    if (reach>gap) {
      car._gp = basePitch + dp*gap/reach;
      car._gr = baseRoll + dr*gap/reach;
    }
  }
}
