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
import { relaxed, soloPoliceOff } from '../playrules.js';
import { makeSite, shopRect, inRing, hashK } from './site.js';
import { roomOf } from './layout.js';
import { planGallery } from './showplan.js';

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
  const room = roomOf(site), { bd } = room;
  const plan = planGallery(room,kinds.length);
  const out = headingOf(site.nx,site.nz);
  const order = displayOrder(site.key);
  const place = ({a,b,...rest}) => {
    const [x,z] = room.at(a,b);
    return { ...rest,a,b,x,z };
  };
  const stands = plan.stands.map(({a,b,turn},slot) => {
    const kind = order[slot], {name,color} = SHOW_CARS[kind];
    return place({a,b,slot,kind,color,name,id:site.key+':'+slot,heading:out+turn});
  });
  const points = plan.fixtures.filter(f=>f.t==='stand').map(f =>
    place({ kind:'spec', slot:f.slot, a:f.a-.55, b:f.b }));
  return { kind:'showroom', room, fixtures:plan.fixtures, points, stands,
    staff:plan.staff ? [place(plan.staff)] : [], lane:{ c:bd, b0:bd-2.6, b1:bd+2.6 },
    key:site.key, seed:s=>hashK(site.key,s) };
}

// Inside and outside draw from opposite ends of one deterministic list.
export function displayOrder(key) {
  const first = Math.floor(hashK(key,145)*kinds.length);
  return kinds.slice(first).concat(kinds.slice(0,first));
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
  if (relaxed || soloPoliceOff) return false;
  d.wanted?.add(THEFT_HEAT, THEFT_NOUN);
  d.toast?.('Alarm autosalonu', { icon: '🚨', kind: 'warn', sub: 'Odjel jsi s vystaveným vozem. Jde po tobě policie.' });
  return true;
}
