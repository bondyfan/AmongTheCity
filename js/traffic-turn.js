import { cornerAt } from './ailane.js';
import { laneSide } from './regions.js';

const SIDE = laneSide();
const corner = {};

// Directions are in the car's frame. On the X/Z map a positive cross
// product takes a northbound driver east, i.e. to the right.
function turnSide(incoming, outgoing) {
  const a = incoming.road, b = outgoing.road;
  if (a.rb) return b.rb ? 0 : SIDE;
  if (b.rb || incoming.mw) return 0;
  const branch = incoming.b.deg >= 3;
  const change = a !== b && (a.t !== b.t || a.n !== b.n);
  if (!branch && !change) return 0;
  // Look into the outgoing arm. A few decimetres of kerb or a short,
  // nearly tangent first segment can disguise a turn onto a side road.
  const pts = outgoing.pts;
  let k = 1;
  while (k + 1 < pts.length && outgoing.cum[k] < 4) k++;
  const dx = pts[k][0] - pts[0][0], dz = pts[k][1] - pts[0][1];
  const cross = incoming.ldx * dz - incoming.ldz * dx;
  const dot = incoming.ldx * dx + incoming.ldz * dz;
  const angle = Math.atan2(cross, dot);
  // Ignore bends in the same street and straight changes of road name.
  if (Math.abs(angle) < (branch && change ? 0.18 : branch ? 0.35 : 0.60)) return 0;
  return angle > 0 ? 1 : -1;
}

export function turnSignal(sys, p) {
  const arc = p.bArc ?? p.sR;
  // The trip clock can be past the crossing while the car still waits.
  // Keep the side latched through braking and the actual rounded exit.
  if (p.turn) {
    const { end, exit, side } = p.turn;
    if (arc < end) return side;
    // Projection can jump from the approach to the exit mid-turn.
    const aligned = -Math.sin(p.sh) * exit.fdx - Math.cos(p.sh) * exit.fdz;
    if (arc < end + 5 && aligned < 0.96) return side;
  }
  p.turn = null;
  const b = p.body;
  const lead = Math.min(45, Math.max(17, b.speed * 2.45) + b.len / 2);
  const route = p.route;
  for (let i = p.ri + 1; i <= p.ri + 12; i++) {
    const prev = route[i - 1];
    if (prev.base + prev.e.len > arc + lead) break;
    if (!route[i] && !p.fixed && !p.ndone) sys._routeEnsure(p, i);
    const next = route[i];
    if (!next || next.e.mw) break;
    const side = turnSide(prev.e, next.e);
    if (!side) continue;
    cornerAt(route, i, 0, p.laneOff * SIDE, b.r0, corner);
    const end = Math.max(next.base + b.len / 2, corner.ok ? corner.aE : next.base) + 1;
    p.turn = { side, end, exit: next.e };
    return side;
  }
  return 0;
}
