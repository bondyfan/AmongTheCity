// Crows crossing the Old Town above the roofline. World metres and the same
// shared seconds as BirdSky. The route runs past the west face of Týn.
import { SPECIES, dayK, hash32, rnd01 } from './birdsites.js';
import { MODE } from './birdflight.js';

export const TYN_PERIOD = 123;
const X = -95531.99, Z = -6227.90, Y = 192.7;
const L = Math.hypot(.954, .301), UX = .301 / L, UZ = .954 / L;
const TAU = Math.PI * 2, sp = SPECIES.crow;

// Longitudinal spacing, lateral offset and height, in metres. Two staggered
// pairs, a leader and a straggler, with a shallower turn on the outside.
const offsets = [[5.6, 1, .3], [2.4, -2.7, 1.6], [1.1, 3.2, -.8],
  [-1.6, -.9, -1.7], [-3.4, 2.4, 1], [-7.3, -3.4, .45]];

function fly(b, t, i, dir) {
  const [along, side, height] = offsets[i];
  const turn = .24 * (t + along / 15), sway = .91 * t + i * 1.65;
  const u = 4 + dir * (15 * t + along + .58 * Math.sin(sway));
  const v = 69 + side + 10 * Math.sin(turn) + .77 * Math.cos(sway);
  const du = dir * (15 + .58 * .91 * Math.cos(sway));
  const dv = 2.4 * Math.cos(turn) - .77 * .91 * Math.sin(sway);
  const lift = .46 * t + i * .51;
  b.x = X + UX * u - UZ * v;
  b.z = Z + UZ * u + UX * v;
  b.y = Y + 55.8 + height + 3.25 * Math.sin(.37*t) + .66 * Math.sin(lift);
  b.vx = UX * du - UZ * dv;
  b.vz = UZ * du + UX * dv;
  b.vy = 3.25 * .37 * Math.cos(.37*t) + .66 * .46 * Math.cos(lift);
  b.yaw = Math.atan2(-b.vx, -b.vz);
  b.pitch = Math.atan2(b.vy, Math.hypot(du, dv));
  b.bank = dir * (.12 * Math.sin(turn) + .18 * Math.cos(sway));
  // Independent wingbeats ease into a short glide. Absolute phase keeps
  // clients in step even when they stream the same flight at different times.
  const flap = Math.max(0, Math.min(1, .95 + 1.5 * Math.sin(2.6*t + i * 2.2)));
  b.phase = TAU * (t * sp.hz * (.93 + .03*i) + b.seed);
  b.amp = .045 + sp.amp * .87 * flap;
  b.spread = .97 + .03 * Math.cos(b.phase);
}

export function updateTynFlock(sky, t, focus, capacity) {
  let flock = sky.tyn;
  // The cheap path outside Prague, also taken for every other region.
  if (!flock && (Math.abs(focus.x - X) > 540 || Math.abs(focus.z - Z) > 540)) return;
  const slot = Math.round(t / TYN_PERIOD), time = t - slot * TYN_PERIOD;
  const dir = slot % 2 ? -1 : 1;
  const dx = focus.x - X, dz = focus.z - Z;
  const dist = Math.hypot(dx * UX + dz * UZ - (4 + dir * 15 * time),
    -dx * UZ + dz * UX - 69);
  const active = Math.abs(time) < 52 && Math.hypot(dx, dz) < 540 && dist < (flock ? 340 : 300)
    && sky.o.density > 0 && dayK(sky.env.hourOf?.() ?? 12) > .3;
  if (flock && (!active || slot !== flock.slot)) {
    sky._drop(flock);
    sky.tyn = flock = null;
  }
  if (!active) return;
  if (!flock) {
    const n = offsets.length;
    if (sky.rows + n > capacity || sky.o.live.length + n > sky.o.mesh.instanceMatrix.count) return;
    const id = hash32(0x74796e, slot);
    flock = sky.tyn = { slot, birds: offsets.map((_, i) => sky.o._add({
      id: 's:' + id + ':' + i, sky: true, mode: MODE.FLY, seed: rnd01(hash32(0x74796e, i)),
    }, sp, sp.tints[i % sp.tints.length])) };
    sky.rows += n;
  }
  for (const [i, bird] of flock.birds.entries()) if (!bird.down) fly(bird, time, i, dir);
}
