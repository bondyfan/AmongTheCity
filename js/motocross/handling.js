import { steerBike, leanBike } from '../bike-steering.js';
import { smooth } from '../ground-contact.js';
import { YZ } from './spec.js';

const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
export const rearBrake = .46;

// Space locks only the rear. A locked tyre cannot deliver engine torque.
// The service brake still has the front tyre available. Scrubbing the rear
// across the ground also costs speed, including while it regains grip.
export function braking(b, brake, lock) {
  const stop = lock
    ? 11.6 * (rearBrake * b.gripR + (brake - rearBrake) * b.gripF)
    : brake * (b.stopping ? 12 : 11.6) * (.32 + .68 * b.gripF);
  return stop + 9 * b.gripR * b.drift ** 2;
}

// Positive drift means the frame points further right than the course.
// Cap both the angle at moderate speeds and lateral speed on fast entries.
function slideRear(b, lock, load, dt) {
  const loose = clamp((1 - b.gripR) * 6, 0, 1);
  const skid = lock ? .21 + .21 * loose : .44 * b.wheelSlip + .16 * b.snow;
  const limit = Math.min(skid, (2.8 + 1.2 * loose) / b.v);
  const target = b.turn * limit * smooth(2, 6, b.v) * load;

  // Critical damping keeps angular velocity continuous when tapping the
  // brake or reversing steering. Limit tail travel to the distance ridden.
  const rate = lock ? 17 : 9 + 6 * b.gripR;
  const offset = b.drift - target;
  const step = (b.driftV + rate * offset) * dt, decay = Math.exp(-rate * dt);
  const maxRate = Math.min(2.4, .33 * b.v);
  b.driftV = clamp((b.driftV - rate * step) * decay, -maxRate, maxRate);
  b.drift += clamp((offset + step) * decay - offset, -maxRate * dt, maxRate * dt);
}

export function advanceMoto(b, lock, dt) {
  const speed = b.v, front = YZ.frontF * b.scale, wb = (YZ.frontF - YZ.rearF) * b.scale;
  // Retain the normal speed-dependent steering response, without the
  // pedal bike's minimum walking speed or a yaw boost under rear lock.
  const rate = 2.12 * b.gripF / Math.sqrt(1 + (speed / 10.7) ** 2);
  const steering = steerBike(b, wb, .665, rate * Math.max(1, speed), 0);
  const load = b.air ? 0 : 1 - smooth(.015, .1, b.lift);
  const ground = b.air ? 1 : Math.cos(b.slope);
  const yaw = steering * load * ground;
  const bank = Math.min(1, 7.7 / Math.max(1, speed * rate));
  leanBike(b, yaw * bank, .41, dt, 13);

  if (!speed) b.drift = b.driftV = b.wheelSlip = 0;
  const course = b.heading + b.drift;
  if (b.air) b.driftV = 0;
  else if (speed) slideRear(b, lock, load, dt);
  const slip = Math.abs(b.drift) + b.wheelSlip + .7 * b.rearLock;
  b.slip = b.air ? 0 : Math.min(1, slip) * Math.min(1, speed / 2);

  // Sweep the front contact along its steered arc. Reconstruct the centre
  // behind that contact using the actual frame angle. The change in drift
  // thus swings the tail around the fork without steering the path sideways.
  const dh = yaw * dt, mid = course - dh * .5;
  const h = course - dh - b.drift;
  const d = speed * dt * ground;
  const s = Math.sin(mid), c = Math.cos(mid);
  const out = b.motion;
  out.x = b.x - d * s + wb * dh * c + front * (Math.sin(h) - Math.sin(b.heading));
  out.z = b.z - d * c - wb * dh * s + front * (Math.cos(h) - Math.cos(b.heading));
  out.h = h;
  b.steer = clamp(b.steer - b.drift, -.665, .665);
  return out;
}
