import { makeCitizen } from './citizen.js';
import { PLAYER_SCALE as K } from './config.js';
import { makeRidePose } from './poses.js';
import { makePedal } from './gait.js';
import { BikeFleet } from './bikefleet.js';
import { BIKES, PAINTS } from './bikemodel.js';
import { StreetPrams } from './street-life-prams.js';
import { PROP, PRAM_TINTS, BAG_TINTS } from './pedprops.js';
import { tod } from './worldclock.js';
import { nightKOf } from './sky.js';

const gears = [0.8, 0.76, 1.05];
const kinds = { walk: PROP.NONE, bike: PROP.NONE, pram: PROP.PRAM, bag: PROP.BAG, phone: PROP.PHONE };

function line(spec, i) {
  const { from, to, kind = 'walk', seed = 1981 + i * 31, speed = kind === 'bike' ? 4.1 : 1.27 } = spec;
  const [x, z] = from,
    dx = to[0] - x,
    dz = to[1] - z;
  const len = Math.hypot(dx, dz);
  if (
    !Object.hasOwn(kinds, kind) ||
    !(len > 0.1 && speed > 0) ||
    ![x, z, len, speed, seed, spec.y ?? 0].every(Number.isFinite)
  )
    throw new Error('Invalid street route ' + i);
  const bike = kind === 'bike',
    pram = kind === 'pram';
  return {
    x,
    z,
    dx: dx / len,
    dz: dz / len,
    len,
    kind,
    bike,
    pram,
    seed: seed >>> 0,
    speed,
    heading: Math.atan2(-dx, -dz),
    prop: kinds[kind],
    pid: seed,
    y: spec.y,
    arch: spec.arch,
    type: spec.type,
    paint: spec.paint,
    umbrella: spec.umbrella,
    pos: 0,
    v: speed,
    stand: 0,
    pose: 0,
    state: 'walk',
    pramX: NaN,
    walkT: (seed & 31) * 0.27,
    nose: pram ? 1.26 : bike ? 0.85 : 0,
    tail: bike ? 0.67 : 0,
    radius: bike ? 0.38 : 0.31,
  };
}

function dress(p, scene) {
  const { seed, kind, bike, pram } = p;
  const archetype = p.arch ?? (pram ? 'f30' : ['m30', 'f30', 'm30', 'f30', 'm60', 'f60'][seed % 6]);
  const colours = pram ? PRAM_TINTS : BAG_TINTS;
  p.propTint = p.paint ?? colours[seed % colours.length];
  const c = (p.cit = makeCitizen({
    archetype,
    seed,
    prop: p.prop ? kind : null,
    propTint: p.propTint,
    style: { bag: null },
  }));
  p.mesh = c.group;
  c.group.scale.setScalar(K);
  c.group.rotation.order = 'YXZ';
  c.group.position.set(p.x, p.y, p.z);
  c.group.rotation.y = p.heading;
  scene.add(c.group);
  if (bike) {
    p.type = [0, 1, 2].includes(p.type) ? p.type : seed % 3;
    p.scale = (K * -c.parts.kneeL.position.y) / 0.415;
    p.paint ??= PAINTS[seed % PAINTS.length];
    p.ride = makeRidePose(c.parts);
    p.pedal = makePedal(c.parts);
    p.roll = p.pitch = p.steer = 0;
    p.spin = p.crank = (seed % 19) * 0.32;
    p.lit = true;
  }
}

// Forward and rear extent are important: the leading wheels, not the adult's
// shoes, reach another walker first. Ignore other levels under the same span.
function obstructs(p, q, x, z) {
  if (q === p || Math.abs((q.mesh?.position?.y ?? q.y) - p.y) > 1.9) return false;
  const ax = q.x - x,
    az = q.z - z;
  if (ax * p.dx + az * p.dz < -p.nose - 0.03) return false;
  const lo = -(q.tail ?? 0),
    hi = q.nose ?? (q.prop === PROP.PRAM ? 1.26 : 0);
  const dx = q.dx ?? -Math.sin(q.heading || 0),
    dz = q.dz ?? -Math.cos(q.heading || 0);
  const along = Math.max(lo, Math.min(hi, -dx * ax - dz * az));
  const gap = p.radius + (q.radius ?? 0.34) + 0.09;
  return (ax + dx * along) ** 2 + (az + dz * along) ** 2 < gap * gap;
}

export class StreetRoutes {
  constructor(scene, world) {
    this.scene = scene;
    this.world = world;
    this.active = [];
  }

  set(lines) {
    const routes = lines.map(line);
    if (routes.filter((p) => p.pram).length > 24) throw new RangeError('Pram batch holds 24');
    this.clear();
    try {
      const bikes = routes.filter((p) => p.bike).length;
      if (bikes) this.fleet = new BikeFleet(this.scene, bikes);
      if (routes.some((p) => p.pram)) this.prams = new StreetPrams(this.scene, this.world);
      for (const p of routes) {
        p.y = this.world.heightAt(p.x, p.z, p.y);
        this.active.push(p);
        dress(p, this.scene);
      }
    } catch (error) {
      this.clear();
      throw error;
    }
    return this.active;
  }

  clear() {
    for (const p of this.active) p.cit?.dispose();
    this.active.length = 0;
    this.fleet?.dispose();
    this.prams?.dispose();
    this.fleet = this.prams = null;
  }

  blocked(p, ahead, focus, walkers) {
    const d = p.nose + ahead,
      x = p.x + p.dx * d,
      z = p.z + p.dz * d;
    if (p.nose) {
      // Brake while the front wheel is still on the same level.
      const support = this.world.supportY(x, z, p.y + 0.32);
      if (!Number.isFinite(support) || Math.abs(support - p.y) > 0.3) return true;
    }
    if (this.world.collide({ x, z }, p.radius, { aboveY: p.y + 0.3, interior: true })) return true;
    if (obstructs(p, focus, x, z)) return true;
    for (const q of walkers) if (obstructs(p, q, x, z)) return true;
    for (const q of this.active) if (obstructs(p, q, x, z)) return true;
    return false;
  }

  move(p, dt, focus, walkers) {
    const brake = p.bike ? 6 : 3.8;
    const target = this.blocked(p, 0.16 + (p.v * p.v) / (2 * brake), focus, walkers) ? 0 : p.speed;
    p.v += Math.max(-brake * dt, Math.min(2.4 * dt, target - p.v));
    let ds = Math.min(p.len - p.pos, dt * p.v);
    const x = p.x + p.dx * ds,
      z = p.z + p.dz * ds;
    const y = this.world.supportY(x, z, p.y + 0.32);
    if (!Number.isFinite(y) || Math.abs(y - p.y) > 0.3 || this.blocked(p, ds, focus, walkers)) {
      p.v = ds = 0;
    } else {
      p.pos += ds;
      p.x = x;
      p.z = z;
      p.y = y;
      if (p.pos >= p.len) p.v = 0;
    }
    if (p.bike) {
      const b = BIKES[p.type],
        f = b.frontF * p.scale,
        r = b.rearF * p.scale;
      const yf = this.world.supportY(p.x + p.dx * f, p.z + p.dz * f, p.y + 0.32);
      const yr = this.world.supportY(p.x + p.dx * r, p.z + p.dz * r, p.y + 0.32);
      if (Math.abs(yf - p.y) < 0.28 && Math.abs(yr - p.y) < 0.28) {
        p.y = (f * yr - r * yf) / (f - r);
        p.pitch = Math.atan2(yf - yr, f - r);
      }
      p.spin += ds / (b.wheelR * p.scale);
      p.crank += ds / (gears[p.type] * K);
      p.stand += Math.max(-4 * dt, Math.min(3 * dt, (p.v < 0.22 ? 1 : 0) - p.stand));
      p.ride(b.fit, p.steer, p.stand);
      p.pedal(b.fit, p.crank, p.stand, 0);
      p.camD = Math.hypot(p.x - focus.x, p.z - focus.z);
      p.far = p.camD > 67;
      this.fleet.put(p);
    } else {
      p.walkT += ds * 1.6;
      p.cit.walk(p.walkT, Math.min(1.3, p.v / 1.4), 0, p.v);
    }
    p.mesh.position.set(p.x, p.y, p.z);
    p.mesh.rotation.set(p.pitch ?? 0, p.heading, 0);
  }

  update(dt, focus, walkers) {
    if (!this.active.length) return;
    this.fleet?.begin(nightKOf(tod()));
    for (const p of this.active) this.move(p, Math.min(0.1, dt), focus, walkers);
    this.fleet?.end();
    this.prams?.update(this.active);
  }
}
