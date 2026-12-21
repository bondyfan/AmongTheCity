// Shots use the pose last drawn on screen. The flock still owns its original
// slot, hidden until release. A separate bounded set of rows follows bodies
// through the fall, even if the flock leaves the map in the meantime.
import * as THREE from 'three';
import { SPECIES, hash32 } from './birdsites.js';
import { MODE } from './birdflight.js';
import { ROOT_X, ROOT_Y, ROOT_Z } from './birdfeathers.js';
import { BirdScatter } from './birdscatter.js';
import { sfxAt } from './audio.js';

export const FALL_ROWS = 24;
const matrix = new THREE.Matrix4(), eye = new THREE.Vector3(), ray = new THREE.Vector3();
const names = { pigeon: 'Holub', sparrow: 'Vrabec', crow: 'Vrána', gull: 'Racek', hawk: 'Jestřáb', eagle: 'Orel' };
const fields = ['x', 'y', 'z', 'vx', 'vy', 'vz', 'yaw', 'pitch', 'bank', 'spread', 'seed'];
const far = 390;

// Pecks happen entirely in the vertex shader. Mirror the turn at the feet
// for the rare birds that are actually close to a bullet ray.
const bend = new THREE.Matrix4();
function pose(owner, b) {
  owner.mesh.getMatrixAt(b.row, matrix);
  if (b.pecks && b.mode === MODE.SEAT && b.spread === 0) {
    const phase = (owner._t * .23 + b.seed) % 1;
    if (phase < .16) matrix.multiply(bend.makeRotationX(-.72 * Math.sin(phase * 39.27)**2));
  }
}

// In bird space a metre of travel still takes one unit of ray parameter.
// The inverse includes both the species size and its extra wingspan.
function contact(o, d, b, distance) {
  matrix.invert();
  eye.copy(o).applyMatrix4(matrix);
  const m = matrix.elements;
  ray.set(m[0]*d.x + m[4]*d.y + m[8]*d.z, m[1]*d.x + m[5]*d.y + m[9]*d.z, m[2]*d.x + m[6]*d.y + m[10]*d.z);
  const a = ray.lengthSq();
  // A small angular allowance for a fast bird only a few pixels across.
  const pad = Math.min(.09, .012 + .0013 * distance) / b.sp.size;
  let best = Infinity;
  function sphere(x, y, z, r) {
    const dx = x - eye.x, dy = y - eye.y, dz = z - eye.z;
    const t = dx*ray.x + dy*ray.y + dz*ray.z;
    const c = dx*dx + dy*dy + dz*dz - (r+pad)**2;
    const discr = t*t - a*c;
    if (discr >= 0 && (t >= 0 || c <= 0)) best = Math.min(best, Math.max(0, (t - Math.sqrt(discr)) / a));
  }
  sphere(0, .108, 0, .068);
  sphere(0, .14, -.052, .052);
  sphere(0, .189 - .038 * b.spread, -.074 - .04 * b.spread, .038);
  sphere(0, .068, .09, .042);
  if (b.spread > .16) {
    // Match the flexing wing spar in birdmodel.js, including the wrist lag.
    for (let k = 1; k <= 6; k++) {
      const s = k / 6, open = b.spread;
      const tilt = (b.amp * Math.sin(b.phase - s * .9) + .1) * open * (.55 + .75 * s);
      const x = .31 * s * open + (1 - open) * (.012 + .021 * Math.sin(s * 3.14) - .019*s);
      const z = .045 * s * s * open + (1 - open) * (-.016 + s * .157);
      const y = (1 - open) * (.008 - s * .076);
      const wx = ROOT_X + x * Math.cos(tilt) - y * Math.sin(tilt);
      const wy = ROOT_Y + x * Math.sin(tilt) + y * Math.cos(tilt);
      const r = .062 - .027 * s;
      sphere(-wx, wy, z + ROOT_Z, r);
      sphere(wx, wy, z + ROOT_Z, r);
    }
  }
  return best;
}

export function traceBirds(owner, o, d, max) {
  if (!owner.enabled || !(max > 0) || !Number.isFinite(o.x+o.y+o.z+d.x+d.y+d.z)) return null;
  let object = null;
  for (const b of owner.live) {
    if (b.fall || b.mode === MODE.GONE) continue;
    const dx = b.x-o.x, dy = b.y-o.y, dz = b.z-o.z;
    const along = dx*d.x + dy*d.y + dz*d.z;
    const r = b.sp.size * (.35 + .35 * b.spread) + .1;
    if (along < -r || along > max + r || dx*dx + dy*dy + dz*dz - along*along > r*r) continue;
    pose(owner, b);
    const t = contact(o, d, b, along);
    if (t <= max && Number.isFinite(t)) { max = t; object = b; }
  }
  return object && { object, distance: max };
}

// A spinning fall with drag. Contact loses most of the vertical energy,
// then the wings collapse, friction brings the slide to a stop on one side.
function step(b, dt, owner) {
  const scale = b.sp.size;
  const drag = 1 / (1 + dt * (.017 + .026 * b.spread) * Math.hypot(b.vx, b.vy, b.vz) / Math.sqrt(scale));
  b.vx *= drag; b.vz *= drag; b.vy = b.vy * drag - 9.81 * dt;
  const x = b.x + b.vx * dt, z = b.z + b.vz * dt;
  const roof = owner.topAt(x, z);
  const terrain = owner.env.world?.terrain?.heightAt(x, z);
  let y = terrain != null && b.y > terrain + 9 ? terrain : owner.groundY(x, z);
  if (roof && roof > y && roof > b.y + .16) {
    // A wall, not a landing on top of it.
    b.vx *= -.23; b.vz *= -.23;
    y = owner.groundY(b.x, b.z);
  } else {
    b.x = x; b.z = z;
    if (roof && roof > y) y = roof;
  }
  b.y += b.vy * dt;
  const floor = y + .06 * scale;
  if (b.y <= floor) {
    const speed = -b.vy;
    if (!b.impacted && speed > 1.5) {
      sfxAt('body_fall', Math.min(.34, speed * .013 * scale), b.x, b.z, 42, .08, 1.85 / Math.sqrt(scale));
      if (speed > 5) owner.hunt.fx.scatter(b, true);
    }
    b.y = floor; b.vy = speed > 3.2 ? Math.min(1.7, speed * .115) : 0;
    const friction = (b.impacted ? 1 : .47) * Math.exp(-dt * 8);
    b.vx *= friction; b.vz *= friction;
    b.impacted = true;
  }
  if (b.impacted) {
    const k = 1 - Math.exp(-dt * 14);
    b.pitch += (-.04 - b.pitch) * k;
    b.bank += Math.atan2(Math.sin(b.side * 1.52 - b.bank), Math.cos(b.side * 1.52 - b.bank)) * k;
    b.spread += (.035 - b.spread) * k;
    b.amp *= 1 - k;
    b.spin *= 1 - k;
    if (b.y === floor && b.vy === 0 && Math.abs(b.vx) + Math.abs(b.vz) < .02 && Math.abs(b.spin) < .002) {
      b.vx = b.vz = b.amp = 0;
      b.resting = true;
    }
  } else {
    b.bank += b.spin * dt;
    b.spin *= Math.exp(-dt * .48);
    b.pitch += ((-.86 + .21 * Math.sin(5.2 * b.age)) - b.pitch) * dt * 2.8;
    b.spread += (.42 + .17 * Math.sin(7 * b.age + b.seed * 6) - b.spread) * dt * 4;
    b.amp *= Math.exp(-dt * 4.5);
    b.phase += dt * 10;
  }
  b.yaw += b.spin * .12 * dt;
}

export class BirdHunt {
  constructor(owner) {
    this.owner = owner;
    this.falls = new Set();
    this.removed = new Map();
    this.fx = new BirdScatter(owner);
  }

  name(species) { return names[species]; }

  hit(b, d) {
    const owner = this.owner;
    if (!owner.enabled || !b || owner.live[b.row] !== b || b.fall || b.mode === MODE.GONE || !d) return null;
    pose(owner, b);
    const center = eye.set(0, .108, 0).applyMatrix4(matrix);
    const push = 2.4 / Math.sqrt(b.sp.size);
    const packet = {
      id: b.id, species: b.sp.key, x: center.x, y: center.y, z: center.z,
      vx: b.vx + push * d.x, vy: b.vy + push * d.y, vz: b.vz + push * d.z,
      yaw: b.yaw, pitch: b.pitch, bank: b.bank, spread: b.spread, seed: b.seed,
    };
    return this.apply(packet, b) ? packet : null;
  }

  apply(p, local = null) {
    const o = this.owner;
    if (!o.enabled || !p || typeof p.id !== 'string' || !/^[fsr]:\d{1,10}:\d{1,2}$/.test(p.id)
      || this.removed.has(p.id) || typeof p.species !== 'string' || !Object.hasOwn(SPECIES, p.species)
      || !fields.every(k => Number.isFinite(p[k])) || p.seed < 0 || p.seed > 1 || p.spread < 0 || p.spread > 1
      || Math.hypot(p.vx, p.vy, p.vz) > 40 || Math.abs(p.y) > 5000) return false;
    if (!local && (!o._ears || Math.hypot(p.x - o._ears.x, p.z - o._ears.z) > far)) return false;
    const bird = local ?? o.live.find(b => b.id === p.id && !b.fall);
    if (bird && (bird.sp.key !== p.species || bird.down)) return false;
    this.removed.set(p.id, o._t + 115);
    if (this.removed.size > 256) this.removed.delete(this.removed.keys().next().value);
    if (bird) { bird.down = true; bird.mode = MODE.GONE; bird.dirty = true; }
    if (this.falls.size >= FALL_ROWS) this.drop(this.falls.values().next().value);
    if (o.live.length >= o.mesh.instanceMatrix.count) return false;
    const sp = SPECIES[p.species], side = p.seed < .5 ? -1 : 1;
    const tint = bird?.tint ?? sp.tints[hash32(p.seed * 1e6) % sp.tints.length];
    const b = { id: p.id, fall: true, mode: MODE.FLY, side, spin: side * (3 + 2.5 * p.seed),
      age: 0, phase: bird?.phase ?? 0, amp: bird?.amp ?? .55, resting: false, impacted: false };
    for (const k of fields) b[k] = p[k];
    this.falls.add(o._add(b, sp, tint));
    this.fx.scatter(b, false);
    o.scare(p.x, p.z, 23);
    return true;
  }

  drop(b) {
    this.falls.delete(b);
    this.owner._remove(b);
  }

  update(dt, focus) {
    const o = this.owner;
    this.fx.update(dt);
    for (const [id, until] of this.removed) {
      if (o._t < until) break;
      this.removed.delete(id);
    }
    for (const b of this.falls) {
      b.age += dt;
      if (b.age > 65 || Math.hypot(b.x - focus.x, b.z - focus.z) > far) { this.drop(b); continue; }
      if (b.resting) continue;
      const n = Math.ceil(Math.min(dt, .25) * 90);
      for (let i = 0; i < n && !b.resting; i++) step(b, Math.min(dt, .25) / n, o);
      b.dirty = true;
    }
  }
}
