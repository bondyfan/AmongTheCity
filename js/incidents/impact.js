// Test the existing, still solid boxes BEFORE blast() opens the hole. The
// blast sphere can reach both sides of a street or a previously empty room.
// Neither the bounding footprint nor the total number of losses proves contact.
export function rocketContact(m, hit, cold) {
  const { x, y, z } = hit;
  // solidAt uses a 12 cm pad and peers round to decimetres. An unstreamed
  // facade is first detected up to one helicopter trace step inside its hull.
  const tolerance = cold ? 1.2 : .22;
  let best = tolerance ** 2, piece;
  m._cellsAround(x, z, tolerance, ids => {
    for (const i of ids) {
      const p = m.pieces[i];
      if (p.dead || p.kind === 'prop' || p.kind === 'rail') continue;
      const dy = Math.max(0, Math.abs(y-p.y) - p.hy);
      if (dy > tolerance) continue;
      const c = Math.cos(p.yaw), s = Math.sin(p.yaw);
      const dx = x-p.x, dz = z-p.z;
      const u = Math.max(0, Math.abs(c*dx-s*dz) - p.hx);
      const v = Math.max(0, Math.abs(s*dx+c*dz) - p.hz);
      const d = u*u + v*v + dy*dy;
      if (d <= best) { best = d; piece = p; }
    }
  });
  return piece && { piece, before: m._wreck?.cursor ?? 0 };
}

export function igniteBreach(world, m, rocket, contact) {
  // releasePanels advances this counter only for newly detached masonry,
  // even when the persistent rubble mesh is already at its capacity.
  const panels = (m._wreck?.cursor ?? 0) - contact.before;
  if (!contact.piece.dead || panels <= 0) return;
  const { x, y, z, r } = rocket.hit;
  rocket.hit = null;
  // Keep the seat of the fire inside the breach. Responders add their own
  // clearance outside this radius, including the width of the truck.
  const radius = Math.min(r * .77, 3.5 + .18 * Math.sqrt(panels));
  const groundY = world.heightAt(x,z,m.plan.y0,.65);
  world.incidents.ignite({ buildingId:m.f._id, x, y, z, groundY, radius });

  // The main collapse already releases slabs and a radial spray. Add a
  // short outward jet at the actual entry point, using the same bounded
  // debris pool and gravity so fragments bounce and retire with the others.
  const p = contact.piece;
  if (p.kind !== 'ext' && p.kind !== 'wall') return;
  const s = Math.sin(p.yaw), c = Math.cos(p.yaw);
  const side = Math.sign(s*(x-p.x) + c*(z-p.z)) || 1;
  const chip = { ...p, x, y, z, hx:.32, hy:.21, hz:.26 };
  for (let i=0; i<Math.min(14, panels); i++) {
    const speed = side * (4 + Math.random()*9), spread = (Math.random()-.5)*12;
    m.fx.debris.spawn(chip, speed*s+spread*c, 1+Math.random()*7, speed*c-spread*s, 12);
  }
}
