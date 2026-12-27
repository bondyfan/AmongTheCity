import { CHUNK } from '../config.js';
import { pointInPolygon } from '../geo.js';
import { channelReach, halfWidth, naturalBrook } from './brook-survey.js';
import { waterLevelAt } from './level.js';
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

function course(f,x0,z0,polygons,mouths) {
  const p=f.p, path=[], half=halfWidth(f), wide=!naturalBrook(f);
  const reach=CHUNK*.71+channelReach(f)+18;
  const seed=Math.round(p[0][0]*10)^Math.imul(Math.round(p[0][1]*10),541);
  let length=0;
  for(let i=1;i<p.length;i++){
    const [x,z]=p[i-1], dx=p[i][0]-x, dz=p[i][1]-z, L=Math.hypot(dx,dz);
    if(L<.01) continue;
    // Restrict even a multi-kilometre leg to this cell. Advance length
    // over skipped legs too, so both sides share the very same samples.
    const steps=Math.ceil(L/1.05), mx=x0+CHUNK/2-x, mz=z0+CHUNK/2-z;
    const middle=(mx*dx+mz*dz)/L;
    if(Math.abs(mx*dz-mz*dx)>reach*L){length+=L;continue;}
    const first=Math.max(0,Math.floor((middle-reach)*steps/L));
    const end=Math.min(steps,Math.ceil((middle+reach)*steps/L));
    for(let k=first;k<end;k++){
      const d=k*L/steps, s=length+d;
      // Preserve every surveyed junction. Long simplified legs can wander
      // more freely in the middle than near a crossing or a short turn.
      const swing=.45*noise(s/8,seed)+.74*Math.sin(.407*s+1.36*noise(s/9,seed+4)+seed%37);
      const bend=wide ? ease(Math.min(d,L-d)/10)*(.61*noise(s/17,seed)+.18*noise(s/6,seed+8))
        : ease(Math.min(d,L-d)/6)*Math.min(1.18,half*.91)*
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
    b.wide=wide;
    b.w=wide ? half+Math.min(1,half*.25)*(.52*noise(b.s/10,seed+5)+.12*noise(b.s/3,seed+18))
      : half*(.87+.226*noise(b.s/5.15,seed+5)+.102*noise(b.s/1.63,seed+18));
    b.pool=noise(b.s/5.7,seed+3);
  }
  if(polygons?.length) connectMouths(path,polygons,mouths,length);
  const spans=[];
  for(let i=1;i<path.length;i++) {
    const a=path[i-1], b=path[i], dx=b.x-a.x,dz=b.z-a.z;
    if(b.s-a.s>1.051 || dx*dx+dz*dz<1e-10 || (a.cover && b.cover))continue;
    const turn=(a.dx*b.dz-a.dz*b.dx);
    spans.push({a,b,dx,dz,inv:1/(dx*dx+dz*dz),turn,half});
  }
  return spans;
}

// A surveyed centreline often continues for kilometres inside the river
// polygon. Keep it for flow, but never cut either of that polygon's banks
// from inside. Only a genuine crossing gets a transition to its level.
function connectMouths(path,polygons,mouths,length) {
  // An island within the same outline has its own land plate. A flow
  // axis across it must not cut a shortcut through that plate either.
  for(const a of path) a.cover=polygons.find(p=>pointInPolygon(a.gx,a.gz,p.o));
  // An endpoint can land exactly on the outside edge of the polygon
  // according to the ray test. Only look past true ends of this survey,
  // never past the artificial ends of a cell's sampling window.
  if(path.length>1)for(const i of [0,path.length-1]){
    const tip=path[i],prev=path[i?i-1:1];
    if(tip.cover || tip.s!==(i?length:0))continue;
    const d=.02/Math.abs(tip.s-prev.s);
    tip.cover=polygons.find(p=>pointInPolygon(tip.gx+(tip.gx-prev.gx)*d,tip.gz+(tip.gz-prev.gz)*d,p.o));
  }
  for(let i=1;i<path.length;i++) {
    const a=path[i-1],b=path[i];
    if(!!a.cover===!!b.cover || b.s-a.s>1.051) continue;
    const step=a.cover?1:-1, wet=a.cover?a:b, dry=a.cover?b:a;
    // Measure against the survey, not procedural bends at the edge.
    let lo=0,hi=1;
    for(let k=0;k<8;k++){
      const t=(lo+hi)/2;
      if(pointInPolygon(wet.gx+t*(dry.gx-wet.gx),wet.gz+t*(dry.gz-wet.gz),wet.cover.o)) lo=t;
      else hi=t;
    }
    const mouth={x:wet.gx+lo*(dry.gx-wet.gx),z:wet.gz+lo*(dry.gz-wet.gz),
      s:wet.s+lo*(dry.s-wet.s),body:wet.cover,w:wet.w};
    mouths.push(mouth);
    for(let j=a.cover?i-1:i;j>=0&&j<path.length;j+=step){
      const p=path[j],d=Math.abs(p.s-mouth.s);
      if(d>14 || (p.cover && p!==wet))break;
      if(!p.mouth || d<Math.abs(p.s-p.mouth.s)) p.mouth=mouth;
      const t=ease((d-1)/5);
      p.x=p.gx+t*(p.x-p.gx);p.z=p.gz+t*(p.z-p.gz);
    }
  }
}

// Spatial bins are local to the loaded cell, including in workers. The
// underlying samples use distances along the whole way. No phase reset on
// a tile border, on returning to a cell, or when changing detail.
const fields=new WeakMap(), BIN=8;
export function brookField(cell,x,z) {
  const list=cell?.brooks;
  if(!list?.length)return null;
  let field=fields.get(cell);
  if(field && field.list===list && field.count===list.length && field.water===cell.water &&
    field.waterCount===cell.water?.length && field.outlets===cell.outlets &&
    field.outletCount===cell.outlets?.length)return field;
  const x0=Math.floor(x/CHUNK)*CHUNK,z0=Math.floor(z/CHUNK)*CHUNK;
  const bins=new Map(),mouths=[];
  let radius=6;
  // A fork can arrive in either tile order. Break equal-distance ties
  // consistently, with the wider receiving channel first.
  const sorted=list.length<2?list:[...list].sort((a,b)=>b.w-a.w ||
    a.p[0][0]-b.p[0][0] || a.p[0][1]-b.p[0][1] ||
    a.p.at(-1)[0]-b.p.at(-1)[0] || a.p.at(-1)[1]-b.p.at(-1)[1]);
  const polygons=cell.outlets?.length?[...(cell.water??[]),...cell.outlets]:cell.water;
  for(const f of sorted)for(const e of course(f,x0,z0,polygons,mouths)){
    const {a,half}=e,pad=a.wide?half+9:10;
    if(a.x<x0-pad-2||a.x>x0+CHUNK+pad+2||a.z<z0-pad-2||a.z>z0+CHUNK+pad+2)continue;
    radius=Math.max(radius,pad-2);
    for(let i=Math.floor(Math.max(x0-8,a.x-pad)/BIN);i<=Math.floor(Math.min(x0+CHUNK+8,a.x+pad)/BIN);i++)
      for(let j=Math.floor(Math.max(z0-8,a.z-pad)/BIN);j<=Math.floor(Math.min(z0+CHUNK+8,a.z+pad)/BIN);j++){
        const key=i*1048576+j;
        (bins.get(key)??bins.set(key,[]).get(key)).push(e);
      }
  }
  field={bins,list,count:list.length,x0,z0,water:cell.water,waterCount:cell.water?.length,
    outlets:cell.outlets,outletCount:cell.outlets?.length,radius,mouths};
  fields.set(cell,field);
  return field;
}

export function nearest(field,x,z,reach=field?.radius??6) {
  const spans=field?.bins.get(Math.floor(x/BIN)*1048576+Math.floor(z/BIN));
  if(!spans)return null;
  let best=Infinity, edge, t, second=Infinity, other, v2;
  for(const e of spans){
    const u=x-e.a.x, v=z-e.a.z, k=sat((u*e.dx+v*e.dz)*e.inv);
    // At a tributary the distance to the closer axis can select a dry
    // bank in the middle of the wider river. Compare channel margins.
    const r2=(u-k*e.dx)**2+(v-k*e.dz)**2;
    if(r2>=reach*reach)continue;
    const d=Math.sqrt(r2)-e.half;
    if(d>=best){
      if(e.half!==edge.half && d<second) {second=d;other=e;v2=k;}
      continue;
    }
    if(edge && e.half!==edge.half) {second=best;other=edge;v2=t;}
    best=d; edge=e; t=k;
  }
  if(!edge)return null;
  const q=atEdge(edge,t,best,x,z);
  // A tributary and the river must meet at one elevation. Centre the
  // blend on their common margin, so switching axes cannot make a step.
  if(other && second-best<3 && (edge.a.wide || other.a.wide)) {
    const b=atEdge(other,v2,second,x,z);
    const blend=.5*ease(1-(second-best)/3);
    q.join={a:b.a,b:b.b,t:v2,blend};
    q.shore=Math.min(q.shore,b.shore);
    for(const k of ['bank','bar','w','outer','pool','tx','tz']) q[k]+=blend*(b[k]-q[k]);
  }
  return q;
}

function atEdge(edge,t,best,x,z) {
  const {a,b,dx,dz,turn}=edge, cx=a.x+t*dx,cz=a.z+t*dz;
  const tx=a.dx+t*(b.dx-a.dx),tz=a.dz+t*(b.dz-a.dz);
  const side=(z-cz)*tx-(x-cx)*tz<0?-1:1;
  const s=a.s+t*(b.s-a.s);
  const w=a.w+t*(b.w-a.w);
  const d=best+edge.half;
  const outer=Math.tanh(-turn*side*6.5);
  const bar=.5+.5*noise(s/3.72,side*443)-.45*outer;
  const wide=a.wide;
  const shore=wide ? d-w-.17*noise(s/2.8,side*827)+.32*bar
    : d-w*(1+.085*noise(s/1.7,side*827)-.16*bar);
  const bank=wide ? 2.45+Math.min(1.25,.16*w)+.57*bar+.36*noise(s/5,side*657)
    : 1.02+.31*w+.38*bar+.25*noise(s/2.74,side*657);
  return {cx,cz,a,b,t,tx,tz,side,s,d,w,shore,bank,outer,bar,wide,pool:a.pool+t*(b.pool-a.pool)};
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
  // Keep the 1.2 m centreline datum of broad line-only rivers. A
  // hillside may need a lower level for the downhill bank to stay dry.
  const drop=node.wide ? Math.max(1.2,Math.abs(across)*w+.18)
    : .26+.105*w+Math.min(.88,Math.abs(across)*(w+1.04));
  let water=mid-drop;
  if(node.mouth) {
    const m=node.mouth, distance=Math.abs(node.s-m.s);
    const target=cache?.get(m)??waterLevelAt(m.body,m.x,m.z,terrain);
    cache?.set(m,target);
    water+=(target-water)*(1-ease((distance-1.6)/12));
  }
  const sample={water,grade};
  cache?.set(node,sample);
  return sample;
}

export function section(q,x,z,terrain,ground,cache) {
  const {shore,bank,bar,w,outer,pool,t}=q;
  const a=station(q.a,terrain,cache),b=station(q.b,terrain,cache);
  let water=a.water+t*(b.water-a.water),grade=a.grade+t*(b.grade-a.grade);
  if(q.join) {
    const j=q.join, u=station(j.a,terrain,cache),v=station(j.b,terrain,cache);
    water+=j.blend*(u.water+j.t*(v.water-u.water)-water);
    grade+=j.blend*(u.grade+j.t*(v.grade-u.grade)-grade);
  }
  const inside=sat(-shore/w);
  const depth=inside*Math.max(.065,.23+.14*Math.min(w,4)+.103*pool-.068*grade+(.15*outer-.048*bar)*(1-inside))*(1.55-.55*inside);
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
