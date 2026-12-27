// ---- ground nobody mapped, between paths that are plainly paved -----------
// A Czech town square is very often not a polygon in OSM. Náměstí Jana Pernera
// is mapped as thirteen ways and no area at all: five footways on sett, three on
// concrete, two on paving_stones, three concrete service roads named after the
// square — and nothing whatsoever saying that the ground BETWEEN them is the
// same paving. So the runtime falls back to its rule for ground nobody mapped,
// which is "a field", and grows 13 cm of grass in every gap. Measured on that
// chunk: 7 % of its ground, in ribbons threaded between the path stamps, which
// is exactly what a pedestrian square looks like with weeds growing out of it.
//
// The signal is already in the data we ship. A path across a paved square says
// surface=sett / concrete / paving_stones; a path through a park says gravel or
// ground or nothing. So: where hard-surfaced ways run close enough together to
// enclose the ground between them, that ground is the same hard surface.
//
// That is a morphological CLOSING — grow the paved network, then shrink it back.
// Gaps narrower than twice the radius are swallowed and stay filled; open ground
// beyond the network grows and shrinks back to nothing.
//
// TWO SAFETY PROPERTIES, and the whole thing rests on them:
//
//   · only surfaces OSM calls hard take part. A gravel path through a meadow
//     never seals anything, so a park keeps its grass however dense its paths.
//   · the answer may only ever be applied to UNMAPPED ground. Where OSM drew a
//     lawn, the lawn wins — this is for the silence between features, not an
//     argument with the map.
//
// The caller enforces the second one; see grassmask.js.

import { stampPolygon } from './polygon-grid.js';
import { inSquare } from './town-squares.js';
import { streetWall } from './prague-pavement.js';
import { inPrague } from './praguezone.js';
import { CHUNK } from './config.js';
import { hasHighwayVerge, motorwayVerge } from './mwground.js';

export const SEAL_RES = 2;                 // m per cell — the square's gaps are metres
const N = CHUNK / SEAL_RES;                // 60 cells a side
// The closing reaches past the chunk, and a square does not stop at a chunk
// border. Without the margin the fill would come apart along the seam, in a
// straight line, which is the most visible artefact a raster can have.
const PAD = 10;                            // cells of margin = 20 m
const W = N + 2 * PAD;
// Fills a gap up to 2 × CLOSE × SEAL_RES = 20 m across. A town square's paths
// are 5–15 m apart; a field's are hundreds.
const CLOSE = 5;

// What a surface has to be for the ground beside it to be paved too. These are
// build-region's own classes (scripts/build-region.mjs SURFACE), not raw OSM
// values — gravel, dirt and grass are deliberately absent.
const HARD = new Set(['asphalt', 'concrete', 'paving', 'cobble']);

/** Does this way's surface mean the ground around it is sealed? */
export function isHardWay(r) {
  // Steps are excluded whatever they are made of. A concrete staircase climbs
  // a BANK — the one piece of ground guaranteed not to be a paved square — and
  // in Jinonice the staircases seeding the closing were exactly how a 35 %
  // hillside got tiled ("kachličky na křivo nad terénem").
  // A motorway and its slip roads are excluded the same way: two concrete
  // carriageways 12 m apart and a link beside them are a "network" by this
  // test, and at exit 68 (round 8) the closing tiled a third of the chunk,
  // the median, the wedge before every slip road and the verge beyond the
  // rail, in square paving. Nobody walks there; a motorway's surroundings are
  // grass and gravel, which is what the unmapped-ground rule already gives.
  return !!r && !r.br && r.t !== 'steps' && !hasHighwayVerge(r) && HARD.has(r.s);
}

// A town square is flat; a hillside laced with footpaths is not. Measured where
// the two meet: náměstí Jana Pernera's sealed cells slope 0.018 median, 0.031
// max, while the Jinonice bank that grew tiles slopes 0.19 median, 0.56 max —
// the populations do not touch, and 0.15 sits between them with 5× headroom on
// the square side. Applied per CELL, so a square on a mild grade keeps every
// cell and only real banks fall out.
const SLOPE_MAX = 0.15;

function thickLine(g, x0, z0, pts, hw) {
  if (!pts || pts.length < 2) return;
  const hw2 = hw * hw;
  for (let k = 0; k < pts.length - 1; k++) {
    const ax = pts[k][0], az = pts[k][1], bx = pts[k + 1][0], bz = pts[k + 1][1];
    let i0 = Math.floor((Math.min(ax, bx) - hw - x0) / SEAL_RES) + PAD;
    let i1 = Math.ceil((Math.max(ax, bx) + hw - x0) / SEAL_RES) + PAD;
    let j0 = Math.floor((Math.min(az, bz) - hw - z0) / SEAL_RES) + PAD;
    let j1 = Math.ceil((Math.max(az, bz) + hw - z0) / SEAL_RES) + PAD;
    if (i0 < 0) i0 = 0; if (j0 < 0) j0 = 0;
    if (i1 > W - 1) i1 = W - 1; if (j1 > W - 1) j1 = W - 1;
    if (i1 < i0 || j1 < j0) continue;
    const dx = bx - ax, dz = bz - az;
    const len2 = dx * dx + dz * dz || 1e-9;
    for (let j = j0; j <= j1; j++) {
      const pz = z0 + (j - PAD + 0.5) * SEAL_RES;
      for (let i = i0; i <= i1; i++) {
        const px = x0 + (i - PAD + 0.5) * SEAL_RES;
        let t = ((px - ax) * dx + (pz - az) * dz) / len2;
        if (t < 0) t = 0; else if (t > 1) t = 1;
        const ex = px - (ax + dx * t), ez = pz - (az + dz * t);
        if (ex * ex + ez * ez <= hw2) g[j * W + i] = 1;
      }
    }
  }
}

// Separable box morphology: a running max (or min) along rows, then columns,
// which is a square structuring element and is all this needs. Two passes over
// 76 × 76 bytes, four times — a few tens of microseconds.
function sweep(src, dst, r, wantMax) {
  const tmp = new Uint8Array(W * W);
  for (let j = 0; j < W; j++) {
    for (let i = 0; i < W; i++) {
      let v = wantMax ? 0 : 1;
      const a = i - r < 0 ? 0 : i - r, b = i + r > W - 1 ? W - 1 : i + r;
      for (let k = a; k <= b; k++) {
        const s = src[j * W + k];
        if (wantMax ? s > v : s < v) v = s;
      }
      tmp[j * W + i] = v;
    }
  }
  for (let i = 0; i < W; i++) {
    for (let j = 0; j < W; j++) {
      let v = wantMax ? 0 : 1;
      const a = j - r < 0 ? 0 : j - r, b = j + r > W - 1 ? W - 1 : j + r;
      for (let k = a; k <= b; k++) {
        const s = tmp[k * W + i];
        if (wantMax ? s > v : s < v) v = s;
      }
      dst[j * W + i] = v;
    }
  }
}

// A set of asphalt drives can look like the paths across a square to
// the closing. Without a walk or other paved frontage, the space between
// them can just as well be a planted island. Let the ground survey decide.
export const forecourtDrive = r => r.d && r.t==='service' && !r.br && !r.l && !r.tunnel &&
  !r.tun && !r._square && (!r.s || r.s==='asphalt');

function meetForecourts(closed, lanes, slabs, roads, rects, x0, z0) {
  lanes.fill(0);
  slabs.fill(0);
  for (const r of roads) thickLine(lanes,x0,z0,r.p,r.w/2);
  for (const r of rects) if (r.c===1) {
    const a=PAD+(r.x0-x0)/SEAL_RES, b=PAD+(r.x1-x0)/SEAL_RES;
    for (let j=PAD+(r.z0-z0)/SEAL_RES;j<PAD+(r.z1-z0)/SEAL_RES;j++)
      slabs.fill(1,j*W+a,j*W+b);
  }
  // The classifier has four-metre cells. Bridge at most one such
  // missing row, only between a real slab and a road, never by growing
  // the previous result. Carry the last sample under the lane so the
  // smoothed boundary does not expose a strip of soil along the join.
  const steps=[-1,1,-W,W,W-1,W+1,1-W,-1-W];
  for (let j=PAD;j<PAD+N;j++) for (let i=PAD;i<PAD+N;i++) {
    const k=j*W+i;
    if (!lanes[k] || slabs[k]) continue;
    for (const dir of steps) {
      if (lanes[k+dir]) continue;
      const max=Math.abs(dir)===W || Math.abs(dir)===1 ? 3 : 2;
      for (let d=1;d<=max;d++) if (slabs[k+d*dir]) {
        for (let s=0;s<=d;s++) closed[k+s*dir]=1;
        break;
      }
    }
  }
  // Carry the filter kernel one cell under the carriageway. Mark first
  // so this cannot propagate into the lawn on the opposite side.
  for (let k=PAD*W;k<(PAD+N)*W;k++) if (lanes[k] && !closed[k])
    for (const dir of steps) if (closed[k+dir] || slabs[k+dir]) { lanes[k]=2; break; }
  for (let k=0;k<lanes.length;k++) if (lanes[k]===2) closed[k]=1;
}

/**
 * Which of this chunk's SEAL_RES cells are sealed ground the map never drew.
 * Returns an N×N Uint8Array (1 = sealed), or null when the chunk holds no hard
 * ways at all — the common case in open country, and worth not allocating for.
 */
export function sealedGrid(cell, cx, cz, terrain = null, city, drawGreen = null, survey = null) {
  if (!cell) return null;
  const x0 = cx * CHUNK, z0 = cz * CHUNK;
  const hard = [], drives=[];
  for (const r of cell.roads ?? []) if (r.p?.length>1) {
    if (forecourtDrive(r)) drives.push(r);
    if (isHardWay(r)) hard.push(r);
  }
  // One path across a corner seals nothing: a closing needs a network to close.
  const squares = new Set();
  for (const r of hard) if (r._square) squares.add(r._square);
  // An isolated living street may have no mapped sidewalk. Bound the
  // infill by BOTH the hard way and an adjoining wall before applying
  // the existing bank, water and garden exclusions.
  const fronts = hard.length && cell.buildings?.length && inPrague(x0+CHUNK/2,z0+CHUNK/2)
    ? cell.buildings.filter(streetWall) : [];
  const join=drives.length && survey?.some(r=>r.c===1);
  const close=hard.length>=3 || squares.size;
  if (!close && !fronts.length && !join) return null;

  const g = new Uint8Array(W * W);
  const grown = new Uint8Array(W * W);
  const closed = new Uint8Array(W * W);
  if (close) {
    for (const r of hard) if (!forecourtDrive(r)) thickLine(g,x0,z0,r.p,(r.w ?? 2)/2 + .6);
    // Mapped platforms and parking areas are part of the same network.
    for (const p of cell.paved ?? []) {
      if (p.o?.length>=3) thickLine(g,x0,z0,[...p.o,p.o[0]],1);
    }
    if (g.includes(1)) {
      // A drive contributes only where a walk or other hard surface
      // already reaches it. Drives on their own do not define a plaza.
      if (drives.some(isHardWay)) {
        sweep(g,grown,CLOSE,true);
        // The contour tap extends beyond the last sample. Seed inside
        // the lane so it cannot draw tiles on the opposite grass verge.
        for (const r of drives) if (isHardWay(r))
          thickLine(closed,x0,z0,r.p,Math.max(SEAL_RES*.75,r.w/2-SEAL_RES/2));
        for (let k=0;k<g.length;k++) if (grown[k] && closed[k]) g[k]=1;
      }
      sweep(g,grown,CLOSE,true);
      sweep(grown,closed,CLOSE,false);
    }
  }
  if (join) meetForecourts(closed,g,grown,drives,survey,x0,z0);
  let lip, street;
  if (fronts.length) {
    lip = new Uint8Array(W*W);
    street = new Uint8Array(W*W);
    const along = new Uint8Array(W*W), walls = new Uint8Array(W*W);
    for (const r of hard) {
      if (r.tun || r.rb || r.l || !/^(living_street|pedestrian|residential|tertiary|secondary|unclassified|footway)$/.test(r.t)) continue;
      thickLine(along,x0,z0,r.p,(r.w??2)/2+(r.d ? 4.7 : 2.7));
      if(r.t==='living_street')thickLine(street,x0,z0,r.p,(r.w??2)/2+4);
    }
    for(const f of fronts) {
      for(let j=0;j<f.o.length;j++) {
        if(f._pw?.[j])continue;
        const a=f.o[j],b=f.o[(j+1)%f.o.length];
        if((a[0]-b[0])**2+(a[1]-b[1])**2<4)continue;
        thickLine(walls,x0,z0,[a,b],4.6);
        thickLine(lip,x0,z0,[a,b],SEAL_RES*Math.SQRT1_2);
      }
    }
    for(let k=0;k<closed.length;k++) {
      if(along[k] && walls[k])closed[k]=1;
      else {lip[k]=0; street[k]=0;}
    }
  }

  for (const sq of squares) {
    for(let j=0; j<N; j++) for(let i=0; i<N; i++) {
      if (inSquare(sq, x0+(i+.5)*SEAL_RES, z0+(j+.5)*SEAL_RES, 5))
        closed[(j+PAD)*W+i+PAD]=1;
    }
  }

  // WHERE THE MAP SPOKE, THE MAP WINS. The closing does not know a lawn from a
  // forecourt — it only knows the ground is enclosed by paving — so a green in
  // the middle of a square, a pond, a building footprint, all come back out. The
  // renderer can run paving under a drawn lawn: its higher, exact outline
  // cuts the edge. Also cutting a coarse hole here exposed strips of the
  // base between the two outlines. The grass mask still excludes all lawns.
  for (const f of cell.buildings ?? []) if (f.o?.length >= 3) clearPolygon(closed, x0, z0, f.o, f.i);
  // A 2 m cell whose centre is behind the facade can still have a
  // visible corner on the street. Let that row tuck beneath the sill.
  // The mapped lawn, river and motorway exclusions still win.
  if(lip) for(let i=0;i<closed.length;i++) if(lip[i])closed[i]=1;
  for (const f of cell.green ?? []) {
    if (f.o?.length >= 3 && !drawGreen?.(f)) clearPolygon(closed, x0, z0, f.o, f.i);
  }
  for (const f of cell.water ?? []) if (f.o?.length >= 3) clearPolygon(closed, x0, z0, f.o, f.i);

  // An asphalt walk beside a surveyed lawn already has an exact ribbon.
  // Rounding its edge and the lawn independently to 2 m cells leaves a
  // sawtooth apron of invented slabs. Remove only that shared fringe,
  // keeping mapped paving, square fills and the interior of the network.
  const walk = r => r.t === 'footway' && r.s === 'asphalt' && !r.l && !r.tunnel && !r._square;
  if (!squares.size && hard.some(walk) && cell.green?.some(f => f.t === 'grass' && f.o?.length >= 3)) {
    // Both temporary masks from the closing are free at this point.
    g.fill(0);
    grown.fill(0);
    for (const r of hard) if (walk(r)) thickLine(g, x0, z0, r.p, (r.w ?? 2) / 2 + SEAL_RES);
    // A fitted lawn already reaches the inside of the walk. Removing
    // another whole row here would expose grass on its paved side.
    for (const f of cell.green) if (f.t === 'grass' && !f._walkEdge && f.o?.length >= 3) {
      thickLine(grown, x0, z0, [...f.o, f.o[0]], 1.5 * SEAL_RES);
    }
    for (let i=0; i<closed.length; i++) if (g[i] && grown[i]) closed[i]=0;
  }

  // Crop the margin away and report only this chunk's own cells — dropping any
  // cell on ground too steep to be a square. Gating on the cropped cells keeps
  // the terrain reads to the cells actually sealed, which is what makes this
  // affordable.
  // …and beside a motorway nothing is a square, whatever closed there: the
  // crossing road and its slip roads still make a network at every
  // interchange, and the wedge they enclose is a verge (js/mwground.js).
  const verge = motorwayVerge(cell, cx, cz, city);
  const out = new Uint8Array(N * N);
  let any = 0;
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      let v = closed[(j + PAD) * W + (i + PAD)];
      if (v && verge && verge[j * N + i]) v = 0;
      if (v && terrain) {
        const px = x0 + (i + 0.5) * SEAL_RES, pz = z0 + (j + 0.5) * SEAL_RES;
        const gx = (terrain.heightAt(px + SEAL_RES, pz) - terrain.heightAt(px - SEAL_RES, pz)) / (2 * SEAL_RES);
        const gz = (terrain.heightAt(px, pz + SEAL_RES) - terrain.heightAt(px, pz - SEAL_RES)) / (2 * SEAL_RES);
        const slope=street?.[(j+PAD)*W+i+PAD] ? .18 : SLOPE_MAX;
        if (gx * gx + gz * gz > slope * slope) v = 0;
      }
      out[j * N + i] = v;
      any += v;
    }
  }
  return any ? out : null;
}

/** Even-odd scanline, clearing the ring's interior back to unsealed. */
function clearPolygon(g, x0, z0, outer, holes) {
  stampPolygon(g,W,SEAL_RES,x0,z0,outer,holes,0,PAD);
}

/**
 * The same answer as a handful of merged rectangles in world coordinates, for
 * the renderer — one quad per run rather than 3 600 cells. `skip(x, z)` drops
 * cells somebody else already surfaces, so the derived fill and the shipped
 * classifier raster never lay two plates at the same height and z-fight.
 */
export function sealedRects(cell, cx, cz, skip = null, terrain = null, g = sealedGrid(cell, cx, cz, terrain)) {
  if (!g) return [];
  const x0 = cx * CHUNK, z0 = cz * CHUNK;
  const used = new Uint8Array(N * N);
  const out = [];
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      if (!g[j * N + i] || used[j * N + i]) continue;
      if (skip && skip(x0 + (i + 0.5) * SEAL_RES, z0 + (j + 0.5) * SEAL_RES)) {
        used[j * N + i] = 1;
        continue;
      }
      // widest run on this row…
      let i1 = i;
      while (i1 + 1 < N && g[j * N + i1 + 1] && !used[j * N + i1 + 1]
        && !(skip && skip(x0 + (i1 + 1.5) * SEAL_RES, z0 + (j + 0.5) * SEAL_RES))) i1++;
      // …then grow it down while every row below is just as wide
      let j1 = j;
      for (;;) {
        const jn = j1 + 1;
        if (jn >= N) break;
        let ok = true;
        for (let k = i; k <= i1; k++) {
          if (!g[jn * N + k] || used[jn * N + k]
            || (skip && skip(x0 + (k + 0.5) * SEAL_RES, z0 + (jn + 0.5) * SEAL_RES))) { ok = false; break; }
        }
        if (!ok) break;
        j1 = jn;
      }
      for (let jj = j; jj <= j1; jj++) for (let k = i; k <= i1; k++) used[jj * N + k] = 1;
      out.push({ x0: x0 + i * SEAL_RES, z0: z0 + j * SEAL_RES,
        x1: x0 + (i1 + 1) * SEAL_RES, z1: z0 + (j1 + 1) * SEAL_RES });
    }
  }
  return out;
}

export const _test = { SEAL_RES, N, W, PAD, CLOSE, HARD, sweep, thickLine };
