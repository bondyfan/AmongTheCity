// ---- stores/eatlayout.js: the inside of a fast-food restaurant ----
// Pure numbers (js/stores/layout.js roomOf gives the room and its axes: `a` in
// from the front wall, `b` along it). A Czech restaurant of these chains,
// walked from the door: self-order kiosks just inside, the counter with the
// pick-up screen straight ahead across the back, the kitchen in steel behind
// it, and tables on both sides of the way between the two.

import { roomOf } from './layout.js';
import { hashK } from './site.js';

const MODULE = 1.3;

/**
 * eatLayout(site) -> { room, fixtures, points, seats, staff, lane, counter }
 *   seats[]  { i, a, b, x, z, face: +1|-1 (looks toward +a or -a), table }
 *   staff[]  where the crew stand: { a, b, x, z, role: 'till'|'kitchen' }
 */
export function eatLayout(site) {
  const room = roomOf(site), { W, D, bd } = room, E = site.chain.eat ?? {};
  const fixtures = [], points = [], seats = [], staff = [];
  const mc = site.chain.id === 'mcdonalds';
  const fx = (t, a, b, along, len, o) => { const f = { t, a, b, along, len, ...o }; fixtures.push(f); return f; };
  const pt = (kind, a, b, o) => { const [x, z] = room.at(a, b); const p = { kind, a, b, x, z, ...o }; points.push(p); return p; };

  // ---- the kitchen across the back, the counter in front of it ----
  const kd = Math.max(2.8, Math.min(5.5, D * 0.32));
  const aC = D - kd - 0.45;                                  // the counter's line
  const cLen = Math.max(2 * MODULE, Math.floor(Math.min(W - 1.6, 9.2) / MODULE) * MODULE);
  const cb = Math.max(cLen / 2 + 0.6, Math.min(W - cLen / 2 - 0.6, bd));
  fx('counter', aC, cb, 'b', cLen);
  fx('menu', aC + 1.4, cb, 'b', cLen, { face: -1 });
  fx('steel', D - 0.5, cb, 'b', cLen);
  // what is left of the back strip beside the counter is closed off
  for (const [p, q] of [[0.1, cb - cLen / 2], [cb + cLen / 2, W - 0.1]]) {
    const n = Math.floor((q - p) / MODULE);
    if (n >= 1) fx('partition', aC, (p + q) / 2, 'b', n * MODULE);
  }
  const nT = Math.max(1, Math.min(E.tills ?? 2, Math.floor(cLen / 1.9)));
  const counter = [];
  for (let i = 0; i < nT; i++) {
    const b = cb - cLen / 2 + cLen * (i + 0.5) / nT;
    counter.push(pt('counter', aC - 0.95, b, { i }));
    const [x, z] = room.at(aC + 0.85, b);
    staff.push({ a: aC + 0.85, b, x, z, role: 'till' });
  }
  for (let i = 0; i < 2; i++) {
    const b = cb - cLen / 4 + i * cLen / 2, [x, z] = room.at(D - 1.35, b);
    staff.push({ a: D - 1.35, b, x, z, role: 'kitchen', travel: mc ? Math.min(1.2,cLen/4-.32) : 1.2 });
  }

  // ---- kiosks inside the door, either side of the way in ----
  const shallow = mc && aC < 3.9;
  const narrow = mc && W < 6.6;
  const aK = shallow ? 1.12 : Math.min(3.0, aC * 0.35);
  // Very shallow, wide buildings have space beside the tills instead of in front.
  const offsets = shallow ? [1,-1].map(s => cb - bd + s * (cLen / 2 + 1.2)) : [1.7,-1.7,3,-3,4.3,-4.3];
  let nK = 0;
  for (const off of offsets) {
    if (nK >= (E.kiosks ?? 3)) break;
    const b = bd + off;
    const margin = narrow ? .62 : .9;
    if (b < margin || b > W - margin || (mc ? aC < 2.26 : aC < 6)) continue;
    fx('kiosk', aK, b, 'b', 0.6, { single: true });
    pt('kiosk', aK - 0.85, b, { i: nK });
    pt('kiosk', aK + 0.85, b, { i: nK });
    nK++;
  }
  const binB = bd + (bd > W / 2 ? -1 : 1) * 2.4;
  if (!mc || (aK > 2.36 && binB > .45 && binB < W - .45))
    fx('bin', 0.75, binB, 'b', 0.7, { single: true });

  // ---- tables: a grid over the floor, the way from the door to the counter kept clear ----
  const a0 = shallow ? 1.16 : 1.7, a1 = aC - (shallow ? 1.2 : 2.3);
  const start = narrow ? .87 : 1.5;
  const rowStep = mc ? Math.max(2.35, (a1-a0)/6) : 2.35;
  const tableStep = narrow ? Math.max(2.1,W-2*start) : mc ? Math.max(2.6,(W-2*start)/10) : 2.6;
  let ti = 0;
  for (let a = a0; a <= a1 + 0.01; a += rowStep) for (let b = start; b <= W - start + 0.01; b += tableStep) {
    if (shallow && Math.abs(b - cb) < cLen / 2 + 2.5) continue;
    if (Math.abs(b - bd) < (narrow ? 1.48 : 2.0)) continue;                              // the way in
    if (a < aK + 1.9 && Math.abs(b - bd) < 5.4 && nK) continue;        // the kiosks' floor
    fx('table4', a, b, 'b', 1.2, { single: true });
    for (const [da, db] of [[-0.72, -0.3], [-0.72, 0.3], [0.72, -0.3], [0.72, 0.3]]) {
      // a chair on the front side of its table looks into the room (+a), and the other way round
      const face = da < 0 ? 1 : -1;
      fx('chair', a + da, b + db, 'b', 0.4, { single: true, yaw: face > 0 ? Math.PI : 0 });
      const [x, z] = room.at(a + da, b + db);
      seats.push({ i: seats.length, a: a + da, b: b + db, x, z, face, table: ti });
    }
    ti++;
  }
  // The door is on the outside wall, not on the inset furnishing rectangle.
  // Follow the frontage opposite the terrace and round the end of the building.
  // A tenant shares its host's pavement and does not own the whole corner.
  let approach = null;
  if (mc && !site.chain.arch.ceil) {
    const [a,b] = room.from(site.door.x, site.door.z);
    const side = site.spots.side;
    const corner = (side > 0 ? site.hu : -site.hu) - room.r.u0 + side * .87;
    approach = { a, b, side, corner, turn: Math.min(7, D * .58) };
  }
  return { kind: 'fast', room, approach, fixtures, points, seats, staff, counter, lane: { c: bd, b0: bd - 1.2, b1: bd + 1.2 },
    aC, aK, key: site.key, seed: (s) => hashK(site.key, s) };
}
