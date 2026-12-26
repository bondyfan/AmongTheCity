import { smooth } from '../ground-contact.js';
import { rollingLoad, roughness, tyreRelief } from '../tyre-relief.js';
import { YZ } from './spec.js';

const base = YZ.frontF - YZ.rearF;

// Model metres for hub travel, radians and radians/s for the sprung frame.
// The shared vertical mode remains b.spring / b.springV, including landings.
export function newTerrain() {
  return { front: 0, rear: 0, pitch: 0, pitchV: 0, heave: 0 };
}

export function setTread(patch, loose) {
  patch.rough = roughness(patch.id, loose) * (1 - .38 * patch.depth);
}

export function motoTerrain(b, dt) {
  const t = b.terrain;
  const load = b.air ? 0 : rollingLoad(b.v) / b.scale;
  const front = load * b.front.rough * (1 - smooth(.015, .1, b.lift));
  const rear = load * b.rear.rough;
  let f = 0, r = 0;
  if (front || rear) {
    // Same contact points as clearance(), updated on every physics step.
    const dx = -Math.sin(b.heading) * b.scale, dz = -Math.cos(b.heading) * b.scale;
    f = tyreRelief(b.x + dx * YZ.frontF, b.z + dz * YZ.frontF, front);
    r = tyreRelief(b.x + dx * YZ.rearF, b.z + dz * YZ.rearF, rear);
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
