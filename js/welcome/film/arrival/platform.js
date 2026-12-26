import { definitions, local, prepare, worldAt } from '../../../station-layout.js';

const station = prepare(definitions.find(s => s.name === 'Pardubice hl. n.'));

// Straight portions of the seven through platform tracks, in station metres.
// Knots from the CZ rail ways. This also works before Trains has chained the
// ways into routes. Positive side means the platform is south of the train.
const paths = [
  [6,  1, [[-188.11,16.465], [-9.47,16.793], [125.35,16.396]]],
  [7, -1, [[-160.12,30.508], [-9.18,31.29], [143.65,31.133]]],
  [5, -1, [[-141.09,6.923], [-9.76,7.297], [125.46,6.892]]],
  [4,  1, [[-131.25,-6.376], [-120.16,-6.898], [-10.04,-7.001], [89.78,-6.997]]],
  [9, -1, [[-129.73,49.704], [-8.69,50.584], [64.82,50.414], [238.15,50.247]]],
  [3, -1, [[-142.74,-10.747], [-125.76,-11.687], [-107.66,-12.049], [-10.14,-11.8], [67.88,-11.86], [86.28,-11.728]]],
  [8,  1, [[-159.63,35.3], [-8.98,35.987], [177.06,36.266]]],
].map(([number, side, points]) => ({
  number, side,
  at(u) {
    let i = 1;
    while (i < points.length - 1 && u > points[i][0]) i++;
    const [a,v] = points[i-1], [b,w] = points[i];
    return v + (w-v) * (u-a) / (b-a);
  },
}));

export function point(u, y, v) {
  const { x, z } = worldAt(station, u, v);
  return [x, y, z];
}

// Check every car, including a tail still in the station. Also reserve the
// head's next few seconds of route, following switches instead of extending
// its heading. New services normally spawn at least 500 m from the player.
export function freeTrack(trains, current, remaining) {
  let busy = 0;
  function mark(x, z) {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return;
    const { u,v } = local(station, x, z);
    if (u < -184 || u > 169) return;
    for (const track of paths) {
      if (Math.abs(track.at(u) - v) < 3.2) busy |= 1 << track.number;
    }
  }
  for (const t of trains ?? []) {
    mark(t.x, t.z);
    for (const car of t.cars ?? []) {
      const p = car.mesh?.position ?? car.frame;
      if (p) mark(p.x, p.z);
    }
    const r = t.route;
    if (!r?.cum || !r.pts || !t.dir || Math.abs(t.x - station.x) > 500) continue;
    const reach = 20 + (Math.abs(t.speed) + 3) * remaining;
    for (let i = t.seg ?? 0; i >= 0 && i < r.pts.length; i += t.dir) {
      if ((r.cum[i] - t.s) * t.dir > reach) break;
      mark(...r.pts[i]);
    }
  }
  const free = track => !(busy & (1 << track.number));
  return current && free(current) ? current : paths.find(free);
}

// The rail grade is independent of platforms. On a cold tile, CityWorld
// still returns the sleeper height, 4 cm below the running surface.
// Cache the profile at two-metre intervals to avoid a full surface query
// under both bogies of all seven coaches on every single frame.
export function railPath(track, ground, railHead) {
  const heights = new Map();
  function height(u) {
    if (!heights.has(u)) {
      const p = worldAt(station, u, track.at(u));
      heights.set(u, railHead?.(p.x,p.z) ?? ground(p.x,p.z)+.04);
    }
    return heights.get(u);
  }
  return u => {
    const a = 2 * Math.floor(u / 2);
    const y = height(a) + (height(a+2) - height(a)) * (u-a) / 2;
    return point(u, y, track.at(u));
  };
}
