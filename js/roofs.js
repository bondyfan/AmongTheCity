// ---- roofs.js: every roof shape the city wears, as triangles into a sink ----
// Pure geometry: no three.js, no DOM. A "sink" is anything with tri(), quad()
// and triFacing() (meshes.js's TriSink); a sink that can texture roofs also has
// pinTo(u, v), which names the atlas cell every following triangle samples.
//
// One function, roofInto(), builds the roof of one building for BOTH tiers: the
// chunk mesh calls it straight into the chunk's batch, and roofGeometry() calls
// it into a private sink for the near shell. So the two cannot disagree about a
// ridge, an eave or where the chimney stands.

import { polygonArea } from './geo.js';
import { shapeOf, roofFurniture, roofPin, PIN_U, PIN_V } from './typology.js';
import { roofCapHoled, hasCourtyard, simplifyRing } from './roofholes.js';
import { praguePlace } from './praguezone.js';
import { roofGrammar, insetRingVar, capFactors, wearsGrammar, mansardFits } from './roofgrammar.js';
import { skylights, ridgeRoof, monoRoof } from './roofridge.js';
import { crossRoof, houseDetails } from './roof-house.js';
import { terraceRoof } from './terrace-roof.js';
import { styleSeed } from './czech-districts.js';
import { pragueClay, firedClay, ridgeTrim, chimney, rowStack, windowOnSlope } from './prague-roof.js';
import { palaceWings, pragueBays, simpleParties } from './prague-mansard.js';
import { deckUnit } from './prague-deck.js';

const lin = (v) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); };
/** 0xrrggbb (sRGB) -> [r, g, b] in linear light, what a vertex colour holds */
export const linRGB = (hex) => [lin(hex >> 16 & 255), lin(hex >> 8 & 255), lin(hex & 255)];

const ROOF_MAX_N = 200;                   // bounds the O(n2) simplicity test
const ROOF_STEPS = [1, 0.5, 0.25, 0.125]; // depth fractions tried, deepest first

// Offset one ring by d along each vertex's angle bisector (d > 0 inward).
// Returns null for geometry that cannot be offset at all (a repeated vertex, a
// 180 degree spike); the CALLER decides whether the result is usable.
export function insetRing(ring, d, sgn) {
  const n = ring.length, out = new Array(n);
  for (let i = 0; i < n; i++) {
    const [px, pz] = ring[(i - 1 + n) % n], [cx, cz] = ring[i], [nx2, nz2] = ring[(i + 1) % n];
    let ax = cx - px, az = cz - pz, bx = nx2 - cx, bz = nz2 - cz;
    const la = Math.hypot(ax, az), lb = Math.hypot(bx, bz);
    if (la < 1e-6 || lb < 1e-6) return null;
    ax /= la; az /= la; bx /= lb; bz /= lb;
    // inward normals of the two edges meeting here, and their bisector
    const n1x = -az * sgn, n1z = ax * sgn, n2x = -bz * sgn, n2z = bx * sgn;
    let mx = n1x + n2x, mz = n1z + n2z;
    const ml = Math.hypot(mx, mz);
    if (ml < 1e-3) return null;
    mx /= ml; mz /= ml;
    // the bisector travels 1/cos(half-angle) so both eaves stay parallel at
    // distance d; the clamp stops a sharp corner shooting off to infinity
    const k = Math.min(4, 1 / Math.max(0.25, (mx * n1x + mz * n1z)));
    out[i] = [cx + mx * d * k, cz + mz * d * k];
  }
  return out;
}

// Does a closed ring cross itself? The area and winding guards do not catch a
// ring that folded through a thin wing (over the real Prague footprints they
// pass 7 603 rings that are knots), so the simplicity test has to be explicit.
export function ringSelfIntersects(ring) {
  const n = ring.length;
  const side = (ox, oz, ax, az, bx, bz) => (ax - ox) * (bz - oz) - (az - oz) * (bx - ox);
  for (let i = 0; i < n; i++) {
    const a = ring[i], b = ring[(i + 1) % n];
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;     // shares the closing vertex
      const c = ring[j], dd = ring[(j + 1) % n];
      const d1 = side(c[0], c[1], dd[0], dd[1], a[0], a[1]);
      const d2 = side(c[0], c[1], dd[0], dd[1], b[0], b[1]);
      const d3 = side(a[0], a[1], b[0], b[1], c[0], c[1]);
      const d4 = side(a[0], a[1], b[0], b[1], dd[0], dd[1]);
      if (((d1 > 0) !== (d2 > 0)) && ((d3 > 0) !== (d4 > 0))) return true;
    }
  }
  return false;
}

// A roof by inward offset: every eave vertex slides along its own angle
// bisector toward the interior by `d`, and the band between the original ring
// and the shrunken one becomes the slope. On a rectangle that is a hipped roof;
// on an L it is a hipped roof that turns the corner; on a courtyard block it is
// a mansard that follows all four wings, which is Prague's roofscape.
//
// Concave corners are where naive offsetting self-intersects, so the result is
// CHECKED rather than trusted: a ridge that folded through itself shows up as a
// collapsed or sign-flipped area, and the building simply keeps its flat top.
// Better a flat roof than a knot of triangles over Vinohrady.
//
// `ov` hangs the eave out past the wall (and a little below its top, on the
// same slope). Returns the rise it built, 0 if the building stays flat.
// `tag` is the tagged geometry of typology.roofOf, when there is any: `rise`
// (roof:height), `attic` storeys under the roof, `low`, and `steep` for a
// mansard, whose slope stands up instead of leaning in.
// `k` (roofgrammar.capFactors) holds a slope back on the walls shared with a
// neighbour: there the roof stands up as a plaster gable in `wall`'s colour,
// so a street of capped houses is one roofline, not a row of hips with a
// valley between every two of them.
// `info`, when given, receives the slope that was built ({ d, rise, sgn }), and
// with info.dormers set the attic shows itself through dormers that
// roofgrammar.js stands on this slope instead of roof windows lying in it.
export function roofCap(sink, ring, topY, area, r, g, b, ov = 0, soffit = false, tag = null,
  k = null, wall = null, info = null) {
  const n = ring.length;
  if (n < 3 || n > ROOF_MAX_N) return 0;
  const sgn = polygonArea(ring) > 0 ? 1 : -1;   // which side of an edge is inside
  // Slope depth scales with the footprint, capped so a 2 000 m2 block does not
  // grow a cathedral. But a block with a 6 m wing cannot give up 3.5 m from
  // both sides of it, and the naive offset answers that by folding through
  // itself (measured over the real data, at full depth that is 55 % of
  // Prague's big pitched blocks). So the depth STEPS DOWN until the ring comes
  // back simple, which rescues nine in ten of them; the rest stay flat.
  let d0 = Math.min(3.5, Math.max(1.2, Math.sqrt(area) / 7));
  // what the tags want the rise to be, if they say (decided before the depth:
  // a mansard gives up only a little plan for a lot of height)
  let want = tag?.rise ?? 0;
  if (tag?.attic && !(tag.pragueCap && want)) want = Math.max(want, 2.9 * tag.attic);
  if (tag?.steep || tag?.attic) d0 = Math.min(d0, Math.max(1.1, (want || 3.4) * 0.5));
  let inner = null, d = 0;
  for (const f of ROOF_STEPS) {
    d = d0 * f;
    const cand = k ? insetRingVar(ring, d, sgn, k) : insetRing(ring, d, sgn);
    if (!cand) continue;
    const ia = polygonArea(cand);
    if (!(ia * sgn > 0) || Math.abs(ia) < area * 0.06 || Math.abs(ia) > area) continue;
    if (ringSelfIntersects(cand)) continue;
    inner = cand;
    break;
  }
  if (!inner) return 0;
  const crown = n>4 && info?.tri ? info.tri(inner, []) : null;
  if (crown && !crown.length) return 0;
  // rise follows the depth that actually survived: a 0.4 m lip with a 4 m
  // rise would be a spike, not a roof
  let rise = Math.min(4.2, Math.max(0.8, d * 1.15));
  // a tagged height is kept in proportion to the depth that survived, so a
  // wing that could only give up 40 cm does not grow a 6 m blade
  if (want) rise = Math.max(0.5, Math.min(want, d * 3.2));
  else if (tag?.steep) rise = Math.min(4.2, Math.max(rise, d * 2));
  else if (tag?.low) rise = Math.max(0.5, rise * 0.55);
  else if (tag?.old) rise = Math.min(6, Math.max(rise, d * 1.5));   // the old town's steep clay
  const ry = topY + rise;
  if (info) {
    info.d = d; info.rise = rise; info.sgn = sgn;
    // no room for a dormer on this slope: the roof windows stay
    if (info.dormers && !mansardFits(d, rise)) info.dormers = false;
  }
  let late = null, gables = null;
  // the eave: the same slope carried `ov` outward, so it ends below the wall top
  let eave = ring, ey = topY;
  if (ov > 0.05) {
    const out = k ? insetRingVar(ring, -ov, sgn, k) : insetRing(ring, -ov, sgn);
    if (out) { eave = out; ey = topY - ov * rise / d; }
  }
  for (let i = 0; i < n; i++) {
    if (k && !k[i]) { (gables ??= []).push(i); continue; }
    const [ax, az] = eave[i], [bx, bz] = eave[(i + 1) % n];
    const [cx2, cz2] = inner[(i + 1) % n], [dx2, dz2] = inner[i];
    // outward-and-up normal of the slope, from the eave edge and the rise
    const ex = ring[(i + 1) % n][0] - ring[i][0], ez = ring[(i + 1) % n][1] - ring[i][1];
    const el = Math.hypot(ex, ez);
    if (el < 1e-6) continue;
    const ox = ez / el * sgn, oz = -ex / el * sgn;   // outward horizontal
    const ny = d / Math.hypot(d, rise), nh = rise / Math.hypot(d, rise);
    const nx3 = ox * ny, nz3 = oz * ny;
    sink.triFacing(ax, ey, az, bx, ey, bz, cx2, ry, cz2, nx3, nh, nz3, r, g, b);
    sink.triFacing(ax, ey, az, cx2, ry, cz2, dx2, ry, dz2, nx3, nh, nz3, r, g, b);
    // the attic's windows, on the wall edge's own length of slope (laid last:
    // they are pinned to the plain texel, the slopes to the roof's)
    if (tag?.attic && rise >= 2.2 && !info?.dormers)
      (late ??= []).push([ring[i][0], topY, ring[i][1], ex / el, 0, ez / el, el,
        -ox * d, rise, -oz * d, nx3, nh, nz3]);
    if (soffit && eave !== ring) {
      // the underside of the overhang: what you see of a roof from its own pavement
      const [wx, wz] = ring[i], [vx, vz] = ring[(i + 1) % n];
      sink.triFacing(ax, ey, az, bx, ey, bz, vx, topY, vz, -nx3, -nh, -nz3, r * 0.6, g * 0.6, b * 0.6);
      sink.triFacing(ax, ey, az, vx, topY, vz, wx, topY, wz, -nx3, -nh, -nz3, r * 0.6, g * 0.6, b * 0.6);
    }
  }
  // A fan can span the open notch of an L or U even if the inset is
  // simple. Reuse the courtyard triangulator on irregular buildings.
  if (crown) for (const [i,j,k] of crown)
    sink.triFacing(inner[i][0], ry, inner[i][1], inner[j][0], ry, inner[j][1],
      inner[k][0], ry, inner[k][1], 0, 1, 0, r, g, b);
  else for (let i = 1; i < n - 1; i++)
    sink.triFacing(inner[0][0], ry, inner[0][1], inner[i][0], ry, inner[i][1],
      inner[i + 1][0], ry, inner[i + 1][1], 0, 1, 0, r, g, b);
  if (gables) {
    // the shared walls, carried up to the top of the roof as plain plaster
    sink.pinTo?.(PIN_U, PIN_V);
    const [wr, wg, wb] = wall ?? [r, g, b];
    for (const i of gables) {
      const [ax, az] = eave[i], [bx, bz] = eave[(i + 1) % n];
      const [cx2, cz2] = inner[(i + 1) % n], [dx2, dz2] = inner[i];
      const ex = ring[(i + 1) % n][0] - ring[i][0], ez = ring[(i + 1) % n][1] - ring[i][1];
      const el = Math.hypot(ex, ez) || 1;
      const ox = ez / el * sgn, oz = -ex / el * sgn;
      sink.triFacing(ax, ey, az, bx, ey, bz, cx2, ry, cz2, ox, 0, oz, wr, wg, wb);
      sink.triFacing(ax, ey, az, cx2, ry, cz2, dx2, ry, dz2, ox, 0, oz, wr, wg, wb);
    }
  }
  if (late) for (const a of late) skylights(sink, ...a);
  return rise;
}

// A box standing on the roof: four sides and a lid, shaded by hand a little so
// it does not read as a flat-coloured decal from above.
function boxInto(sink, x, z, ux, uz, hu, hv, y0, y1, hex, lid = null) {
  const [r, g, b] = linRGB(hex);
  const vx = uz, vz = -ux;
  const c = (su, sv) => [x + ux * hu * su + vx * hv * sv, z + uz * hu * su + vz * hv * sv];
  const p = [c(-1, -1), c(1, -1), c(1, 1), c(-1, 1)];
  const nrm = [[-vx, -vz], [ux, uz], [vx, vz], [-ux, -uz]];
  for (let i = 0; i < 4; i++) {
    const a = p[i], bb = p[(i + 1) % 4], k = 0.82 + 0.1 * (i % 2);
    sink.triFacing(a[0], y1, a[1], bb[0], y1, bb[1], bb[0], y0, bb[1], nrm[i][0], 0, nrm[i][1], r * k, g * k, b * k);
    sink.triFacing(a[0], y1, a[1], bb[0], y0, bb[1], a[0], y0, a[1], nrm[i][0], 0, nrm[i][1], r * k, g * k, b * k);
  }
  const [lr,lg,lb] = lid ?? [r,g,b];
  sink.triFacing(p[0][0], y1, p[0][1], p[1][0], y1, p[1][1], p[2][0], y1, p[2][1], 0, 1, 0, lr, lg, lb);
  sink.triFacing(p[0][0], y1, p[0][1], p[2][0], y1, p[2][1], p[3][0], y1, p[3][1], 0, 1, 0, lr, lg, lb);
}

// A parapet with thickness: the top strip and the inner face. The OUTER face is
// the wall itself (ringFacade carries the facade up), so this is only what you
// see from above. Skipped when the ring cannot be inset cleanly.
export function parapetInto(sink, ring, topY, h, t, wall) {
  const n = ring.length;
  if (n > 60) return;
  const sgn = polygonArea(ring) > 0 ? 1 : -1;
  const inner = insetRing(ring, t, sgn);
  if (!inner || ringSelfIntersects(inner)) return;
  const [r, g, b] = wall, y = topY + h;
  for (let i = 0; i < n; i++) {
    const a = ring[i], bb = ring[(i + 1) % n], c = inner[(i + 1) % n], d = inner[i];
    const ex = bb[0] - a[0], ez = bb[1] - a[1], el = Math.hypot(ex, ez);
    if (el < 0.05) continue;
    const ix = -ez / el * sgn, iz = ex / el * sgn;     // inward horizontal
    sink.triFacing(a[0], y, a[1], bb[0], y, bb[1], c[0], y, c[1], 0, 1, 0, r * 0.95, g * 0.95, b * 0.95);
    sink.triFacing(a[0], y, a[1], c[0], y, c[1], d[0], y, d[1], 0, 1, 0, r * 0.95, g * 0.95, b * 0.95);
    sink.triFacing(d[0], y, d[1], c[0], y, c[1], c[0], topY, c[1], ix, 0, iz, r * 0.7, g * 0.7, b * 0.7);
    sink.triFacing(d[0], y, d[1], c[0], topY, c[1], d[0], topY, d[1], ix, 0, iz, r * 0.7, g * 0.7, b * 0.7);
  }
}

/**
 * roofInto(sink, f, typ, roof, topY, wallRGB, storeys, opts)
 * The whole roof of one building above its wall top: the pitched shape (flat
 * roofs build nothing here, their deck is the caller's cap) and the furniture.
 * `roof` is typology.roofOf(f). opts.soffit also closes the underside of the
 * eaves and caps the chimneys, detail only the near shell is ever close enough
 * to show (the far mesh saves about a tenth of its triangles without it); opts.bare
 * leaves the furniture off (the far shell ring, seen from an aircraft).
 * opts.tri(outer, holes) is an ear clipper (index triples): only a courtyard
 * roof needs one, and without it a courtyard block keeps its flat deck.
 * Returns true when a pitched roof now covers the building.
 */
export function roofInto(sink, f, typ, roof, topY, wallRGB, storeys, opts) {
  // Zelenobranská has a separate vaulted frontage under the same ridge.
  if (f._gateRoof) f = { ...f, o: f._gateRoof, _shape: null };
  const S = shapeOf(f), clay = pragueClay(f, roof);
  const rr = clay ? firedClay(linRGB(roof.hex)) : linRGB(roof.hex);
  let fr = null, capRise = 0, cap = null;
  const pin = roofPin(clay ? 'pantile' : roof.style);
  sink.pinTo?.(pin[0], pin[1]);
  // the tagged geometry, when the tile carries any (typology.roofOf)
  const tag = roof.rise || roof.attic || roof.low || roof.swap || roof.flip || roof.steep || roof.old
    ? roof : null;
  if (roof.wing) {
    capRise = crossRoof(sink, S, roof, topY, rr, wallRGB, opts, styleSeed(f));
  } else if (roof.shape === 'cap') {
    // a block with holes: one slope per ring, the yard left open (roofholes.js)
    if (f.i?.length)
      capRise = roofCapHoled(sink, f.o, f.i, topY, rr[0], rr[1], rr[2], roof.ov, !!opts?.soffit,
        tag, opts?.tri, roof.old ? 1.2 : 0.78, praguePlace(f), wallRGB);
    // a light well may sit under the plain cap; a courtyard falls back flat,
    // where the caller's deck leaves it open
    // (a Prague mansard's attic gets dormers, roofgrammar.js, where the
    // grammar is drawn at all: not on the far shell ring)
    if (!capRise && !hasCourtyard(f) && !(roof.pragueCap && f.i?.length)) {
      cap = { dormers: !opts?.bare && !!roof.steep && !!roof.attic && wearsGrammar(f, typ) };
      if (roof.pragueCap || typ === 'house' || typ === 'civic') cap.tri = opts?.tri;
      capRise = roofCap(sink, f.o, topY, S.area, rr[0], rr[1], rr[2], roof.ov, !!opts?.soffit, tag,
        capFactors(f), wallRGB, cap);
      if (!capRise && roof.pragueCap && f.o.length < 80) {
        const simple = simplifyRing(f.o, .21);
        const k = simple.length < f.o.length && simpleParties(f, simple);
        if (k !== false && Math.abs(Math.abs(polygonArea(simple))-S.area)<.015*S.area && !ringSelfIntersects(simple)) {
          // A simplified edge can no longer locate individual dormers.
          cap.dormers = false;
          capRise = roofCap(sink, simple, topY, S.area, ...rr, roof.ov, !!opts?.soffit, tag, k, wallRGB, cap);
        }
      }
      // Short facade jogs can fold even the shallowest inset. Retry
      // without them on solid, surveyed gables such as U Kamenného beránka.
      if (!capRise && clay && !f.i?.length && f.r === 'gabled' && f.o.length < 80) {
        const simple = simplifyRing(f.o, .72);
        if (!ringSelfIntersects(simple))
          capRise = roofCap(sink, simple, topY, S.area, ...rr, roof.ov, !!opts?.soffit, tag);
      }
    }
  } else if (roof.shape === 'mono') {
    fr = monoRoof(sink, S, topY, roof.ov, rr, wallRGB, tag);
  } else if (roof.shape !== 'flat') {
    const q = roof.shape === 'hip' ? 1 : roof.shape === 'halfhip' ? 0.45 : 0;
    if (roof.terrace) fr = terraceRoof(sink, f, S, roof, topY, rr, wallRGB, opts?.tri);
    fr ??= ridgeRoof(sink, S, topY, q, roof.ov, rr, wallRGB, roof.shape === 'pyramid',
      !!opts?.soffit, tag);
  }
  sink.pinTo?.(PIN_U, PIN_V);
  const pitched = roof.shape !== 'flat';
  const built = pitched && !!(fr || capRise);
  const wings = clay && capRise && palaceWings(sink, f, roof, topY, capRise, rr, opts, boxInto);
  // the Prague tenement's cornice, dormers and corner turret (roofgrammar.js)
  if (!opts?.bare) roofGrammar(sink, f, typ, roof, topY, wallRGB, built ? fr : null, rr, storeys,
    capRise && cap?.dormers ? cap : null);
  // a pitched roof that could not be built leaves the caller's flat deck showing
  if ((pitched && !built) || opts?.bare || wings) return built;
  if (roof.cottage && fr) houseDetails(sink, fr, roof, styleSeed(f), topY, rr, wallRGB, opts?.soffit);
  const finishClay = clay && opts?.soffit;
  if (finishClay && fr && !fr.mono) {
    ridgeTrim(sink, fr, rr, wallRGB, Math.min(roof.ov, .3));
    // Wide, shallow gables on the riverfront have no room for dormers.
    // Keep lights below the stacks, clear of mapped attic windows.
    if (!roof.praguePitch && !fr.hipped && !roof.attic && fr.tan < .55 && fr.hw > 6 && fr.A > 10) {
      const n = Math.min(5, Math.round(fr.A / 4));
      for (const side of [-1, 1]) for (let i = 0; i < n; ++i)
        windowOnSlope(sink, fr, ((i + .5) / n - .5) * 1.76 * fr.A, side * fr.hw * .64);
    }
  }
  // Folded metal gutters on the two long eaves of a near ridge roof.
  if (opts?.soffit && fr?.W2 && fr.A > 1.6) {
    for (const side of [-1, 1]) {
      const x = fr.cx + side * fr.bx * fr.W2, z = fr.cz + side * fr.bz * fr.W2;
      boxInto(sink, x, z, fr.ax, fr.az, fr.A, .078, fr.yE - .125, fr.yE + .024, 0x554f49);
    }
  }
  const furniture = roofFurniture(f, typ, roof, storeys);
  if (fr && roof.praguePitch) pragueBays(sink,f,typ,roof,S,fr,furniture,rr,opts?.soffit);
  for (const it of furniture) {
    const pu = S.cu + it.u, pv = S.cv + it.v;
    const x = pu * S.ux + pv * S.vx, z = pu * S.uz + pv * S.vz;
    if (it.k === 'chimney') {
      if (fr?.mono) continue;
      let base = topY, top = topY + capRise + 0.7;
      if (fr) {
        // how far across the slope this stack stands, and the roof under it
        const bb = Math.abs((x - fr.cx) * fr.bx + (z - fr.cz) * fr.bz);
        base = fr.yE + fr.R2 * (1 - Math.min(1, bb / fr.W2));
        // Near a hipped end the roof under the stack is the END slope, which is
        // lower than the main one: measured from the main slope alone, a stack
        // on a pyramid roof hung up to 0.8 m in the air.
        if (fr.hipped && fr.A - fr.ra > 1e-3) {
          const aa = Math.abs((x - fr.cx) * fr.ax + (z - fr.cz) * fr.az);
          const yR = fr.yE + fr.R2;
          base = Math.min(base, fr.yC + (yR - fr.yC) * Math.max(0, (fr.A - aa) / (fr.A - fr.ra)));
        }
        base -= 0.35;
        top = fr.yE + fr.R2 + 0.45;
      }
      if (finishClay) {
        chimney(sink, boxInto, fr, x, z, S.ux, S.uz, fr ? base - .32 : base, top, it.hex === 0x8a5644);
        continue;
      }
      if (roof.praguePitch || roof.terrace) {
        rowStack(sink,boxInto,S,x,z,fr ? base-.28 : base,top,it.hex===0x8a5644,opts?.soffit);
        continue;
      }
      if (roof.cottage) sink.pinTo?.(...roofPin('stack'));
      boxInto(sink, x, z, S.ux, S.uz, it.w / 2, it.d / 2, base, top, it.hex);
      if (roof.cottage) sink.pinTo?.(PIN_U,PIN_V);
      if (f._sq && opts?.soffit) {
        for(const side of [-1,1]) {
          const px=x+side*.145*S.ux, pz=z+side*.145*S.uz;
          boxInto(sink,px,pz,S.ux,S.uz,.108,.11,top+.075,top+.38,0x8c5341);
          boxInto(sink,px,pz,S.ux,S.uz,.128,.13,top+.38,top+.44,0x433831);
        }
      }
      // the cap stone, only where somebody can get close enough to see it
      if (opts?.soffit)
        boxInto(sink, x, z, S.ux, S.uz, it.w / 2 + 0.06, it.d / 2 + 0.06, top, top + 0.08, 0x6a6660);
    } else if (it.unit) {
      deckUnit(sink,boxInto,S,it,x,z,topY,opts?.soffit);
    } else {
      boxInto(sink, x, z, S.ux, S.uz, it.w / 2, it.d / 2, topY, topY + it.h, it.hex);
    }
  }
  return built;
}
