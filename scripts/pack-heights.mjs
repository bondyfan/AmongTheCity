// Data-only conversion. Verify the reader on every grid, including nodata.
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { gzipSync, gunzipSync } from 'node:zlib';
import { heightsFromBytes } from '../js/mapgrid.js';
import { wantedTiles, TILE } from './lib/world-area.mjs';

const { GRID_DIR, OUT_DIR, FILL_DIR } = process.env;
if (!GRID_DIR || !OUT_DIR || GRID_DIR===OUT_DIR) throw Error('Set separate GRID_DIR and OUT_DIR');
const n=TILE/20+1;
function predict(src) {
  const result=Buffer.alloc(src.length), g=new Int16Array(src.buffer,src.byteOffset,n*n);
  for (let i=0; i<g.length; i++) {
    const left=i%n ? g[i-1] : 0;
    const up=i>=n ? g[i-n] : 0;
    const corner=i>=n && i%n ? g[i-n-1] : 0;
    const d=(g[i]-left-up+corner)<<16>>16;
    const v=(d<<1)^(d>>15);
    result[i]=v&255;
    result[g.length+i]=v>>>8;
  }
  return result;
}
for (const layer of ['terrain','canopy']) {
  mkdirSync(OUT_DIR+'/'+layer,{recursive:true});
  let bytes=0,raw=0,missing=0;
  for (const [x,z] of wantedTiles()) {
    const key='/'+layer+'/'+x+'_'+z;
    const base=FILL_DIR && existsSync(FILL_DIR+key+'.bin') ? FILL_DIR : GRID_DIR;
    if (!existsSync(base+key+'.bin')) { missing++; continue; }
    const src=readFileSync(base+key+'.bin');
    if (src.length !== (layer==='terrain'?2*n*n:(TILE/10+1)**2)) throw Error('Invalid grid '+key);
    const packed=gzipSync(layer==='terrain'?predict(src):src,{level:6});
    const check=gunzipSync(packed);
    if (!src.equals(layer==='terrain'?Buffer.from(heightsFromBytes(check,n).buffer):check)) throw Error(key);
    writeFileSync(OUT_DIR+key+'.atg',packed);
    raw+=src.length; bytes+=packed.length;
  }
  console.log({layer,raw,bytes,missing});
  if (missing && !process.argv.includes('--partial')) process.exitCode=1;
}
