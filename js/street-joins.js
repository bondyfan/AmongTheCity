// Local streets are graded per way. A join has to be known before those
// profiles are fitted, even if a map simplification dropped a vertex or
// the two halves of the street are stored in separate tiles.
import { inScope as corridor } from './corridorgeom.js';
import { CHUNK } from './config.js';

export const localStreet = r => r.d && !r.l && !r.br && !r.tunnel && !r.rb && !r._dipChain && !r._portal && !corridor(r);

// Two streets end together within the width of a survey line, but the
// crossing street runs uninterrupted past them. Recover its station on the
// existing segment, without bending the centreline or changing route lengths.
export function throughSegment(node, grid, size) {
  const { x, z, arms } = node;
  if (arms.length !== 2 || !arms.every(a => a.end && localStreet(a.r))) return;
  const tolerance = .45;
  let best = tolerance, match;
  const x1 = Math.floor((x+tolerance)/size), z1 = Math.floor((z+tolerance)/size);
  for (let u = Math.floor((x-tolerance)/size); u <= x1; u++) {
    for (let v = Math.floor((z-tolerance)/size); v <= z1; v++) {
      for (const seg of grid.get(u+','+v) ?? []) {
        const { r, ax, az, bx, bz, L, i } = seg;
        if (L < 8 || r === arms[0].r || r === arms[1].r || !localStreet(r)) continue;
        const dx = (bx-ax)/L, dz = (bz-az)/L;
        const offset = (x-ax)*dx + (z-az)*dz;
        const d = Math.abs((x-ax)*dz - (z-az)*dx);
        if (d >= best || offset < 4 || L-offset < 4) continue;
        // A transverse join, with one arm on each side. Do not turn nearby
        // parallel lanes or a hairpin into a crossroads.
        const side = ({r, i}) => {
          const [u,v] = i ? r.p.at(-2) : r.p[1];
          return ((u-x)*dz - (v-z)*dx) / Math.hypot(u-x,v-z);
        };
        if (!(side(arms[0]) * side(arms[1]) < -.5)) continue;
        best = d;
        match = { r, i, end:false, offset };
      }
    }
  }
  if (match) arms.push(match);
}

// The index lists the entire way in the cell at its endpoint. The two
// halves can arrive in either order. Use the same two-arm pin as a split
// inside one tile, so normal profile invalidation and release apply.
export function* joinStreetEnds(city, roads) {
  const changedHomes = new Set();
  let n = 0;
  for (const r of roads) {
    if ((++n & 255) === 0) yield;
    if (!localStreet(r) || !(r._len >= r.w)) continue;
    for (const i of [0, r.p.length-1]) {
      if ((i ? r._de1 : r._de0) === undefined) continue;
      const [x,z] = r.p[i];
      const key = Math.floor(x/CHUNK) + ',' + Math.floor(z/CHUNK);
      const s = i ? r._len : 0;
      if (r._pins?.some(p => p.s === s && !p.node._ovl)) continue;
      for (const other of city.chunkIndex.get(key)?.roads ?? []) {
        if (other === r || other.t !== r.t || !localStreet(other) || !(other._len >= other.w)) continue;
        const j = other.p[0][0] === x && other.p[0][1] === z ? 0 : other.p.length-1;
        if (other.p[j][0] !== x || other.p[j][1] !== z || (j ? other._de1 : other._de0) === undefined) continue;
        const t = j ? other._len : 0;
        if (other._pins?.some(p => p.s === t && !p.node._ovl)) continue;
        const node = { x, z, arms:[{r, i, s, end:true}, {r:other, i:j, s:t, end:true}] };
        for (const a of node.arms) {
          (a.r._pins ??= []).push({s:a.s, node});
          a.r._prof = undefined;
          a.r[a.i ? '_de1' : '_de0'] = 0;
          // The ribbon is built in its home chunk, possibly far from here.
          if (a.r._home) changedHomes.add(a.r._home);
        }
        break;
      }
    }
  }
  return changedHomes;
}

// A track sharing a surveyed node with a street really does join it.
// The ordinary proximity blend has to fade out for paths on another
// level. Applied to these approaches it can leave a ledge over the walk.
const approaches = new WeakMap();
export function noteTrackEnd(way, end, node) {
  if (!node || way.br || way.l || way.tunnel) return;
  let road;
  for (const { r } of node.arms) {
    if (localStreet(r) && (!road || r.w > road.w)) road = r;
  }
  if (!road) return;
  let pair = approaches.get(way);
  if (!pair) approaches.set(way, pair = []);
  pair[end] = road;
}

export function fitTrackEnds(way, profile, terrain, grade, nearest) {
  const pair = approaches.get(way);
  if (!pair || !profile) return profile;
  const { n, ds, gx, gz } = profile;
  const y = profile.y.slice();
  let ready = profile.ready;
  for (let i = 0; i < n; i++) {
    // When the two approaches overlap on a short track, crossfade the
    // targets along its length so that the middle has no step.
    const u = i/(n-1);
    let sum = 0, weight = 0, influence = 0;
    for (let end = 0; end < 2; end++) {
      const r = pair[end];
      const along = (end ? n-1-i : i)*ds;
      if (!r || along >= 56) continue;
      const { d, s } = nearest(r, gx[i], gz[i]);
      const outside = Math.max(0, d - (r.w + way.w)/2 - 2);
      if (outside >= 18) continue;
      const target = grade(r, s, terrain);
      if (target == null) continue;
      if (!r._prof?.ready) ready = false;
      // Let the tread clear the kerb blend before climbing back to the
      // hillside. A diagonal approach needs more run than a square one.
      const t = Math.max(0, (along-14)/42, outside/18);
      const blend = 1-t*t*(3-2*t);
      const w = pair[0] && pair[1] ? blend*(end ? u : 1-u) : blend;
      sum += w*target;
      weight += w;
      influence = Math.max(influence,blend);
    }
    if (weight) y[i] += (sum/weight-y[i]) * influence;
  }
  return { ...profile, y, ready };
}
