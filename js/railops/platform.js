import { brnoPlan, platforms, section } from '../brno-nadrazi/plan.js';
import { PARDUBICE, definitions, local, prepare, flightAt } from '../station-layout.js';
import { chunkKey, pointInPolygon } from '../geo.js';
import { posAt } from '../expressroute.js';
import { WALK } from '../config.js';
import { heavyAtGrade, railPush } from '../railbarrier.js';
import { toWorld } from '../traindeck.js';

const brno=prepare(brnoPlan());
const [kolin,pce]=definitions.map(prepare);
const onMap=(st,s)=>Math.hypot(st.x-s.x,st.z-s.z)<220;
const mapped=(city,st)=>st.name==='Brno hlavní nádraží' && onMap(st,brno)
  || !!city.paved && (st.name==='Kolín' && onMap(st,kolin) || st.name==='Pardubice hlavní nádraží' && onMap(st,pce));

function clear(city,x,z) {
  const rails=city.chunkIndex?.get?.(chunkKey(x,z))?.rails ?? city.rails;
  const hit={};
  return !rails?.some(r=>heavyAtGrade(r) && railPush(r,x,z,WALK.radius,hit));
}
function platformAt(city,st,x,z) {
  if(st.name==='Brno hlavní nádraží' && onMap(st,brno)) {
    const {u,v}=local(brno,x,z);
    if(u< -6 || u>185 || flightAt(brno,u,v)) return false;
    return platforms.some(row=>{
      const [a,b]=section(row,u);
      return v>a+.12 && v<b-.12;
    });
  }
  if(st.name==='Pardubice hlavní nádraží' && onMap(st,pce) && city.paved) {
    const {u,v}=local(pce,x,z);
    if(flightAt(pce,u,v))return false;
    return PARDUBICE.platforms.some(p=>u>p.u0+1 && u<p.u1-1 && v>p.v0 && v<p.v1);
  }
  if(st.name==='Kolín' && onMap(st,kolin)){
    const {u,v}=local(kolin,x,z);
    if(flightAt(kolin,u,v))return false;
  }
  const cell=city.chunkIndex?.get?.(chunkKey(x,z));
  const paving=cell?.paved ?? city.paved;
  if(paving?.some(f=>f.t==='platform'&&f.o&&pointInPolygon(x,z,f.o)))return true;
  return false;
}

// A POI alone can also match a siding *between* the two platform tracks.
// Keep that chain for through traffic, but never invite anyone across a rail.
export function servedTrack(city,r,st) {
  if(!mapped(city,st))return true;
  let left=0,right=0;
  for(const delta of [-58,-29,0,29,58]){
    const [x,z]=posAt(r,st.s+delta-1),[xx,zz]=posAt(r,st.s+delta+1);
    const length=Math.hypot(xx-x,zz-z);
    if(length<.1)continue;
    for(const d of [-3.6,3.6]){
      const px=(x+xx)/2-(zz-z)*d/length,pz=(z+zz)/2+(xx-x)*d/length;
      if(platformAt(city,st,px,pz)&&clear(city,px,pz)){
        if(d<0)left++;else right++;
      }
    }
  }
  return Math.max(left,right)>=3;
}

// The station may be beside a bend, so project each threshold separately.
// Pick one served side and keep the other leaves and short-platform
// overhangs interlocked, in the geometry and in the walking physics.
export function setPlatform(city,t) {
  const st=t.station;
  const doors=[];
  let left=0,right=0;
  for(const f of t.frames){
    f.enabled=f.spec.doors.map(()=>false);
    f.side=0;
    f.spec.doors.forEach((u,i)=>{
      const matches=[];
      for(const side of [-1,1]){
        const p=toWorld(f,u,side*3.4);
        const q=toWorld(f,u,side*3.85);
        if(platformAt(city,st,p.x,p.z)&&clear(city,p.x,p.z)&&clear(city,q.x,q.z)){
          matches.push(side);
          if(side<0)left++;else right++;
        }
      }
      doors.push({f,i,u,matches});
    });
  }
  const mid=t.frames[t.frames.length>>1];
  const normal=(st.z-mid.z)*mid.c-(st.x-mid.x)*mid.s;
  const side=left===right ? (normal<0?-1:1) : left>right?-1:1;
  for(const f of t.frames)f.side=side;
  for(const {f,i,matches} of doors)f.enabled[i]=matches.includes(side);
  if(!left && !right && !mapped(city,st)){
    // Several halts have no platform polygons in the tiles. In those
    // cases serve the 90 m around the POI on its side of the line.
    for(const {f,i,u} of doors){
      const p=toWorld(f,u,0);
      const q=toWorld(f,u,3.4*side);
      f.enabled[i]=Math.hypot(p.x-st.x,p.z-st.z)<55 && clear(city,q.x,q.z);
    }
  }
  t.platformRoute=t.route;
  t.platformStop=st;
}

export function exitDoor(t,at) {
  let nearest=null,best=Infinity;
  const from=toWorld(t.frames[at.i],at.u,at.v);
  for(const f of t.frames)f.spec.doors.forEach((u,i)=>{
    if(!f.enabled?.[i])return;
    const p=toWorld(f,u,3.4*f.side);
    const d=Math.hypot(p.x-from.x,p.z-from.z);
    if(d<best){best=d;nearest={...p,y:f.y};}
  });
  return nearest;
}
