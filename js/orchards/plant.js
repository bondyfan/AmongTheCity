import { stock, inside } from './layout.js';
import { treeSpec } from '../treeshapes.js';
import { CHUNK } from '../config.js';

// Green and water polygons can span kilometres. Clip once to a padded
// chunk, keeping holes. Final road, building, rail, brook, landmark and
// sports clearances run on the common tree list after this pass.
function obstacles(cell,x,z,clip) {
  const areas=[],lines=[];
  const box=[x-3,z-3,x+CHUNK+3,z+CHUNK+3];
  for(const list of [cell.green,cell.water,cell.pools,cell.paved,cell.buildings]) {
    for(const f of list??[]) {
      if(!f.o || list===cell.green && !['forest','wood','pitch','bush'].includes(f.t))continue;
      const outer=clip(f.o,...box);
      if(outer)areas.push([outer,...(f.i??[]).map(h=>clip(h,...box)).filter(Boolean)]);
    }
  }
  for(const line of [...cell.roads,...cell.brooks??[],...cell.rails]) {
    const width=(line.w??3)*.5+1.1;
    for(let i=1;i<line.p?.length;i++) {
      const [a,b]=line.p[i-1],[u,v]=line.p[i];
      if(Math.max(a,u)+width<x || Math.min(a,u)-width>x+CHUNK ||
        Math.max(b,v)+width<z || Math.min(b,v)-width>z+CHUNK)continue;
      lines.push({a,b,dx:u-a,dz:v-b,r2:width*width});
    }
  }
  return (x,z)=>{
    for(const {a,b,dx,dz,r2} of lines) {
      const t=Math.max(0,Math.min(1,((x-a)*dx+(z-b)*dz)/(dx*dx+dz*dz||1)));
      if((x-a-t*dx)**2+(z-b-t*dz)**2<r2)return true;
    }
    return areas.some(r=>inside(r,x,z,-1.15));
  };
}

export function* plantOrchards(cell,x0,z0,trees,mapped,clip) {
  const plots=cell.orchards;
  const blocked=obstacles(cell,x0,z0,clip);
  // Keep the mapped and hand-placed prefix, including measured specimens
  // marked wild in Kunětická hora. Replace only procedural scatter inside
  // the orchard. A forest polygon takes precedence over an orchard.
  let keep=mapped;
  for(let i=mapped;i<trees.length;i++) {
    const t=trees[i];
    if((t.wild||t.park) && plots.some(p=>inside(p.rings,t.x,t.z)))continue;
    trees[keep++]=t;
  }
  trees.length=keep;
  let work=0;
  for(const {plan,runs} of plots) {
    for(let n=0;n<runs.length;n+=3)for(let i=runs[n+1];i<runs[n+2];i++) {
      if(++work%96===0)yield;
      const t=stock(plan,runs[n],i);
      if(blocked(t.x,t.z))continue;
      let twin=false;
      for(let j=0;j<keep;j++) {
        const q=trees[j];
        if((q.x-t.x)**2+(q.z-t.z)**2<16){twin=true;break}
      }
      if(twin)continue;
      // Use the fruit taxon for its habit. Leave tx off the final record:
      // only a surveyed point may be transplanted onto a road verge.
      const fitted=treeSpec(t,0,{});
      if(plan.old)fitted.lean*=2;
      trees.push({x:t.x,z:t.z,seed:t.seed,fruit:t.fruit,fitted});
    }
  }
}

// A later road can compact the batch. Identify a crown by its actual centre
// within the chunk instead of its original instance number. Retain the base
// colour so removing blossom always restores the original tagged leaf tint.
export const crownKey=(x,z)=>(Math.round(x*2)&511)*512+(Math.round(z*2)&511);
export function markFruit(crown,i,fruit,color) {
  const m=crown.instanceMatrix.array, j=i*16;
  const k=crownKey(m[j+12],m[j+14]);
  const rgb=(Math.round(color.r*255)<<16)|(Math.round(color.g*255)<<8)|Math.round(color.b*255);
  (crown.userData.orchard??={})[k]=(fruit<<24)|rgb;
}
