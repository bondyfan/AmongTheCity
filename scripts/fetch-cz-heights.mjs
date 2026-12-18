// Download the native CZ grid in small batches. One DMR sample grid
// supplies both layers. The old individual fetchers remain useful for repairs.
import { existsSync, mkdirSync, writeFileSync, renameSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { load, decode } from 'lerc';
import { wantedTiles, TILE, lonOf, latOf, REGION } from './lib/world-area.mjs';

const root = process.env.OUT_DIR;
if (!root || REGION !== 'cz') throw Error('Set OUT_DIR to the Czech import directory');
for (const name of ['terrain','canopy']) mkdirSync(root + '/' + name, {recursive:true});
const grid = TILE / 10;
const blocks = new Map();
const path = (layer,x,y) => root + '/' + layer + '/' + x + '_' + y + '.bin';
for (const [x,y] of wantedTiles()) {
  if (existsSync(path('terrain',x,y)) && existsSync(path('canopy',x,y))) continue;
  const key = Math.floor(x/5) + ',' + Math.floor(y/4);
  if (!blocks.has(key)) blocks.set(key,[]);
  blocks.get(key).push([x,y]);
}
await load();
const queue = [...blocks.values()];
let count = 0, failures = 0;
async function raster(layer,x,y,w,h) {
  const box = [lonOf(x*TILE-5),latOf((y+h)*TILE+5),lonOf((x+w)*TILE+5),latOf(y*TILE-5)]
    .map(v=>v.toFixed(8)).join(',');
  const width = w*grid+1, height = h*grid+1;
  const url = 'https://ags.cuzk.gov.cz/arcgis2/rest/services/'+layer+'/ImageServer/exportImage'
    +'?bbox='+box+'&bboxSR=4326&imageSR=4326&size='+width+','+height
    +'&adjustAspectRatio=false&format=lerc&compressionTolerance=0.05&pixelType=F32'
    +'&interpolation=RSP_BilinearInterpolation&f=image';
  for(let n=0;;n++) {
    try {
      const r = await fetch(url,{signal:AbortSignal.timeout(90000)});
      if (r.status===429) await sleep(1000*(Number(r.headers.get('Retry-After')) || 45));
      if (!r.ok) throw Error('HTTP '+r.status);
      const d = decode(await r.arrayBuffer());
      if (d.width!==width || d.height!==height) throw Error('Unexpected image dimensions');
      const pixels = d.pixels[0];
      if (d.mask) for(let i=0;i<d.mask.length;i++) if (!d.mask[i]) pixels[i]=NaN;
      return pixels;
    } catch (e) {
      if (n>=3) throw e;
      console.warn('retry',layer,x,y,n,e.message,e.cause?.message??'');
      await sleep(1500*2**n);
    }
  }
}
function store(path, bytes) {
  if (existsSync(path)) return;
  writeFileSync(path+'.part',bytes);
  renameSync(path+'.part',path);
}
async function processBlock(list) {
  const xs=list.map(p=>p[0]), ys=list.map(p=>p[1]), x=Math.min(...xs), y=Math.min(...ys);
  const w=Math.max(...xs)-x+1, h=Math.max(...ys)-y+1, stride=w*grid+1;
  const dem=await raster('dmr5g',x,y,w,h);
  const dsm=await raster('dmp',x,y,w,h);
  for(const [tx,tz] of list) {
    const off=(tx-x)*grid+(tz-y)*grid*stride;
    const heights=Buffer.alloc(2*(grid/2+1)**2), plants=Buffer.alloc((grid+1)**2);
    let at=0, b=0;
    for(let j=0;j<=grid;j++) for(let i=0;i<=grid;i++) {
      const k=off+j*stride+i, t=dem[k], s=dsm[k], ok=t>=-500 && t<=2500;
      if (!(i&1) && !(j&1)) heights.writeInt16LE(ok?Math.round(t*10):-32768,2*at++);
      plants[b++]=ok && s>=-500 && s<=2600 ? Math.max(0,Math.min(254,Math.round((s-t)*4))) : 255;
    }
    store(path('terrain',tx,tz),heights);
    store(path('canopy',tx,tz),plants);
    count++;
  }
}
async function take() {
  while(queue.length) {
    const list=queue.shift();
    try { await processBlock(list); }
    catch (e) { failures++; console.error('failed', list[0], e.message); }
    console.log(new Date().toISOString(),count, 'tiles, remaining blocks',queue.length);
    await sleep(300);
  }
}
console.log('ČÚZK DMR 5G + DMP',queue.length,'blocks');
await Promise.all([take(),take(),take()]);
if(failures) process.exitCode=1;
