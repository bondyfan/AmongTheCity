// ---- landmarks-karluv.js: Charles Bridge ----
// WORKER SAFE. The bridge of 1357: 516 m of sandstone on sixteen arches and
// fifteen massive piers, each pier with a pointed cutwater on both sides (and
// a wooden icebreaker upstream), a solid parapet with a coping all the way,
// and on the parapet over every pier a statue or a group on its plinth: thirty
// of them, black with weather against the pale stone.
//
// THE DECK STAYS THE TILE'S. The road ribbon of the 'Karlův most' ways is what
// feet and wheels stand on (geo.bridgeDeckHeight, anchored on the two banks);
// this model is everything round it, read off that same deck height, so the
// parapet stands on the paving that is drawn. The generic dressing of those
// ways (fascia, parapet, slim piers) is not drawn (js/landmarks.js
// landmarkBridge). The real deck stands 13 m over the water; the banks in the
// height data stand 5 to 7 m over it, so the arches are sized to the measured
// clearance instead of lifting both ends of the bridge over the streets.
//
// BUILT PER CHUNK. The bridge has no footprint in the tile and is longer than
// four chunks, so it is a footprint-less landmark (js/landmarks.js EXTRAS):
// every pier and every arch is one piece with its own anchor point on the
// centre line, and the chunk holding that point builds it, so nothing vanishes
// when one chunk unloads and every client builds the same pieces.
//
// The centre line and the pier stations are constants measured from the tile
// (the bridge ways plus the 25 statue props, which stand one per pier and side:
// round 7 survey, scratch piers2.mjs).

import { K } from './landmarkskit.js';
import { WIDTH as W, HALF_PIER as T2, RIVER_END, TIP } from './landmarks-karluv-contact.js';
import { LIP, FOOT, abutment, cutwaters, shade, voussoir } from './landmarks-karluv-masonry.js';
import { bridgeDeckHeight } from './geo.js';
import { GOLD } from './landmarks-parts.js';
import { bridgeSculpture } from './landmarks-karluv-statues.js';

// the centre line from the east face of the Old Town tower to the west end:
// every vertex of the tile's bridge ways, because the real bridge bends (it
// is not straight) and the deck ribbon is drawn along those vertices. A chord
// from end to end stood the parapet 3.3 m off the paving at the first bend:
// over the water on one side, across the walkway on the other.
export const AXIS = [[-96181.4, -6057.1], [-96192.1, -6059.6], [-96275.7, -6080.1], [-96459.3, -6113.1],
  [-96502.4, -6123.2], [-96534.4, -6132.4], [-96607.4, -6154.2], [-96649.9, -6169.5], [-96666.1, -6175.2]];
// the indices of the two bridge ends in AXIS (the deck's first and last vertex)
const END0 = 1, END1 = AXIS.length - 2;
const CUM = [0];
for (let i = 1; i < AXIS.length; i++) CUM.push(CUM[i - 1] + Math.hypot(AXIS[i][0] - AXIS[i - 1][0], AXIS[i][1] - AXIS[i - 1][1]));
/** The pier stations, metres along AXIS. */
export const PIERS = [36.5, 67.6, 97.2, 128.7, 159.6, 190.4, 221.5, 252.5, 283.4, 313.4, 345.3, 377.3, 408.2, 439.6, 468.2];
const S0 = CUM[END0], S1 = CUM[END1];         // the two abutments: the bridge ends
const SUPPORTS = [S0, ...PIERS, S1];
const PT = 0.45;                               // parapet thickness
const PH = 1.05;                               // parapet height over the deck
const SPRING = 185.6;                          // the arches spring here

const STONE = 0xb9a68b, STONE_DK = 0x877557, STONE_WET = 0x584f41, COPING = 0xc2b69c,
  STATUE = 0x3b3833, WOOD = 0x3a2d22, IRON = 0x1e1f21;

/** Point, unit tangent and left normal of the centre line at station s. */
export function axisAt(s) {
  let i = 1;
  while (i < AXIS.length - 1 && CUM[i] < s) i++;
  const a = AXIS[i - 1], b = AXIS[i], L = CUM[i] - CUM[i - 1];
  const t = (s - CUM[i - 1]) / L, dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L;
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, dx, dz, -dz, dx];
}

/** The deck the tile's ribbon is drawn at, under (x, z); `fb` when no bridge way is near. */
const isWay = (r) => r.br && r.n === 'Karlův most' && r.p && r.p.length > 1;
function deckAt(ctx, x, z, fb) {
  let best = Infinity, way = null, along = 0;
  for (const r of ctx.roads ?? []) {
    if (!isWay(r)) continue;
    let acc = 0;
    for (let i = 0; i + 1 < r.p.length; i++) {
      const [ax, az] = r.p[i], [bx, bz] = r.p[i + 1], ex = bx - ax, ez = bz - az, L2 = ex * ex + ez * ez, L = Math.sqrt(L2);
      let u = L2 > 1e-9 ? ((x - ax) * ex + (z - az) * ez) / L2 : 0;
      u = u < 0 ? 0 : u > 1 ? 1 : u;
      const d = Math.hypot(x - ax - ex * u, z - az - ez * u);
      if (d < best) { best = d; way = r; along = acc + L * u; }
      acc += L;
    }
  }
  if (!way || best > 12 || !ctx.terrain) return fb;
  return bridgeDeckHeight(way, along, ctx.terrain);
}

// a point off the centre line: station s, offset o (left positive), height y
const at = (s, o, y) => { const [x, z, , , nx, nz] = axisAt(s); return [x + nx * o, y, z + nz * o]; };

/** The arch over span j: its two faces' stations and its intrados height at s. */
function archOf(j, deckMid) {
  const a = SUPPORTS[j] + (j === 0 ? 0 : T2), b = SUPPORTS[j + 1] - (j === SUPPORTS.length - 2 ? 0 : T2);
  const half = (b - a) / 2, mid = (a + b) / 2;
  const rise = Math.max(1.2, deckMid - 1.25 - SPRING);
  const R = (half * half + rise * rise) / (2 * rise);
  return { a, b, mid, R, cy: SPRING + rise - R, y: (s) => SPRING + rise - R + Math.sqrt(Math.max(0, R * R - (s - mid) * (s - mid))) };
}

/** Divide a strip into n sections and also cut at every bend of the axis. */
function stations(a, b, n) {
  const out = [a];
  for (let i = 1; i < n; i++) out.push(a + (b - a) * i / n);
  for (let i = 1; i < CUM.length - 1; i++) if (CUM[i] > a + 0.05 && CUM[i] < b - 0.05) out.push(CUM[i]);
  out.push(b);
  return out.sort((p, q) => p - q);
}

/** The parapet, its coping and the cornice under it, on both sides from station a to b. */
function parapet(kit, ctx, a, b) {
  const st = stations(a, b, 2);
  const D = st.map((s) => { const p = at(s, 0, 0); return deckAt(ctx, p[0], p[2], 191); });
  for (const e of [-1, 1]) {
    for (let i = 0; i + 1 < st.length; i++) {
      const first = kit.s.uv1.length;
      const s0 = st[i], s1 = st[i + 1], d0 = D[i], d1 = D[i + 1];
      const [, , , , nx0, nz0] = axisAt((s0 + s1) / 2);
      const fx = nx0 * e, fz = nz0 * e;
      // Close both returns on the sloping coping. Darken the recessed
      // courses under it and the feet of the balustrade on the walkway.
      const strip = (u, y, v, h, face, up) => kit.quad(
        at(s0,e*u,d0+y), at(s1,e*u,d1+y), at(s1,e*v,d1+h), at(s0,e*v,d0+h), fx*face,up,fz*face);
      const start = kit.s.col.length;
      kit.set(STONE, K.stone);
      strip(W,-.25,W,PH-.19,1,0);
      strip(W-PT,-.12,W-PT,PH-.19,-1,0);
      shade(kit,start,(x,y) => y < Math.min(d0,d1)+.32 ? .51 : .85);
      kit.set(COPING, K.stone);
      strip(W,PH-.19,W+.057,PH+.04,1,0);
      strip(W-PT,PH-.19,W-PT-.057,PH+.08,-1,0);
      strip(W+.057,PH+.04,W-PT-.057,PH+.08,0,1);
      // The spare landmark channel tags the exposed sandstone. Keep the
      // independent floodlight value and the waterline material intact.
      for (let k=first+1; k<kit.s.uv1.length; k+=2) kit.s.uv1[k]=.6875;
      // the cornice: a course standing out 18 cm under the parapet
      kit.set(STONE_DK, K.stone);
      strip(W+.18,-.6,W+.18,-.25,1,0);
      strip(W,-.25,W+.18,-.25,0,1);
      strip(W,-.6,W+.18,-.6,0,-1);
    }
  }
}

/** One arch: the two spandrel faces down to the intrados, and the soffit across. */
function arch(kit, ctx, j) {
  const pm = at((SUPPORTS[j] + SUPPORTS[j + 1]) / 2, 0, 0);
  const A = archOf(j, deckAt(ctx, pm[0], pm[2], 191));
  const st = stations(A.a, A.b, A.a < RIVER_END ? 16 : 10);
  const D = st.map((s) => { const p = at(s, 0, 0); return deckAt(ctx, p[0], p[2], 191); });
  for (let i = 0; i + 1 < st.length; i++) {
    const s0 = st[i], s1 = st[i + 1], y0 = A.y(s0), y1 = A.y(s1);
    const [, , dx, dz, nx, nz] = axisAt((s0 + s1) / 2);
    for (const e of [-1, 1]) {
      const start = kit.s.col.length;
      kit.set(STONE, K.stone);
      kit.quad(at(s0,e*W,y0), at(s1,e*W,y1), at(s1,e*W,D[i+1]-.5), at(s0,e*W,D[i]-.5), nx*e,0,nz*e);
      shade(kit,start,(x,y) => y===y0 || y===y1 ? .97 : .52);
      voussoir(kit,A,s0,s1,e,at,nx*e,nz*e,j*32+i);
    }
    const sl = (y1-y0)/(s1-s0);
    kit.set(STONE_WET,K.stone);
    const start = kit.s.col.length;
    kit.quad(at(s0,-W-LIP,y0),at(s1,-W-LIP,y1),at(s1,W+LIP,y1),at(s0,W+LIP,y0),dx*sl,-1,dz*sl);
    shade(kit,start,() => i%2 ? .76 : 1);
  }
  if (j === 0) {
    const [,,dx,dz] = axisAt(S0);
    abutment(kit,at,S0,D[0],dx,dz);
  }
}

/** One pier: the body, the two cutwaters, the upstream icebreaker and the two statues over it. */
function pier(kit, ctx, i) {
  const s = PIERS[i], p = at(s, 0, 0), deck = deckAt(ctx, p[0], p[2], 191);
  const [, , dx, dz, nx, nz] = axisAt(s);
  const a = s - T2, b = s + T2;
  kit.set(0xa29278, K.stone);
  for (const e of [-1, 1]) {
    // the outer face over the pier, from the foot to the cornice
    kit.quad(at(a, e * W, FOOT), at(b, e * W, FOOT), at(b, e * W, deck - 0.47), at(a, e * W, deck - 0.47), nx * e, 0, nz * e);
  }
  // the faces toward the arches, up to where the arches spring
  kit.quad(at(a, -W, FOOT), at(a, W, FOOT), at(a, W, SPRING + 0.05), at(a, -W, SPRING + 0.05), -dx, 0, -dz);
  kit.quad(at(b, -W, FOOT), at(b, W, FOOT), at(b, W, SPRING + 0.05), at(b, -W, SPRING + 0.05), dx, 0, dz);
  cutwaters(kit, ctx.roads, at, s, i, axisAt(s), deck);
  // Upstream timber icebreaker. Taper the top of the original wedge into
  // four sloping beams and leave its footprint and maximum height unchanged.
  if (s < RIVER_END) {
    const tip = at(s,-TIP-3.2,SPRING+.54);
    const back = k => at(s+.7*k,-TIP-.2,SPRING+.9-.07*Math.abs(k));
    for (const sign of [-1,1]) {
      const end = back(sign*2);
      kit.set(0x513e2c,K.wood);
      kit.quad(at(s+sign*1.4,-TIP-.2,FOOT),at(s,-TIP-3.2,FOOT),tip,end,
        sign*dx-nx,0,sign*dz-nz);
      kit.set(WOOD,K.wood);
      kit.tri(back(0),back(sign),tip,0,1,0);
      kit.set(0x65523a,K.wood);
      kit.tri(back(sign),end,tip,0,1,0);
    }
  }
  // The statues face the walkway. Keep the centre of each plinth over its pier.
  const was = kit.floodFn;
  kit.floodFn = () => 0.9;
  for (const e of [-1, 1]) {
    const centre = at(s, e * (W - 0.2), deck + PH);
    bridgeSculpture(kit, centre, -e * dx, -e * dz, i, e, STATUE, GOLD);
  }
  kit.floodFn = was;
}

/** The lanterns between the statues: an iron post on the coping with a lit glass head. */
function lantern(kit, ctx, s) {
  const p = at(s, 0, 0), deck = deckAt(ctx, p[0], p[2], 191);
  for (const e of [-1, 1]) {
    const c = at(s, e * (W - PT / 2), 0), y = deck + PH + 0.08;
    kit.set(IRON, K.metal);
    kit.lathe(c[0], c[2], [[.19,y],[.145,y+.37],[.073,y+.48],[.055,y+2.55],[.213,y+2.7]], 4, .785);
    // Four tapered panes, with the iron glazing bars in the pane shader.
    // The local coordinates remain stable on both sides of each bend.
    kit.set(0xf3dcaa, K.metal);
    kit.gl = .8125;
    for (const [x,z] of [[1,0],[0,1],[-1,0],[0,-1]]) {
      const point = (r,d,h) => [c[0]+x*r-z*d,y+h,c[2]+z*r+x*d];
      const a=point(.142,-.142,2.7), b=point(.142,.142,2.7);
      const q=point(.207,.207,3.3), t=point(.207,-.207,3.3);
      kit.tri(a,b,q,x,0,z,[0,0],[1,0],[1,1]);
      kit.tri(a,q,t,x,0,z,[0,0],[1,1],[0,1]);
    }
    kit.set(IRON, K.metal);
    kit.lathe(c[0], c[2], [[0.34, y + 3.3], [0.078, y + 3.55], [0, y + 3.75]], 4, .785);
  }
}

/**
 * The pieces of the bridge chunk ctx.key owns (js/landmarks.js EXTRAS). Each
 * span is the arch and the parapet from pier to pier; each pier its body,
 * cutwaters and statues; anchors on the centre line.
 */
export function buildKarluv(kit, ctx) {
  if (!ctx.terrain) return;
  const own = (s) => { const [x, z] = axisAt(s); return ctx.chunkOf(x, z) === ctx.key; };
  kit.floodFn = (x, y) => (y < SPRING ? 0.2 : 0.6);
  for (let j = 0; j + 1 < SUPPORTS.length; j++) {
    const mid = (SUPPORTS[j] + SUPPORTS[j + 1]) / 2;
    if (!own(mid)) continue;
    arch(kit, ctx, j);
    parapet(kit, ctx, SUPPORTS[j], SUPPORTS[j + 1]);
    lantern(kit, ctx, mid);
  }
  for (let i = 0; i < PIERS.length; i++) if (own(PIERS[i])) pier(kit, ctx, i);
}

/**
 * Where the lanterns stand and what they light, for the night's light map
 * (js/lightpools.js): one pair per span, on the coping over the middle of the
 * arch, exactly where lantern() builds them. `roadsAt(x, z)` hands the roads
 * filed at a point (a chunk cell's), `terrain` is the height field. A lantern
 * whose deck cannot be read yet (its tile not indexed) is left out: returns
 * entries { x, z, deck, ax, az, nx, nz } with (ax, az) along the bridge and
 * (nx, nz) pointing from the lantern in over the walkway.
 */
export function karluvLanterns(roadsAt, terrain, out = []) {
  out.length = 0;
  for (let j = 0; j + 1 < SUPPORTS.length; j++) {
    const mid = (SUPPORTS[j] + SUPPORTS[j + 1]) / 2;
    const [px, pz, ax, az, lx, lz] = axisAt(mid);
    const deck = deckAt({ roads: roadsAt(px, pz), terrain }, px, pz, NaN);
    if (!(deck > 0)) continue;
    for (const e of [-1, 1]) {
      const c = at(mid, e * (W - PT / 2), 0);
      out.push({ x: c[0], z: c[2], deck, ax, az, nx: -e * lx, nz: -e * lz });
    }
  }
  return out;
}
/** The lantern's light, over the deck at its foot (lantern(): post on the coping, glass 2.7 to 3.3 m up). */
export const LANTERN_UP = PH + 0.08 + 3.0;

/** The box the bridge lies in (js/landmarks.js EXTRAS). */
export const KARLUV_BOX = (() => {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const [x, z] of AXIS) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  return [x0 - 20, z0 - 20, x1 + 20, z1 + 20];
})();
/** Where its statues and the cross the tile has stand on the riverbed: a capsule per segment. */
export const KARLUV_ZONES = AXIS.slice(END0, END1 + 1).map((p, i, a) => (i + 1 < a.length ? [p[0], p[1], a[i + 1][0], a[i + 1][1], 8.5] : null)).filter(Boolean);
