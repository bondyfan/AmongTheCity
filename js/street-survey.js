// A coarse bare-earth raster can sample the bottom of a small excavation
// beside a junction. Bicubic sampling then pulls different arms metres
// apart. Estimate the continuous street surface from the rim for grading
// only. The earthworks, buildings and open ground keep the original raster.
const MAX_CELLS = 25;
const MIN_DROP = 35; // decimetres
const MAX_RIM_RANGE = 25;
const MAX_DEPTH = 120;
const RIM_MARGIN = 16;
const MIN_STEP = 10;
const NO_DATA = -32768;

// A row of low samples can be a tunnel approach or a cutting between
// retaining walls. For an extended hollow require a two-dimensional floor.
function narrow(cells, n) {
  if (cells.size < 3) return false;
  for (const j of cells) {
    if (cells.has(j + 1) && cells.has(j + n) && cells.has(j + n + 1)) return false;
  }
  return true;
}

// Require a steep edge AND a closed, nearly level rim. Follow diagonals too:
// an opening, even one cell wide, can be a cutting. Never assume a basin
// ends at the edge of a tile. The input need not have loaded neighbours.
export function streetGrid(g, n) {
  let out = g;
  const offsets = [-1, 1, -n, n, -n-1, -n+1, n-1, n+1];
  const cells = new Set();
  for (let i = n + 1; i < g.length - n - 1; i++) {
    const h = g[i];
    const high = Math.max(g[i-1], g[i+1], g[i-n], g[i+n]);
    if (high - h < MIN_DROP || h === NO_DATA || out[i] !== h) continue;
    const col = i % n;
    if (!col || col === n-1) continue;
    // Leave room for ordinary crossfall on the upper side of the break.
    const limit = high - RIM_MARGIN;
    // On a mountain nearly every cell can pass the drop test. Look for
    // the opposite bank before walking a component on an open slope.
    const step = g[i-1] === high ? 1 : g[i+1] === high ? -1 : g[i-n] === high ? n : -n;
    const end = i + step * MAX_CELLS;
    let k = i + step;
    while (k !== end && g[k] < limit && g[k] >= high - MAX_DEPTH) k += step;
    if (!(g[k] >= limit && Math.abs(g[k]-high) <= MAX_RIM_RANGE)) continue;
    let low = h, top = h, rimLow = Infinity, rimHigh = -Infinity;
    cells.clear();
    cells.add(i);
    for (const j of cells) {
      if (j < n || j >= g.length-n || !(j % n) || j % n === n-1 || cells.size > MAX_CELLS) {
        cells.clear();
        break;
      }
      for (const d of offsets) {
        const a = g[j+d];
        if (a < limit) {
          cells.add(j+d);
          low = Math.min(low, a);
          top = Math.max(top, a);
        } else {
          rimLow = Math.min(rimLow, a);
          rimHigh = Math.max(rimHigh, a);
        }
      }
    }
    if (!cells.size || rimHigh - rimLow > MAX_RIM_RANGE || rimLow - low < MIN_DROP ||
        rimHigh - low > MAX_DEPTH || rimLow - top < MIN_STEP || narrow(cells, n)) continue;
    if (out === g) out = g.slice();
    // Harmonic interpolation continues a sloping plane across the missing
    // samples and cannot overshoot the rim.
    const heights = new Map();
    for (const j of cells) heights.set(j, (rimLow + rimHigh) / 2);
    const at = j => heights.get(j) ?? g[j];
    for (let pass = 0; pass < 24; pass++) {
      let delta = 0;
      for (const j of cells) {
        const y = (at(j-1) + at(j+1) + at(j-n) + at(j+n)) / 4;
        delta = Math.max(delta, Math.abs(y - at(j)));
        heights.set(j, y);
      }
      if (delta < 0.001) break;
    }
    for (const j of cells) out[j] = Math.round(at(j));
  }
  return out;
}

const grids = new WeakMap(), views = new WeakMap();
const street = new Set(['secondary','tertiary','residential','service','unclassified',
  'living_street','pedestrian','footway','cycleway','tram']);

export function streetSurvey(way, survey) {
  if (!survey.grids || survey.res !== 20 || !street.has(way.t) || way.br || way.l || way.tunnel ||
      way._dipChain || way._portal || way._abut?.length || way._pins?.some(p => p.node._xing)) return survey;
  let view = views.get(survey);
  if (!view) {
    const get = key => {
      const g = survey.grids.get(key);
      if (!g) return g;
      let adjusted = grids.get(g);
      if (!adjusted) grids.set(g, adjusted = streetGrid(g, survey.n));
      return adjusted;
    };
    view = Object.create(survey, { grids: { value: { get, has: k => survey.grids.has(k) } } });
    views.set(survey, view);
  }
  return view;
}
