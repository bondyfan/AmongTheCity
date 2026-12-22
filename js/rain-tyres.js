import { GroundContact, wheelPoint } from './ground-contact.js';
import { snowCover } from './snow-contact.js';
import { basin, filmDepth } from './puddles.js';
import { RainSpray } from './rain-spray.js';
import { splashAudio } from './rain-audio.js';

function track() {
  return {
    contact: new GroundContact(), wheels: Array.from({ length: 4 }, () => ({})),
    frame: -1, cooldown: 0,
  };
}

export class RainTyres {
  constructor(scene, play = splashAudio) {
    this.scene = scene;
    this.play = play;
    this.tracks = new WeakMap();
    this.frame = 0;
    this.point = {};
    this.wheel = {};
  }

  update(dt, world, eye, own, cars, climate, low) {
    this.frame++;
    if (!climate && !this.spray?.n) return;
    this.low = low;
    if (climate && dt > 0) {
      this.visit(dt, world, own, climate, true);
      const range = low ? 15 : 30;
      for (const car of cars ?? []) {
        if (car === own || car.gone || car.mesh?.visible === false) continue;
        const dx = car.x - eye.x, dz = car.z - eye.z;
        if (dx*dx + dz*dz < range*range) this.visit(dt, world, car, climate, false);
      }
    }
    if (this.spray?.n) this.spray.update(dt);
  }

  visit(dt, world, car, { wet, snow }, own) {
    if (!car || car.air > 0 || !Number.isFinite(car.y) || !Number.isFinite(car.heading)) return;
    const speed = Math.hypot(car.speed, car._lat || 0);
    if (!(speed > .48)) return;
    let state = this.tracks.get(car);
    if (!state) this.tracks.set(car, state = track());
    const distance = Math.hypot(car.x-state.x, car.z-state.z);
    const reset = state.frame !== this.frame-1 || dt > .21 || distance > Math.min(7, .45 + speed*dt*1.65)
      || Math.abs(car.y-state.y) > .6 + .6*distance || Math.cos(car.heading-state.heading) < .82;
    state.frame = this.frame;
    state.x = car.x; state.z = car.z; state.y = car.y; state.heading = car.heading;
    state.cooldown = reset ? 0 : Math.max(0, state.cooldown-dt);
    if (reset) state.contact.time = 0;
    const rx = Math.cos(car.heading), rz = -Math.sin(car.heading);
    let impact = 0, hx, hy, hz;
    const p = this.point;
    let prepared = false;
    for (let i = 0; i < 4; i++) {
      const w = state.wheels[i];
      let entering = false;
      wheelPoint(this.wheel, car, i, rx, rz);
      const { x, z } = this.wheel;
      const dx = x - w.x, dz = z - w.z;
      w.x = x; w.z = z;
      if (reset) {
        w.wet = false;
        w.drops = 0;
        continue;
      }
      const travel = Math.hypot(dx, dz);
      if (!(travel > .001)) continue;
      // Sweep each patch, so a short pool between frames still splashes
      // at the correct point, even when reversing or sliding sideways.
      const steps = Math.ceil(travel / (own ? .15 : .24));
      for (let j = 1; j <= steps; j++) {
        const px = x - dx * (1 - j/steps), pz = z - dz * (1 - j/steps);
        const level = basin(px, pz, wet);
        let depth = 0;
        if (level + .09 > .552) {
          if (!prepared) {
            state.contact.prepare(world, car.x, car.z, dt);
            prepared = true;
          }
          if (state.contact.read(p, world, car, px, pz)) {
            depth = filmDepth(level, p, wet, snowCover(snow, px, pz, p));
          }
        }
        if (depth < (w.wet ? .15 : .32)) {
          w.wet = false;
          w.drops = 0;
          continue;
        }
        if (!w.wet) {
          w.drops = own ? 5 : 3;
          w.wet = true;
          entering = true;
        }
        if (entering && depth > impact) {
          impact = depth;
          hx = px; hy = p.y; hz = pz;
        }
        const side = i & 1 ? 1 : -1;
        const density = (own ? 43 : 20) * (this.low ? .52 : 1);
        w.drops += travel/steps * density * Math.sqrt(depth) * Math.min(1, .2 + speed/13);
        const count = Math.floor(w.drops);
        if (count) {
          this.spray ??= new RainSpray(this.scene);
          this.spray.scatter(p, side*rx, side*rz, dx/travel, dz/travel, speed, depth, count);
          w.drops -= count;
        }
      }
    }
    if (!prepared) state.contact.time -= dt;
    if (impact && !state.cooldown) {
      this.play(hx, hy, hz, speed, impact, own);
      state.cooldown = own ? .42 : .63;
    }
  }
}
