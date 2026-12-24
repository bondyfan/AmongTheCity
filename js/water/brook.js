import { CHUNK } from '../config.js';
import { pointInPolygon } from '../geo.js';
export { buried, naturalBrook, brookCells } from './brook-survey.js';

export const sat = t => Math.max(0,Math.min(1,t));
export function ease(t) { t=sat(t); return t*t*(3-2*t); }
export function jitter(i,j,s=0) {
  let n=Math.imul(i,0x632be5ab)^Math.imul(j,0x85157af5)^Math.imul(s,0x9e3779b9);
  n=Math.imul(n^(n>>>16),0x7feb352d);
  n=Math.imul(n^(n>>>15),0x846ca68b);
  return ((n^(n>>>16))>>>0)/4294967296;
}
function noise(s,seed) {
  const i=Math.floor(s);
  return 2*((1-ease(s-i))*jitter(i,seed)+ease(s-i)*jitter(i+1,seed))-1;
}

function course(f,x0,z0) {
  const p=f.p, path=[], half=Math.max(.48,f.w*.5);
  const seed=Math.round(p[0][0]*10)^Math.imul(Math.round(p[0][1]*10),541);
  let length=0;
  for(let i=1;i<p.length;i++){
    const [x,z]=p[i-1], dx=p[i][0]-x, dz=p[i][1]-z, L=Math.hypot(dx,dz);
    if(L<.01) continue;
    // Restrict even a multi-kilometre leg to this cell. Advance length
    // over skipped legs too, so both sides share the very same samples.
    const steps=Math.ceil(L/1.05), mx=x0+CHUNK/2-x, mz=z0+CHUNK/2-z;
    const reach=CHUNK*.71+26, middle=(mx*dx+mz*dz)/L;
    if(Math.abs(mx*dz-mz*dx)>reach*L){length+=L;continue;}
    const first=Math.max(0,Math.floor((middle-reach)*steps/L));
    const end=Math.min(steps,Math.ceil((middle+reach)*steps/L));
    for(let k=first;k<end;k++){
      const d=k*L/steps, s=length+d;
      // Preserve every surveyed junction. Long simplified legs can wander
      // more freely in the middle than near a crossing or a short turn.
      const swing=.45*noise(s/8,seed)+.74*Math.sin(.407*s+1.36*noise(s/9,seed+4)+seed%37);
      const bend=ease(Math.min(d,L-d)/6)*Math.min(1.18,half*.91)*
        (swing+.26*noise(s/3.7,seed+21)+.058*noise(s/1.63,seed+2));
      const gx=x+dx*d/L,gz=z+dz*d/L;
      path.push({x:gx-dz*bend/L,z:gz+dx*bend/L,gx,gz,s});
    }
    length+=L;
  }
  if(path.length && length-path.at(-1).s<=1.051){
    const [x,z]=p.at(-1);
    path.push({x,z,gx:x,gz:z,s:length});
  }
  for(let i=0;i<path.length;i++){
    const a=path[Math.max(0,i-1)], b=path[i], c=path[Math.min(path.length-1,i+1)];
    const L=Math.hypot(c.x-a.x,c.z-a.z)||1;
    b.dx=(c.x-a.x)/L; b.dz=(c.z-a.z)/L;
    b.w=half*(.87+.226*noise(b.s/5.15,seed+5)+.102*noise(b.s/1.63,seed+18));
    b.pool=noise(b.s/5.7,seed+3);
  }
  const spans=[];
  for(let i=1;i<path.length;i++) {
    const a=path[i-1], b=path[i], dx=b.x-a.x,dz=b.z-a.z;
    if(b.s-a.s>1.051 || dx*dx+dz*dz<1e-10)continue;
    const turn=(a.dx*b.dz-a.dz*b.dx);
    spans.push({a,b,dx,dz,inv:1/(dx*dx+dz*dz),turn});
  }
  return spans;
}

// Spatial bins are local to the loaded cell, including in workers. The
// underlying samples use distances along the whole way. No phase reset on
// a tile border, on returning to a cell, or when changing detail.
const fields=new WeakMap(), BIN=8;
export function brookField(cell,x,z) {
  const list=cell?.brooks;
  if(!list?.length)return null;
  let field=fields.get(cell);
  if(field && field.list===list && field.count===list.length && field.water===cell.water)return field;
  const x0=Math.floor(x/CHUNK)*CHUNK,z0=Math.floor(z/CHUNK)*CHUNK;
  const bins=new Map();
  // A fork can arrive in either tile order. Break equal-distance ties
  // consistently, with the wider receiving channel first.
  const sorted=list.length<2?list:[...list].sort((a,b)=>b.w-a.w ||
    a.p[0][0]-b.p[0][0] || a.p[0][1]-b.p[0][1] ||
    a.p.at(-1)[0]-b.p.at(-1)[0] || a.p.at(-1)[1]-b.p.at(-1)[1]);
  for(const f of sorted)for(const e of course(f,x0,z0)){
    const {a}=e;
    if(a.x<x0-12||a.x>x0+CHUNK+12||a.z<z0-12||a.z>z0+CHUNK+12)continue;
    for(let i=Math.floor((a.x-10)/BIN);i<=Math.floor((a.x+10)/BIN);i++)
      for(let j=Math.floor((a.z-10)/BIN);j<=Math.floor((a.z+10)/BIN);j++){
        const key=i*1048576+j;
        (bins.get(key)??bins.set(key,[]).get(key)).push(e);
      }
  }
  field={bins,list,count:list.length,x0,z0,water:cell.water};
  fields.set(cell,field);
  return field;
}

export function nearest(field,x,z,reach=6) {
  const spans=field?.bins.get(Math.floor(x/BIN)*1048576+Math.floor(z/BIN));
  if(!spans)return null;
  let best=reach*reach, edge, t;
  for(const e of spans){
    const u=x-e.a.x, v=z-e.a.z, k=sat((u*e.dx+v*e.dz)*e.inv);
    const d=(u-k*e.dx)**2+(v-k*e.dz)**2;
    if(d>=best)continue;
    best=d; edge=e; t=k;
  }
  if(!edge)return null;
  const {a,b,dx,dz,turn}=edge, cx=a.x+t*dx,cz=a.z+t*dz;
  const tx=a.dx+t*(b.dx-a.dx),tz=a.dz+t*(b.dz-a.dz);
  const side=(z-cz)*tx-(x-cx)*tz<0?-1:1;
  const s=a.s+t*(b.s-a.s);
  const w=a.w+t*(b.w-a.w);
  const d=Math.sqrt(best);
  const outer=Math.tanh(-turn*side*6.5);
  const bar=.5+.5*noise(s/3.72,side*443)-.45*outer;
  const shore=d-w*(1+.085*noise(s/1.7,side*827)-.16*bar);
  const bank=1.02+.31*w+.38*bar+.25*noise(s/2.74,side*657);
  return {cx,cz,a,b,t,tx,tz,side,s,d,w,shore,bank,outer,bar,pool:a.pool+t*(b.pool-a.pool)};
}

// A transverse slope in the DEM describes the valley sides. Carry a single
// elevation across the water instead of tilting it with those sides.
function station(node,terrain,cache) {
  const known=cache?.get(node);
  if(known)return known;
  const {gx:cx,gz:cz,dx:tx,dz:tz,w}=node;
  const h=(x,z)=>terrain?.heightAt(x,z)??0;
  const mid=h(cx,cz), across=(h(cx-tz*1.6,cz+tx*1.6)-h(cx+tz*1.6,cz-tx*1.6))/3.2;
  const grade=sat((h(cx-tx*2,cz-tz*2)-h(cx+tx*2,cz+tz*2))*3.5);
  const water=mid-(.26+.105*w+Math.min(.88,Math.abs(across)*(w+1.04)));
  const sample={water,grade};
  cache?.set(node,sample);
  return sample;
}

export function section(q,x,z,terrain,ground,cache) {
  const {shore,bank,bar,w,outer,pool,t}=q;
  const a=station(q.a,terrain,cache),b=station(q.b,terrain,cache);
  const water=a.water+t*(b.water-a.water),grade=a.grade+t*(b.grade-a.grade);
  const inside=sat(-shore/w);
  const depth=inside*Math.max(.065,.23+.14*w+.103*pool-.068*grade+(.15*outer-.048*bar)*(1-inside))*(1.55-.55*inside);
  const k=sat(shore/bank), gravel=sat(.49+bar*.47-.31*outer-k);
  const rough=.025*Math.sin(13*x+5*z)+.018*Math.cos(8*z-3*x);
  const y=water-depth+(ground-water)*(k+.76*k*(1-k)*(2*k-1))+
    4*k*(1-k)*(rough+.032*outer-.051*bar);
  const speed=.16+.39*inside+.24*grade-.09*pool+.08*outer*inside;
  return {...q,water,y:k>=1?ground:y,depth,gravel,k,grade,speed};
}

export function inMappedWater(polygons,x,z) {
  return polygons?.some(p=>pointInPolygon(x,z,p.o) && !p.i?.some(h=>pointInPolygon(x,z,h)));
}

export function brookAt(cell,x,z,terrain,ground) {
  if(!cell?.brooks?.length)return null;
  const q=nearest(brookField(cell,x,z),x,z);
  if(!q||q.shore>=q.bank||inMappedWater(cell.water,x,z))return null;
  return section(q,x,z,terrain,ground??terrain?.heightAt(x,z)??0);
}
