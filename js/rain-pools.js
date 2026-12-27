import { CHUNK } from './config.js';
import { GroundContact, smooth } from './ground-contact.js';
import { stampPolygon } from './polygon-grid.js';
import { nearestSeg } from './roadsegments.js';
import { inYard } from './pernerka/plan.js';
import { weatherField } from './weather-material.js';
import { shoreGrid } from './rain-shore.js';

// A centimetre-scale film handles the little hollows in the paving. These
// are the deeper pools. One survey per site, shared by tyres, shoes and the
// WebGPU water mesh. A rebuilt chunk automatically loses its old survey.
export const POOL_SIZE = CHUNK / 5;
const cache = new WeakMap();

// Metres below the high-water mark. A full wetness reading also occurs
// during a drizzle after a front. Only heavy rain fills the deepest basins.
export function drawdown({wet = 0, rain = 0, snow = 0}) {
  const damp = smooth(.44, .99, wet - .43*snow*(1-rain));
  const runoff = .36 + .64*smooth(.24, .97, rain);
  // Forced winter rain leaves partial snow cover (.48) beside cleared lanes.
  return .32 * (1 - damp * runoff * (1 - smooth(.35, .85, snow)));
}

function random(i, j) {
  let seed = Math.imul(i, 73856093) ^ Math.imul(j, 19349663) ^ 0x7f4a7c15;
  return () => {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return (seed >>> 0) / 4294967296;
  };
}

// A downslope outlet drains the site. Favour dips below the surrounding
// terrain, but leave some shallow basins on nominally flat 20 m height tiles.
function site(terrain, i, j) {
  const rand = random(i,j);
  const x = (i+.5)*POOL_SIZE, z = (j+.5)*POOL_SIZE;
  const h = terrain.heightAt(x,z);
  const a = terrain.heightAt(x-10,z), b = terrain.heightAt(x+10,z);
  const c = terrain.heightAt(x,z-10), d = terrain.heightAt(x,z+10);
  const drain = smooth(.08,.38, h - Math.min(a,b,c,d));
  const dip = smooth(.015,.16,(a+b+c+d)*.25 - h);
  if (rand() > (.48+.42*dip)*(1-drain)) return;
  const size = Math.min(1, rand() + .26*dip);
  const radius = 2.3 + 8.3 * size;
  const reach = 11-radius;
  const angle = rand()*Math.PI;
  return {
    x:x+(rand()*2-1)*reach, z:z+(rand()*2-1)*reach,
    radius, width:radius*(.46+.47*rand()), cos:Math.cos(angle), sin:Math.sin(angle),
    depth:(.042 + size*size*(.115+.122*rand()) + .04*dip)*(1-.8*drain),
  };
}

function exclusions(cell,n,step,x,z) {
  const mask = new Uint8Array(n*n);
  for (const list of [cell?.buildings,cell?.water,cell?.pools,cell?.green,cell?.paved]) {
    if (!list) continue;
    for (const area of list) {
      if (list===cell.green && !['farmland','farmyard','wood','forest','pitch'].includes(area.t)) continue;
      if (list===cell.paved && area.s==='grass') continue;
      if (area.o?.length) stampPolygon(mask,n,step,x-step*.5,z-step*.5,area.o,area.i,1);
    }
  }
  // A photographic floor can run underneath the tracks and span decks.
  // These have their own drainage, even when their meshes are not loaded.
  const near={}, half=(n-1)*step*.5;
  for (const list of [cell?.rails,cell?.roads]) {
    if (!list) continue;
    for (const line of list) {
      if (!line.p || (list===cell.roads && !line.br && !line._runway)) continue;
      const width=list===cell.rails ? 3 : (line.w ?? 5)*.5+.55;
      nearestSeg(line,x+half,z+half,half*Math.SQRT2+width,near);
      if (!Number.isFinite(near.d)) continue;
      for (let j=0,k=0;j<n;j++) for (let i=0;i<n;i++,k++) {
        if (mask[k]) continue;
        nearestSeg(line,x+step*i,z+step*j,width,near);
        if (near.d<width) mask[k]=1;
      }
    }
  }
  return mask;
}

function survey(world, cell, site) {
  const {x,z,cos,sin,radius,width,depth} = site;
  const half = Math.ceil(radius/.68);
  const n = 2*half+1, step=radius/half;
  const left=x-radius, top=z-radius;
  const skip=exclusions(cell,n,step,left,top);
  const patch=new GroundContact(true);
  patch.prepare(world,x,z,0);
  if (!patch.triangles.length) return;
  const beds=new Float32Array(n*n), capacities=new Float32Array(n*n), grass=new Uint8Array(n*n);
  const p={}, deck={road:false};
  let nearest=Infinity, datum=0;
  for (let j=0,k=0; j<n; j++) for (let i=0; i<n; i++,k++) {
    const dx=(i-half)*step, dz=(j-half)*step;
    const px=x+dx, pz=z+dz;
    const u=(dx*cos+dz*sin)/radius, v=(dz*cos-dx*sin)/width;
    const r2=u*u+v*v;
    beds[k]=world.terrain.heightAt(px,pz);
    deck.y=beds[k]+.09;
    capacities[k]=-.08;
    if (r2>1.3 || skip[k] || (world.pernerka && inYard(px,pz))) continue;
    // Read the actual triangles, including crossfall and raised markings.
    // A height tile on its own cannot establish a drivable wet surface.
    if (!patch.read(p,world,deck,px,pz,deck,false) || !p.surveyed || p.onWater ||
        p.up<.996 || world.interiors?.modelAt?.(px,pz) || world.mappedWetlands?.at(px,pz)) continue;
    const turf=p.id===0 || p.id===1 || (p.id===-1 && !world.ground?.classAt?.(px,pz));
    const road=(p.id===6 && p.v>=0) || p.id===11;
    if (!turf && !road) continue;
    beds[k]=p.y;
    if (!i || !j || i===n-1 || j===n-1) continue;
    grass[k]=+turf;
    // Broad lobes follow the ground grain. Vary the width along the
    // long axis, while keeping the envelope inside the surveyed patch.
    const bank=weatherField(px/35,pz/35)-.5;
    const run=weatherField(pz/17,px/17)-.5;
    const bend=.34*(weatherField((px+pz)/53,(px-pz)/53)-.5);
    const q=v+bend;
    const rim=Math.max(smooth(.74,1.02,r2)*1.22,
      u*u+q*q*(1+.69*bank)+(.89*bank+.39*run)*smooth(.02,.48,r2));
    if (rim<nearest) { nearest=rim; datum=p.y; }
    capacities[k]=Math.min(turf ? .30 : .235, depth*(turf ? 1.18 : 1)) *
      (1-smooth(.11,1.03,rim)) - .029*smooth(.69,1.06,rim);
  }
  if (nearest>.72) return;
  // A level centre meets a feathered margin. Sink the perimeter under the
  // bed and taper around holes instead of leaving upright edges of water.
  const ceiling=datum+depth;
  for (let k=0;k<n*n;k++) {
    let v=capacities[k];
    if (v>0) {
      v=Math.min(v,ceiling-beds[k]);
      if (skip[k-1] || skip[k+1] || skip[k-n] || skip[k+n]) v=0;
    }
    capacities[k]=Math.max(-.08,v);
  }
  return shoreGrid(n,step,left,top,beds,capacities,grass);
}

// A cache-only lookup returns undefined until a site is surveyed. Null
// denotes a surveyed, dry site. Renderers can budget new work per frame.
export function rainPool(world,i,j,prepare=true) {
  if (!world?.built || !world.terrain?.heightAt) return null;
  const key=Math.floor(i/5)+','+Math.floor(j/5);
  const group=world.built.get(key);
  if (!group) return null;
  let cells=cache.get(group);
  if (!cells) cache.set(group,cells=new Map());
  const slot=(i%5)*5+j%5;
  if (!cells.has(slot) && prepare) {
    const candidate=site(world.terrain,i,j);
    const pool=candidate && survey(world,world.city?.chunkIndex?.get(key),candidate);
    cells.set(slot,pool || null);
  }
  return cells.get(slot);
}

// Match the mesh diagonal exactly. Never transfer water to another deck.
export function poolDepth(world,x,z,y,loss,prepare=true) {
  if (!(loss<.30)) return 0;
  const pool=rainPool(world,Math.floor(x/POOL_SIZE),Math.floor(z/POOL_SIZE),prepare);
  if (!pool || pool.peak<=loss) return 0;
  const {left,top,step,n,capacities,beds}=pool;
  const u=(x-left)/step, v=(z-top)/step;
  const i=Math.floor(u), j=Math.floor(v);
  if (i<0 || j<0 || i>=n-1 || j>=n-1) return 0;
  const a=u-i,b=v-j,k=j*n+i;
  const sample=f=>a+b<=1 ? f[k]*(1-a-b)+f[k+1]*a+f[k+n]*b :
    f[k+n+1]*(a+b-1)+f[k+1]*(1-b)+f[k+n]*(1-a);
  const depth=sample(capacities)-loss;
  return depth>.004 && Math.abs(y-sample(beds))<.32 ? depth : 0;
}
