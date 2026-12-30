import { GroundContact, wheelPoint } from './ground-contact.js';
import { SURF } from './surfaces.js';
import { snowCover } from './snow-contact.js';
import { basin, filmDepth } from './puddles.js';
import { drawdown, poolDepth } from './rain-pools.js';
import { RainSpray } from './rain-spray.js';
import { splashAudio } from './rain-audio.js';
import { looseSoil } from './tyre-imprint.js';
import { offroadWheels } from './offroad-contact.js';
import { driftScrub, rubberContact } from './tyre-smoke.js';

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

  visit(dt, world, car, climate, own) {
    if (!car || car.air > 0 || !Number.isFinite(car.y) || !Number.isFinite(car.heading)) return;
    const speed = Math.hypot(car.speed, car._lat || 0);
    const spin = own ? car._drift?.spin ?? 0 : 0;
    if (!(speed > .48 || spin > .48)) return;
    const {wet,snow}=climate, loss=drawdown(climate);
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
    const loose = car._roadContact?.loose ?? car.offroad ?? 0;
    // Shared tyres already displace solids through SkidMarks. Keep the
    // original fallback for a passenger in a car without wheel telemetry.
    const contacts = offroadWheels(car);
    const film = own ? driftScrub(car)*Math.max(0,wet-.43*snow-.32) : 0;
    const churn = own && !contacts.length && (loose > .1 || car._ride?.active);
    let impact = 0, hx, hy, hz;
    let prepared = false;
    for (let i = 0; i < 4; i++) {
      const w = state.wheels[i];
      let entering = false;
      const tyre = contacts[i];
      if (!tyre) wheelPoint(this.wheel, car, i, rx, rz);
      const { x, z } = tyre ?? this.wheel;
      const dx = x - w.x, dz = z - w.z;
      w.x = x; w.z = z;
      // A sub-wheel-length step between two soft contacts cannot carry
      // the asphalt film. Still sample actual standing pools along the sweep.
      const soft = tyre?.id != null && tyre.id >= SURF.grass && tyre.id <= SURF.farm;
      const softStep = soft && w.soft && dx*dx+dz*dz < .09;
      w.soft = soft;
      const lifted = w.lifted;
      w.lifted = tyre && (!tyre.grounded || tyre.onWater);
      if (reset || lifted || w.lifted) {
        w.wet = false;
        w.drops = w.clods = w.film = 0;
        continue;
      }
      const travel = Math.hypot(dx, dz);
      if (!(travel > .001) && !(spin && i>=2)) continue;
      // Sweep each patch, so a short pool between frames still splashes
      // at the correct point, even when reversing or sliding sideways.
      const steps = Math.ceil(travel / (own ? .15 : .24));
      const side = i & 1 ? 1 : -1;
      const scrub = Math.min(1, ((i < 2 ? car.slipF : car.slipR) ?? 0)/4);
      // The sliding rear tread atomises the thin film between puddles.
      // Use the existing droplet budget, without triggering a pool impact.
      if (film && i>=2 && rubberContact(tyre) && snowCover(snow,x,z,tyre)<.065) {
        const spinning = spin > speed || travel <= .001;
        w.film += Math.min(Math.max(travel,spin*dt),23*dt)*(this.low ? 5 : 10)*film;
        const count = Math.floor(w.film);
        if (count) {
          this.spray ??= new RainSpray(this.scene);
          this.spray.atomise(tyre,side*rx,side*rz,spinning ? -rz : dx/travel,
            spinning ? rx : dz/travel,Math.max(speed,spin),.46*film,count);
          w.film -= count;
        }
      } else w.film=0;
      if (!(travel > .001)) continue;
      for (let j = 1; j <= steps; j++) {
        const px = x - dx * (1 - j/steps), pz = z - dz * (1 - j/steps);
        const level = basin(px, pz, wet);
        // The sealed-road fast path has no survey UV. Only query missing
        // water profiles and intermediate points of a swept puddle.
        const cached = j===steps && tyre?.id!=null && tyre.up!=null;
        const p = cached ? tyre : this.point;
        let depth = 0, mud = 0;
        const water = poolDepth(world,px,pz,car.y,loss);
        if (churn || water || (!softStep && level + .09 > .552)) {
          if (!cached && !prepared) {
            state.contact.prepare(world, car.x, car.z, dt);
            prepared = true;
          }
          if (cached || state.contact.read(p, world, car, px, pz)) {
            const cover = snowCover(snow, px, pz, p);
            depth = Math.max(filmDepth(level, p, wet, cover), Math.min(1, water*13));
            // A wet tyre can throw clumps without a standing pool. Keep
            // that separate from the water impact sound and its cooldown.
            if (!tyre && cover < .065) mud = looseSoil(p,loose)*wet;
            if (churn && mud > 0 && !water) {
              const density = (this.low ? 4 : 9)*(1+1.6*scrub);
              w.clods += travel/steps*density*mud*Math.min(1,speed/9);
              const n = Math.floor(w.clods);
              if (n) {
                this.spray ??= new RainSpray(this.scene);
                this.spray.scatter(p,side*rx,side*rz,dx/travel,dz/travel,speed,mud,n,true);
                w.clods -= n;
              }
            }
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
        const force=depth*(1+3*water);
        if (entering && force > impact) {
          impact = force;
          hx = px; hy = p.y+water; hz = pz;
        }
        // Share the fixed spray budget between all four wheels. At speed
        // the wider jets already cover more space per droplet.
        const density = (own ? 43 : 20) * (this.low ? .52 : 1) * Math.min(1,11/speed);
        w.drops += travel/steps * density * Math.sqrt(depth) * Math.min(1, .2 + speed/13) * (1+1.6*water);
        const count = Math.floor(w.drops);
        if (count) {
          this.spray ??= new RainSpray(this.scene);
          // A puddle still has a light sheet of water over the silt.
          // Let fine liquid droplets travel farther than the heavy clumps.
          const dirty = Math.round(count*Math.min(.78,mud));
          if (dirty) this.spray.scatter(p,side*rx,side*rz,dx/travel,dz/travel,speed,depth,dirty,true,water);
          const leading = (i<2) === (car.speed>0);
          if (count>dirty) this.spray.scatter(p,side*rx,side*rz,dx/travel,dz/travel,speed,depth,count-dirty,false,water,leading);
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
