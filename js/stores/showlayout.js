// ---- stores/showlayout.js: a car showroom, in numbers ----
// WORKER SAFE: pure numbers, no three, no DOM. Three answers, each asked by
// more than one module so that they cannot disagree:
//
//   pickShowFront  which wall the gate is in (js/stores/landmark.js pins it on
//                  the main thread, the mesh worker reads the memo)
//   showLayout     where the cars, the desk and the spec stands are on the floor
//   leftLot        has a car been driven off the premises (the theft rule)
//
// A grocer fronts its car park (js/stores/site.js pickFront). A showroom fronts
// the wall with the most ROOM behind it: a car has to stand nose to the gate
// and be driven straight out, and the real footprint (a glazed strip 6.6 m deep
// round the corner of a workshop hall) has only one wall where that fits.

import { SILVIA_PEARL, ROADSTER_WHITE, RX7_WINE } from '../carlook.js';
import { relaxed } from '../playrules.js';
import { makeSite, shopRect, inRing, hashK } from './site.js';
import { roomOf } from './layout.js';

import { PRICE } from '../prices.js';
import { profiles } from '../mahe/fleet.js';

// Dimensions are checked against the actual meshes by the catalogue test.
// Keep the mesh worker independent of the WebGL vehicle factory.
const model = (kind, len, wid, color) => ({ len, wid, color, name: PRICE.showroom[kind].name });
export const SHOW_CARS = {
  octaviaCombi: model('octaviaCombi', 4.69, 1.83, 0x34678c),
  bmw: model('bmw', 4.7, 1.86, 0x435063),
  picasso: model('picasso', 4.59, 1.83, 0x587784),
  roadster: model('roadster', 4.56, 2, ROADSTER_WHITE),
  tesla: model('tesla', 4.72, 1.85, 0xe9eae5),
  fabia: model('fabia', 4.1, 1.74, 0x227ab4),
  short4x4: model('short4x4', profiles.short4x4.len, profiles.short4x4.wid, 0xd8872d),
  mercedes: model('mercedes', 4.9, 1.86, 0xb9bec6),
  miniHatch: model('miniHatch', profiles.miniHatch.len, profiles.miniHatch.wid, 0xab2731),
  compactSUV: model('compactSUV', profiles.compactSUV.len, profiles.compactSUV.wid, 0x427365),
  octavia: model('octavia', 4.69, 1.83, 0xb64331),
  golf4: model('golf4', 4.15, 1.74, 0x384f79),
  silvia: model('silvia', 4.45, 1.86, SILVIA_PEARL),
  rx7: model('rx7', 4.32, 1.86, RX7_WINE),
};
const kinds = Object.keys(SHOW_CARS);
/** Metres past the walls a display car may be rolled before it counts as taken. */
export const LOT_PAD = 9;
/** What driving one away costs (js/wanted.js STAR_AT: 45 is the second star). */
export const THEFT_HEAT = 46;
export const THEFT_NOUN = 'krádež vystaveného vozu';

/** The index of the ring edge the gate is in, or -1 when no wall has room behind it. */
export function pickShowFront(f, chain, src) {
  const ring = f.o, n = ring.length, w = chain.arch.doorW;
  let best = -1, bestS = 0;
  for (let i = 0; i < n; i++) {
    const a = ring[i], b = ring[(i + 1) % n];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < w * 2 + 0.6) continue;                     // the two leaves need wall to slide over
    const site = makeSite(f, chain, i);
    if (site.front.i !== i) continue;
    // a neighbour standing in front of the wall: nothing drives out that way
    const px = site.door.x + site.nx * 5, pz = site.door.z + site.nz * 5;
    if ((src?.buildings ?? []).some((o) => o !== f && o.o?.length >= 3 && (o.y ?? 0) <= 0.5 && inRing(o.o, px, pz))) continue;
    const r = shopRect(site, 0.45), [du, dv] = site.local(site.door.x, site.door.z);
    // the room has to come up to the gate's own wall and take the whole gate
    if (r.v1 < dv - 1.2 || du - w / 2 < r.u0 || du + w / 2 > r.u1) continue;
    const D = r.v1 - r.v0, W = r.u1 - r.u0;
    if (D < SHOW_CARS.roadster.len + 0.9) continue;    // a car, nose to the gate
    if (src?.clearExit && !src.clearExit(site)) continue;
    const s = Math.min(W, 30) * Math.min(D, 12);
    if (s > bestS + 1e-6) { bestS = s; best = i; }
  }
  return best;
}

/** World heading of a car whose nose points along (dx, dz) (js/vehicles.js: forward is -sin, -cos). */
export const headingOf = (dx, dz) => Math.atan2(-dx, -dz);

/**
 * showLayout(site) -> { kind: 'showroom', room, fixtures, points, stands, staff }
 *   stands[]  { slot, kind, id, a, b, x, z, heading, color, name }
 *             `id` names the car for the whole session: store key and slot
 *   points[]  { kind: 'spec', slot, a, b, x, z } the stand E reads the card on
 */
export function showLayout(site) {
  const room = roomOf(site), { W, D, bd } = room;
  const start = Math.floor(hashK(site.key, 145) * kinds.length);
  const gallery = W >= 30 && D >= 15;
  const slots = gallery ? 5 : W >= 30 && D >= 10 ? site.chain.show.slots : Math.min(2, site.chain.show.slots);
  const cars = Array.from({ length: slots }, (_, i) => kinds[(start + i) % kinds.length]);
  const fixtures = [], points = [], stands = [], staff = [];
  const fx = (t, a, b, along, len, o) => { const f = { t, a, b, along, len, ...o }; fixtures.push(f); return f; };
  const out = headingOf(site.nx, site.nz);
  const stand = (kind, a, b, turn) => {
    const [x, z] = room.at(a, b), C = SHOW_CARS[kind], slot = stands.length;
    stands.push({ slot, kind, id: site.key + ':' + slot, a, b, x, z, heading: out + turn, color: C.color, name: C.name });
    return slot;
  };
  // the first car stands behind the gate, nose out: it is the one that can leave
  const side = bd > W / 2 ? -1 : 1;                    // which way the floor is longer
  const used = [];
  cars.forEach((kind, i) => {
    const C = SHOW_CARS[kind];
    if (!C) return;
    // Set the hero car back so an arriving pedestrian sees both sides.
    const inset = gallery ? (i===0 ? 4.65 : i>2 ? 3 : 1.3) : D>=10 && i===0 ? 2.8 : 1.2;
    const a = Math.min(D - C.len / 2 - 0.45, C.len / 2 + inset);
    if (a < C.len / 2 + 0.3) return;                   // the room is too shallow for it
    // every other car a bay further along, on alternate sides, turned a little to the gate
    const k = Math.ceil(i / 2), s = i === 0 ? 0 : (i % 2 ? side : -side);
    const b = bd + s * k * 4.4;
    if (b < C.wid / 2 + 0.9 || b > W - C.wid / 2 - 0.9) return;
    // A turned car needs more depth at its outer bumper.
    const turn = D > C.len + 2 ? -s * 0.2 : 0;
    const slot = stand(kind, a, b, turn);
    used.push(b);
    // its card: a slim stand by the front wing, on the side away from the gate
    const sb = b + (s || -side) * (C.wid / 2 + 0.95), sa = Math.max(0.7, a - C.len / 2 + 0.6);
    if (sb > 0.4 && sb < W - 0.4) {
      fx('stand', sa, sb, 'b', 0.4, { single: true, yaw:0, slot });
      const [x, z] = room.at(sa - 0.55, sb);
      points.push({ kind: 'spec', slot, a: sa - 0.55, b: sb, x, z });
    }
  });
  // A timber sample wall, paint chips and a consultation table behind
  // the window displays. Keep the centreline and the front stands clear.
  if (gallery) for (const sign of [-1,1]) {
    const b = bd+sign*7.5;
    if (b<3 || b>W-3) continue;
    const a = Math.min(D-2,14);
    fx('samples',a,b,'b',4.4,{single:true,yaw:0});
    fx('table4',a-2.65,b,'b',1.2,{single:true});
    for (const d of [-1,1]) fx('chair',a-2.65,b+d*1.03,'b',.4,{single:true,yaw:-d*Math.PI/2});
  }
  // Deep dealerships often occupy a whole workshop. Separate a customer
  // area from that empty expanse, leaving passages on both sides.
  if (gallery && D >= 18 && bd >= 6 && W-bd >= 6) {
    fx('lounge',15,bd,'b',6.6,{single:true,yaw:0});
    for (const side of [-1,1]) {
      fx('planter',14.3,bd+side*3.35,'b',.52,{single:true,yaw:0});
      if (bd+side*12.3>1 && bd+side*12.3<W-1) {
        fx('planter',13.5,bd+side*10.4,'b',.52,{single:true,yaw:0});
      }
    }
  }
  // Bring reception into view even on a deep workshop footprint.
  const edges = [0, ...used.sort((p, q) => p - q), W];
  let g0 = 0, g1 = 0;
  for (let i = 0; i + 1 < edges.length; i++) {
    const p = edges[i] + (i ? 1.7 : 0.4), q = edges[i + 1] - (i + 2 < edges.length ? 1.7 : 0.4);
    if (q - p > g1 - g0) { g0 = p; g1 = q; }
  }
  if (g1 - g0 >= 2.0) {
    const len = g1 - g0 >= 3.2 ? 2.6 : 1.3, db = (g0 + g1) / 2;
    const a = gallery ? 10.3 : D-.75;
    fx('desk', a, db, 'b', len,{yaw:0});
    const seat = gallery ? a+1 : a-1;
    const [x, z] = room.at(seat, db);
    staff.push({ a: seat, b: db, x, z, role: 'adviser' });
  }
  return { kind: 'showroom', room, fixtures, points, stands, staff, lane: { c: bd, b0: bd - 2.6, b1: bd + 2.6 },
    key: site.key, seed: (s) => hashK(site.key, s) };
}

/** How far (x, z) is from the outline of ring `o` (0 on it). */
export function ringDist(o, x, z) {
  let best = Infinity;
  for (let i = 0, n = o.length; i < n; i++) {
    const a = o[i], b = o[(i + 1) % n];
    const ex = b[0] - a[0], ez = b[1] - a[1];
    let k = ((x - a[0]) * ex + (z - a[1]) * ez) / (ex * ex + ez * ez || 1);
    k = k < 0 ? 0 : k > 1 ? 1 : k;
    const d = Math.hypot(x - a[0] - ex * k, z - a[1] - ez * k);
    if (d < best) best = d;
  }
  return best;
}

/** Is a car at (x, z) off the premises of the showroom whose footprint is `o`? */
export function leftLot(o, x, z, pad = LOT_PAD) {
  return !inRing(o, x, z) && ringDist(o, x, z) > pad;
}

/**
 * The theft rule, once a frame for the car the LOCAL player drives. A display
 * car (`car._show`, js/stores/showroom.js) that is not the player's own and has
 * left the premises is charged once: two stars on the spot. Stars are local
 * (js/wanted.js), so in co-op each player answers for the car they took.
 * `d` { wanted, toast }. True on the frame it charges.
 */
export function watchDisplay(car, d) {
  const s = car?._show;
  if (!s || s.gone) return false;
  if (car.owned) { s.gone = true; return false; }      // bought: nobody's business from here on
  if (!leftLot(s.o, car.x, car.z)) return false;
  s.gone = true;
  if (relaxed) return false;
  d.wanted?.add(THEFT_HEAT, THEFT_NOUN);
  d.toast?.('Alarm autosalonu', { icon: '🚨', kind: 'warn', sub: 'Odjel jsi s vystaveným vozem. Jde po tobě policie.' });
  return true;
}
