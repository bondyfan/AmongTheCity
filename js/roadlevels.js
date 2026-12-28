// A way is indexed by the box of its centreline. Its asphalt can continue
// several metres into the next cell, even when that cell has no ways at all.
// Keep these lookups separate from the graph and mesh ownership lists.
import { CHUNK, LAYER_Y } from './config.js';
import { chunkKey, JUNCTIONS, bridgeDeckHeight, roadGradeY, junctionHull, clusterHull, junctionDeckY, clusterDeckY, pointInPolygon } from './geo.js';
import { geomOf } from './corridorgeom.js';
import { nearestSeg } from './roadsegments.js';
import { localStreet } from './street-joins.js';
import { motorTrack } from './forest-track.js';

const empty = { roads: [], rails: [], paved: [] };
const borders = new WeakMap();
const margin = 16; // widest half carriageway plus a lay-by

// A driveway can end over the side of another ribbon with no shared
// node. Its round tip and the last corners then stand above the downhill
// lane. Keep the end below that lane, easing back to its own level outside.
// Read only the other centreline, never another fitted end.
const endNear = {};
export function streetEndY(city, r, s, x, z, y, terrain) {
  if (r._de0 == null && r._de1 == null) return y;
  const dist = Math.min(r._de0 != null ? s : Infinity, r._de1 != null ? r._len-s : Infinity);
  if (dist >= 10 || !localStreet(r) || !city?.chunkIndex || !terrain) return y;
  const cell = surfaceCell(city,x,z);
  if (!cell) return y;
  let low = y;
  for (const o of cell.roads) {
    if (o === r || !localStreet(o)) continue;
    const half = o.w/2, reach = half + 3;
    const b = bounds(o);
    if (x < b[0]-reach || x > b[2]+reach || z < b[1]-reach || z > b[3]+reach) continue;
    const at = nearestSeg(o,x,z,reach,endNear);
    if (endNear.d >= reach || at < half || o._len-at < half) continue;
    const outside = endNear.d - half;
    const grade = roadGradeY(o,at,terrain);
    if (grade == null) continue;
    const delta = y - grade - LAYER_Y.road;
    if (delta <= 0 || delta > 2) continue;
    const t = Math.max(0, outside/3, (dist-6)/4, (delta-1.6)/.4);
    low = Math.min(low, y - (delta+.025)*(1-t*t*(3-2*t)));
  }
  return low;
}

// Where a ramp joins a ring on a bridge, three round end caps meet.
// Flat discs extend a shelf half a road width across the downhill side.
// Continue the local grade through each disc, for mesh, feet and tyres.
export function capOffset(r, s, x, z, terrain) {
  if (!terrain) return 0;
  const split = s < .01 ? r._prof?.cap0 : s > r._len - .01 ? r._prof?.cap1 : null;
  if (split) {
    const end = s < .01 ? r.p[0] : r.p.at(-1);
    const along = (x - end[0]) * split[0] + (z - end[1]) * split[1];
    return along > 0 ? along * split[2] : -along * split[3];
  }
  // A trimmed span no longer draws a full end disc. The landing owns the
  // area beyond the abutment. Use its grade there for feet and tyres too,
  // but only on the same storey and only inside the actual landing.
  if ((r.br || r._abut?.length) && r.d && !r.rb && !r._prof?.bankedEntry) {
    const end = s < r._len*.5 ? 0 : r._len;
    const dist = Math.abs(s-end), trim = end ? r._j1 : r._j0;
    // At a tile seam the span can still have a round dead-end cap after
    // stitching. Its outer half must follow the actual descending approach.
    if (r.br && !trim && dist < .01 && (end ? r._de1 : r._de0) != null) {
      const link = end ? r._ap1 : r._ap0;
      if (link?.road?.d) {
        const at = nearestSeg(link.road, x, z, link.road.w/2 + .35, endNear);
        if (Number.isFinite(endNear.d) && Math.abs(at - link.at) <= r.w/2 + .35) {
          const y = roadGradeY(link.road, at, terrain);
          const start = roadGradeY(link.road, link.at, terrain);
          if (y != null && start != null) return Math.min(0, y - start);
        }
      }
    }
    if (dist < trim-.01 && (r.br ? dist <= .01 : r._abut.some(u => Math.abs(u-end)<.01))) {
      // Endpoint buckets travel with a mesh job, while _pins stay local.
      // Compare arm identity too, since the same point may have several levels.
      const pt=end ? r.p.at(-1) : r.p[0];
      const bucket=JUNCTIONS.get(chunkKey(pt[0],pt[1]));
      if (!bucket) return 0;
      for (const node of bucket) {
        if (node._ring || node._ovl || !node.arms.some(a => a.r===r && Math.abs(a.s-end)<.01)) continue;
        const cl=node._cluster;
        const ring=cl ? clusterHull(cl) : junctionHull(node);
        if (!ring || !pointInPolygon(x,z,ring)) continue;
        const y=cl ? clusterDeckY(cl,x,z,terrain) : junctionDeckY(node,x,z,terrain);
        const road=r.br ? bridgeDeckHeight(r,s,terrain) : roadGradeY(r,s,terrain);
        if (!Number.isFinite(road)) continue;
        const delta=y+.012-road;
        if (Math.abs(delta)<.45) return delta;
      }
    }
  }
  if (!(r.rb || r._prof?.bankedEntry)) return 0;
  const L = r._len ?? geomOf(r).L;
  if (s > 0.01 && s < L - 0.01) return 0;
  const start = s < 0.01, at = start ? 0 : L;
  if (!r.br && !r._abut?.some(d => Math.abs(d - at) < 0.01)) return 0;
  const p = r.p, a = start ? p[0] : p.at(-1), b = start ? p[1] : p.at(-2);
  const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
  const span = Math.min(L, r.w / 2);
  if (!len || !(span > 0)) return 0;
  const sample = r.br ? bridgeDeckHeight : roadGradeY;
  const y0 = sample(r, at, terrain), y1 = sample(r, start ? span : L - span, terrain);
  if (y0 == null || y1 == null) return 0;
  return ((x - a[0]) * dx + (z - a[1]) * dz) / len * (y1 - y0) / span;
}

function extend(list, neighbour, rail, x, z) {
  let result = list;
  for (const r of neighbour) {
    if (!r.p || (!rail && !r.br && !r.d && !motorTrack(r))) continue;
    const reach = rail ? 2.6 : r.w / 2 + (r._bays ? 3.95 : 1.5);
    const box = bounds(r);
    if (box[2] + reach < x || box[0] - reach > x + CHUNK ||
        box[3] + reach < z || box[1] - reach > z + CHUNK || result.includes(r)) continue;
    if (result === list) result = list.slice();
    result.push(r);
  }
  return result;
}

export function bounds(r) {
  if (r._sbb) return r._sbb;
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (const [x, z] of r.p) {
    if (x < a) a = x;
    if (z < b) b = z;
    if (x > c) c = x;
    if (z > d) d = z;
  }
  return (r._sbb = [a, b, c, d]);
}

export function surfaceCell(city, x, z) {
  const i = Math.floor(x / CHUNK), j = Math.floor(z / CHUNK);
  const index = city.chunkIndex, own = index.get(i + ',' + j);
  const u = x - i * CHUNK, v = z - j * CHUNK;
  const dx = u < margin ? -1 : u > CHUNK - margin ? 1 : 0;
  const dz = v < margin ? -1 : v > CHUNK - margin ? 1 : 0;
  if (!dx && !dz) return own;
  const a = dx && index.get((i + dx) + ',' + j);
  const b = dz && index.get(i + ',' + (j + dz));
  const c = dx && dz && index.get((i + dx) + ',' + (j + dz));
  if (!a && !b && !c) return own;
  const side = (dx + 1) * 3 + dz + 1;
  let memo = own && borders.get(own);
  const last = memo?.[side];
  // Tile append, release or reload can change either the array or its length.
  if (last && last.cell.paved === own.paved && matches(last[0], own) && matches(last[1], a) &&
      matches(last[2], b) && matches(last[3], c)) return last.cell;
  let roads = own?.roads ?? empty.roads, rails = own?.rails ?? empty.rails;
  for (const cell of [a, b, c]) {
    if (cell?.roads?.length) roads = extend(roads, cell.roads, false, i * CHUNK, j * CHUNK);
    if (cell?.rails?.length) rails = extend(rails, cell.rails, true, i * CHUNK, j * CHUNK);
  }
  const cell = { roads, rails, paved: own?.paved ?? empty.paved, local: own ?? empty };
  if (own) {
    if (!memo) borders.set(own, memo = []);
    const entry = [own, a, b, c].map(s => [s?.roads, s?.roads?.length, s?.rails, s?.rails?.length]);
    entry.cell = cell;
    memo[side] = entry;
  }
  return cell;
}

function matches(s, cell) {
  return s[0] === cell?.roads && s[1] === cell?.roads?.length &&
    s[2] === cell?.rails && s[3] === cell?.rails?.length;
}

// Limit the whole line of sight, including a deck between the lens and the
// subject. Work from the actual smoothed pose so there is no frame of clipping
// while the boom swings. The camera can recover at the usual follow rate.
const near = {};
export function underBridgeY(world, tx, ty, tz, lens) {
  let y = lens.y;
  if (y <= ty) return y;
  const dx = lens.x - tx, dz = lens.z - tz, span = Math.hypot(dx, dz);
  const samples = Math.ceil(span / 1.5) || 1;
  const x0 = Math.min(tx, lens.x), z0 = Math.min(tz, lens.z);
  const x1 = Math.max(tx, lens.x), z1 = Math.max(tz, lens.z);
  const i1 = Math.floor((x1 + margin) / CHUNK), j1 = Math.floor((z1 + margin) / CHUNK);
  for (let i = Math.floor((x0 - margin) / CHUNK); i <= i1; i++) {
    for (let j = Math.floor((z0 - margin) / CHUNK); j <= j1; j++) {
      const cell = world.city.chunkIndex.get(i + ',' + j);
      if (!cell) continue;
      for (let rail = 0; rail < 2; rail++) {
        const ways = rail ? cell.rails : cell.roads;
        if (!ways) continue;
        for (const r of ways) {
          if (!r.br) continue;
          const box = bounds(r), reach = (rail ? 2.6 : r.w / 2) + 1;
          if (box[2] + reach < x0 || box[0] - reach > x1 ||
              box[3] + reach < z0 || box[1] - reach > z1) continue;
          for (let k = samples; k > 0; k--) {
            const t = k / samples;
            const s = nearestSeg(r, tx + dx * t, tz + dz * t, reach, near);
            if (near.d >= reach) continue;
            const deck = bridgeDeckHeight(r, s, world.terrain);
            // Allow for the underside of the deck and the camera near plane.
            const lid = deck - (rail ? 1.35 : 1);
            if (lid > ty) y = Math.min(y, ty + (lid - ty) / t);
          }
        }
      }
    }
  }
  return y;
}
