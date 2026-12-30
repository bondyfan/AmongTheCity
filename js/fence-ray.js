// The regular shot ray already handles buildings, ground, cars and people.
// Fence panels (including intact gates) live in separate contact grids.
export function fenceHit(world,o,dir,limit) {
  const plots = world?.gardens?.contacts, custom = world?.gardenContacts;
  if (!plots && !custom) return;
  const p = {}, band = {};
  const steps = Math.ceil(limit/.05);
  for (let i=0;i<=steps;i++) {
    const t = Math.min(limit,i*.05);
    p.x = o.x+dir.x*t; p.z = o.z+dir.z*t;
    band.yLo = band.yHi = o.y+dir.y*t;
    if (plots?.collide(p,.003,band) || custom?.collide(p,.003,band)) return t;
  }
}
