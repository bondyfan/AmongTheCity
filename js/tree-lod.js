import { SP } from './treeshapes.js';

export const spraySpecies = sp => sp !== SP.SHRUB && sp !== SP.SPRUCE && sp !== SP.PINE &&
  sp !== SP.PALM && sp !== SP.POPLAR;

export const MAX_CROWN_SCALE = 1.4;
export const MIN_CROWN_SCALE = .94;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

// Projected crown diameter / viewport height is approximately
// radius * projection[5] / distance. Weight height a little less for tall,
// narrow conifers. Bound the adjustment so saplings keep a useful minimum
// and an isolated giant cannot consume the entire stand's detail budget.
export function crownScale(a, k, fold = 1) {
  const x = a[k]**2 + a[k+1]**2 + a[k+2]**2;
  const y = a[k+4]**2 + a[k+5]**2 + a[k+6]**2;
  const extent = Math.sqrt(Math.max(x, .42*y)) / fold;
  return clamp(.82 + extent*.09, MIN_CROWN_SCALE, MAX_CROWN_SCALE);
}

// The chase camera trails a moving car by ~6.6 m. Even on the smallest
// birches finish about 17 m from the eye if the stand allows it. Keep
// at least a quarter of the short run-up available for the fade.
export function shootInner(end) {
  return Math.max(Math.min(18.5, end*.75), end*.62, end-16);
}

// A fixed envelope keeps zoom and acceleration from invalidating the
// candidate lists on every tick. Only the two shader bands move inside it.
export const candidateRange = radius => radius + Math.min(30, radius*.3);
export class TreeView {
  speed = 0;
  update(camera, dt, radius, reset) {
    const {x,z} = camera.position;
    const step = Math.hypot(x-this.x, z-this.z);
    const jump = reset || !Number.isFinite(step) || step > 12;
    const speed = clamp(step / Math.max(dt, .001), 0, 46);
    this.speed = jump ? 0 : this.speed + (speed-this.speed) * (1-Math.exp(-dt*5));
    this.x = x;
    this.z = z;
    const focal = camera.projectionMatrix.elements[5];
    const zoom = clamp((focal/1.8)**.65, .96, 1.3);
    const wanted = Math.min(candidateRange(radius), radius*zoom + this.speed*.36);
    // Do not sweep a whole band across a stationary tree on a zoom change.
    this.target = jump ? wanted : this.target + clamp(wanted-this.target, -14*dt, 24*dt);
  }
}
