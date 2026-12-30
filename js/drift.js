// Only the two drift builds have the extra steering lock and a powered slide.
// Input requests a slip angle. The tyre forces still determine the path.
const DEG = Math.PI / 180;
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const approach = (x, target, step) => x + clamp(target - x, -step, step);

export function resetDrift(car) {
  car._drift = null;
  car.driftPower = 0;
}

// A lever pull first locks the rear normally. Once the tail has broken loose,
// let the wheels spin under power even if the player keeps holding Space.
export function driftStep(car, K, gas, steer, lever, dt, grip) {
  let d = car._drift;
  const speed = Math.hypot(car.speed, car._lat ?? 0);
  if (car.air || car.flats?.count || car.impactV > 4 || car.speed <= 0 || speed < 6) {
    resetDrift(car);
    return null;
  }
  const rx = car.kind === 'rx7';
  const wet = clamp((1 - grip) / .125, 0, 1);
  if (!d) {
    if (!lever || gas < .55 || Math.abs(steer) < .32 || car.speed < 10 - 2 * wet) return null;
    d = car._drift = {
      kick: rx ? .2 : .24, turn: 0,
      entry: Math.min(speed + 2, 36), recovering: false, linkTime: 0,
    };
  }
  const request = gas > .25 && Math.abs(steer) > .14;
  if (d.kick > 0) {
    if (!request) {
      resetDrift(car);
      return null;
    }
    d.kick = Math.max(0, d.kick - dt);
    if (lever) return null;
    d.kick = 0;
  }

  // Allow the short neutral gap between A and D after a lever tap. Lifting
  // the throttle cancels the link immediately. A straight lever pull brakes.
  if (request && (!d.recovering || lever || d.linkTime > 0)) {
    d.recovering = false;
    d.linkTime = .16;
  } else {
    d.recovering = true;
    d.linkTime = gas > .25 && !lever ? Math.max(0, d.linkTime - dt) : 0;
  }
  const beta = -Math.atan2(car._lat ?? 0, car.speed);
  const slip = Math.abs(beta);
  // With the rear still locked, a tiny residual yaw can start a second
  // spin at speed. Finish the straight stop before handing steering back.
  const stopping = lever && Math.abs(steer) <= .14;
  if (d.recovering && !d.linkTime && !stopping && slip < 2 * DEG && Math.abs(car.yaw ?? 0) < .35) {
    resetDrift(car);
    return null;
  }
  const turn = d.recovering ? 0 : steer * Math.sqrt(gas);
  d.turn = approach(d.turn, turn, dt * (d.recovering ? 1.15 : rx ? 2.45 : 2.05));
  const mix = clamp((slip / DEG - 7) / 42, 0, 1);
  const lock = -beta + (.13 + .055 * mix) * d.turn;
  car.steer = approach(car.steer, clamp(lock, -68 * DEG, 68 * DEG), dt * 4.4);
  d.grip = Math.min(K.grip, 7.6 - 3.1 * mix);
  d.beta = beta;
  d.speed = speed;
  const angle = (rx ? 69 : 64) + wet * 7 - clamp((speed - 30) * 1.4, 0, 35);
  d.goal = d.turn * DEG * angle;
  d.locked = lever && d.recovering;
  // Meter the available torque to carry entry speed. The engine cannot
  // supply more torque than the pedal, engine damage or gearing permits.
  const demand = 5.1 * grip + 1.45 * (d.entry - speed);
  const available = K.accel * Math.pow(Math.max(.1, 1 - car.speed / K.vmax), 1.3);
  d.gas = d.locked ? 0 : Math.min(gas, clamp(demand / available, .06, 1));
  car.driftPower = d.gas > 0 ? approach(car.driftPower, d.recovering ? 0 : gas, dt * 6) : 0;
  return d;
}

// Positive steering points right, positive yaw points left. Account for the
// actual curvature of the path, then add a bounded yaw moment at the tyres.
export function driftYaw(d, yaw, yawAccel, longitudinal, lateral) {
  const normal = longitudinal * Math.sin(d.beta) + lateral * Math.cos(d.beta);
  const curvature = clamp(normal / Math.max(9, d.speed), -1.2, 1.2);
  const target = curvature + clamp(5 * (d.goal - d.beta), -2.7, 2.7);
  const correction = clamp((target + yaw) * 12, -7.2, 7.2);
  return yawAccel - clamp(correction + yawAccel, -6.8, 6.8);
}
