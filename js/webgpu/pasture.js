import { clearHallPlants } from '../anti-strike/hall-site.js';
import { region } from '../regions.js';
import { CHUNK } from '../config.js';
import { FIELD, PASTURE, parcelHeight } from '../meadow.js';
import { stampPolygon } from '../polygon-grid.js';

// An independent survey of the photographic ground. One 16 x 16 block
// per 120 m cell, repeating after 16 cells. The outer ring is never
// sampled at full strength. No blade generation or mesh is needed.
const N=16, STEP=CHUNK/N, R=7;
export const PASTURE_SPAN=CHUNK*16;
const grass=new Set(['grass','grassland','meadow','pasture','park','village_green','recreation_ground']);
const order=[];
for(let z=-R;z<=R;z++) for(let x=-R;x<=R;x++) order.push({x,z,d:x*x+z*z});
order.sort((a,b)=>a.d-b.d);

function excludeLine(grid,x,z,points,radius) {
  for(let k=1;k<points?.length;k++) {
    const [a,b]=points[k-1], [c,d]=points[k];
    const dx=c-a, dz=d-b, length=dx*dx+dz*dz || 1;
    const x0=Math.max(0,Math.floor((Math.min(a,c)-radius-x)/STEP));
    const x1=Math.min(N-1,Math.floor((Math.max(a,c)+radius-x)/STEP));
    const z0=Math.max(0,Math.floor((Math.min(b,d)-radius-z)/STEP));
    const z1=Math.min(N-1,Math.floor((Math.max(b,d)+radius-z)/STEP));
    for(let j=z0;j<=z1;j++) for(let i=x0;i<=x1;i++) {
      const u=x+(i+.5)*STEP-a, v=z+(j+.5)*STEP-b;
      const t=Math.max(0,Math.min(1,(u*dx+v*dz)/length));
      if ((u-t*dx)**2+(v-t*dz)**2<=radius*radius) grid[j*N+i]=0;
    }
  }
}

// R is surveyed turf, G cultivated land. Resolve overlaps in this order
// even if a neighbouring tile supplied its buildings or water last.
function raster(grid,cell,x,z) {
  grid.fill(0);
  if (!cell?.green.length) return;
  const fill=(f,value)=>{
    if (f.o?.length>=3) stampPolygon(grid,N,STEP,x,z,f.o,f.i,value);
  };
  for(const g of cell.green) if (grass.has(g.t)) fill(g,255);
  if (!grid.some(Boolean) && !cell.green.some(g=>g.t==='farmland')) return;
  for(const g of cell.green) if (g.o?.length>=3 && parcelHeight(g,PASTURE)===FIELD) fill(g,255<<8);
  for(const g of cell.green) if (!grass.has(g.t) && g.t!=='farmland') fill(g,0);
  for(const list of [cell.buildings,cell.paved,cell.water,cell.pools]) {
    if (list) for(const f of list) fill(f,0);
  }
  for(const list of [cell.roads,cell.rails,cell.brooks]) {
    if (list) for(const r of list) excludeLine(grid,x,z,r.p,(r.w??4)*.5+STEP*.55);
  }
}

export class Pasture {
  grid=new Uint32Array(N*N);
  blocks=[];

  update(city,eye,textures) {
    if (!city?.chunkIndex) return;
    const x=Math.floor(eye.x/CHUNK), z=Math.floor(eye.z/CHUNK);
    if (x!==this.x || z!==this.z) {
      this.x=x; this.z=z;
      const old=new Map(this.blocks.map(b=>[b.key,b]));
      this.blocks=order.map(o=>{
        const i=x+o.x, j=z+o.z, key=i+','+j;
        const prev=old.get(key);
        if (prev) { old.delete(key); return prev; }
        return {key,i,j};
      });
      // Clear retired blocks before a jump can expose their modulo alias.
      if (old.size===order.length) {
        const n=N*16;
        textures.device.queue.writeTexture({texture:textures.normals,origin:[0,0,textures.groveLayer-1]},
          new Uint32Array(n*n),{bytesPerRow:4*n},[n,n]);
      } else {
        this.grid.fill(0);
        for(const b of old.values()) if (b.live) this.upload(b,textures);
      }
    }
    let budget=6;
    for(const b of this.blocks) {
      let cell=city.chunkIndex.get(b.key);
      if (!cell?.green.length) {
        if (!b.cell) continue;
        cell=undefined;
      }
      // Long parcels can predate the owner tile. Its later merge can
      // append exclusions to the same cell without replacing the object.
      const count=cell && cell.green.length+cell.buildings.length+cell.paved.length+
        cell.water.length+cell.roads.length+cell.rails.length+(cell.brooks?.length??0)+(cell.pools?.length??0);
      if (b.cell===cell && b.count===count) continue;
      b.cell=cell; b.count=count;
      raster(this.grid,cell,b.i*CHUNK,b.j*CHUNK);
      if (region().id==='cz') clearHallPlants(this.grid,N,STEP,b.i*CHUNK,b.j*CHUNK);
      const live=this.grid.some(Boolean);
      if (live || b.live) this.upload(b,textures);
      b.live=live;
      if (!--budget) break;
    }
  }

  upload({i,j},textures) {
    textures.device.queue.writeTexture({texture:textures.normals,
      origin:[(i&15)*N,(j&15)*N,textures.groveLayer-1]},this.grid,{bytesPerRow:4*N},[N,N]);
  }
}
