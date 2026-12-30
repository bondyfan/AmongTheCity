import { validTarget } from './police-orders.js';
import { sameLevel } from './levelsep.js';
import { updateVehicle, kickGun } from './police-gear.js';

// A fleeing driver rarely waits for officers to dismount. A passenger can
// fire through the side window. A tank stays crewed
// and fires single rounds only when its turret has traversed onto the target.
export function stepVehicleWeapons(police, dt, ctx) {
  for (const u of police._pool) {
    if (u.free || !u.car) continue;
    const c = u.car;
    const tank = u.kind === 'tank';
    const tracking = !u.release && !u.dead && !c.driver?.dead && u.sees && !ctx.down;
    const muzzle = updateVehicle(c, dt, tracking ? ctx.px : c.x - Math.sin(c.heading) * 20,
      tracking ? ctx.pz : c.z - Math.cos(c.heading) * 20, tracking ? ctx.py : c.y);
    const dx = ctx.px - c.x, dz = ctx.pz - c.z;
    const range = Math.hypot(dx, dz);
    // Test the actual travel direction, including a slide or reverse.
    const departing = c.speed * (dx*Math.sin(c.heading) + dz*Math.cos(c.heading)) > 0;
    if (!tracking || departing || !ctx.canFire || !validTarget(ctx) || u.mode === 'parked' || police.vitals?.down?.()
      || (tank ? ctx.tier.stars !== 5 || range < 12 || range > 95 || muzzle?.ready === false
        : !ctx.pcar || range < 5 || range > 36 || police.officers.dead(u) > 0)
      || !sameLevel(c.y, ctx.py, range)) {
      u.aimTime = 0;
      continue;
    }
    u.aimTime += dt;
    if ((ctx.tier.stars <= 3 && u.aimTime < ctx.tier.react) || ctx.t < u.nextShot) continue;
    if (!police._los(c.x, c.z, ctx.px, ctx.pz, range)) continue;

    const target = ctx.pcar ? { car: ctx.pcar, speed: ctx.pspeed }
      : { foot: true, x: ctx.px, y: ctx.py, z: ctx.pz, speed: ctx.pspeed };
    const t = ctx.tier;
    if (tank) {
      // The meshless simulation uses the same firing point along the bore.
      const m = muzzle ?? { x: c.x + dx / range * 4, y: (c.y ?? 0) + 2.2, z: c.z + dz / range * 4 };
      const hit = police.gunfire.shoot(m.x, m.y, m.z, target, false, 4.8, 3.8, true, null,
        { shooter:c, shoulder:m.breech, muzzle:() => m });
      if (hit === 'blocked') { u.nextShot = ctx.t + .2; continue; }
      kickGun(c,police.city?.interiors?.dust);
      u.nextShot = ctx.t + 4.2 + police.rnd() * 1.4;
      police.stats.cannonShots++;
    } else {
      const rx = Math.cos(c.heading), rz = -Math.sin(c.heading);
      const side = Math.sign(dx * rx + dz * rz) * (c.wid ?? 1.8) * 0.5;
      const hit = police.gunfire.shoot(c.x + rx * side, (c.y ?? 0) + 1.25, c.z + rz * side,
        target, true, t.acc, t.dmg, false, null, { shooter:c });
      if (hit === 'blocked') { u.nextShot = ctx.t + .2; continue; }
      u.nextShot = ctx.t + (1.1 + police.rnd() * 0.8) / t.rate;
      police.stats.passengerShots++;
    }
  }
}
