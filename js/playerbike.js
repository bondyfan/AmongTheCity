import { BikeFleet } from './bikefleet.js';
import { START_PLACES, PLAYER_SCALE } from './config.js';
import { forEachChunkInRadius } from './geo.js';
import { propFacing } from './furniture.js';
import { BikeRoom, poseBike, standUp } from './bikeroom.js';
import { driveBike, clearance, exitSpot, blocked } from './bikedrive.js';
import { BikeSound } from './bikesound.js';

const paints = [0xe84523, 0x199a96, 0xe9b421];
const labels = ['městské kolo', 'městské kolo', 'silniční kolo'];

function machine(id, x, z, heading, type) {
  return { id, x, z, heading, type, paint: paints[type], rev: 0,
    scale: PLAYER_SCALE, spin: 0, crank: 1.15, pitch: 0, roll: -0.08, steer: 0, lit: false };
}

export class PlayerBikes {
  constructor(scene, world, player, peds, cyclists, graph, say, onChange, starts = START_PLACES) {
    this.fleet = new BikeFleet(scene, 64);
    this.env = { world, peds, cyclists, peers: null };
    this.player = player;
    this.room = new BikeRoom();
    this.sound = new BikeSound(graph);
    this.say = say;
    this.onChange = onChange;
    this.starts = starts;
    this.shown = [];
    this.active = null;
    this.scanIn = 0;
  }

  // A streamed rack has no permanent object identity. Use the surveyed
  // position as its address, and retain only bikes which have actually moved.
  scan() {
    const { world } = this.env, { pos } = this.player, a = this.shown;
    a.length = 0;
    const add = b => {
      if (Math.abs(b.x - pos.x) > 85 || Math.abs(b.z - pos.z) > 85) return;
      if (this.active?.id === b.id || this.room.taken.has(b.id)) return;
      if (this.room.parked.has(b.id) && this.room.parked.get(b.id) !== b) return;
      b.y = world.heightAt(b.x, b.z, b.y);
      if (!Number.isFinite(b.y)) return;
      if (clearance(this.env, b, b.x, b.z, b.heading, false)) {
        b.y = b.floor;
        b.pitch = Math.atan(b.grade);
      } else if (!b.rev) return;
      b.dist = (b.x - pos.x) ** 2 + (b.z - pos.z) ** 2;
      b.far = b.dist > 50 ** 2;
      a.push(b);
    };
    for (const b of this.room.parked.values()) add(b);
    for (const p of this.starts) {
      if (Math.abs(p.x - pos.x) > 90 || Math.abs(p.z - pos.z) > 90) continue;
      // Pardubice has the loan car on one side and another parked car
      // on the other. Face out towards the street, clear of the bin.
      if (p.id === 'pardubice') {
        add(machine('start:pardubice:0', 23.55, -121.15, 0.35, 0));
        add(machine('start:pardubice:1', 24.7, -117.05, 1.57, 2));
        continue;
      }
      const s = Math.sin(p.heading), c = Math.cos(p.heading);
      for (let i = 0; i < 2; i++) {
        const side = i ? -2.65 : 1.16;
        add(machine('start:' + p.id + ':' + i, p.x - 1.32 * s + side * c, p.z - 1.32 * c - side * s, p.heading, i * 2));
      }
    }
    const seen = new Set();
    forEachChunkInRadius(pos.x, pos.z, 1, key => {
      const cell = world.city.chunkIndex.get(key);
      if (!cell?.furniture) return;
      for (const f of cell.furniture) {
        if (f.k !== 'bikerack') continue;
        const [x, z] = f.p[0];
        const id = 'rack:' + Math.round(100 * x) + ':' + Math.round(100 * z);
        if (seen.has(id)) continue;
        seen.add(id);
        const h = propFacing(cell, f);
        // Outboard of the last hoop, pointing away from the building.
        add(machine(id, x + 1.23 * Math.cos(h), z - 1.23 * Math.sin(h), h + Math.PI, Math.abs(Math.round(x + z)) % 3));
      }
    });
    a.sort((a, b) => a.dist - b.dist);
  }

  nearest() {
    const p = this.player;
    if (this.active || !p.canReskin() || p.held != null) return null;
    let best = 2.15 ** 2, found = null;
    for (const b of this.shown) {
      const d = (b.x - p.pos.x) ** 2 + (b.z - p.pos.z) ** 2;
      if (d >= best || Math.abs(p.y - b.y) > 0.56 || this.room.taken.has(b.id)) continue;
      if (blocked(this.env.world, (b.x + p.pos.x) / 2, (b.z + p.pos.z) / 2, p.y, 0.29)) continue;
      best = d; found = b;
    }
    return found;
  }

  hint() {
    const b = this.active;
    if (b) return b.stopping ? 'Brzdíš před sesednutím'
      : '<kbd>W</kbd> šlapat · <kbd>A D</kbd> zatáčet · <kbd>Shift</kbd> sprint · <kbd>S</kbd> brzdit · <kbd>H</kbd> zvonek · <kbd>E</kbd> sesednout';
    const near = this.nearest();
    return near ? '<kbd>E</kbd> nasednout na ' + labels[near.type] : '';
  }

  use() {
    if (this.active) {
      this.active.stopping = true;
      return true;
    }
    const p = this.player, o = this.nearest();
    if (!o) return false;
    const b = { ...o, rev: o.rev + 1, v: 0, gear: 0, stand: 1, stopping: false, lit: true,
      sampleIn: 0, cadence: 0, grade: 0, floor: o.y, scale: p.mesh.scale.y * -p._cit.parts.kneeL.position.y / 0.415 };
    if (!clearance(this.env, b, b.x, b.z, b.heading)) {
      this.say('Kolo je zablokované');
      return true;
    }
    b.mount = { x: p.pos.x, y: p.y, z: p.pos.z, h: p.heading ?? 0, t: 0 };
    this.active = b;
    p.bike = b;
    p.sprinting = p.aimLock = false;
    p.landT = -1;
    this.place(b);
    this.sound.mount();
    this.onChange(true);
    return true;
  }

  place(b, dt = 0) {
    const p = this.player;
    p.pos.x = b.x; p.pos.z = b.z; p.y = b.y; p.heading = b.heading;
    p.vy = 0; p.speed = b.v;
    p._dirX = -Math.sin(b.heading); p._dirZ = -Math.cos(b.heading);
    poseBike(p._cit, b);
    // The animation resolver blends the limbs into the saddle pose. Bring
    // the root across during that blend, without delaying input or physics.
    if (b.mount) {
      const o = b.mount;
      o.t = Math.min(1, o.t + dt / .26);
      const f = o.t * o.t * (3 - 2 * o.t);
      const turn = b.heading - o.h;
      p.mesh.position.set(o.x + (b.x - o.x) * f, o.y + (b.y - o.y) * f + .1 * Math.sin(Math.PI * f),
        o.z + (b.z - o.z) * f);
      p.mesh.rotation.y = o.h + Math.atan2(Math.sin(turn), Math.cos(turn)) * f;
      if (f === 1) b.mount = null;
    }
  }

  leave(spot, lost = false) {
    const b = this.active, p = this.player;
    if (!b) return;
    if (!lost) {
      const o = machine(b.id, b.x, b.z, b.heading, b.type);
      Object.assign(o, { y: b.y, paint: b.paint, scale: b.scale, rev: b.rev + 1,
        crank: b.crank % (2 * Math.PI), spin: b.spin, pitch: b.pitch });
      this.room.park(o);
    }
    this.active = p.bike = null;
    this.scanIn = 0;
    if (!p.ragdoll && !p.inCar) {
      standUp(p._cit, p.heading);
      p.speed = 0;
      if (spot) {
        p.pos.x = spot.x; p.pos.z = spot.z; p.y = spot.y;
        p.mesh.position.set(spot.x, spot.y, spot.z);
      }
    }
    this.sound.stop();
    this.onChange(false);
  }

  move(dt, input) {
    const b = this.active;
    this.player._spaceWas = input.keys.has('Space');
    driveBike(b, dt, input, this.env);
    this.sound.update(b);
    this.place(b, dt);
    if (b.struck || b.hit >= 8.5) {
      // Only the player uses the player's existing fall and get-up move.
      // Keep the bicycle where the fork stopped, available on recovery.
      const h = b.struck?.heading ?? b.heading;
      const push = b.struck ? Math.sign(b.struck.speed) * Math.min(7, b.hit * 0.65) : b.hit * 0.32;
      this.leave();
      this.player.tumble(-Math.sin(h) * push, -Math.cos(h) * push, 1.65);
      return;
    }
    if (b.stopping && b.v < 0.18) {
      const spot = exitSpot(this.env, b);
      if (spot) this.leave(spot);
      else {
        b.stopping = false;
        this.say('Na sesednutí tu není místo. Popojeď.');
      }
    }
  }

  sync(net) {
    this.env.peers = net?.remotes;
    if (this.room.sync(net?.remotes, this.active, net?.uid)) {
      this.leave(exitSpot(this.env, this.active), true);
      this.say('Kolo si vzal spoluhráč');
    }
  }

  draw(dt, night) {
    if ((this.scanIn -= dt) <= 0) { this.scan(); this.scanIn = 0.32; }
    const f = this.fleet;
    f.begin(night);
    if (this.active) f.put(this.active);
    for (const r of this.room.taken.values()) if (r.near && r.cycle) f.put(r.cycle);
    for (const b of this.shown) {
      if (b.id !== this.active?.id && !this.room.taken.has(b.id)) f.put(b);
    }
    f.end();
  }
}
