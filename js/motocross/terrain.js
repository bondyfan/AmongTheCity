import { smooth } from '../ground-contact.js';
import { seatWheel } from '../tyre-ground.js';
import { rollingLoad, roughness, tyreRelief } from '../tyre-relief.js';
import { YZ } from './spec.js';

const base = YZ.frontF - YZ.rearF;

// Model metres for hub travel, radians and radians/s for the sprung frame.
// The shared vertical mode remains b.spring / b.springV, including landings.
export function newTerrain() {
  return { front: 0, rear: 0, pitch: 0, pitchV: 0, heave: 0 };
}

export function setTread(patch, loose) {
  patch.resistance = loose;
  patch.rough = roughness(patch.id, loose) * (1 - .38 * patch.depth);
  // The mapped deck is the surface of the snow. The tread cuts through
  // loose powder further than through a packed lane. Store model metres.
  const cover = patch.valid ? patch.depth : 0;
  patch.rut = cover * cover * (.03 + .061 * loose);
}

export function positionTyres(b, dt, reset) {
  const dx = -Math.sin(b.heading), dz = -Math.cos(b.heading);
  for (let i = 0; i < 2; i++) {
    const p = i ? b.rear : b.front;
    const f = b.scale * (i ? YZ.rearF : YZ.frontF);
    p.x = b.x + dx * f;
    p.z = b.z + dz * f;
    // clearance() already measured both support heights.
    p.y = b.floor + b.grade * f;
    seatWheel(p, !b.air && (i || b.lift < .065), dt, reset);
  }
}

export function rollTyres(b, dt, drive, brake) {
  const f = b.front, r = b.rear;
  const frontBrake = brake * (.1 * f.loose + .11 * f.soft);
  const rearBrake = brake * (.07 * r.loose + .12 * r.soft);
  // A slip ratio alone gives zero wheel speed when the chassis is stuck.
  const launch = drive * (1.45 * r.loose + 2.75 * r.soft) * (1 - smooth(0, 6, b.v));
  const roll = b.v * (1 - rearBrake) + launch;
  f.treadSpeed = b.v * (1 - frontBrake);
  r.treadSpeed = roll * (1 - b.rearLock) * (1 + b.wheelSlip);
  f.slip = Math.min(1, b.v * frontBrake / 5);
  r.slip = Math.min(1, Math.max(b.slip, Math.abs(r.treadSpeed - b.v) / 5));
  b.spin += f.treadSpeed * dt / (YZ.wheelR * b.scale);
  b.rearSpin += roll * dt * (1 - b.rearLock) * (1 + b.wheelSlip) / (YZ.rearR * b.scale);
}

export function motoTerrain(b, dt) {
  const t = b.terrain;
  const load = b.air ? 0 : rollingLoad(b.v) / b.scale;
  const front = load * b.front.rough * (1 - smooth(.015, .1, b.lift));
  const rear = load * b.rear.rough;
  let f = -(b.front.rut || 0), r = -(b.rear.rut || 0);
  if (front || rear) {
    // Same contact points as clearance(), updated on every physics step.
    const dx = -Math.sin(b.heading) * b.scale, dz = -Math.cos(b.heading) * b.scale;
    f += tyreRelief(b.x + dx * YZ.frontF, b.z + dz * YZ.frontF, front);
    r += tyreRelief(b.x + dx * YZ.rearF, b.z + dz * YZ.rearF, rear);
  }
  // Tyre compliance blunts sharp edges. Losing contact releases the
  // corresponding wheel immediately, leaving the sprung mass to settle.
  const k = 1 - Math.exp(-56 * dt);
  t.front = b.air || b.lift >= .1 ? 0 : t.front + (f - t.front) * k;
  t.rear = b.air ? 0 : t.rear + (r - t.rear) * k;
  const tilt = (t.front - t.rear) / base;
  t.heave = t.rear - YZ.rearF * tilt;
  // A front hit compresses the fork before the nose can rise. When
  // the rear catches up it unloads the fork and pushes the nose down.
  t.pitchV += (264 * (tilt - t.pitch) - 18 * t.pitchV) * dt;
  t.pitch = Math.max(-.052, Math.min(.052, t.pitch + t.pitchV * dt));
  return t;
}
