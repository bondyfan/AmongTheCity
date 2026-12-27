import { BikeFleet } from './bikefleet.js';
import { START_PLACES, PLAYER_SCALE } from './config.js';
import { forEachChunkInRadius } from './geo.js';
import { propFacing } from './furniture.js';
import { BikeRoom, poseBike, standUp } from './bikeroom.js';
import { newBikeId, spawnBikeType, trackBikes } from './bike-spawn.js';
import { newLife } from './world-repairs.js';
import { driveBike, clearance, exitSpot, blocked } from './bikedrive.js';
import { BikeSound } from './bikesound.js';
import { MX, YZ } from './motocross/spec.js';
import { MotoFleet } from './motocross/model.js';
import { MotoSound } from './motocross/sound.js';
import { driveMoto, startMotor } from './motocross/drive.js';
import { Roost } from './motocross/roost.js';
import { helmet } from './motocross/helmet.js';
import { releaseRider } from './motocross/rider.js';
import { sitBehind } from './motocross/passenger.js';

const paints = [0xe84523, 0x199a96, 0xe9b421];
const labels = ['městské kolo', 'městské kolo', 'silniční kolo'];

function machine(id, x, z, heading, type) {
  return { id, x, z, heading, type, paint: type === MX ? YZ.paint : paints[type], rev: 0,
    scale: PLAYER_SCALE, spin: 0, crank: 1.15, pitch: 0, roll: -0.08, steer: 0, lit: false };
}

export class PlayerBikes {
  constructor(scene, world, player, peds, cyclists, graph, say, onChange, starts = START_PLACES) {
    this.fleet = new BikeFleet(scene, 64);
    this.motos = new MotoFleet(scene);
    this.roost = new Roost(scene);
    this.env = { world, peds, cyclists, peers: null };
    this.player = player;
    this.room = new BikeRoom();
    this.sound = new BikeSound(graph);
    this.motor = new MotoSound(graph);
    this.say = say;
    this.onChange = onChange;
    // The host passes an empty list outside the Czech map.
    this.trackBikes = starts === START_PLACES ? trackBikes : [];
    this.shown = [];
    this.active = null;
    this.scanIn = 0;
  }

  get motorized() { return this.active?.type === MX; }
  get passenger() { return !!this.active?.pillion; }

  spawn({kind, x, y, z, heading}) {
    const type = spawnBikeType(kind);
    if (type === null) return null;
    const b = machine(newBikeId(kind), x, z, heading, type);
    Object.assign(b, { y, rev: 1, spawnLife: newLife() });
    this.room.park(b);
    this.scan();
    return b;
  }

  // A streamed rack has no permanent object identity. Use the surveyed
  // position as its address, and retain only bikes which have actually moved.
  scan() {
    this.room.expireSpawns(this.player, this.active);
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
    for (const { id, x, z, heading } of this.trackBikes) add(machine(id, x, z, heading, MX));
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
      if (b.rev && this.room.parked.get(b.id) !== b) continue;
      const d = (b.x - p.pos.x) ** 2 + (b.z - p.pos.z) ** 2;
      if (d >= best || Math.abs(p.y - b.y) > 0.56 || this.room.taken.has(b.id)) continue;
      if (blocked(this.env.world, (b.x + p.pos.x) / 2, (b.z + p.pos.z) / 2, p.y, 0.29)) continue;
      best = d; found = b;
    }
    return found;
  }

  hint() {
    const b = this.active;
    if (b?.pillion) return '<kbd>E</kbd> sesednout · <kbd>2–7</kbd> zbraň · miř do strany';
    if (this.room.rear.request) return 'Čekáš na místo za řidičem · <kbd>E</kbd> zrušit';
    if (this.room.rear.nearby(this.player,this.env.world)) return '<kbd>E</kbd> nasednout za řidiče';
    if (this.motorized && !b.stopping) return '<kbd>W</kbd> plyn · <kbd>A D</kbd> zatáčet · <kbd>S</kbd> brzdit · <kbd>Mezerník</kbd> smyk · <kbd>Shift</kbd> po zadním · <kbd>E</kbd> sesednout';
    if (b) return b.stopping ? 'Brzdíš před sesednutím'
      : '<kbd>W</kbd> šlapat · <kbd>A D</kbd> zatáčet · <kbd>Shift</kbd> sprint · <kbd>S</kbd> brzdit · <kbd>H</kbd> zvonek · <kbd>E</kbd> sesednout';
    const near = this.nearest();
    if (near?.type === MX) return '<kbd>E</kbd> nasednout · ' + YZ.name;
    return near ? '<kbd>E</kbd> nasednout na ' + labels[near.type] : '';
  }

  use() {
    const rear = this.room.rear;
    if (rear.request) { rear.request = null; return true; }
    if (this.passenger) {
      const b = this.active;
      const spot = b.v < 1.5 && exitSpot(this.env,b);
      if (spot) this.leave(spot);
      else this.say('Pro sesednutí zastavte na volném místě');
      return true;
    }
    if (this.active) {
      this.active.stopping = true;
      return true;
    }
    const p = this.player;
    const host = rear.nearby(p,this.env.world);
    if (host) { rear.ask(host); return true; }
    const o = this.nearest();
    if (!o) return false;
    const b = { ...o, rev: o.rev + 1, v: 0, gear: 0, stand: 1, stopping: false, lit: true,
      sampleIn: 0, cadence: 0, grade: 0, floor: o.y, scale: p.mesh.scale.y * -p._cit.parts.kneeL.position.y / 0.415 };
    if (!clearance(this.env, b, b.x, b.z, b.heading)) {
      this.say(b.type === MX ? 'Motorka je zablokovaná' : 'Kolo je zablokované');
      return true;
    }
    if (b.spawnLife) Object.assign(b.spawnLife, { used: true, away: null });
    b.mount = { x: p.pos.x, y: p.y, z: p.pos.z, h: p.heading ?? 0, t: 0 };
    this.active = b;
    if (this.motorized) startMotor(b);
    p.bike = b;
    p.sprinting = p.aimLock = false;
    p.landT = -1;
    this.place(b);
    if (this.motorized) this.motor.mount();
    else this.sound.mount();
    this.onChange(true);
    return true;
  }

  place(b, dt = 0) {
    const p = this.player;
    p.pos.x = b.x; p.pos.z = b.z; p.y = b.y; p.heading = b.heading;
    p.vy = 0; p.speed = b.v;
    p._dirX = -Math.sin(b.heading); p._dirZ = -Math.cos(b.heading);
    poseBike(p._cit, b, dt);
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
    if (!lost && !b.pillion) {
      const o = machine(b.id, b.x, b.z, b.heading, b.type);
      Object.assign(o, { y: b.y, paint: b.paint, scale: b.scale, rev: b.rev + 1,
        crank: b.crank % (2 * Math.PI), spin: b.spin, pitch: b.pitch });
      if (this.motorized) { o.y = b.floor; o.pitch = Math.atan(b.grade); o.crank = 0; }
      if (b.spawnLife) o.spawnLife = b.spawnLife;
      this.room.park(o);
    }
    this.active = p.bike = null;
    this.scanIn = 0;
    if (p.ragdoll || p.inCar) {
      releaseRider(p._cit);
      if (b.type === MX) helmet(p._cit, false);
    }
    if (!p.ragdoll && !p.inCar) {
      standUp(p._cit, p.heading);
      p.speed = 0;
      if (spot) {
        p.pos.x = spot.x; p.pos.z = spot.z; p.y = spot.y;
        p.mesh.position.set(spot.x, spot.y, spot.z);
      }
    }
    if (b.pillion) this.room.rear.request = null;
    else if (b.type === MX) this.motor.stop();
    else this.sound.stop();
    this.onChange(false);
  }

  move(dt, input) {
    const b = this.active;
    this.player._spaceWas = input.keys.has('Space');
    if (b.pillion) return this.follow();
    if (this.motorized) {
      driveMoto(b, dt, input, this.env);
      this.motor.update(b);
    } else {
      driveBike(b, dt, input, this.env);
      this.sound.update(b);
    }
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
    if (b.stopping && b.v < 0.18 && !b.air) {
      const spot = exitSpot(this.env, b);
      if (spot) this.leave(spot);
      else {
        b.stopping = false;
        this.say('Na sesednutí tu není místo. Popojeď.');
      }
    }
  }

  follow(afterInterpolation = false) {
    const b = this.active, p = this.player, r = this.room.rear.host(b);
    if (!r) {
      this.leave(exitSpot(this.env,b),true);
      this.say('Jízda na motorce skončila');
      return;
    }
    const m = r.cycle;
    b.x=m.x; b.y=m.y; b.z=m.z; b.heading=m.heading;
    b.v=Number.isFinite(r.state.s) ? Math.abs(r.state.s) : 0;
    b.slope=b.pitch=m.pitch; b.roll=m.roll; b.crank=m.crank;
    p.pos.x=b.x; p.pos.z=b.z; p.y=b.y; p.heading=b.heading; p.speed=b.v; p.vy=0;
    if (afterInterpolation) {
      // The weapon has already posed the arms. Correct only the root so
      // the rear passenger rides this frame's bike even at low frame rates.
      p.mesh.position.set(b.x,b.y,b.z);
      p.mesh.rotation.set(b.pitch,b.heading,-b.roll,'YXZ');
    } else sitBehind(p._cit,b);
  }

  sync(net) {
    this.env.peers = net?.remotes;
    if (this.room.sync(net?.remotes, this.passenger ? null : this.active, net?.uid)) {
      const message = this.motorized ? 'Motorku si vzal spoluhráč' : 'Kolo si vzal spoluhráč';
      this.leave(exitSpot(this.env, this.active), true);
      this.say(message);
    }
    const rear = this.room.rear;
    rear.sync(net,this.active);
    if (rear.request) {
      const p = this.player, seat = rear.accept(p,this.env.world);
      if (seat === false) this.say('Zadní místo není dostupné');
      if (!seat) return;
      this.active = p.bike = seat;
      p.sprinting = p.aimLock = false;
      p.landT = -1;
      this.follow();
      this.onChange(true);
    }
  }

  draw(dt, night) {
    if ((this.scanIn -= dt) <= 0) { this.scan(); this.scanIn = 0.32; }
    const f = this.fleet, mx = this.motos;
    const put = b => (b.type === MX ? mx : f).put(b);
    f.begin(night);
    mx.begin();
    if (this.active && !this.passenger) put(this.active);
    for (const r of this.room.taken.values()) if (r.near && r.cycle) put(r.cycle);
    for (const b of this.shown) {
      if (b.id !== this.active?.id && !this.room.taken.has(b.id)) put(b);
    }
    mx.end(f);
    f.end();
    this.roost.step(dt, this.motorized && !this.passenger ? this.active : null);
  }
}
