// Obstacles near the ortho survey. Keep whole footprints on tile seams.
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeMap } from '../../js/mapcodec.js';

const layers = ['buildings', 'roads', 'rails', 'barriers', 'paved', 'water'];
const site = Object.fromEntries(layers.map(name => [name, []]));
for (const key of ['0_-1', '0_-2']) {
  const tile = decodeMap(gunzipSync(readFileSync('public/data/regions/cz/tiles/'+key+'.atc')));
  for (const layer of layers) for (const f of tile[layer]) {
    const pts = f.o ?? f.p;
    if (pts?.some(([x,z]) => x>=1100 && x<=4400 && z>=-5200 && z<=-2900)) site[layer].push(f);
  }
}
writeFileSync(process.argv[2]+'/site.json', JSON.stringify(site));
