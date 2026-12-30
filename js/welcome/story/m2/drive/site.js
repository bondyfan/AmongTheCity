// Dukelské náměstí, on the paved forecourt between the station building
// and the eastbound exit to Jaselská (CZ tile -3_-1).
export const start = { x:-13036.5, z:-854.2, h:-2.02, label:'Přelouč · auta před nádražím' };
// Junction of the station access road and Jaselská. Keep the approach clear
// of the parking bays on the far side, including on a full tile reload.
export const merge = { x:-13004.7, z:-827.6 };

export function offset(p, side, forward) {
  const h=p.heading ?? p.h, c=Math.cos(h), s=Math.sin(h);
  return {x:p.x+c*side-s*forward,z:p.z-s*side-c*forward,h};
}

// Keep both cars off the carriageway. The player may have come to the
// marker from either side or left a third car here on an earlier visit.
export function pickup(ctx) {
  const bay={x:-13038.3,z:-853,h:start.h};
  function free(p) {
    const dx=ctx.player.pos.x-p.x, dz=ctx.player.pos.z-p.z;
    const c=Math.cos(p.h), s=Math.sin(p.h);
    if (Math.abs(dx*c-dz*s)<1.36 && Math.abs(dx*s+dz*c)<2.78) return false;
    for (const car of ctx.vehicles.cars) {
      if (car.gone || !car.mesh.visible) continue;
      if (Math.hypot(car.x-p.x,car.z-p.z)<2.9+car.len*.5) return false;
    }
    return true;
  }
  function blocked(from) {
    const dx=merge.x-from.x, dz=merge.z-from.z;
    for (const car of ctx.vehicles.cars) {
      // Check permanent obstructions here. The convoy itself yields to
      // traffic, including a temporarily stopped car at the intersection.
      if (car.gone || !car.mesh.visible || Math.abs(car.speed)>.5 || ctx.traffic?.cars?.has(car)) continue;
      const u=car.x-from.x, v=car.z-from.z;
      const t=(dx*u+dz*v)/(dx*dx+dz*dz);
      if (t>0 && t<1 && Math.hypot(u-dx*t,v-dz*t)<1.5+car.len*.5) return true;
    }
    return false;
  }
  // On a resumed game the loan Golf can be standing at the marker.
  // Prefer parking ahead of it so it cannot box in either driver.
  for (const shift of [0,6,9,12,15,18,-3,-6,-9,-12,-15,-18]) {
    const player=offset(bay,0,shift), kuba=offset(bay,0,9.5+shift);
    if (free(player) && free(kuba) && !blocked(player) && !blocked(kuba)) return {player,kuba};
  }
}
