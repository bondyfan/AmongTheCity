// Look ahead without moving the world streamer or loading any meshes.
// The overview omits slip roads, minor roads and direction. It can select
// tile files for a long trip, but only their drivable ways can guide a car.
import { readMap } from './mapcodec.js';
import { withRoadPatches } from './roadpatches.js';
import { workTurn } from './tilework.js';

// Pardubice to Ostrava takes 70 files. The old 40-file window ended at
// Olomouc even with a complete overview. Give a connected corridor a larger
// budget than a speculative search without an overview route.
const LOCAL_LIMIT = 40;
const CORRIDOR_LIMIT = 192;
const pause = () => globalThis.scheduler?.yield?.() ?? new Promise(r => setTimeout(r, 0));

// Use the streamer's queue so a GPS insert cannot interleave with a sliced
// eviction. Never hold the turn across a fetch or decode.
async function run(steps) {
  const finish = await workTurn(pause);
  try {
    let start = performance.now();
    for (const _ of steps) {
      if (performance.now() - start < 5) continue;
      await pause();
      start = performance.now();
    }
  } finally { finish(); }
}

function corridor(city, x, z, dest, coarse) {
  const size = city.tile, wanted = new Map();
  const startX = Math.floor(x / size), startZ = Math.floor(z / size);
  const endX = Math.floor(dest.x / size), endZ = Math.floor(dest.z / size);
  const near = (t, tx, tz) => Math.abs(t.tx - tx) <= 1 && Math.abs(t.tz - tz) <= 1;
  const far = Math.hypot(x - dest.x, z - dest.z) > 3 * size;
  const via = far && coarse?.route(x, z, dest.x, dest.z);
  const limit = via ? CORRIDOR_LIMIT : LOCAL_LIMIT;
  const margin = far ? size / 16 : size / 4;
  // Sample even straight legs: overview vertices can be several tiles apart.
  for (const [bx, bz] of [...(via?.pts ?? []), [dest.x, dest.z]]) {
    const n = Math.max(1, Math.ceil(Math.hypot(bx - x, bz - z) / (size / 10)));
    for (let i = 0; i <= n; i++) {
      const u = x + (bx - x) * i / n, v = z + (bz - z) * i / n;
      for (let tx = Math.floor((u - margin) / size); tx <= Math.floor((u + margin) / size); tx++)
        for (let tz = Math.floor((v - margin) / size); tz <= Math.floor((v + margin) / size); tz++) {
          const t = city.tileAt(tx, tz);
          if (!t?.f || t.state || wanted.has(t)) continue;
          // Both ends need local access roads, including neighbouring tiles.
          wanted.set(t, !via || near(t, startX, startZ) || near(t, endX, endZ));
          if (wanted.size === limit) return wanted;
        }
    }
    x = bx; z = bz;
  }
  return wanted;
}

// A former through tile can become the new pin. Refresh it before snapping
// so that its driveways and parking entrances are available.
const keep = (wanted, t, data) => wanted?.has(t) && (!wanted.get(t) || data.full);

export class RoadTiles {
  constructor(nav) {
    this.nav = nav;
    this.extra = new Map();
  }

  known(x, z) {
    const { city } = this.nav;
    const t = city.tileAt(Math.floor(x / city.tile), Math.floor(z / city.tile));
    return t && (t.state >= 2 || this.extra.get(t)?.full === true);
  }

  // When the real tile arrives its smoothed ways replace the preview,
  // including the station, hospital and any other runtime adjustments.
  *replace(t, roads) {
    const data = this.extra.get(t);
    if (data) {
      this.extra.delete(t);
      yield* this.nav.releaseSteps(data);
    }
    yield* this.nav._growSteps(roads);
  }

  *add(t, data, signal) {
    if (signal.aborted || t.state) return;
    this.extra.set(t, data);
    yield* this.nav._growSteps(data.roads, false);
  }

  *prune(wanted) {
    const roads = [];
    for (const [t, data] of this.extra) {
      if (keep(wanted, t, data)) continue;
      this.extra.delete(t);
      for (const r of data.roads) roads.push(r);
    }
    if (roads.length) yield* this.nav.releaseSteps({ roads });
  }

  clear() {
    this.controller?.abort();
    this.wanted = null;
    if (!this.extra.size) { this.pending = null; return; }
    const cleanup = this.pending = run(this.prune(null)).finally(() => {
      if (this.pending === cleanup) this.pending = null;
      if (this.nav.destination) this.nav._changed = true;
    });
  }

  request(x, z, dest, retry) {
    const nav = this.nav;
    const wanted = corridor(nav.city, x, z, dest, nav.coarse);
    // Completing a batch triggers a new search. Do not retry its failed
    // files immediately just because other files in the batch succeeded.
    if ((this.pending || !retry) && this.wanted?.size === wanted.size &&
        [...wanted].every(([t, full]) => this.wanted.get(t) === full)) return;
    this.controller?.abort();
    this.wanted = wanted;
    const { signal } = this.controller = new AbortController();
    this.pending = this.load(wanted, signal).finally(() => {
      if (!signal.aborted) this.pending = null;
    });
  }

  async load(wanted, signal) {
    const nav = this.nav;
    // A quick clear and re-select can need a file still being removed.
    // Finish that removal before checking what is already in memory.
    if (this.pending) await this.pending;
    if (signal.aborted) return;
    let changed = [...this.extra].some(([t, data]) => !keep(wanted, t, data));
    if (changed) await run(this.prune(wanted));
    for (const [t, local] of wanted) {
      if (signal.aborted) return;
      if (t.state || this.extra.has(t)) continue;
      try {
        const response = await fetch(t.f, { signal, priority: 'low' });
        if (!response.ok) continue;
        const data = await readMap(response, t.f);
        if (data.tx !== t.tx || data.tz !== t.tz || signal.aborted || t.state) continue;
        // Avoid indexing every car park on long trips. Keep residential
        // and unclassified links, which carry through traffic near Olomouc.
        // As the trip gets shorter, only refresh tiles approaching a snap.
        const full = local || wanted.size <= LOCAL_LIMIT;
        const roads = withRoadPatches(data.roads ?? [], t.tx, t.tz, (t.slot + 1) * (1 << 20))
          .filter(r => r.d === 1 && (full || r.t !== 'service'));
        await run(this.add(t, { roads, full, water: data.water, waterways: data.waterways }, signal));
        changed = true;
      } catch (error) {
        if (!signal.aborted) console.warn('[navigation] missing roads:', t.f, error.message);
      }
    }
    if (changed && !signal.aborted) nav._changed = true;
  }
}
