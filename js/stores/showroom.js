import { venueActor } from '../npc-impact.js';
// ---- stores/showroom.js: a car showroom the player can walk into ----
// Main thread. The inside of an Autosalon (js/stores/chains.js kind
// 'showroom'): cars standing on the floor, a card by each, the advisers' desk.
//
// THE DISPLAY CARS are ordinary vehicles in main.js's `parked` list, left open:
// E gets into one, B buys it new at the showroom's price (js/prices.js
// PRICE.showroom, through js/garage.js), and the gate opens for it. Which car stands on which stand is a function of the store's
// key and the stand's slot (js/stores/showlayout.js), so two co-op players see
// the same white Roadster behind the same gate without a word on the wire. Like
// a car at the kerb (js/kerbparking.js), one that somebody drove away does not
// come back this session, and each client keeps that to itself.
//
// DRIVING ONE AWAY is theft the moment it leaves the premises: two stars at
// once (showlayout.js watchDisplay, called by js/stores/world.js every frame).

import { relaxed, soloPoliceOff } from '../playrules.js';
import { MOBILE } from '../mobile.js';
import { registerInterior } from './world.js';
import { showLayout, SHOW_CARS, displayOrder } from './showlayout.js';
import { isOpen } from './chains.js';
import { hashK } from './site.js';
import { FINISH, packLook } from '../carlook.js';
import { archetypeAt } from '../people.js';
import { PLAYER_SCALE } from '../config.js';
import { standsIn } from '../parkinglots.js';
import { fill } from '../fuel.js';
import { showroomOffer, kc } from '../prices.js';
import { trackDisplays } from './showlight.js';

const R_CAR = 3.4, R_SPEC = 1.3;
/** Stands whose car has been taken this session: store key and slot. */
const TAKEN = new Set();
/** For the tests: a new session. */
export function resetShowrooms() { TAKEN.clear(); }

const heading = (dx, dz) => Math.atan2(-dx, -dz);

// Shared lifecycle for indoor plinths and outdoor parking rows.
export class DisplayCars {
  constructor(stands,d,outline) {
    this.d = d;
    this.cars = [];
    for (const st of stands) this._park(st,st.outline ?? outline);
  }

  setStock(stock) {
    this.stock=stock;
    this.floor=0;
    this.floors=this.cars.length ? Math.ceil(stock.length/this.cars.length) : 0;
  }

  /** Stand a display car on its stand, unless it was taken earlier this session. */
  _park(st,outline,look = packLook(FINISH.GLOSS, 0, st.slot & 7, false)) {
    const C = this.d.cars;
    if (!C || TAKEN.has(st.id)) return;
    if (C.parked.some(c => c.owned && standsIn(c.x,c.z,st.x,st.z,st.heading,c.heading))) return;
    // showroom paint: full gloss, not a speck on it
    const car = C.add(st.kind, st.x, st.z, st.heading, st.color, look);
    car.unlocked = true;                         // (js/carlocks.js) a display car is open
    fill(car, Infinity);
    car._grounded = true;
    car._show = { o: outline, id: st.id, name: st.name, gone: false };
    C.parked.push(car);
    this.cars.push({ st, car });
    return car;
  }

  // Change the real car, its E prompt and the printed spec together.
  // The slot and theft perimeter stay with the premises.
  exhibit(entry,kind,color,look) {
    if (!this.cars.includes(entry) || !this._onStand(entry) || !Object.hasOwn(SHOW_CARS,kind)) return;
    const {st,car}=entry;
    const next={ ...st, kind, color, name:SHOW_CARS[kind].name };
    const parked=this._park(next,car._show.o,look);
    if (!parked) return;
    this.release(car);
    if (this.layout) {
      this.layout.stands[st.slot]=next;
      this.rec.full?.fit?.updateCard?.(next);
    }
    return parked;
  }

  /** Is this display car still standing on its stand, with nobody in it? */
  _onStand(e) {
    const C = this.d.cars, c = e.car;
    return C.parked.includes(c) && !c.owned && C.driving() !== c && C.riding() !== c
      && Math.hypot(c.x - e.st.x, c.z - e.st.z) < 0.8;
  }

  // The tightest urban lots can have just one usable handover bay.
  // Never take a car that someone is using or one they already own.
  replaceable() {
    return this.cars.find(e=>this._onStand(e))?.car;
  }
  release(car) {
    const i=this.cars.findIndex(e=>e.car===car);
    if (i<0 || !this._onStand(this.cars[i])) return;
    this.cars.splice(i,1);
    const C=this.d.cars;
    C.parked.splice(C.parked.indexOf(car),1);
    C.remove(car);
  }

  dispose() {
    const C = this.d.cars;
    for (const e of this.cars) {
      if (this._onStand(e)) {
        C.parked.splice(C.parked.indexOf(e.car), 1);
        C.remove(e.car);
      } else TAKEN.add(e.st.id);                 // driven, bought or shunted: it is gone from the stand
    }
    this.cars.length = 0;
  }
}

export class ShowShop extends DisplayCars {
  constructor(rec,layout,d) {
    super(layout.stands,d,rec.f.o);
    this.setStock(displayOrder(rec.site.key));
    this.rec=rec;
    this.layout=layout;
    this.driveHint=true;
    this.adviser=null;
    this.greeted=false;
  }

  _nearCar(x, z) {
    let best = R_CAR, hit = null;
    for (const e of this.cars) {
      if (!this.d.cars.parked.includes(e.car)) continue;
      const dd = Math.hypot(e.car.x - x, e.car.z - z);
      if (dd < best) { best = dd; hit = e; }
    }
    return hit;
  }
  _nearSpec(x, z) {
    for (const p of this.layout.points) if (p.kind === 'spec' && Math.hypot(p.x - x, p.z - z) < R_SPEC) return p;
    return null;
  }

  specName(x,z) {
    const sp = this._nearSpec(x,z);
    const entry=sp && this.cars.find(e=>e.st.slot===sp.slot);
    return entry && this._onStand(entry) && !entry.car._show.gone ? entry.st.name : null;
  }

  hint(x, z, env) {
    const drv = env?.car;
    if (drv?._show && !drv._show.gone && !drv.owned) {
      if (relaxed) return 'Vystavený vůz · B převzít zdarma';
      return 'Vystavený vůz · B koupit za ' + this._price(drv) +
        (soloPoliceOff ? '' : ' · když s ním odjedeš, jde po tobě policie');
    }
    if (!env?.onFoot) return '';
    const name = this.specName(x,z);
    if (name) return name + ' · E koupit nebo vyzkoušet';
    const e = this._nearCar(x, z);
    if (e) return 'E nasednout · ' + (e.car.owned ? '' : relaxed ? 'B převzít zdarma · ' : 'B koupit za ' + this._price(e.car) + ' · ') + e.st.name;
    return '';
  }
  _price(car) { return kc(showroomOffer(car.kind, car.damage ?? 0)?.price ?? 0); }

  /** E: only the card on a stand is the showroom's; a car's door is main.js's. */
  use(x, z, env) {
    if (!env?.onFoot) return false;
    const sp = this._nearSpec(x, z);
    if (!sp || !this.specName(x,z)) return false;
    const st = this.layout.stands[sp.slot];
    const sales = this.d.sales?.();
    if (sales) return sales.open(this.cars.find(e=>e.st===st));
    this.d.toast(st.name, { icon: '🚗', sub: relaxed ? 'zdarma' : kc(showroomOffer(st.kind)?.price ?? 0) });
    return true;
  }

  update(dt, x, z, inside, env) {
    trackDisplays(this.rec,this.cars);
    const open = isOpen(this.rec.chain, this.d.hour());
    if (inside && !this.greeted && open) {
      this.greeted = true;
      const more=this.floors>1 ? ' Další podlaží u recepce.' : '';
      const key=MOBILE ? 'Další → Auto' : 'B';
      this.d.toast('Autosalon', { icon:'🚗', sub:'Přijď k autu a stiskni '+key+' pro koupi nebo zkušební jízdu.'+more });
    }
    // ---- the adviser behind the desk ----
    const st = this.layout.staff[0];
    if (!st || !this.d.makeCitizen) return;
    if (!open || !isOpen(this.rec.chain.show.adviser, this.d.hour())) { this.adviser?.dispose(); this.adviser = null; return; }
    if (!this.adviser) {
      const seed = (this.rec.key ^ 0x51ed) >>> 0;
      const c = this.d.makeCitizen({ archetype: archetypeAt(hashK(seed, 11)).key, seed, prop: null });
      c.group.scale.setScalar(PLAYER_SCALE);
      this.d.scene.add(c.group);
      venueActor(this.d.scene,c,this.rec.base+this.rec.site.floor+.03,this.d.world,
        'store:'+this.rec.f._id+':desk');
      this.adviser = c;
    }
    if (this.adviser.casualty.dead) return;
    const c = this.adviser, r = this.layout.room;
    c.group.position.set(st.x, this.rec.base + this.rec.site.floor + 0.03, st.z);
    // they look at whoever is in the room, else out over the floor
    c.group.rotation.y = inside ? heading(x - st.x, z - st.z) : heading(r.ax * -1, r.az * -1);
    c.standPose();
  }

  dispose() {
    trackDisplays(this.rec,[]);
    super.dispose();
    this.adviser?.dispose();
    this.adviser = null;
  }
}

registerInterior('showroom', { layout: showLayout, Shop: ShowShop });
export { SHOW_CARS };
