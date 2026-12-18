// ---- OSM → game-format processor, region edition ----
// build-city.mjs grew a bigger sibling: the playable world is the D11 corridor
// from Prague to Hradec Králové and down to Pardubice, split by
// scripts/split-extracts.mjs into 4.8 km raw tiles (data/raw-region/<tx>_<tz>.json).
// (Tiles downloaded by the older fetch-region.mjs, one Overpass response each,
// are read exactly the same way — see FIRST-VERTEX TILE OWNERSHIP below.)
// This script splits each response back into the layers build-city.mjs read
// from separate raw files — the per-layer SELECT predicates below mirror the
// fetch query clauses one-to-one, so a feature lands in exactly the layers it
// would have in the single-city pipeline (an element may feed several layers,
// e.g. a natural=water way that is also a waterway centerline — that matches
// how it would have appeared in several raw files). Output:
//   public/data/tiles/<tx>_<tz>.json   — pardubice.json format + "signals":[[x,z],…]
//   public/data/manifest.json          — { origin, mPerLat, mPerLon, tile, tiles:[{tx,tz,f,n}] }
// `f` is the tile URL relative to the app root (like CITY_DATA_URL), `n` its
// feature count. Tiles with zero features are neither written nor listed, so
// the runtime never fetches empty region corners.
//
// FIRST-VERTEX TILE OWNERSHIP: Overpass `out geom` returns FULL geometry for
// every element intersecting the tile bbox, so a way crossing a border shows
// up in BOTH tiles' raw files. The runtime does NOT dedupe across tiles —
// each tile's copy would get its own _id yet share one _home chunk, i.e. the
// feature would render twice. So each feature is kept ONLY by the tile that
// contains its FIRST stored vertex, mirroring geo.js' _home rule (which picks
// the render chunk from the first vertex — note processRoads may reverse p
// for oneway=-1, so ownership is tested AFTER that). First vertices outside
// the fetched grid (ways poking in from beyond the region) are clamped onto
// the grid so nothing is orphaned. The rule is deterministic and independent
// of which raw files currently exist, which makes the script safely
// RE-RUNNABLE while the download is still going: missing raw tiles are just
// skipped, and their features appear once their own raw file lands.
//
// Usage: node scripts/build-region.mjs

import { readdirSync, readFileSync, writeFileSync, mkdirSync, existsSync, unlinkSync } from 'node:fs';
import { ORIGIN, OFFSET, M_PER_LAT, M_PER_LON, TILE, tileWanted, wantedTiles, REGION } from './lib/world-area.mjs';
import { buildRoutes } from './lib/routes.mjs';
import { extractTile, IPR, PHOTO, OV, overview, urbanRuns, collectOverview,
  waterBounds, px, pz, simplify, ROAD } from './lib/osm-features.mjs';

// ---------- run: every raw tile on disk ----------
// Driven by the directory, not by a rectangle: the world's shape lives in
// world-area.mjs and a partially-finished split is simply a smaller world.
// Dry runs point RAW_DIR/OUT_DIR at a scratch directory; production uses both
// defaults, which are the paths the game and the deploy actually read.
// `--tiles=-1,-1 0,-2` rebuilds just those, so an extraction change can be
// measured on one tile before it is let loose on all 342.
const ONLY = (process.argv.find((a) => a.startsWith('--tiles=')) ?? '')
  .slice(8).split(/\s+/).filter(Boolean);
const RAW_DIR = process.env.RAW_DIR || 'data/raw-region';
const OUT_DIR = process.env.OUT_DIR || 'public/data';
// The URL the game fetches OUT_DIR's files by (a tile's `f`, the routes dir):
// data/ for the Czech world, data/regions/<id>/ for another (js/regions.js).
const URL_DIR = process.env.URL_DIR || 'data/';
// Another region (ATC_REGION) writes into its own folder or not at all: the
// Czech world in public/data is the deployed game.
if (REGION !== 'cz' && (!process.env.OUT_DIR || /(^|\/)public\/data\/?$/.test(OUT_DIR)
    || !process.env.RAW_DIR || !process.env.URL_DIR)) {
  console.error(`ATC_REGION=${REGION} needs its own RAW_DIR, OUT_DIR and URL_DIR (got ${RAW_DIR}, ${OUT_DIR}, ${URL_DIR})`);
  process.exit(1);
}
mkdirSync(`${OUT_DIR}/tiles`, { recursive: true });
const manifestTiles = [];
const totals = { buildings: 0, roads: 0, rails: 0, water: 0, waterways: 0,
  green: 0, paved: 0, trees: 0, pois: 0, venues: 0, signals: 0, signs: 0, crossings: 0, power: 0,
  furniture: 0, calming: 0, barriers: 0 };
const joined = { inside: 0, beside: 0, taken: 0 };
let emitted = 0, empty = 0, bytes = 0;

const rawTiles = readdirSync(RAW_DIR)
  .map(f => /^(-?\d+)_(-?\d+)\.json$/.exec(f))
  .filter(Boolean)
  .map(m => [+m[1], +m[2]])
  .sort((a, b) => (a[1] - b[1]) || (a[0] - b[0]));

{
  // With --tiles, the manifest must still describe the WHOLE world: skipping a
  // tile has to keep its existing manifest entry, or a partial rebuild ships a
  // manifest of two tiles and unloads the other 340 from under the game.
  const prevManifest = (() => {
    try { return JSON.parse(readFileSync(`${OUT_DIR}/manifest.json`, 'utf8')).tiles ?? []; }
    catch { return []; }
  })();
  for (const [tx, tz] of rawTiles) {
    if (ONLY.length && !ONLY.includes(tx + ',' + tz)) {
      const prev = prevManifest.find((t) => t.tx === tx && t.tz === tz);
      if (prev) manifestTiles.push(prev);
      continue;
    }
    const rawFile = `${RAW_DIR}/${tx}_${tz}.json`;
    const raw = JSON.parse(readFileSync(rawFile, 'utf8'));
    const tile = extractTile(raw, tx, tz, joined);
    let n = 0;
    for (const key of Object.keys(totals)) { n += tile[key].length; totals[key] += tile[key].length; }
    if (!n) { empty++; continue; } // bare corner — nothing to stream, keep it off the manifest
    collectOverview(tile);
    const json = JSON.stringify(tile);
    writeFileSync(`${OUT_DIR}/tiles/${tx}_${tz}.json`, json);
    const wb = waterBounds(tile.water);
    manifestTiles.push({ tx, tz, f: `${URL_DIR}tiles/${tx}_${tz}.json`, n, ...(wb ? { wb } : {}) });
    bytes += json.length;
    emitted++;
  }
}

// ---------- public transport routes (scripts/lib/routes.mjs) ----------------
// A line is not a tile's property: it is collected for the whole world by the
// splitter (data/raw-region/_routes.json) and written here as one small file
// per OWNER tile, public/data/routes/<tx>_<tz>.json. Each manifest entry then
// lists, in `rt`, the files holding a route that passes through that tile,
// which is how the runtime finds every line near the player from the manifest
// alone. Always rebuilt whole, also under --tiles: routes do not follow the
// tile list, and a stale `rt` would point the game at lines that moved.
const ROUTES_DIR = `${URL_DIR}routes/`;
let routeStats = null, routesKept = null;
{
  const rawFile = `${RAW_DIR}/_routes.json`;
  const dir = `${OUT_DIR}/routes`;
  if (existsSync(rawFile)) {
    mkdirSync(dir, { recursive: true });
    for (const f of readdirSync(dir)) if (f.endsWith('.json')) unlinkSync(`${dir}/${f}`);
    for (const t of manifestTiles) delete t.rt;
    const { files, tileIndex, stats } = buildRoutes(JSON.parse(readFileSync(rawFile, 'utf8')), {
      px, pz, simplify, TILE, tileWanted, roadClass: (v) => !!ROAD[v],
    });
    let rbytes = 0, biggest = 0;
    for (const [k, f] of files) {
      const json = JSON.stringify(f);
      writeFileSync(`${dir}/${k}.json`, json);
      rbytes += json.length;
      if (json.length > biggest) biggest = json.length;
    }
    for (const t of manifestTiles) {
      const set = tileIndex.get(t.tx + '_' + t.tz);
      if (set) t.rt = [...set].sort();
    }
    routeStats = { ...stats, files: files.size, sizeMB: +(rbytes / 1e6).toFixed(2), biggestKB: Math.round(biggest / 1e3) };
  } else {
    // NO COLLECTED RELATIONS ON THIS MACHINE. _routes.json is 25 MB and is not
    // in git, while public/data/routes IS, and is what production serves. A
    // builder that answered "no input" by emptying that directory and dropping
    // every `rt` would take the lines of the whole world out of the game on the
    // first rebuild from a fresh clone, the same accident that cut overview.json
    // down to two tiles. The lines depend on the relations and the world grid
    // only, never on a tile, so what is on disk is still right: leave the files
    // alone and carry each tile's `rt` over from the manifest being replaced.
    let prev = null;
    try { prev = JSON.parse(readFileSync(`${OUT_DIR}/manifest.json`, 'utf8')); } catch { /* a first build */ }
    if (prev?.routes) {
      const rtOf = new Map();
      for (const t of prev.tiles ?? []) if (t.rt) rtOf.set(t.tx + '_' + t.tz, t.rt);
      let n = 0;
      for (const t of manifestTiles) {
        const rt = rtOf.get(t.tx + '_' + t.tz);
        if (rt) { t.rt = rt; n++; } else delete t.rt;
      }
      routesKept = { dir: prev.routes, tiles: n };
    }
  }
}

writeFileSync(`${OUT_DIR}/manifest.json`, JSON.stringify({
  origin: ORIGIN, ...(REGION !== 'cz' ? { region: REGION, offset: OFFSET } : {}),
  mPerLat: +M_PER_LAT.toFixed(1), mPerLon: +M_PER_LON.toFixed(1),
  tile: TILE, ...(routeStats ? { routes: ROUTES_DIR } : routesKept ? { routes: routesKept.dir } : {}), tiles: manifestTiles,
}));

overview.urban = urbanRuns();
const ovJson = JSON.stringify({
  origin: ORIGIN, mPerLat: +M_PER_LAT.toFixed(1), mPerLon: +M_PER_LON.toFixed(1), cell: OV.cell, ...overview,
});
// A --tiles run has only seen the tiles it rebuilt, and its overview is a
// sketch of those alone. Writing that out replaced the map of the whole world
// with the map of two tiles: the committed overview.json went from 9.9 MB to
// 32 kB that way, twice (31 July and 7 August), and the world map lost every
// road outside Pardubice until the next full build. A partial run leaves the
// file alone.
if (ONLY.length) console.log('overview.json: kept as it is (a --tiles run sees only part of the world)');
else {
  writeFileSync(`${OUT_DIR}/overview.json`, ovJson);
  console.log(`overview.json: ${overview.roads.length} roads, ${overview.rails.length} rails, `
    + `${overview.water.length} water, ${overview.green.length} woods, ${overview.urban.length} built-up runs`
    + `, ${(ovJson.length / 1e6).toFixed(2)} MB`);
}

if (IPR) console.log(`IPR Praha: ${IPR.used.toLocaleString()} buildings took their storeys`
  + ' and roof from the city survey (datový podklad © IPR Praha)');
else console.log('IPR Praha: data/ipr-buildings.json absent — Prague keeps the OSM guess'
  + ' (run: node scripts/fetch-ipr.mjs)');

const wanted = wantedTiles().length;
console.log(`${rawTiles.length} raw tiles read of ${wanted} the world wants`
  + ` → ${emitted} emitted, ${empty} empty`);
console.log(`venues: ${joined.inside.toLocaleString()} landed inside a footprint, `
  + `${joined.beside.toLocaleString()} in a doorway beside one, `
  + `${joined.taken.toLocaleString()} buildings took a real OSM name from them`);
console.log({ ...totals, sizeMB: +(bytes / 1e6).toFixed(2) });
if (routeStats) console.log('routes:', routeStats);
else console.log(`routes: ${RAW_DIR}/_routes.json absent, `
  + (routesKept ? `the route files and the rt of ${routesKept.tiles} tiles kept as they are` : 'no lines written')
  + ' (to rebuild them: node scripts/split-extracts.mjs --routes-only)');
if (PHOTO) console.log(`roof photo: ${PHOTO.sampled.toLocaleString()} roofs read off the aerial photo`
  + ' (Podkladová data ČÚZK)');
