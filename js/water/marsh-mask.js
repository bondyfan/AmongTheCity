import { CHUNK } from '../config.js';
import { distPointToSegment } from '../geo.js';
import { waterwaysIn } from '../meshes.js';
import { onQuay } from '../quayedge.js';
import { ease } from './brook.js';

// A subcell can be wholly inside a huge multipolygon. Keep even the
// distant edges crossing its eastward ray, but measure only nearby edges.
export const BLOCK=CHUNK/4;
function outline(area,x0,z0,pad) {
  const edges=[],near=[];
  const left=x0-pad,top=z0-pad,right=x0+BLOCK+pad,bottom=z0+BLOCK+pad;
  for(const ring of [area.o,...(area.i??[])]) {
    for(let i=0,j=ring.length-1;i<ring.length;j=i++) {
      const [x,z]=ring[j],[u,v]=ring[i];
      if(Math.max(x,u)<left || Math.max(z,v)<top || Math.min(z,v)>bottom) continue;
      if(Math.min(x,u)<=right) near.push([x,z,u,v]);
      if(z!==v) edges.push([x,z,v,(u-x)/(v-z)]);
    }
  }
  if(!edges.length && !near.length) return null;
  return (x,z)=>{
    let inside=false;
    for(const [a,b,d,k] of edges) if((b>z)!==(d>z) && x<a+(z-b)*k) inside=!inside;
    let dist=pad;
    for(const [a,b,c,d] of near) dist=Math.min(dist,distPointToSegment(x,z,a,b,c,d));
    return inside?dist:-dist;
  };
}

function exclusions(city,x0,z0,decks) {
  const fixed=[],lines=[],forest=[],seen=new Set(),ponds=[];
  for(const {rec} of decks) {
    const test=outline(rec,x0,z0,8);
    if(test) fixed.push(test);
    const [x,z]=rec.bank;
    lines.push([x,z,x,z,2.4]);
  }
  // Index neighbouring features too. The centre of a road (or a narrow
  // trench lacking a water polygon) may lie over the chunk boundary.
  for(let i=Math.floor((x0-18)/CHUNK);i<=Math.floor((x0+BLOCK+18)/CHUNK);i++)
    for(let j=Math.floor((z0-18)/CHUNK);j<=Math.floor((z0+BLOCK+18)/CHUNK);j++) {
      const key=i+','+j,c=city.chunkIndex.get(key);
      if(!c) continue;
      for(const field of ['water','pools','buildings','paved','green']) for(const f of c[field]??[]) {
        if(!f.o || seen.has(f)) continue;
        seen.add(f);
        const wood=field==='green' && (f.t==='forest'||f.t==='wood');
        if(field==='green' && !wood && !['pitch','playground','cemetery','orchard','allotments'].includes(f.t)) continue;
        const test=outline(f,x0,z0,12);
        if(test) (wood?forest:field==='water'?ponds:fixed).push(test);
      }
      for(const ways of [c.roads,c.rails,c.brooks,city.waterways?.length?waterwaysIn(city,key):null])
        for(const f of ways??[]) {
          if(!f.p || seen.has(f) || (f.tunnel && f.tunnel!=='no')) continue;
          seen.add(f);
          const road=ways===c.roads || ways===c.rails;
          const pad=(f.w??3)*.5+(road?(f.d||f.br?4.8:1.75):3.6);
          for(let k=1;k<f.p.length;k++) {
            const [a,b]=f.p[k-1],[u,v]=f.p[k];
            if(Math.max(a,u)<x0-pad-5 || Math.min(a,u)>x0+BLOCK+pad+5 ||
               Math.max(b,v)<z0-pad-5 || Math.min(b,v)>z0+BLOCK+pad+5) continue;
            lines.push([a,b,u,v,pad]);
          }
        }
    }
  return (x,z,out)=>{
    if(onQuay(x,z)) return false;
    for(const [a,b,c,d,pad] of lines) out.edge=Math.min(out.edge,distPointToSegment(x,z,a,b,c,d)-pad);
    for(const test of fixed) out.edge=Math.min(out.edge,-test(x,z)-1.9);
    for(const test of ponds) {
      const d=-test(x,z);
      out.edge=Math.min(out.edge,d-2.6);
      out.near=Math.max(out.near,ease(1-d/12));
    }
    if(out.edge<=0) return false;
    for(const test of forest) out.wood=Math.max(out.wood,ease(.5+test(x,z)/5));
    return true;
  };
}

// A cell has one owner even where two surveyed wetlands overlap. Prefer
// the interior and use a stable tie break independent of network order.
export function marshMask(city,areas,x0,z0,decks=[]) {
  const checks=areas.map(f=>({f,test:outline(f,x0,z0,6)})).filter(a=>a.test);
  if(!checks.length) return null;
  checks.sort((a,b)=>a.f.id<b.f.id?-1:1);
  const allow=exclusions(city,x0,z0,decks);
  return (x,z)=>{
    let edge=0,area;
    for(const {f,test} of checks) {
      const d=test(x,z);
      if(d>edge) {edge=d;area=f;}
    }
    if(!area) return null;
    const out={edge,t:area.t,near:0,wood:0};
    return allow(x,z,out)?out:null;
  };
}
