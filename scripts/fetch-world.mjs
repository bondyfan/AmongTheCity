// National map data refresh. One country extract avoids duplicate ways on
// regional boundaries. Stage and verify the entire package before replacing
// the previous version. Never clear the JSON regression fixtures.
import { mkdirSync, existsSync, statSync, createWriteStream, unlinkSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const root = 'data/regions/cz';
const OSM_DIR = root+'/osm';
const RAW_DIR = root+'/raw';
const GRID_DIR = root+'/source';
const target = 'public/data/regions/cz';
const OUT_DIR = root+'/stage-'+Date.now();
if (process.env.ATC_REGION && process.env.ATC_REGION!=='cz') throw Error('Czech extract only');
const UA = 'AmongTheCity-dev/0.5 (three.js game prototype; contact: bondyfanfrankwild@gmail.com)';
const REGIONS = ['czech-republic'];
const BASE = 'https://download.geofabrik.de/europe';

const refresh = process.argv.includes('--refresh');
mkdirSync(OSM_DIR, { recursive: true });

async function download(region) {
  const file = `${OSM_DIR}/${region}.osm.pbf`;
  if (existsSync(file) && !refresh) {
    console.log(`  ${region}: have it (${(statSync(file).size / 1e6).toFixed(0)} MB)`);
    return;
  }
  const url = `${BASE}/${region}-latest.osm.pbf`;
  process.stdout.write(`  ${region}: downloading … `);
  // Geofabrik answers -latest with a 302 to the dated file, and fetch follows
  // redirects by default. A partial file left behind by a dropped connection
  // would break the parser in a confusing way, so write to a temp name and
  // only move it into place once the body is complete.
  //
  // And it RATE-LIMITS: seven extracts back to back earned a 503 on the last
  // one, which killed the whole pipeline after twenty minutes of downloads that
  // had already succeeded. A 503 is the server asking us to wait, so wait —
  // four tries with a widening gap, and only a real failure is fatal.
  const tmp = `${file}.part`;
  const { renameSync, existsSync: exists } = await import('node:fs');
  let lastErr = null;
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      await pipeline(Readable.fromWeb(res.body), createWriteStream(tmp));
      renameSync(tmp, file);
      console.log(`${(statSync(file).size / 1e6).toFixed(0)} MB`);
      return;
    } catch (err) {
      lastErr = err;
      if (exists(tmp)) unlinkSync(tmp);
      if (attempt === 4) break;
      const wait = attempt * 20;
      process.stdout.write(`${err.message}, retrying in ${wait}s … `);
      await new Promise((r) => setTimeout(r, wait * 1000));
    }
  }
  throw new Error(`${region}: ${lastErr.message} after 4 tries`);
}

console.log('extracts:');
for (const r of REGIONS) {
  try { await download(r); } catch (err) {
    console.error(`\n${err.message}`);
    const tmp = `${OSM_DIR}/${r}.osm.pbf.part`;
    if (existsSync(tmp)) unlinkSync(tmp);
    process.exit(1);
  }
}

const step = (script, extra={}) => {
  const r = spawnSync(process.execPath, ['--max-old-space-size=4096','scripts/'+script+'.mjs'], {
    stdio:'inherit', env:{...process.env, OSM_DIR, RAW_DIR, GRID_DIR, OUT_DIR, ...extra}
  });
  if (r.status!==0) throw r.error || Error(script+' exited '+r.status);
};
step('split-extracts');
step('fetch-ipr');
step('fetch-places',{OUT_DIR:GRID_DIR});
step('fetch-cz-heights',{OUT_DIR:GRID_DIR});
const FILL_DIR = root+'/edge-'+Date.now();
step('fetch-edge-heights',{FILL_DIR});
step('pack-heights',{FILL_DIR});
step('import-country',{
  PLACES_FILE:GRID_DIR+'/places.json',GROUND_DIR:'public/data/ground',
  BASE_MANIFEST:existsSync(target+'/manifest.json') ? target+'/manifest.json' : 'public/data/manifest.json',
});
const {renameSync} = await import('node:fs');
const previous = root+'/previous-'+Date.now();
if (existsSync(target)) renameSync(target,previous);
try { renameSync(OUT_DIR,target); }
catch (error) {
  if (existsSync(previous)) renameSync(previous,target);
  throw error;
}
console.log('Verified Czech data in',target);
