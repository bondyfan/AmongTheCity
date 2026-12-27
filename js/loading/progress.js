// Fixed shares of the boot work. Only completed work advances each share.
// Concurrent work (in particular the GPU and the people bank) may finish in
// either order. Terrain updates can temporarily invalidate completed chunks.
const weights = {
  people: 24, code: 8, graphics: 8, manifest: 4, tiles: 6,
  scene: 8, terrain: 8, chunks: 20, roads: 10, ready: 3,
};

export function bootProgress() {
  const work = new Map();
  let finished = false;
  function value() {
    return finished ? 100 : Math.min(99, Math.floor([...work.values()].reduce((a,b) => a+b, 0)));
  }
  function step(name, done = 1, total = 1) {
    if (!finished && Object.hasOwn(weights, name) && total > 0 && Number.isFinite(done / total)) {
      const completed = weights[name] * Math.min(1, done / total);
      work.set(name, Math.max(work.get(name) || 0, completed));
    }
    return value();
  }
  return { step, value, complete() { finished = true; return value(); } };
}

// Map viewBox in the game's local metric projection, centred at the station.
export function marker(x, z) {
  const left = (435.4 + x * .00164) / 800;
  const top = (185.2 + z * .00164) / 455.9;
  return left >= 0 && left <= 1 && top >= 0 && top <= 1 ? { left, top } : null;
}

// A road may run beyond the outer edge of the requested height grids even
// in the Czech world. CityWorld._pickBake will do no further work until a
// new grid arrives. Do not treat failed fetches or older grades as settled.
export function settledSurvey(terrain) {
  if (!terrain._loads || terrain._pending?.size || !terrain.grids.size) return false;
  for (const [key, grid] of terrain.grids) {
    if (!grid) return false;
    if (terrain._conformed?.has(key)) continue;
    if (terrain._conformTried?.get(key) !== terrain._loads) return false;
  }
  return true;
}
