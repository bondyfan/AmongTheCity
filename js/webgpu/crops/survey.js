import { SITE, GATE, atSite, LIMIT } from '../../test-drive/course.js';
import { stampPolygon } from '../../polygon-grid.js';
import { region } from '../../regions.js';
import { TYPES } from './calendar.js';

const TILE=9600, BLOCK=240;
export const surveyUrl=(name,r=region())=>r.map+'crops-2026/'+name;
const packKey=(x,z)=>x+'_'+z;
const sector=(x,z)=>x+z*8192;
export const slotKey=(i,j)=>(i+16384)+(j+16384)*32768;
// Six 60 m cells keep at least 150 m of masked parcels in every direction.
// The offset is a multiple of six, beyond either end of the Czech map.
export const GRID=6;
export const nearSlot=(i,j)=>(i+32766)%GRID+GRID*((j+32766)%GRID);
export const farSlot=(i,j)=>(i&31)+32*(j&31);

// Decode a handful of parcels at a time. Rings of multipart polygons are
// rasterised together with even/odd fill, including islands inside holes.
export function* parcels(bytes) {
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  if(view.getUint32(0)!==0x41544631) throw Error('Invalid crop tile');
  let at=4;
  while(at<bytes.length) {
    const kind=bytes[at++],heading=bytes[at++],seed=bytes[at++];
    const value=(kind*8+(seed&7))|(heading<<8)|(seed<<16);
    const parts=view.getUint16(at,true); at+=2;
    if(!kind || kind>=TYPES || !parts) throw Error('Invalid crop group');
    let x0=Infinity,z0=Infinity,x1=-Infinity,z1=-Infinity;
    const rings=[];
    for(let i=0;i<parts;i++){
      const n=view.getUint32(at,true);
      let x=view.getInt32(at+4,true),z=view.getInt32(at+8,true);
      at+=12;
      if(n<3 || n>(bytes.length-at)/4+1) throw Error('Invalid crop boundary');
      const p=[];
      for(let j=0;j<n;j++){
        if(j){ x+=view.getInt16(at,true); z+=view.getInt16(at+2,true); at+=4; }
        p.push([x*.5,z*.5]);
        x0=Math.min(x0,x); x1=Math.max(x1,x);
        z0=Math.min(z0,z); z1=Math.max(z1,z);
      }
      rings.push(p);
    }
    yield {value,o:rings[0],i:rings.slice(1),x0:x0*.5,x1:x1*.5,z0:z0*.5,z1:z1*.5};
  }
}

export function indexParcel(index,p) {
  for(let j=Math.floor(p.z0/BLOCK);j<=Math.floor(p.z1/BLOCK);j++)
    for(let i=Math.floor(p.x0/BLOCK);i<=Math.floor(p.x1/BLOCK);i++){
      const key=sector(i,j);
      let list=index.get(key);
      if(!list) index.set(key,list=[]);
      list.push(p);
    }
}

async function unpack(response) {
  if(!response.ok) throw Error('Crop survey '+response.status);
  const bytes=new Uint8Array(await response.arrayBuffer());
  if(bytes[0]!==31) return bytes;
  const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export class Survey {
  tiles=new Map();
  revision=0;
  retry=0;
  update(eye) {
    const now=performance.now();
    if(!this.index) {
      if(!this.pending && now>=this.retry){
        this.pending=fetch(surveyUrl('index.json')).then(r=>r.json()).then(data=>{
          if(data.tile!==TILE) throw Error('Incompatible crop survey');
          this.index=new Set(data.tiles.map(([x,z])=>packKey(x,z)));
        }).catch(()=>{this.pending=null;this.retry=performance.now()+30000;});
      }
      return;
    }
    const tx=Math.floor(eye.x/TILE),tz=Math.floor(eye.z/TILE);
    const range=3800;
    for(const [key,t] of this.tiles) {
      if(Math.abs(t.x-tx)>1 || Math.abs(t.z-tz)>1){
        t.abort.abort(); this.tiles.delete(key);
      }
    }
    // Always request the tile under the observer first.
    for(let k=-1;k<4;k++){
      const x=k<0?tx:Math.floor((eye.x+(k&1?range:-range))/TILE);
      const z=k<0?tz:Math.floor((eye.z+(k&2?range:-range))/TILE);
      const key=packKey(x,z);
      if(!this.index.has(key))continue;
      const prev=this.tiles.get(key);
      if(prev && !(prev.retry<=now))continue;
      const t={x,z,abort:new AbortController(),index:new Map()};
      this.tiles.set(key,t);
      fetch(surveyUrl(key+'.bin'),{signal:t.abort.signal,priority:'low'})
        .then(unpack).then(bytes=>{t.iter=parcels(bytes);})
        .catch(()=>{t.retry=performance.now()+30000;});
    }
    for(const t of this.tiles.values()) if(t.iter){
      try {
        for(let n=0;n<100;n++){
          const {value,done}=t.iter.next();
          if(done){t.iter=null;t.ready=true;this.revision++;break;}
          indexParcel(t.index,value);
        }
      } catch {
        t.iter=null;t.retry=now+30000;
      }
      break;
    }
  }

  at(x,z) {
    const key=packKey(Math.floor(x/TILE),Math.floor(z/TILE));
    const t=this.tiles.get(key);
    if(!t?.ready) return this.index && !this.index.has(key) ? null : undefined;
    return t.index.get(sector(Math.floor(x/BLOCK),Math.floor(z/BLOCK)))??null;
  }
  dispose(){for(const t of this.tiles.values()) t.abort.abort();this.tiles.clear();}
}

function excludeRoad(grid,n,step,x,z,road) {
  const r=(road.w??4)*.5+step*.74;
  for(let k=1;k<road.p?.length;k++){
    const [a,b]=road.p[k-1], [c,d]=road.p[k];
    const x0=Math.max(0,Math.floor((Math.min(a,c)-r-x)/step));
    const x1=Math.min(n-1,Math.floor((Math.max(a,c)+r-x)/step));
    const z0=Math.max(0,Math.floor((Math.min(b,d)-r-z)/step));
    const z1=Math.min(n-1,Math.floor((Math.max(b,d)+r-z)/step));
    const dx=c-a,dz=d-b,len=dx*dx+dz*dz||1;
    for(let j=z0;j<=z1;j++) for(let i=x0;i<=x1;i++){
      const u=x+(i+.5)*step-a,v=z+(j+.5)*step-b;
      const t=Math.max(0,Math.min(1,(u*dx+v*dz)/len));
      if((u-dx*t)**2+(v-dz*t)**2<r*r) grid[j*n+i]=0;
    }
  }
}

const incompatible=new Set(['forest','wood','orchard','vineyard','allotments','pitch','park','cemetery','garden','farmyard']);
export function raster(grid,n,step,x,z,list,cell) {
  grid.fill(0);
  if(!list) return false;
  const span=n*step;
  for(const p of list) {
    if(p.x1<x||p.z1<z||p.x0>=x+span||p.z0>=z+span)continue;
    stampPolygon(grid,n,step,x,z,p.o,p.i,p.value);
  }
  if(!grid.some(Boolean)) return false;
  if(cell) {
    for(const group of [cell.buildings,cell.water,cell.pools,cell.paved,cell.green])
      for(const f of group??[]) if(f.o && (group!==cell.green||incompatible.has(f.t)))
        stampPolygon(grid,n,step,x,z,f.o,f.i,0);
    for(const group of [cell.roads,cell.rails,cell.brooks])
      for(const line of group??[]) excludeRoad(grid,n,step,x,z,line);
  }
  // The agricultural survey predates the autodrome. Clear both the
  // detailed plant rows and their distant colour mask on the same plot.
  if(atSite(x+span/2,z+span/2,span/2+120) && region().czech) {
    for(let j=0;j<n;j++)for(let i=0;i<n;i++) {
      const a=x+(i+.5)*step-SITE.x,b=z+(j+.5)*step-SITE.z;
      if(Math.abs(a)<LIMIT.x+step && Math.abs(b)<LIMIT.z+step ||
        Math.abs(a-GATE)<10+step && b> -435-step && b< -230)grid[j*n+i]=0;
    }
  }
  return grid.some(Boolean);
}
