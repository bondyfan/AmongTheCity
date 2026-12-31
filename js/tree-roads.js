// One road test for a chunk's trees and the independent horizon sampler.
// Roads are indexed by their centreline, junctions by their centres. The
// surrounding eight cells are also in the mesh worker's chunk spec.
import { CHUNK, LAYER_Y } from './config.js';
import { JUNCTIONS, CLUSTERS, junctionHull, clusterHull, junctionDeckY, clusterDeckY,
  pointInPolygon, bridgeDeckHeight, streetOf } from './geo.js';
import { bounds, capOffset } from './roadlevels.js';
import { geomOf, pointOn } from './corridorgeom.js';
import { nearestSeg } from './roadsegments.js';
import { BAY_W, bayAt, inZone, vergeAt } from './streets.js';
import { airPavement } from './airfield-paving.js';
import { SP, SPECIES, tagSpecies, groundOf } from './treeshapes.js';
import { trunkRadius } from './treesolid.js';
import { TREE_BORDER, treeReach, ringDistance } from './tree-clearance.js';
import { blocksBay } from './k-silu.js';
import { woodlandWay, trackCorners, trackMargin } from './forest-track.js';

// Same miter limit as ribbonFrame in meshes.js. The widest horizon
// billboard has a foot smaller than half its 20 m sampling interval.
const MITER = .35, MAX_FOOT = 10;

// Upper tips of the near models in crown radii, rounded up across both
// variants, bare branches and foliage cards. See tree-roads.test.mjs.
const TIPS = [1.81,1.68,1.55,1.59,1.31,1.46,1.05,1,1.54,1,1.57,1.74,1.68,1.49,1.37,1];
export function treeTop(s) {
  return s.cy + s.ry * (TIPS[s.sp] ?? 1.81) + 1.72 * s.rx * Math.sin(s.lean) + .02;
}

export function treeRoads(city, cx, cz) {
  const x0 = cx * CHUNK, z0 = cz * CHUNK;
  const seen = new Set(), roads = [], pads = [];
  function outside(b, pad) {
    return b[0] > x0 + CHUNK + pad || b[2] < x0 - pad ||
      b[1] > z0 + CHUNK + pad || b[3] < z0 - pad;
  }
  function pad(j) {
    if (j._cluster || (!j.members && j._ring)) return;
    const r = (j.padR ?? j.pad) + MAX_FOOT;
    if (j.x + r < x0 || j.x - r > x0 + CHUNK || j.z + r < z0 || j.z - r > z0 + CHUNK) return;
    const ring = j.members ? clusterHull(j) : junctionHull(j);
    if (ring) pads.push({ j, ring, radius: j.padR ?? j.pad });
  }
  for (let i = cx-1; i <= cx+1; i++) for (let j = cz-1; j <= cz+1; j++) {
    const key = i + ',' + j;
    JUNCTIONS.get(key)?.forEach(pad);
    CLUSTERS.get(key)?.forEach(pad);
    for (const r of city.chunkIndex.get(key)?.roads ?? []) {
      if (!r.p || r.p.length < 2 || seen.has(r)) continue;
      const trail = woodlandWay(r);
      if (!(trail || r.d || r.br || airPavement(r))) continue;
      seen.add(r);
      const half = Math.max(.8, (r.w ?? 3) / 2), bay = r._bays ? BAY_W : 0;
      const box = bounds(r);
      const width = (half + bay) / (r.p.length > 2 ? MITER : 1);
      if (outside(box, width + (r.br || trail ? TREE_BORDER : MAX_FOOT))) continue;
      roads.push({ r, half, bay, box, width, margin: trail ? trackMargin(r) : 0,
        tips: trail && !r.br ? trackCorners(r,half) : null });
    }
  }
  // Neighbours in the mesh worker carry roads but omit paved polygons.
  const bay = Math.abs(cx-33)<=1 && (cz===3 || cz===4) &&
    city.chunkIndex.get('33,3')?.roads?.some(r=>r.n==='K Silu');
  return roads.length || pads.length || bay ? { roads, pads, bay, hit: {} } : null;
}

// Runtime widening sometimes puts a surveyed avenue inside the parking
// lane (Smilova). Try the same station on the same side of an actual
// verge. Never transplant a centreline tree, cross a chunk or move a span.
export function vergeTree(plan, t) {
  const { x, z } = t, hit = plan.hit;
  for (const { r, half } of plan.roads) {
    if (r.br || r.t !== 'residential') continue;
    const at = nearestSeg(r, x, z, half, hit);
    if (hit.d === Infinity || hit.d < 1.5 || inZone(r, at) || bayAt(r, at, hit.e)) continue;
    const shift = half + .8 - hit.d;
    if (shift > 3.2 || !streetOf(r)) continue;
    const verge = vergeAt(r, at, hit.e > 0 ? 1 : 0);
    if (!verge.u || verge.w < 1.6 || verge.drop > .1) continue;
    const p = pointOn(r, at);
    const nx = x + p.tz * hit.e * shift, nz = z - p.tx * hit.e * shift;
    if (Math.floor(nx/CHUNK) !== Math.floor(x/CHUNK) || Math.floor(nz/CHUNK) !== Math.floor(z/CHUNK)) continue;
    return { ...t, x: nx, z: nz, fitted: undefined };
  }
  return null;
}

// At an outside bend the strip extends past the round end of each
// segment. Test the two offset lines where the nearest point is a vertex.
function bendDistance(r, at, x, z, d) {
  const { cum } = geomOf(r), i = cum.indexOf(at);
  if (i <= 0 || i === cum.length-1) return d;
  const [a,b] = r.p[i];
  const side = k => Math.abs((x-a)*(r.p[k][1]-b) - (z-b)*(r.p[k][0]-a)) /
    (Math.abs(cum[k]-at) || 1);
  return Math.max(d*MITER, side(i-1), side(i+1));
}

// A kerbside crown may shade the road. Only the trunk, its collision
// circle and its lean at vehicle height need to clear the asphalt.
// Horizon billboards have a broad opaque foot instead of a separate stem.
export function inTreeRoad(plan, t, s, terrain, ground) {
  const { x, z } = t;
  if (plan.bay && blocksBay(t,t.stand ? t.radius : treeReach(s))) return true;
  const stem = t.stand ? t.radius * .5 : s.sp === SP.SHRUB ? s.rx :
    Math.max(s.rt, trunkRadius(s.sp, s.rx)) + Math.min(3, s.ht) * Math.sin(s.lean) + .06;
  const gap = t.wild ? Math.max(stem, 1.2) : stem;
  const flare = t.stand ? t.radius : s.sp === SP.SHRUB ? 1.45*s.rx :
    1.85*(SPECIES[s.sp]?.tau ?? 0)*s.rx + 3*Math.sin(s.lean);
  for (const { j, ring, radius } of plan.pads) {
    if ((x-j.x)**2 + (z-j.z)**2 > (radius+gap)**2) continue;
    if (!pointInPolygon(x,z,ring) && ringDistance(ring,x,z,gap) >= gap) continue;
    const deck = j.members ? clusterDeckY(j,x,z,terrain) : junctionDeckY(j,x,z,terrain);
    const tip = t.stand ? t.base + t.height * 1.17 : (ground?.heightAt(x,z) ?? 0) + treeTop(s);
    if (tip >= deck - .55) return true;
  }
  const hit = plan.hit;
  for (const { r, half, bay, box, width, margin, tips } of plan.roads) {
    // Both render tiers and the late-tile pass know the crown radius.
    // The flared model is wider than its capped collision cylinder.
    const foot = margin ? margin + Math.max(gap,flare) : gap;
    const spread = r.br ? Math.max(foot, t.stand ? t.radius : treeReach(s)) : foot;
    const reach = width + spread;
    if (x < box[0]-reach || x > box[2]+reach || z < box[1]-reach || z > box[3]+reach) continue;
    if (tips) for (const tip of tips)
      if ((x-tip.x)**2 + (z-tip.z)**2 <= (tip.radius+foot)**2) return true;
    const at = nearestSeg(r, x, z, reach, hit);
    if (hit.d === Infinity) continue;
    const limit = half + (bay ? bayAt(r, at, hit.e) : 0);
    const distance = r.p.length > 2 && hit.d >= limit + foot ? bendDistance(r,at,x,z,hit.d) : hit.d;
    const edge = distance - limit;
    if (edge >= spread) continue;
    if (!r.br) return true;
    // A real span has air under it. Use the same arclength and the same
    // clamped planting height as the rendered tree, including on a ramp.
    const base = t.stand ? t.base : (ground?.heightAt(x,z) ?? 0);
    const deck = bridgeDeckHeight(r, at, terrain) + capOffset(r, at, x, z, terrain)
      + (r.d ? LAYER_Y.road : LAYER_Y.footway);
    const rise = deck - base;
    const top = t.stand ? t.height * 1.17 : treeTop(s);
    if (top < rise - (r.d ? .55 : .25)) continue;
    if (t.stand || edge < foot + Math.max(0, rise) * Math.sin(s.lean)) return true;
    // The trunk can stand beside a bridge while its crown cuts through
    // the slab from the side. Leave high crowns above the parapet alone.
    if (rise > 0 && rise + 1 > s.h * SPECIES[s.sp].b - .12 * s.ry) return true;
  }
  return false;
}

// A late tile can open a road to traffic several frames before the
// replacement mesh is ready. Compact just the old crown batch so the
// existing scene and TreeSolids switch together. The normal build will
// subsequently fit the verge, tree pits and newly surveyed positions.
export function trimRoadBatch(plan, src, terrain) {
  const { a, col, n, fold, gx, gy, gz } = src;
  const f = col instanceof Float32Array ? 255 : 1;
  const t = {}, s = {}, ground = { heightAt: () => t.y };
  let keep = 0;
  for (let i = 0; i < n; i++) {
    const o = 16*i, c = 3*i;
    s.rx = Math.hypot(a[o],a[o+1],a[o+2]) / fold;
    if (s.rx > 0) {
      s.sp = tagSpecies(Math.round(col[c]*f), Math.round(col[c+2]*f));
      s.ry = Math.hypot(a[o+4],a[o+5],a[o+6]) / fold;
      const g = groundOf(s.sp) / fold;
      t.x = gx + a[o+12] - g*a[o+4];
      t.y = gy + a[o+13] - g*a[o+5];
      t.z = gz + a[o+14] - g*a[o+6];
      s.lean = Math.atan2(Math.hypot(a[o+4],a[o+6]),a[o+5]);
      s.cy = s.ht = s.ry * groundOf(s.sp);
      s.h = s.cy + s.ry;
      s.rt = trunkRadius(s.sp,s.rx);
      if (inTreeRoad(plan,t,s,terrain,ground)) continue;
    }
    if (i !== keep) {
      a.copyWithin(keep*16,o,o+16);
      col.copyWithin(keep*3,c,c+3);
    }
    keep++;
  }
  return keep;
}
