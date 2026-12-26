// Offline POI audit. Use atc-heavy for the map scan. With --print, emit
// stations.js on stdout for review after changing a region's survey.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeMap } from '../js/mapcodec.js';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run using atc-heavy');
const root=new URL('../public/',import.meta.url);
const result=[
  '// Named public stations from public/data/regions/*/tiles (OpenStreetMap).',
  '// Verify with scripts/police-stations.mjs. Recheck the POI, footprint and door on arrival.',
  'export const stations = {',
];
const types={
  cz:/obvodní oddělení|místní oddělení|policejní stanice|\bOOP\b|\bMOP\b/i,
  mahe:/police station/i,
  'be-liege':/^(Commissariat|Police de (?!la Route)|Police locale de)/i,
  'us-cape':/police (station|department|precinct)/i,
};
for (const [region,publicOffice] of Object.entries(types)) {
  const manifest=JSON.parse(readFileSync(new URL('data/regions/'+region+'/manifest.json',root)));
  const entries=[];
  let count=0;
  for (const tile of manifest.tiles) {
    const bytes=readFileSync(new URL(tile.f,root));
    const data=manifest.format==='ATC1'?gunzipSync(bytes):bytes;
    if (!data.includes('police')) continue;
    const map=manifest.format==='ATC1'?decodeMap(data):JSON.parse(data);
    for (const poi of map.pois??[]) {
      if (poi.t!=='police') continue;
      count++;
      if (poi.p && publicOffice.test(poi.n)) entries.push([...poi.p,poi.n]);
    }
  }
  console.error(region,entries.length,'of',count);
  if (!entries.length) continue;
  result.push("  '"+region+"': [");
  entries.sort((a,b)=>a[0]-b[0]);
  for (const [x,z,n] of entries) result.push('    ['+x+', '+z+', '+JSON.stringify(n)+'],');
  result.push('  ],');
}
const source=[...result,'};',''].join('\n');
if (process.argv.includes('--print')) process.stdout.write(source);
else if (source!==readFileSync(new URL('../js/police-station/stations.js',import.meta.url),'utf8'))
  throw Error('The station list differs from the survey. Review --print.');
