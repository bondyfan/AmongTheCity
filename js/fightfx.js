// ---- fightfx.js: a few drops of blood in the air ----------------------------
//
// Frank, 25 Nov 2026: "je tam trošku i krev". A solid punch throws a small
// spray from where it landed (a head, a ribcage) along the blow; a jab only a
// fleck or two. What reaches the ground is already js/pedestrians.js's
// business. Confirmed bullet hits also leave a mark on the moving skin.

import { HitDrops } from './hit-drops.js';
import { wound } from './characters/wounds.js';

export class FightFx {
  constructor(scene) {
    this.drops = new HitDrops(scene,'Fight hit drops',64);
  }

  /** A spray at (x, y, z) along (dx, dz); k 1 for a solid punch, 0.5 a jab. */
  blood(x, y, z, dx, dz, k = 1, hit = null) {
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return;
    if (hit && !hit.seat) {
      const p=hit.object;
      const body=p.cit ?? p.body ?? p.r?.body ?? p.c;
      wound(body?.group ?? p.mesh,hit.point,hit.direction,hit.kind==='head');
    }
    const n = hit ? 11 : Math.round(2 + 6 * Math.max(0, Math.min(1, k)));
    for (let i = 0; i < n; i++) {
      const radius = (.0045 + Math.random()*.006) * (hit ? 1 : .8);
      const d = this.drops.take(radius,hit ? .16 + Math.random()*.23 : .28 + Math.random()*.23);
      // Some drops return towards the shooter so a torso cannot hide the hit.
      const speed = hit && i%3 ? -.55-Math.random()*1.25 : 1.2 + Math.random()*1.65;
      d.p.set(x + (Math.random()-.5)*.08, y + (Math.random()-.5)*.08, z + (Math.random()-.5)*.08);
      d.v.set((dx || 0)*speed + (Math.random()-.5)*1.4, .4 + Math.random()*1.8,
        (dz || 0)*speed + (Math.random()-.5)*1.4);
      d.floor = y - 1.75;
    }
  }

  update(dt, camera) { this.drops.update(dt, camera); }
  get live() { return this.drops.live; }
  dispose() { this.drops.dispose(); }
}
