// The lever always locks the rear axle in motion. Only a fresh combination
// at rest engages the front brake hold on the two rear-drive drift builds.
const DEG = Math.PI / 180;
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const approach = (x, target, step) => x + clamp(target - x, -step, step);

export function resetDrift(car) {
  car._drift = null;
  car.driftPower = 0;
}

// Sample pedal edges once per input frame, never halfway through a stop.
export function driftInput(car, lever, pedal, steer, dt, grip) {
  const combo = lever && pedal >= .55;
  const fresh = combo && !car._burnHeld;
  car._burnHeld = combo;
  // Two keys pressed together can land on adjacent frames. Remember a
  // throttle start from rest on dry pavement for the few centimetres the
  // handbrake needs to stop it. A moving car never arms this window.
  const speed = Math.hypot(car.speed, car._lat ?? 0);
  const still = Math.abs(car.yaw ?? 0) < .05 && speed < .035;
  if (pedal < .55 || grip < 1 || car._ride?.loose || car.offroad > .05 ||
      car.air || car.flats?.count || car.impactV > 0 || car._drift || speed > .8) {
    car._burnGrace = 0;
  } else if (!lever && still) car._burnGrace = .2;
  else car._burnGrace = Math.max(0, (car._burnGrace || 0) - dt);
  car._pullTime = Math.max(0, (car._pullTime || 0) - dt);
  if (lever) {
    if (!car._drift && car.speed > 10 - 16 * (1 - grip) && Math.abs(steer) > .27) {
      car._pullTime = .22;
      car._pullSide = Math.sign(steer);
    }
    return combo && still && (fresh || car._drift?.burn || car._burnGrace > 0);
  }
  return false;
}

export function driftStep(car, K, gas, steer, lever, hold, dt, grip) {
  let d = car._drift;
  const speed = Math.hypot(car.speed, car._lat ?? 0);
  if (car.air || car.sinking || car.flats?.count || car.impactV > 4 || car.speed < 0) {
    car._pullTime = 0;
    resetDrift(car);
    return null;
  }
  if (hold && gas >= .55 && speed < .05) {
    if (!d?.burn) d = car._drift = { burn: true, spin: 0 };
    car.driftPower = approach(car.driftPower, gas, dt * 3);
    d.spin = approach(d.spin, gas * 21 / grip, dt * 34);
    return d;
  }
  if (d?.burn && !lever && gas > .25) {
    d.burn = false;
    d.launch = true;
  }
  if (d?.launch && !lever && gas > .25) {
    d.spin = approach(d.spin, 0, dt * 27);
    car.driftPower = Math.min(gas, d.spin / 18);
    if (d.spin > 0) return null;
  }
  if ((lever && !d?.side) || d?.launch || speed < 6) {
    resetDrift(car);
    return null;
  }

  // Steering during the lock arms the slide. Torque only returns after
  // release. Leave a small interval for the driver's foot to catch up.
  if (!d) {
    if (!(car._pullTime > 0) || gas < .45) return null;
    d = car._drift = { side: car._pullSide, spin: 0, trim: 0, age: 0 };
    car._pullTime = 0;
  }
  const beta = -Math.atan2(car._lat ?? 0, car.speed);
  let slip = beta * d.side;
  // A tap of opposite lock catches the tail. Only transfer to the other
  // side if the actual velocity crosses the nose with that input still on.
  d.age += dt;
  if (slip > .25) d.out = true;
  if (d.out && slip < 0 && steer * d.side < -.45 && gas > .4) {
    d.side *= -1;
    d.trim *= -1;
    d.out = false;
    d.age = 0;
    slip = -slip;
  }
  d.lift = gas <= .22 || !!car._driftRoad?.unwind;
  const settled = Math.abs(beta) < 4 * DEG && Math.abs(car.yaw) < .55;
  if (slip < -9 * DEG || (!lever && settled && (gas < .65 || d.age > .6))) {
    resetDrift(car);
    return null;
  }
  const power = d.lift ? 0 : gas;
  car.driftPower = power ? approach(car.driftPower, power, dt * 5) : 0;
  d.spin = power ? approach(d.spin, power * (10 + .5 * speed) / grip, dt * 38) : 0;
  d.beta = beta;
  d.speed = speed;
  d.trim = approach(d.trim, steer * d.side, dt * 7);
  const wet = clamp((1 - grip) / .125, 0, 1);
  // On lift the rear hooks up again. Help the nose recover while the
  // front tyres are still at full countersteer in a deep slide.
  d.limit = (d.lift ? 52 : (car.kind === 'rx7' ? 66 : 61) + 6 * wet) * DEG;
  const mix = clamp(Math.abs(beta) / .8, 0, 1);
  d.grip = Math.min(K.grip, 6.7 - 1.65 * mix);
  // Follow the front contact's travel direction. The driver adjusts the
  // front tyre slip with A/D, the pedal sets the rear axle's traction.
  const front = Math.atan2((car._lat ?? 0) - car.len * .27 * car.yaw, car.speed);
  const counter = Math.min(d.trim, 0);
  const bite = .14 * power + .091 * d.trim + (d.out ? .137 : .026) * counter
    - (.176 - .026 * wet) * slip;
  const lock = front + d.side * clamp(bite, -.24, .24);
  car.steer = approach(car.steer, clamp(lock, -70 * DEG, 70 * DEG), dt * 5.2);
  return d;
}

// Dampen rotation relative to the velocity vector. The actual tyre forces
// still turn the car, with extra resistance near the limit of steering lock.
export function driftYaw(d, yaw, yawAccel, longitudinal, lateral) {
  const normal = longitudinal * Math.sin(d.beta) + lateral * Math.cos(d.beta);
  const rate = yaw + normal / Math.max(8, d.speed);
  const limit = Math.max(0, Math.abs(d.beta) - d.limit);
  const damping = d.lift ? 4.7 : 1.7 + 1.6 * Math.abs(d.beta);
  return yawAccel - clamp(damping * rate - Math.sign(d.beta) * limit * 12, -6, 6);
}
