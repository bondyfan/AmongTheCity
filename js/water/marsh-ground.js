import * as T from 'three';
import { ease, jitter } from './brook.js';
import { BLOCK, marshMask } from './marsh-mask.js';
import { rushes } from './marsh-rushes.js';

const N=BLOCK+1;
const habitats={
  marsh:[.59,1],reedbed:[.55,1.3],swamp:[.42,.84],wetland:[.51,.91],
  wet_meadow:[.245,.32],bog:[.28,.31],string_bog:[.28,.31],fen:[.34,.53],
  mud:[.4,.22],tidalflat:[.45,.35],
};

export function mottling(x,z,seed) {
  const i=Math.floor(x),j=Math.floor(z),u=ease(x-i),v=ease(z-j);
  const a=jitter(i,j,seed)*(1-u)+jitter(i+1,j,seed)*u;
  const b=jitter(i,j+1,seed)*(1-u)+jitter(i+1,j+1,seed)*u;
  return a+(b-a)*v;
}

// The DEM has a 20 m pitch. Estimate a local water table independently of
// the small hummocks. Low, level hollows connect, sloping parcels drain.
// Snap gently towards still levels without a stair at a contour crossing.
function waterTable(terrain) {
  const cache=new Map();
  function sample(i,j) {
    const key=i*1048576+j;
    if(cache.has(key)) return cache.get(key);
    const x=i*6,z=j*6;
    const h=terrain.heightAt(x,z);
    const e=terrain.heightAt(x+7,z),w=terrain.heightAt(x-7,z);
    const s=terrain.heightAt(x,z+7),n=terrain.heightAt(x,z-7);
    const level=.36*h+.16*(n+s+e+w);
    const q={level:level-.023*Math.sin(level*10*Math.PI),
      grade:Math.max(Math.abs(h-e),Math.abs(h-w),Math.abs(h-s),Math.abs(h-n))/7};
    cache.set(key,q);
    return q;
  }
  return (x,z)=>{
    const i=Math.floor(x/6),j=Math.floor(z/6),u=x/6-i,v=z/6-j;
    const a=sample(i,j),b=sample(i+1,j),c=sample(i,j+1),d=sample(i+1,j+1);
    const mix=k=>(a[k]*(1-u)+b[k]*u)*(1-v)+(c[k]*(1-u)+d[k]*u)*v;
    return {level:mix('level'),grade:mix('grade')};
  };
}

function vertex(q,x,z,ground,datum,winter) {
  const [wet,stems]=habitats[q.t]??habitats.wetland;
  const meadow=mottling(x*.073,z*.091,120),moss=mottling(x*.21,z*.245,121);
  const grain=jitter(x,z,122),clumps=mottling(x*.41,z*.39,123);
  const drain=ease((datum.grade-.012)/.043);
  const rim=ease((q.edge-1.42)/3);
  const moisture=wet+.073*q.near-.21*q.wood-.37*drain;
  const raised=.63*meadow+.27*moss+.1*grain;
  const hollow=moisture-raised;
  // A soil skin joins the existing ground from below, over the +5 cm
  // green fill. The water stops before that join, including around holes.
  const blend=ease((q.edge-1.42)/1.23);
  const mound=ease((.208-hollow)*3.95);
  const y=ground-.064+blend*(.144+.189*mound+.045*clumps+.021*grain+
    .139*(1-rim)+.072*q.wood+.084*drain);
  const water=datum.level+.236+(wet-.5)*.30;
  const d=Math.min(water-y,.32,.28*(rim-.35),.22-.32*drain);
  const depth=Math.max(-.15,d);
  const damp=ease((depth+.13)*5.8),turf=ease((moss+.42*grain-.41)*2.1)*(1-damp);
  const value=(.56+.61*grain+.36*clumps)*(1-.59*damp);
  const frost=winter?(1-damp)*(.46+.33*grain):0;
  const color=[(.163-.047*turf)*value+.52*frost,(.098+.118*turf)*value+.55*frost,
    (.041-.012*turf)*value+.58*frost];
  return {y,depth,color,growth:blend*stems*(1-.55*q.wood)*(1-.67*drain),blend};
}

function attribute(g,key,values,size) {
  g.setAttribute(key,new T.Float32BufferAttribute(values,size));
}

// One metre lattice in local coordinates. Interpolate the SAME two planes
// for the feet, water contact, plant roots and floating mats. A negative
// depth tucks the end of a water triangle into the sloped soil.
export class MarshBlock {
  constructor(x,z) {
    this.x=x;this.z=z;
    this.height=new Float32Array(N*N);
    this.depth=new Float32Array(N*N);
    this.growth=new Float32Array(N*N);
    this.blend=new Float32Array(N*N);
  }
  at(x,z) {
    const u=x-this.x,v=z-this.z,i=Math.floor(u),j=Math.floor(v);
    if(i<0||j<0||i>=BLOCK||j>=BLOCK) return null;
    const a=i+N*j,b=a+1,c=a+N,d=c+1;
    const r=u-i,s=v-j;
    const first=r+s<=1;
    const value=p=>first?p[a]*(1-r-s)+p[b]*r+p[c]*s:p[d]*(r+s-1)+p[b]*(1-s)+p[c]*(1-r);
    const blend=value(this.blend);
    if(blend<.47) return null;
    const y=value(this.height),depth=value(this.depth);
    const level=k=>this.height[k]+this.depth[k];
    return {y,water:y+depth,depth:Math.max(0,depth),mud:depth>-.085,
      growth:value(this.growth),sx:first?level(b)-level(a):level(d)-level(c),
      sz:first?level(c)-level(a):level(d)-level(b)};
  }
  bare(x,z) {
    const i=Math.round(x-this.x),j=Math.round(z-this.z),k=i+N*j;
    return this.blend[k]>.46 && this.depth[k]>-.095;
  }
  dispose() {
    this.group?.removeFromParent();
    for(const mesh of this.group?.children??[]) mesh.geometry.dispose();
  }
}

export function* marshBlock(world,areas,x0,z0,winter,soil,decks=[],grass=true) {
  const mask=marshMask(world.city,areas,x0,z0,decks);
  if(!mask) return null;
  const {terrain}=world,table=waterTable(terrain);
  const block=new MarshBlock(x0,z0);
  const {height,depth,blend,growth}=block;
  const rgb=[],positions=[],surface=[],uv=[],bank=[],land=[],wet=[];
  for(let j=0,k=0;j<N;j++) {
    if(j%2===0) yield;
    for(let i=0;i<N;i++,k++) {
      const x=x0+i,z=z0+j;
      const q=mask(x,z),g=terrain.heightAt(x,z);
      const active=q && q.edge>1.42 && !terrain.stampDelta?.(x,z);
      const site=active?vertex(q,x,z,g,table(x,z),winter):null;
      height[k]=site?.y??g-.064;
      depth[k]=site?.depth??-.15;
      blend[k]=site?.blend??0;
      growth[k]=site?.growth??0;
      positions.push(i,height[k],j);
      surface.push(i,height[k]+depth[k],j);
      rgb.push(...(site?.color??[.115,.137,.04]));
      uv.push((x0%100)*.63+i*.63,(z0%100)*.63+j*.63);
      // Negative uv1.y is reserved for mapped marshes. uv1.x is
      // measured depth in the existing river shader's 9.6 m scale.
      bank.push(depth[k]/9.6,winter?-2:-1);
      if(!i||!j) continue;
      const a=k-N-1,b=k-N,c=k-1;
      if(blend[a]||blend[b]||blend[c]) land.push(a,c,b);
      if(blend[b]||blend[c]||blend[k]) land.push(b,c,k);
      if(Math.max(depth[a],depth[b],depth[c])>0) wet.push(a,c,b);
      if(Math.max(depth[b],depth[c],depth[k])>0) wet.push(b,c,k);
    }
  }
  if(!land.length) return null;
  if(grass) rushes(block,winter,positions,rgb,uv,land);
  yield;
  const group=block.group=new T.Group();
  group.position.set(x0,0,z0);
  group.name='Mapped wetland';
  const g=new T.BufferGeometry();
  attribute(g,'position',positions,3);
  attribute(g,'color',rgb,3);
  attribute(g,'uv',uv,2);
  g.setIndex(land);
  g.computeVertexNormals();
  const bed=new T.Mesh(g,soil);
  bed.name='Wet meadow and silt';
  bed.receiveShadow=true;
  group.add(bed);
  if(wet.length) {
    const water=new T.BufferGeometry(),color=new Uint8Array(N*N*3);
    for(let i=0;i<color.length;i+=3) color[i]=color[i+1]=128;
    attribute(water,'position',surface,3);
    attribute(water,'uv1',bank,2);
    water.setAttribute('color',new T.BufferAttribute(color,3,true));
    water.setAttribute('surf',new T.BufferAttribute(new Uint8Array(N*N),1));
    water.setIndex(wet);
    const sheet=new T.Mesh(water,world.mats.water);
    sheet.name='Marsh pools';
    sheet.receiveShadow=true;
    group.add(sheet);
  }
  return block;
}
