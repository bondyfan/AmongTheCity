import { MOVES } from './fightmoves.js';

// Project the sole onto the posed body. A physics fall can finish on either
// side, with the pelvis at the scene origin and both legs folded away from it.
export function kickContact(c, p, dogs = null) {
  if (!p || p.dead || p.carried || p.mesh?.visible === false) return null;
  if (!dogs && p.state !== 'down' && !(p.state === 'ko' && p.prone)) return null;
  const { _sx: sx, _sy: sy, _sz: sz, _dx: dx, _dz: dz } = c;
  const move = dogs ? MOVES.pushKick : MOVES.kick;
  const aim = dogs ? .34 : .66;
  const tx = sx + dx * aim - dz * .045, tz = sz + dz * aim + dx * .045;
  let best = null;
  function offer(a, b, radius) {
    if (!a || !b) return;
    const u = b.x-a.x, v = b.z-a.z;
    const t = Math.max(0, Math.min(1, ((tx-a.x)*u + (tz-a.z)*v) / (u*u + v*v || 1)));
    // The push meets the near side of the chest, the stomp its target's top.
    const inset = dogs ? .8*radius : 0;
    const x = a.x + t*u - dx*inset, z = a.z + t*v - dz*inset;
    const y = a.y + t*(b.y-a.y) + (dogs ? .6 : 1)*radius;
    const forward = (x-sx)*dx + (z-sz)*dz, side = (z-sz)*dx - (x-sx)*dz;
    const height = y-sy;
    if (!(height >= .025 && height <= .66 && forward >= .22 && forward <= .82 + radius &&
          side >= -.13-radius && Math.abs(side) <= Math.min(.19 + radius, forward*.54) &&
          Math.hypot(x-sx,z-sz) <= move.reach)) return;
    // Prefer a segment directly under the foot over the nearest actor origin.
    const score = Math.hypot(side-.045, (forward-aim)*.65);
    if (!best || score < best.score) best = { x, y, z, forward, side, height, score };
  }
  if (dogs) {
    if (!(Math.hypot(p.x-sx,p.z-sz) <= move.reach) || !dogs.enabled) return null;
    const spine = dogs.kickSpine(p);
    if (!spine) return null;
    offer(spine.hip, spine.chest, spine.width);
    offer(spine.chest, spine.neck, spine.width*.85);
    offer(spine.neck, spine.head, spine.cheek);
    return best;
  }
  const j = (p.cit ?? p.body ?? p.r?.body)?.joints?.();
  if (j?.hips && j.chest) {
    // Feet can already touch the pavement while the torso is still upright.
    if (j.hips.y > sy+.45 || j.chest.y > sy+.48 || Math.abs(j.chest.y-j.hips.y) > .24) return null;
    offer(j.hips, j.chest, .145);
    offer(j.chest, j.head, .11);
    for (const s of ['L','R']) {
      offer(j['upperLeg'+s], j['lowerLeg'+s], .094);
      offer(j['lowerLeg'+s], j['foot'+s], .07);
      offer(j['upperArm'+s], j['lowerArm'+s], .07);
      offer(j['lowerArm'+s], j['hand'+s], .055);
    }
    return best;
  }

  // Legacy figures pivot at the feet. Recorded knockouts pivot at the hips.
  const y = (p.mesh?.position?.y ?? sy) - (p.lieY || 0) + .12;
  const q = p.state === 'down' && p.lyingHeading == null && p.mesh?.quaternion;
  const ux = q ? 2*(q.x*q.y-q.z*q.w) : Math.sin(p.lyingHeading ?? p.heading ?? 0);
  const uz = q ? 2*(q.y*q.z+q.x*q.w) : Math.cos(p.lyingHeading ?? p.heading ?? 0);
  const point = d => ({ x: p.x + d*ux, y, z: p.z + d*uz });
  const feet = q && Math.hypot(ux,uz) > .7;
  offer(point(feet ? .08 : -.73), point(feet ? 1.48 : .66), .12);
  return best;
}
