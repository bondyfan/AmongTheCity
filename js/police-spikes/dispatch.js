import { ahead } from './road.js';
import { makeStrip } from './model.js';
import { wheelSweep } from './contact.js';
import { warmSounds } from '../audio.js';

// Seconds of observed driving at speed, indexed by wanted stars.
const DELAY = [Infinity,Infinity,52,26,17,13];

export class SpikeStrips {
  constructor(police) {
    this.police = police;
    this.active = null;
    this.reset();
  }

  reset() {
    this.remove(true);
    this.target = null;
    this.chase = this.cooldown = this.blind = 0;
    this.due = false;
    this.search = undefined;
  }

  remove(reset = false) {
    const p = this.active;
    if (!p) return;
    this.active = null;
    p.tracks.clear();
    if (reset) p.stopWarning?.();
    this.model.group.removeFromParent();
    this.police.traffic.setSiren(p.car,false);
    p.car.pursuit = null;
    this.police.vehicles.remove(p.car);
  }

  // This parked crew is a real vehicle and a traffic obstacle. It never
  // supplies sight, creates a target, or commandeers a pursuing unit's slot.
  publish(cars,blockers) {
    const p = this.active;
    if (p) {
      cars.push(p.car);
      blockers.push(p.blocker);
    }
  }

  contact(car) {
    const {sees,wanted,recognition,P} = this.police;
    return car && car === P.car && !recognition.unknown && sees && wanted.stars() >= 2 && wanted.seen() &&
      !wanted.searching() && wanted.searchId() === this.search;
  }

  update(dt,ctx) {
    const pol = this.police, wanted = pol.wanted;
    const stars = ctx.tier?.stars ?? 0;
    const car = ctx.pcar;
    if (!stars || ctx.down || ctx.detained || !pol.scene || !wanted?.searchId) {
      if (this.search !== undefined) this.reset();
      return;
    }
    const search = wanted.searchId();
    if (search !== this.search) {
      this.reset();
      this.search = search;
    }
    this.cooldown = Math.max(0,this.cooldown-dt);
    this.due = false;
    if (this.target !== car) {
      this.target = car;
      this.chase = this.blind = 0;
    }
    if (this.active) return this.stepSite(this.active,dt,car);
    if (ctx.lying || !this.contact(car) || !(car.speed >= 10) || car.air) {
      if ((this.blind += dt) > 3) this.chase = 0;
      return;
    }
    this.blind = 0;
    this.chase += dt;
    if (this.cooldown || this.chase < DELAY[stars] || pol.orders.voiceLeft || pol.orders.pendingWarning ||
        car.wheels?.length !== 4 || (car.flatTyres & 15) === 15) return;
    this.due = true;
    // Muting speech must not change police tactics. With voice enabled,
    // PoliceRadio grants a clear frequency before a site can be committed.
    if (!this.audible) this.deploy(car);
  }

  // A deployed site belongs to the case. Its local collision tracks are
  // never used to update recognition, the search position or the radio.
  stepSite(p,dt,car) {
    p.age += dt;
    if (p.age > p.life || p.dead || p.car.damage >= 1) return this.remove();
    if (car?.wheels?.length === 4 && !p.tracks.has(car)) p.tracks.set(car,null);
    const fleet = this.police.vehicles.cars;
    const unfolding = !p.armed;
    if (unfolding) {
      const f = Math.max(0,Math.min(1,(p.age-.65)/1.25));
      this.model.extend(.04+.96*f*f*(3-2*f));
      p.armed = f === 1;
    }
    for (const [body,sweep] of p.tracks) {
      if (fleet && !fleet.has(body)) { p.tracks.delete(body); continue; }
      if (sweep) { sweep(dt); continue; }
      const x = body.x-p.x, z = body.z-p.z;
      // Never finish unfolding underneath a relocated or rolling car.
      if (unfolding && Math.abs(body.y-p.y)<1 &&
          Math.abs(x*p.dx+z*p.dz)<body.len/2+1 &&
          Math.abs(z*p.dx-x*p.dz)<(p.width+body.wid)/2) return this.remove();
      if (p.armed) p.tracks.set(body,wheelSweep(p,body));
    }
  }

  deploy(car) {
    const pol = this.police;
    if (!this.due || !this.contact(car) || car !== this.target || !(car.speed >= 10) || car.air ||
        !pol.traffic.spawnPatrol || !pol.traffic.setSiren) return;
    this.due = false;
    this.cooldown = 2;
    const p = ahead(pol.traffic,pol.city,car);
    if (!p) return;
    const {x,y,z,heading} = p.parked;
    const patrol = pol.traffic.spawnPatrol(x,z,heading);
    if (!patrol) return;
    patrol.y = y;
    patrol._grounded = true;
    patrol.mesh.position.set(x,y,z);
    p.car = patrol;
    p.seed = patrol.mesh.id;
    p.driverSource = pol.traffic.patrolDrivers;
    p.loseDriver = () => { p.dead = true; };
    patrol.pursuit = p;
    pol.traffic.setSiren(patrol,true);
    p.blocker = {x,y,z,hull:patrol,half:patrol.len/2+.35};
    p.age = 0;
    p.life = Math.hypot(car.x-p.x,car.z-p.z)/car.speed + 42;
    p.tracks = new Map([[car,null]]);
    p.armed = false;
    this.active = p;
    this.model ??= makeStrip();
    this.model.place(p);
    this.model.extend(.04);
    pol.scene.add(this.model.group);
    warmSounds(['hit_flat','tyre_leak']);
    this.cooldown = 65 + pol.rnd()*35;
    this.chase = 0;
    return p;
  }

  dispose() {
    this.reset();
    this.model?.dispose();
    this.model = null;
  }
}
