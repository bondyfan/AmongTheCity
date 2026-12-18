// The public halls at SEZ and PRG are walkable. The staffed check-in
// is followed by security and transfer to the mapped airside door. On arrival
// that same door takes the passenger back inside the public hall.

const DOOR_R = 2.6; // m from a door where E works
const FADE = 0.55; // s of black before the move, and as long after it

export function sezPassage(player, world, hud, airport, onExit) {
  let airside = null, passing = null;
  const desk = airport.desk;
  // the passenger's side of the counter: a metre in front of it, toward the door
  const deskFront = desk && { x: desk.x + Math.sin(desk.heading) * 1.1, z: desk.z + Math.cos(desk.heading) * 1.1 };
  const near = (p, q, r) => !!q && Math.hypot(p.x - q.x, p.z - q.z) < r;
  function place(q, heading) {
    player.pos.x = q.x; player.pos.z = q.z;
    player.y = world.supportY(q.x, q.z, world.heightAt(q.x, q.z) + 1.5);
    player.vy = 0; player.speed = 0;
    player.heading = heading;
  }
  return {
    get airside() { return airside; },
    /** The terminal's door toward the stand, once js/flight-life.js has found the building. */
    setAirside(p) { airside = p; },
    nearDesk(p) {
      if (!deskFront) return false;
      const x = p.x - deskFront.x, z = p.z - deskFront.z;
      const u = x * Math.cos(desk.heading) - z * Math.sin(desk.heading);
      const v = x * Math.sin(desk.heading) + z * Math.cos(desk.heading);
      return Math.abs(u) < 4.25 && v > -.65 && v < 1.6;
    },
    nearAirside: (p) => near(p, airside, DOOR_R),
    /** Out of the black on the other side: to the apron (toStand) or to the public hall. */
    through(toStand) {
      if (passing || !airside || !deskFront) return false;
      passing = { t: 0, toStand, moved: false };
      hud.veil(true, toStand ? 'Nástup' : 'Terminál', toStand ? 'Palubní vstupenka ověřena · průchod k letadlu' : 'Pasová kontrola, výdej zavazadel');
      return true;
    },
    get busy() { return !!passing; },
    update(dt, stand) {
      if (!passing) return;
      passing.t += dt;
      if (!passing.moved && passing.t > FADE) {
        passing.moved = true;
        if (passing.toStand) {
          // out of the airside door, facing the aircraft
          place(airside, Math.atan2(-(stand.x - airside.x), -(stand.z - airside.z)));
        } else {
          place(deskFront, desk.heading + Math.PI);
          onExit?.();
        }
      }
      if (passing.t > FADE * 2.2) { hud.veil(false); passing = null; }
    },
    deskFront,
  };
}

/**
 * The point of a building ring nearest to `p`, pushed `out` metres away from
 * the building toward `p`: a door on the face that looks at p.
 */
export function doorToward(ring, p, out = 3) {
  let best = null, bd = Infinity;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    const ex = b[0] - a[0], ez = b[1] - a[1], L2 = ex * ex + ez * ez;
    if (L2 < 1e-6) continue;
    const t = Math.max(0, Math.min(1, ((p.x - a[0]) * ex + (p.z - a[1]) * ez) / L2));
    const x = a[0] + ex * t, z = a[1] + ez * t, d = Math.hypot(p.x - x, p.z - z);
    if (d < bd) { bd = d; best = { x, z }; }
  }
  if (!best || bd < 1e-6) return best;
  const ux = (p.x - best.x) / bd, uz = (p.z - best.z) / bd;
  return { x: best.x + ux * out, z: best.z + uz * out };
}
