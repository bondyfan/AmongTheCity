// ---- streetlife.js: the small life of a street, in one place ------------------
// Birds (js/birds.js), the dogs people walk (js/dogs.js) and the prams they
// push (js/street-life-prams.js). main.js builds this once, next to the crowd, and
// calls update() once a frame after the crowd has moved; that is the whole
// wiring. The bag in a hand and the phone at an ear need none: they are part
// of the walker's own mesh (js/bodyextras.js).
//
// All dogs share the same visual batches, all leads share one strip mesh.
// In rain, the close and distant canopies share one material. Only close
// walkers draw the third batch with the handles and ribs.
//
// SHARED / LOCAL, for co-op:
//   shared  where flocks live and which birds they are; the flocks passing
//           overhead; who has a dog, a pram, a bag or a phone, and which
//   local   flock escapes, dog motion and injuries, the switch below
//
// `__atc.life.birds.enabled = false` (and .dogs, .prams) switches a part off
// in a running game, for an A/B of the frame time.

import { StreetCrowd } from './street-life.js';
import { Birds } from './birds.js';
import { Dogs } from './dogs.js';
import { StreetPrams } from './street-life-prams.js';
import { signPerches } from './meshes.js';
import { tod, worldT } from './worldclock.js';
import { Playtime } from './playtime.js';

export class StreetLife {
  /** @param o { city, world, peds } */
  constructor(scene, { city, world, peds, dogTarget, playerCar }) {
    this.peds = peds;
    this.crowd = new StreetCrowd(scene, world);
    this.play = new Playtime(scene, world);
    const signs = new Map();           // chunk key -> its sign tops, worked out once
    this.birds = new Birds(scene, {
      city, world, sites: peds?.sites ?? null,
      signs: (key) => {
        let s = signs.get(key);
        if (!s) {
          if (signs.size > 400) signs.clear();
          signs.set(key, s = signPerches(city, key, world.terrain));
        }
        return s;
      },
      hourOf: () => tod() * 24,
      clock: () => worldT(),
    });
    // a dog stands on what its owner walks on
    this.dogs = new Dogs(scene, {
      world, player:dogTarget, playerCar,
      groundY:(x,z)=>peds?.terrain?.heightAt(x,z) ?? world.terrain?.heightAt(x,z) ?? 0,
      hourOf:()=>tod()*24,
      forEachDogYard:(focus,range,visit)=>world.gardens?.forEachDogYard?.(focus,range,visit),
    });
    world.dogs = this.dogs;
    if (world.gardens) world.gardens.access={player:dogTarget,driving:playerCar,peds};
    this.prams = new StreetPrams(scene, world);
    this._threat = { x: 0, z: 0, speed: 0, inCar: false, cars: null, car: null, peds: null };
    this._lx = NaN; this._lz = 0;
    // a new tile can move a sign's kerb: let its chunks be worked out again
    city.onTileLoaded?.(() => signs.clear());
  }

  /** A bang at (x, z): every bird that heard it goes up. */
  scare(x, z, r) { this.birds.scare(x, z, r); this.play.scare(x, z, r); }

  /**
   * Once a frame, after peds.update().
   * @param focus     the player's position { x, z }
   * @param view      viewerState() or null
   * @param playerCar the car being driven, or null
   * @param cars      the AI cars (anything iterable of { x, z, speed })
   */
  update(dt, focus, view, playerCar = null, cars = null) {
    const th = this._threat, list = this.peds?.peds ?? [];
    // how fast the player is going, from where they were last frame
    const moved = Number.isFinite(this._lx) ? Math.hypot(focus.x - this._lx, focus.z - this._lz) : 0;
    this._lx = focus.x; this._lz = focus.z;
    const v = dt > 0 && moved < 30 ? moved / dt : 0;
    th.speed += (v - th.speed) * Math.min(1, dt * 6);
    th.x = focus.x; th.z = focus.z; th.inCar = !!playerCar;
    th.cars = cars; th.car = playerCar;
    th.peds = list;
    this.birds.update(dt, focus, view, th);
    this.dogs.update(dt, list, focus);
    this.prams.update(list);
    this.crowd.update(dt, focus, list);
    this.play.update(dt, focus, th, this.peds);
  }

  dispose() {
    this.play.dispose();
    const world = this.dogs.env.world;
    if (world.dogs === this.dogs) delete world.dogs;
    if (world.gardens && world.gardens.access?.peds===this.peds) delete world.gardens.access;
    this.birds.dispose(); this.dogs.dispose(); this.prams.dispose(); this.crowd.dispose();
  }
}
