import { nearestSeg } from './roadsegments.js';

// A runway is hard standing for player vehicles but never part of the street
// graph. Keep explicitly soft strips (including grass club fields) as surveyed.
export function airPavement(r) {
  return (r.t === 'runway' || r.t === 'taxiway' || r.t === 'taxilane' ||
    (r.t === 'airstrip' && (r.s === 'asphalt' || r.s === 'concrete'))) &&
    r.s !== 'grass' && r.s !== 'dirt' && r.s !== 'gravel' && r.s !== 'unpaved';
}

export const hardRunway = r => (r.t === 'runway' || r.t === 'airstrip') && airPavement(r);

// A squared-off runway ends at its threshold, unlike a round street cap.
export function beyondThreshold(r, x, z) {
  const { dx, dz, reverse } = r._runway;
  const a = r.p[0], b = r.p.at(-1), sign = reverse ? -1 : 1;
  return sign * ((x - a[0]) * dx + (z - a[1]) * dz) < -1e-5 ||
    sign * ((x - b[0]) * dx + (z - b[1]) * dz) > 1e-5;
}

// OSM can split a single strip into several ways and even reverse the last
// one. Give touching sections a common metre scale without changing the map,
// way IDs or the taxi routing graph. Only plain numbers go to mesh workers.
const neighbours = new WeakMap();
export function linkRunways(ways, taxiways) {
  for (const taxi of taxiways) neighbours.set(taxi, ways);
  const ends = new Map();
  const key = (r, p) => (r.ref ?? '') + ':' + p[0] + ',' + p[1];
  for (const r of ways) {
    for (const p of [r.p[0], r.p.at(-1)]) {
      const k = key(r, p);
      if (!ends.has(k)) ends.set(k, []);
      ends.get(k).push(r);
    }
  }
  const done = new Set();
  for (const first of ways) {
    if (done.has(first)) continue;
    const chain = [{ r: first, reverse: false }];
    done.add(first);
    for (const front of [true, false]) {
      let r = first, p = front ? r.p[0] : r.p.at(-1);
      for (;;) {
        const neighbours = ends.get(key(r, p));
        if (neighbours.length !== 2) break;
        const next = neighbours.find(w => !done.has(w));
        if (!next) break;
        const fromStart = next.p[0][0] === p[0] && next.p[0][1] === p[1];
        const section = { r: next, reverse: front === fromStart };
        if (front) chain.unshift(section);
        else chain.push(section);
        done.add(next);
        r = next;
        p = fromStart ? r.p.at(-1) : r.p[0];
      }
    }
    const length = chain.reduce((sum, s) => sum + s.r._len, 0);
    const start = chain[0], end = chain.at(-1);
    const a = start.r.p.at(start.reverse ? -1 : 0), b = end.r.p.at(end.reverse ? 0 : -1);
    // A common cross-section keeps the edges welded through survey kinks.
    const span = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (!span) continue;
    const dx = (b[0] - a[0]) / span, dz = (b[1] - a[1]) / span;
    const ref = /^(\d{1,2})[LRC]?\/(\d{1,2})[LRC]?$/.exec(first.ref);
    const angle = ref ? Number(ref[1]) * Math.PI / 18 : 0;
    const flip = ref && (b[0] - a[0]) * Math.sin(angle) - (b[1] - a[1]) * Math.cos(angle) < 0;
    const near = ref ? ref[flip ? 2 : 1].padStart(2, '0') : '';
    const far = ref ? ref[flip ? 1 : 2].padStart(2, '0') : '';
    let station = 0;
    for (const { r, reverse } of chain) {
      r._runway = { length, near, far, dx, dz, reverse, offset: station + (reverse ? r._len : 0) };
      station += r._len;
    }
  }
}

// A taxiway's rounded end can overlap the runway by half its width. Blend
// the approach into the runway grade before the join, once per profile.
// The resulting samples are shared by the wheels and the mesh workers.
export function taxiProfile(way, profile, terrain, grade) {
  const strips = neighbours.get(way);
  if (!strips || !profile?.gx || way.br) return profile;
  const hit = {};
  let adjusted = profile;
  for (let i = 0; i < profile.n; i++) {
    const x = profile.gx[i], z = profile.gz[i];
    let best = 16, target, ready;
    for (const r of strips) {
      if (r.br) continue;
      const reach = (r.w + way.w) / 2;
      const station = nearestSeg(r, x, z, reach + 16, hit);
      if (hit.d - reach >= best) continue;
      const y = grade(r, station, terrain);
      if (y == null) continue;
      best = hit.d - reach;
      target = y;
      ready = r._prof?.ready;
    }
    if (target == null) continue;
    if (adjusted === profile) adjusted = { ...profile, y: profile.y.slice() };
    if (!ready) adjusted.ready = false;
    const t = Math.max(0, best / 16);
    const join = target - .025;
    adjusted.y[i] = join + (profile.y[i] - join) * t * t * (3 - 2 * t);
  }
  return adjusted;
}
