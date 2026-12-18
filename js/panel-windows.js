// Project real facade bays onto the back wall of each flat. The floor plan
// is inscribed in the footprint, so this wall can sit well inside the skin.
import { INTERIOR as I } from './config.js';
import { BAYS, edgeRoles, rowFor, BAY_PITCH, NOVA_WINDOW } from './typology.js';

const skin = I.extT + I.linT;

// Extend a room across a deep setback only as far as the nearest edge
// over its entire width. A corner or courtyard stops the extension.
export function roomExtension(sides, left, right, end, side) {
  let clear = Infinity;
  for (const [a, b] of sides) {
    const lo = Math.max(left, Math.min(a.u, b.u));
    const hi = Math.min(right, Math.max(a.u, b.u));
    if (lo > hi) continue;
    const du = b.u - a.u, slope = du ? (b.v - a.v) / du : 0;
    const first = (a.v + slope * (lo - a.u) - end) * side;
    const last = ((du ? a.v + slope * (hi - a.u) : b.v) - end) * side;
    if (Math.max(first, last) < -0.05) continue;
    clear = Math.min(clear, first, last);
  }
  return Number.isFinite(clear) && clear > skin + 0.45 ? clear - skin - 0.04 : 0;
}

export function flatWindows(p, sides) {
  const roles = edgeRoles(p.ring, p.rows, p.entrance?.i);
  const levels = new Map(), layouts = new Map();
  function bays(fi) {
    // All intermediate storeys share the same facade. Only the top can differ.
    const level = fi === p.storeys - 1 && p.rows.top ? fi : 1;
    if (levels.has(level)) return levels.get(level);
    const list = [];
    for (let i = 0; i < roles.length; i++) {
      const row = rowFor(p.rows, fi, p.storeys, roles[i]);
      if (row.plain) continue;
      const nova = p.nova && !row.store;
      const { band, frac, solid } = nova ? NOVA_WINDOW : row;
      if (solid || !band || p.sH < 2.2) continue;
      const [a, b] = sides[i], du = b.u - a.u, dv = b.v - a.v;
      const length = Math.hypot(du, dv);
      if (Math.abs(du) < length * 0.65) continue;
      const count = Math.max(1, Math.round(length / BAY_PITCH));
      const half = Math.abs(du) * (frac / (2 * count) - (nova ? NOVA_WINDOW.inset / length : 0));
      for (let j = 0; j < count; j++) {
        if (!nova && !row.store && p.rows.blank?.[j % BAYS]) continue;
        const t = (j + 0.5) / count;
        list.push({ u: a.u + t * du, v: a.v + t * dv, half, slope: dv / du,
          base: band[0] * p.sH, top: band[1] * p.sH });
      }
    }
    levels.set(level, list);
    return list;
  }

  return (fi, unit) => {
    const { door, side, depth, span, split } = unit;
    // Floor layouts repeat vertically. Reuse the projections, including
    // cutouts at bedroom partitions, without keeping the building model.
    const key = [fi === p.storeys - 1 && p.rows.top ? 'top' : 'mid', side, door.u].join('/');
    if (layouts.has(key)) return layouts.get(key);
    const end = door.v + side * depth;
    const openings = [];
    for (const { u, v, half, slope, base, top } of bays(fi)) {
      if (Math.abs(u - door.u) > span / 2 + half || (v - end) * side < 0) continue;
      // The clear width through BOTH faces narrows at oblique angles.
      const scale = Math.hypot(1, slope), shift = side * slope * skin / scale;
      const lo = Math.max(unit.u0 + 0.09, u - half + Math.max(0, shift));
      const hi = Math.min(unit.u1 - 0.09, u + half + Math.min(0, shift));
      function clip(l, r) {
        if (r - l < 0.24) return;
        const x = (l + r) / 2;
        const distance = (v + (x - u) * slope - end) * side;
        // Past one full bay this is a different wing of the building,
        // not an alcove. Never tunnel through the block to get daylight.
        const reach = Math.max(0, distance - skin * scale);
        if (distance < 0.1 || reach > BAY_PITCH) return;
        // A return beside a slit can cover it with the thickness of the
        // masonry alone. Test the opening with clearance on both sides.
        if (reach > skin && roomExtension(sides, Math.min(l, x - skin), Math.max(r, x + skin), end, side) + skin < reach) return;
        openings.push({ left: l - door.u, right: r - door.u, base, top, reach });
      }
      if (split != null) {
        clip(lo, Math.min(hi, split - 0.085));
        clip(Math.max(lo, split + 0.085), hi);
      } else clip(lo, hi);
    }
    openings.sort((a, b) => a.left - b.left);
    layouts.set(key, openings);
    return openings;
  };
}
