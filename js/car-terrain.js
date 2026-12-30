import { GroundContact, wheelPoint } from './ground-contact.js';
import { clearWheels, publishWheels } from './offroad-contact.js';
import { readTread, seatWheel } from './tyre-ground.js';
import { rollingLoad, roughness, tyreRelief } from './tyre-relief.js';
import { climate } from './climate.js';
import { hasPuddles } from './puddles.js';

// Only driven cars need this cache. Each corner keeps its own deck choice,
// so the right wheels can be on a verge while the left stay on a bridge.
export function startCarTerrain(car, world) {
  const s = car._ride;
  if (!world.surfaceY) {
    if (s) { clearWheels(car); car._ride = null; }
    return;
  }
  if (s && Math.hypot(car.x - s.x, car.z - s.z) < .35 &&
      Math.abs(car.y - s.level) < .6 && Math.abs(car.heading - s.heading) < .3) return;
  // First drive or a relocation outside the integrator. Never carry the
  // old deck, mud or tyre displacement across a teleport.
  car._ride = {
    wheels: Array.from({length: 4}, () => ({ track: {} })),
    patch: new GroundContact(), refresh: 0, elapsed: 0, loose: 0, bias: 0,
  };
  if (s) car._roadContact = {};
  carTerrain(car, 0, world);
  if (s) car.offroad = car._ride.loose;
}

// Cache materials only. Sample the relief along the actual tyre paths on
// the spring clock so a long frame can't turn a short bump into a plateau.
export function carTerrain(car, dt, world) {
  const speed = Math.hypot(car.speed, car._lat ?? 0);
  const s = car._ride;
  if (!s) return;
  if (car.air) { s.refresh = 0; return; }
  const rain = hasPuddles(climate);
  const refresh = (s.refresh -= dt) <= 0 || Math.hypot(car.x - s.probeX, car.z - s.probeZ) >= .45 || rain !== s.rain;
  s.elapsed += dt;
  const rx = Math.cos(car.heading), rz = -Math.sin(car.heading);
  let active = false, loose = 0;
  for (let i = 0; i < 4; i++) {
    const w = s.wheels[i];
    const x = w.x, z = w.z;
    wheelPoint(w, car, i, rx, rz);
    w.dx = x == null ? 0 : w.x - x;
    w.dz = z == null ? 0 : w.z - z;
    if (refresh) {
      readTread(s, w, world, car, w.x, w.z, car.y, rain);
      const rough = w.loose ? roughness(w.id, true) : 0;
      if (rough !== w.rough) w.hub = null;
      w.rough = rough;
      w.rut = Math.sqrt(rough);
      w.level = null;
    } else {
      w.y += w.sx * w.dx + w.sz * w.dz;
    }
    seatWheel(w, true, dt, false);
    loose += w.loose;
    if (!w.grounded || speed <= .15) w.hub = null;
    if (w.rough) active = true;
  }
  if (refresh) {
    s.rain = rain;
    s.refresh = speed < .15 ? .24 : .075;
    s.probeX = car.x; s.probeZ = car.z;
    s.active = active;
  }
  s.loose = loose * .25;
  const [fl, fr, rl, rr] = s.wheels;
  const bias = (fl.loose + fr.loose - rl.loose - rr.loose) * .5;
  s.bias += (bias - s.bias) * (1 - Math.exp(-10 * dt));
  s.front = (fl.soft + fr.soft) * .5;
  s.rear = (rl.soft + rr.soft) * .5;
  s.mud = (s.front + s.rear) * .5;
  if (!active || speed <= .15) return;
  s.load = rollingLoad(speed);
  const wheels = car.wheels;
  s.base = wheels?.length === 4 ? wheels[2].position.z - wheels[0].position.z : car.len * .6;
  s.width = wheels?.length === 4 ? wheels[1].position.x - wheels[0].position.x : car.wid * .84;
  return s;
}

export function endCarTerrain(car, world, kind, rearShare, gas, hb, foot, dt) {
  const s = car._ride;
  if (!s) return;
  if (car.air) {
    s.mud = s.front = s.rear = s.bias = 0;
    s.active = false;
    s.refresh = 0;
  } else if (s.refresh <= 0) carTerrain(car, dt, world);
  const speed = car.speed, yaw = car.yaw ?? 0;
  const drive = Math.sign(gas) * car.driveLoad * Math.min(1.3, kind.accel / 7)
    * Math.max(0, 1 - Math.abs(speed) / 22) * (1 - (kind.thrust ?? 0));
  const k = 1 - Math.exp(-19 * dt);
  for (let i = 0; i < 4; i++) {
    const w = s.wheels[i], front = i < 2;
    if (car.air || (s.support != null && !(s.support & (1 << i)))) {
      wheelPoint(w, car, i, Math.cos(car.heading), -Math.sin(car.heading));
      w.y = car.y; w.id = null;
      w.hub = null;
      s.refresh = 0;
      seatWheel(w, false, dt, true);
    } else if (w.id == null) {
      // The road fast path has no slope triangle. Follow the deck's rise.
      if (w.level != null) w.y += car.y - w.level;
      w.level = car.y;
    }
    if (!w.grounded) { w.spin = 0; continue; }
    const side = car.wheels?.[i]?.position.x ?? (i & 1 ? 1 : -1) * car.wid * .42;
    let roll = speed + yaw * side;
    if (front && car._drift?.side) {
      roll = roll * Math.cos(car.steer) + (car._lat - car.len * .27 * yaw) * Math.sin(car.steer);
    }
    const share = front ? 1 - rearShare : rearShare;
    const spin = drive * share * (1.85 * w.loose + 4.8 * w.soft);
    w.spin = drive && w.loose ? (w.spin ?? 0) + (spin - (w.spin ?? 0)) * k : 0;
    const locked = !front && hb;
    const scrub = foot * (.08 + .08 * w.loose + .17 * w.soft);
    w.treadSpeed = locked ? 0 : roll * (1 - scrub) + w.spin + (front ? 0 : car._drift?.spin ?? 0);
    const slide = front ? car.slipF : car.slipR;
    w.slip = Math.min(1, Math.max(slide / 9, Math.abs(w.treadSpeed - roll) / 6));
  }
  publishWheels(car, s);
}

function contact(s, i, back, k) {
  const w = s.wheels[i];
  if (!w.rough || !w.grounded || (s.support != null && !(s.support & (1 << i)))) {
    w.rise = 0;
    return 0;
  }
  const y = tyreRelief(w.x - w.dx * back, w.z - w.dz * back, w.rough * s.load, w.rut * s.load);
  // Tyre compliance rounds sharp edges. Seed on contact so changing
  // material or touching down cannot deliver a fictitious damper impulse.
  const hub = w.hub ?? y;
  w.rise = (y - hub) * k;
  w.hub = hub + w.rise;
  return w.hub;
}

export function ridePlane(s, back, dt) {
  const k = 1 - Math.exp(-20 * dt);
  const fl = contact(s, 0, back, k), fr = contact(s, 1, back, k);
  const rl = contact(s, 2, back, k), rr = contact(s, 3, back, k);
  s.y = (fl + fr + rl + rr) * .25;
  s.pitch = Math.max(-.024, Math.min(.024, (fl + fr - rl - rr) * .5 / s.base));
  s.roll = Math.max(-.03, Math.min(.03, (fr + rr - fl - rl) * .5 / s.width));
  const [a, b, c, d] = s.wheels;
  s.heaveStep = (a.rise + b.rise + c.rise + d.rise) * .25;
  s.pitchStep = (a.rise + b.rise - c.rise - d.rise) * .5 / s.base;
  s.rollStep = (b.rise + d.rise - a.rise - c.rise) * .5 / s.width;
}
