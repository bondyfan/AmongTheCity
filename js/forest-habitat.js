import { CHUNK, LAYER_Y } from './config.js';
import { rnd } from './treeshapes.js';
import { maintained } from './brezuvky/site.js';
import { treeRoads, inTreeRoad } from './tree-roads.js';
import { nearestSeg, roadSegs, segmentNear } from './roadsegments.js';
import { YardCover } from './grass-yard.js';
import { bankHeight } from './grass-slope.js';

// Whole subdivisions of a chunk. A colony belongs to its seed, even if a
// few shoots reach across the seam. Never seed from the camera or the clock.
export const PATCH=10;
const TAU=2*Math.PI;
const saturate=x=>Math.min(1,Math.max(0,x));
const keyAt=(x,z)=>Math.floor(x/CHUNK)+','+Math.floor(z/CHUNK);
function seed(i,j) {
  let k=Math.imul(i,0x1f123bb5)^Math.imul(j,0x5f356495);
  k=Math.imul(k^(k>>>13),0x85ebca6b);
  return ((k^(k>>>16))>>>0)%1000003;
}

// The same slow variations drive the pigment under the plants in forestBed.
// Local drainage, canopy shade and the outside of a track then bias the mix.
export function moisture(x,z) {
  return .47+.21*Math.sin(.164*x+.093*z)+.17*Math.sin(.237*z-.058*x)
    +.11*Math.sin(.41*x-.36*z);
}

// Keep the cached road plans and triangle lookups local to this tier.
// Weak keys release the terrain views as their streamed groups disappear.
export class BedSurvey {
  plans=new WeakMap();
  ground=new WeakMap();
  constructor(world) {
    this.world=world;
  }

  area(cell) {
    let area=this.plans.get(cell);
    if(area)return area;
    const {cx,cz}=cell, water=new Set(),city=this.world.city;
    for(let i=cx-1;i<=cx+1;i++)for(let j=cz-1;j<=cz+1;j++) {
      const near=city.chunkIndex.get(i+','+j);
      for(const list of [near?.brooks,near?.waterways])
        for(const r of list??[])if(r.p?.length)water.add(r);
    }
    area={roads:treeRoads(city,cx,cz),water};
    this.plans.set(cell,area);
    return area;
  }

  surface(cell,x,z) {
    if(cell.group?.children) {
      let view=this.ground.get(cell);
      if(!view) {
        const key=cell.cx+','+cell.cz;
        view={key,owners:[key],yards:new YardCover(this.world.built)};
        this.ground.set(cell,view);
      }
      const y=bankHeight(view.yards,view.key,view.owners,x,z);
      if(Number.isFinite(y))return y;
    }
    return this.world.terrain.heightAt(x,z)+LAYER_Y.green;
  }
}

function habitat(world,area,x,z) {
  const h=(dx,dz)=>world.terrain.heightAt(x+dx,z+dz);
  const hollow=saturate(.5+(h(4,0)+h(-4,0)+h(0,4)+h(0,-4)-4*h(0,0))*.73);
  const dark=saturate((world.canopy?.heightAt(x,z)??8)/12);
  const hit={};
  let ditch=0, bank=0;
  for(const {r,half,margin} of area.roads?.roads??[]) {
    if(!margin || r.br)continue;
    nearestSeg(r,x,z,half+5,hit);
    ditch=Math.max(ditch,1-Math.abs(hit.d-half-2.15)*.48);
  }
  for(const stream of area.water) {
    nearestSeg(stream,x,z,12,hit);
    bank=Math.max(bank,1-hit.d/12);
  }
  const wet=saturate(moisture(x,z)+.4*(hollow-.5)+.19*(dark-.5)+.26*ditch+.61*bank);
  const patch=.44+.28*Math.sin(.32*x+.081*z)+.26*Math.sin(.47*z-.154*x)
    +.15*Math.sin(.78*x+.51*z);
  return {wet,ditch,dark,cover:saturate(patch+.19*ditch+.13*bank)};
}

function covered(cells,x,z,pad) {
  // Check all touched one-metre cells, including neighbouring chunks.
  for(let i=Math.floor(x-pad);i<=Math.floor(x+pad);i++)
    for(let j=Math.floor(z-pad);j<=Math.floor(z+pad);j++) {
      const cell=cells.get(keyAt(i,j));
      if(!cell?.wood?.[(j-cell.cz*CHUNK)*CHUNK+i-cell.cx*CHUNK])return false;
    }
  return true;
}

const trunks=[];
export function forestPatch(survey,cells,i,j) {
  const {world}=survey;
  const sites=[];
  function place(kind,x,z,yaw,r,h,depth,pad,id,light) {
    if(!covered(cells,x,z,pad) || (world.brezuvky && maintained(x,z)))return;
    const cell=cells.get(keyAt(x,z)), area=survey.area(cell);
    const y=survey.surface(cell,x,z);
    if(!Number.isFinite(y) || world.antiStrike?.paved?.(x,z,pad) || world.antiStrike?.solid(x,y+.35,z))return;
    // The metre mask alone misses the outside of hairpins and widened
    // junctions. The same envelope covers both broken ends of a fallen log.
    if(area.roads && inTreeRoad(area.roads,{x,z,base:y,height:h,stand:true,radius:pad*2},null,world.terrain))return;
    const timber=kind==='log'||kind==='stump';
    if(timber && world.trunks?.near?.(x,z,pad,y,trunks))return;
    const c=Math.cos(yaw),s=Math.sin(yaw);
    function sample(u,v) {
      const px=x+c*u+s*v,pz=z-s*u+c*v,owner=cells.get(keyAt(px,pz));
      return owner?.wood ? survey.surface(owner,px,pz) : NaN;
    }
    const a=sample(r,0),b=sample(-r,0),u=sample(0,depth),v=sample(0,-depth);
    const rise=(a-b)*.5, cross=(u-v)*.5;
    if(!((rise/r)**2+(cross/depth)**2<.58))return;
    // Do not straddle a cut, ridge or ditch where a rigid stem would bridge air.
    const warp=Math.max(Math.abs((a+b)*.5-y),Math.abs((u+v)*.5-y));
    if(warp>(timber ? Math.min(.075,.21*h) : Math.min(.064,h*.27)))return;
    if(kind==='log' && (Math.abs(sample(r*.5,0)-y-rise*.5)>.21*h ||
        Math.abs(sample(-r*.5,0)-y+rise*.5)>.21*h))return;
    sites.push({kind,x,y,z,r,h,depth,rise,cross,c,s,light,
      red:light*(.81+.38*rnd(id,75)),blue:light*(.8+.34*rnd(id,76))});
  }
  for(let u=0;u<4;u++)for(let v=0;v<4;v++) {
    const id=seed(i*4+u,j*4+v),rand=k=>rnd(id,k);
    const x=(i*4+u+.06+.88*rand(1))*2.5,z=(j*4+v+.06+.88*rand(2))*2.5;
    if(!covered(cells,x,z,0))continue;
    const cell=cells.get(keyAt(x,z)),area=survey.area(cell);
    const {wet,ditch,dark,cover}=habitat(world,area,x,z);
    const yaw=TAU*rand(3),light=(.85+.44*rand(4))*(1-.23*dark);
    const timber=rand(5);
    if(timber<.046) {
      const log=timber<.029;
      const r=log?1.05+1.52*rand(6):.36+.44*rand(6);
      const h=log?.17+.3*rand(7):.28+.46*rand(7);
      place(log?'log':'stump',x,z,yaw,r,h,log?h:r,log?r*1.14+.09:r,id,light);
    }
    if(rand(8)<.22+.54*wet) {
      const r=.31+.55*rand(9);
      place('moss',x,z,yaw,r,.07+.15*rand(10),r*.79,r,id,light*(.63+.5*wet));
      if(wet>.59 && rand(11)<.17) {
        place('caps',x+.49,z-.36,yaw,.24,.1+.14*rand(12),.24,.29,id,light);
      }
    }
    if(rand(13)<.58+.29*ditch) {
      const r=.39+.46*rand(14);
      place('fall',x-.61,z+.41,yaw,r,r*.18,r*.82,r,id,light);
    }
    if(rand(15)>.09+.86*cover)continue;
    // Separate irregular drifts of bilberry and fern, with isolated taller
    // regeneration at the brighter breaks. A few outriders flank each core.
    const kind=rand(16)<.065+.18*(1-dark)+.14*ditch?'beech':wet+.26*(rand(17)-.5)>.54?'fern':'berry';
    const n=kind==='beech'?1+Math.floor(2.4*cover):2+Math.floor(3.9*cover);
    const size=.82+.59*rand(18);
    for(let k=0;k<n;k++) {
      const a=yaw+k*2.4, d=k?(.54+rand(20+k))*(.54+.14*k):0;
      const px=x+Math.sin(a)*d,pz=z+Math.cos(a)*d;
      const scale=size*(k?.44+.63*rand(30+k):1);
      const r=(kind==='beech'?.72:kind==='fern'?.67:.54)*scale;
      const h=(kind==='beech'?1.18:kind==='fern'?.78:.54)*scale*(.78+.49*rand(40+k));
      place(kind,px,pz,a,r,h,r*.91,r*1.08,id+k,light*(.79+.41*rand(50+k)));
    }
  }
  const cell=cells.get(keyAt(i*PATCH,j*PATCH));
  if(cell?.wood)trailEdge(survey.area(cell),i,j,place);
  return sites;
}

// Windrows follow the survey rather than the square seed lattice. Accumulated
// chainage keeps the rhythm continuous through resampled bends. Each plant
// is owned by its root patch and still passes the full road and mask checks.
function trailEdge(area,i,j,place) {
  const cx=(i+.5)*PATCH,cz=(j+.5)*PATCH;
  for(const {r,half,margin} of area.roads?.roads??[]) {
    if(!margin || r.br || r.d || half>4)continue;
    const seg=roadSegs(r);
    for(let n=0;n<seg.length;n+=10) {
      if(!segmentNear(seg,n,cx,cz,PATCH+half+4))continue;
      const length=seg[n+4],start=seg[n+5];
      if(!length)continue;
      const dx=seg[n+2]/length,dz=seg[n+3]/length;
      const here=(cx-seg[n])*dx+(cz-seg[n+1])*dz;
      const min=Math.max(0,here-PATCH),max=Math.min(length,here+PATCH);
      for(let s=Math.ceil((start+min)/1.17)*1.17;s<start+max;s+=1.17) {
        const x=seg[n]+(s-start)*dx,z=seg[n+1]+(s-start)*dz;
        for(const side of [-1,1]) {
          const id=seed(Math.floor(3*x),Math.floor(3*z)+side);
          const rand=k=>rnd(id,k);
          const along=rand(1)-.5;
          const drift=.5+.3*Math.sin(x*.48-z*.32+side)+.2*Math.sin(z*.61+x*.87);
          if(rand(2)>drift+.28)continue;
          const a=Math.atan2(-dz,dx)+.68*(rand(3)-.5);
          const wet=moisture(x,z)+.19*drift;
          for(let k=0;k<3;k++) {
            const across=side*(half+.98+k*.76+rand(10+k)*.75);
            const u=x+dx*along-dz*across,v=z+dz*along+dx*across;
            if(Math.floor(u/PATCH)!==i || Math.floor(v/PATCH)!==j)continue;
            const size=.38+.31*rand(20+k);
            const light=.69+.54*rand(30+k);
            if(k===0)place('fall',u,v,a,size,.12,size*.57,size,id,light);
            else if(k===1 && wet>.6)place('moss',u,v,a,size,.13,size*.68,size,id,light);
            else if(drift+rand(40+k)>.81) {
              const h=size*(.72+.65*drift);
              place(wet>.52?'fern':'berry',u,v,a+rand(50+k)*TAU,size,h,size*.89,size*1.08,id,light);
            }
          }
        }
      }
    }
  }
}
