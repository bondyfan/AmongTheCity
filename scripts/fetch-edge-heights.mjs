// Terrarium terrain from the Mapzen archive on AWS Open Data. Use only in
// gaps of a national survey. A country without a survey can use this for its
// entire grid. Cache the source tiles and keep the original rasters intact.
import { readFileSync, writeFileSync, mkdirSync, existsSync, renameSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { TILE, wantedTiles, lonOf, latOf } from './lib/world-area.mjs';
import { decodePNG } from './lib/png.mjs';

const {GRID_DIR, FILL_DIR} = process.env;
if (!GRID_DIR || !FILL_DIR || GRID_DIR===FILL_DIR) throw Error('Set separate GRID_DIR and FILL_DIR');
for (const name of ['cache','terrain','canopy']) mkdirSync(FILL_DIR+'/'+name,{recursive:true});
const zoom=11, size=256*(2**zoom), n=TILE/20+1;
const key=(x,y)=>x+'_'+y;
const missing=-32768;
function source(tx,tz) {
  const name=GRID_DIR+'/terrain/'+key(tx,tz)+'.bin';
  if (!existsSync(name)) return new Int16Array(n*n).fill(missing);
  const bytes=readFileSync(name);
  if (bytes.length!==2*n*n) throw Error('Invalid terrain '+name);
  return new Int16Array(bytes.buffer,bytes.byteOffset,n*n);
}
const u=x=>size*(lonOf(x)/360+0.5)-0.5;
const v=z=>size*(1-Math.asinh(Math.tan(latOf(z)*Math.PI/180))/Math.PI)/2-0.5;
const path=k=>FILL_DIR+'/cache/'+zoom+'_'+k+'.png';
const inputs=new Map(), work=[];
for (const [tx,tz] of wantedTiles()) {
  if (!source(tx,tz).includes(missing)) continue;
  const keys=[];
  for(let a=Math.floor(u(tx*TILE)/256);a<=Math.floor((u((tx+1)*TILE)+1)/256);a++)
    for(let b=Math.floor(v(tz*TILE)/256);b<=Math.floor((v((tz+1)*TILE)+1)/256);b++){
      const k=key(a,b);
      keys.push(k);
      if(!existsSync(path(k))) inputs.set(k,[a,b]);
    }
  work.push({tx,tz,keys});
}
const queue=[...inputs];
async function fetchNext() {
  while(queue.length) {
    const [k,[x,y]]=queue.pop();
    for(let attempt=0;;attempt++) {
      try {
        const res=await fetch('https://s3.amazonaws.com/elevation-tiles-prod/terrarium/'+zoom+'/'+x+'/'+y+'.png',
          {signal:AbortSignal.timeout(30000)});
        if (!res.ok) throw Error('HTTP '+res.status);
        const b=Buffer.from(await res.arrayBuffer());
        const img=decodePNG(b);
        if (img.w!==256||img.h!==256) throw Error('Wrong terrain tile dimensions');
        writeFileSync(path(k)+'.tmp',b);
        renameSync(path(k)+'.tmp',path(k));
        if (queue.length%50===0) console.log('Remaining',queue.length);
        break;
      } catch(err) {
        if (attempt>=4) throw err;
        await sleep(2000*2**attempt);
      }
    }
  }
}
console.log(work.length,'grids',inputs.size,'source images');
await Promise.all(Array.from({length:4},fetchNext));
let filled=0;
for(const {tx,tz,keys} of work) {
  const images=new Map(keys.map(k=>[k,decodePNG(readFileSync(path(k))).rgb]));
  const h=source(tx,tz), id=key(tx,tz);
  function height(x,y) {
    const rgb=images.get(key(x>>8,y>>8)), i=((x&255)+256*(y&255))*3;
    return rgb[i]*256+rgb[i+1]+rgb[i+2]/256-32768;
  }
  for(let j=0;j<n;j++) {
    const y=v(tz*TILE+20*j), b=Math.floor(y), fy=y-b;
    for(let i=0;i<n;i++) {
      if(h[j*n+i]!==missing) continue;
      const x=u(tx*TILE+20*i), a=Math.floor(x), fx=x-a;
      const top=height(a,b)*(1-fx)+height(a+1,b)*fx;
      const bottom=height(a,b+1)*(1-fx)+height(a+1,b+1)*fx;
      const m=top*(1-fy)+bottom*fy;
      if (!(m>=-500 && m<=6500)) throw Error('Bad elevation '+id);
      h[j*n+i]=Math.round(10*m);
      filled++;
    }
  }
  writeFileSync(FILL_DIR+'/terrain/'+id+'.bin',Buffer.from(h.buffer));
  if(!existsSync(GRID_DIR+'/canopy/'+id+'.bin'))
    writeFileSync(FILL_DIR+'/canopy/'+id+'.bin',Buffer.alloc((TILE/10+1)**2,255));
}
console.log(filled,'missing height samples filled');
