// Feed the same shoreline to both maps without introducing a second
// physical water surface on top of the ocean.
import { readFileSync,writeFileSync } from 'node:fs';
import { gunzipSync,gzipSync } from 'node:zlib';
import { encodeMap } from '../lib/encode-map.mjs';
import { decodeMap } from '../../js/mapcodec.js';

const root=process.argv[2], file=root+'/pack/overview.atc';
const overview=decodeMap(gunzipSync(readFileSync(file)));
overview.water=JSON.parse(readFileSync(root+'/water.json','utf8'));
const bytes=encodeMap(overview,4800);
if(JSON.stringify(decodeMap(bytes))!==JSON.stringify(overview)) throw Error('Invalid shoreline');
writeFileSync(file,gzipSync(bytes));

const manifest=root+'/pack/manifest.json';
const frame=JSON.parse(readFileSync(manifest));
const beaches=JSON.parse(readFileSync(root+'/beaches.json'));
for(const t of frame.tiles) {
  const local=beaches.filter(o=>Math.floor(o[3][0]/4800)===t.tx && Math.floor(o[3][1]/4800)===t.tz);
  if(!local.length) continue;
  const path=root+'/pack/tiles/'+t.tx+'_'+t.tz+'.atc';
  const tile=decodeMap(gunzipSync(readFileSync(path)));
  const before=tile.green.length;
  tile.green=tile.green.filter(f=>f.t!=='beach');
  for(const o of local) tile.green.push({o,t:'beach'});
  t.n+=tile.green.length-before;
  const data=encodeMap(tile,4800);
  if(JSON.stringify(decodeMap(data))!==JSON.stringify(tile)) throw Error('Invalid beach '+path);
  writeFileSync(path,gzipSync(data));
}
writeFileSync(manifest,JSON.stringify(frame));
