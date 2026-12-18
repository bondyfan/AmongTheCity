// Convert a complete split OSM extract directly to streamable ATC1 data.
// Input is read-only. Work in a fresh staging directory, verify before switching.
import { readFileSync, writeFileSync, readdirSync, mkdirSync, existsSync } from 'node:fs';
import { gzipSync, gunzipSync } from 'node:zlib';
import { ORIGIN, OFFSET, M_PER_LAT, M_PER_LON, TILE, tileWanted, wantedTiles, REGION } from './lib/world-area.mjs';
import { extractTile, OV, overview, urbanRuns, collectOverview, waterBounds,
  px, pz, simplify, ROAD } from './lib/osm-features.mjs';
import { buildRoutes } from './lib/routes.mjs';
import { encodeMap } from './lib/encode-map.mjs';
import { decodeMap } from '../js/mapcodec.js';

const { RAW_DIR, OUT_DIR, PLACES_FILE, BASE_MANIFEST, GROUND_DIR } = process.env;
if (!RAW_DIR || !OUT_DIR || !PLACES_FILE || RAW_DIR === OUT_DIR) throw Error('Set RAW_DIR, PLACES_FILE and OUT_DIR');
const url = 'data/regions/' + REGION + '/';
const frame = { origin:ORIGIN, mPerLat:+M_PER_LAT.toFixed(1), mPerLon:+M_PER_LON.toFixed(1) };
const read = f => JSON.parse(readFileSync(f,'utf8'));
const base = BASE_MANIFEST ? read(BASE_MANIFEST) : {tiles:[]};
if (base.tile && (base.tile!==TILE || base.origin.lat!==ORIGIN.lat || base.origin.lon!==ORIGIN.lon))
  throw Error('Cannot reuse slots from another projection');
const keyOf = (x,z) => x+'_'+z;
const slots = new Map(base.tiles.map((t,i)=>[keyOf(t.tx,t.tz),i]));
const coords = [...wantedTiles()].sort(([x,z],[a,b])=>
  (slots.get(keyOf(x,z))??Infinity)-(slots.get(keyOf(a,b))??Infinity) || z-b || x-a);
for (const [x,z] of coords)
  if (!existsSync(RAW_DIR+'/'+keyOf(x,z)+'.json')) throw Error('Missing input '+keyOf(x,z));
const totals={}, tiles=[], sizes={};
for(const name of ['tiles','routes']) mkdirSync(OUT_DIR+'/'+name,{recursive:true});

function write(name, obj) {
  const json=JSON.stringify(obj);
  const bytes=encodeMap(JSON.parse(json),TILE);
  const packed=gzipSync(bytes,{level:6});
  if (JSON.stringify(decodeMap(gunzipSync(packed)))!==json) throw Error('ATC1 mismatch '+name);
  writeFileSync(OUT_DIR+'/'+name+'.atc',packed);
  const row=sizes[name.split('/')[0]]??={json:0, gzip:0, packed:0};
  row.json+=Buffer.byteLength(json);
  row.gzip+=gzipSync(json,{level:6}).length;
  row.packed+=packed.length;
}
for (const [tx,tz] of coords) {
  const key=keyOf(tx,tz);
  const tile=extractTile(read(RAW_DIR+'/'+key+'.json'),tx,tz);
  let n=0;
  for (const [layer,features] of Object.entries(tile)) if (Array.isArray(features)) {
    n+=features.length;
    totals[layer]=(totals[layer]??0)+features.length;
  }
  if (n >= 1<<20) throw Error('Tile identifier overflow '+key);
  collectOverview(tile);
  write('tiles/'+key,tile);
  const wb=waterBounds(tile.water);
  tiles.push({tx,tz,f:url+'tiles/'+key+'.atc',n,...(wb?{wb}:{})});
  if (tiles.length%100===0) console.log(new Date().toISOString(),tiles.length,totals.buildings);
}
const {files,tileIndex}=buildRoutes(read(RAW_DIR+'/_routes.json'),{
  px,pz,simplify,TILE,tileWanted,roadClass:v=>!!ROAD[v]
});
for (const [key, file] of files) write('routes/'+key,file);
for (const t of tiles) {
  const keys=tileIndex.get(keyOf(t.tx,t.tz));
  if (keys) t.rt=[...keys].sort();
}
overview.urban=urbanRuns();
write('overview',{...frame,cell:OV.cell,...overview});
// Night lights only need three integers per row, never the navigation graph.
write('lights',{runs:overview.urban.map(({o})=>[o[0][0]/OV.cell,o[0][1]/OV.cell,o[1][0]/OV.cell]),cell:OV.cell});
const places=read(PLACES_FILE);
write('places',places);
const ground=GROUND_DIR ? readdirSync(GROUND_DIR).filter(f=>/^-?\d+_-?\d+\.bin$/.test(f))
  .map(f=>f.slice(0,-4).replace('_',',')).sort() : [];
const manifest=JSON.stringify({...frame,region:REGION,offset:OFFSET,tile:TILE,format:'ATC1',
  routes:url+'routes/',grids:url,ground,tiles});
writeFileSync(OUT_DIR+'/manifest.json',manifest);
console.log(JSON.stringify({country:REGION,count:tiles.length,empty:tiles.filter(t=>!t.n).length,
  ...totals,places:places.places.length,routeFiles:files.size,sizes,manifest:manifest.length}));
