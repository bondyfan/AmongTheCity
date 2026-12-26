import { GroundContact, wheelPoint } from './ground-contact.js';
import { SURF } from './surfaces.js';
import { rollingLoad, roughness, tyreRelief } from './tyre-relief.js';

// Only driven cars need this cache. Each corner keeps its own deck choice,
// so the right wheels can be on a verge while the left stay on a bridge.
function tread(state, w, world, car) {
  const s = world.surfaceY(w.x, w.z, car.y, w.track);
  if (Math.abs(s.y - car.y) > 1.35) return 0;
  if (s.road) {
    if (!w.track.loose) return 0;
    return roughness(w.track.loose < .45 ? SURF.gravel : SURF.dirt);
  }
  if (!world.built) return 1;
  const patch = state.patch ??= new GroundContact();
  if (state.elapsed) {
    patch.prepare(world, car.x, car.z, state.elapsed);
    state.elapsed = 0;
  }
  if (!patch.read(w, world, car, w.x, w.z)) return 0;
  return roughness(w.id, true);
}

// Cache materials only. Sample the relief along the actual tyre paths on
// the spring clock so a long frame can't turn a short bump into a plateau.
export function carTerrain(car, dt, world) {
  const speed = Math.hypot(car.speed, car._lat ?? 0);
  if (car.air || speed <= .15 || !world.surfaceY) {
    if (car._ride) car._ride.refresh = 0;
    return;
  }
  const s = car._ride ??= {
    wheels: Array.from({length: 4}, () => ({ track: {} })),
    refresh: 0, elapsed: 0,
  };
  const reset = Math.hypot(car.x - s.x, car.z - s.z) > .5 + speed * dt * 2;
  s.x = car.x; s.z = car.z;
  const refresh = reset || (s.refresh -= dt) <= 0;
  s.elapsed += dt;
  if (!refresh && !s.active) return;
  const rx = Math.cos(car.heading), rz = -Math.sin(car.heading);
  let active = false;
  for (let i = 0; i < 4; i++) {
    const w = s.wheels[i];
    const x = w.x, z = w.z;
    wheelPoint(w, car, i, rx, rz);
    w.dx = reset || x == null ? 0 : w.x - x;
    w.dz = reset || z == null ? 0 : w.z - z;
    if (refresh) w.rough = tread(s, w, world, car);
    if (w.rough) active = true;
  }
  if (refresh) {
    s.refresh = Math.min(.075, .8 / speed);
    s.active = active;
  }
  if (!active) return;
  s.load = rollingLoad(speed);
  const wheels = car.wheels;
  s.base = wheels?.length === 4 ? wheels[2].position.z - wheels[0].position.z : car.len * .6;
  s.width = wheels?.length === 4 ? wheels[1].position.x - wheels[0].position.x : car.wid * .84;
  return s;
}

function contact(w, back, load) {
  return tyreRelief(w.x - w.dx * back, w.z - w.dz * back, w.rough * load);
}

export function ridePlane(s, back) {
  const fl = contact(s.wheels[0], back, s.load), fr = contact(s.wheels[1], back, s.load);
  const rl = contact(s.wheels[2], back, s.load), rr = contact(s.wheels[3], back, s.load);
  s.y = (fl + fr + rl + rr) * .25;
  s.pitch = Math.max(-.024, Math.min(.024, (fl + fr - rl - rr) * .5 / s.base));
  s.roll = Math.max(-.03, Math.min(.03, (fr + rr - fl - rl) * .5 / s.width));
}
