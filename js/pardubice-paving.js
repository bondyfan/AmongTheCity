import * as THREE from 'three';
import { LAYER_Y } from './config.js';
import { chunkKey, railGradeY } from './geo.js';
import { nearestSeg } from './roadsegments.js';
import { worldAt } from './station-layout.js';

// Sections through the mapped islands in the station frame. Split at
// the narrowing of platform 2 and the switch beside the end of track 3.
// Each end has [u, north edge, south edge]. The bay shares the hall level.
const rows = [
  [[-125.5,-16.9,-13.3],[-87.4,-17.06,-13.33]],
  [[-87.4,-20.7,-13.33],[80.4,-20.7,-13.47]],
  [[80.4,-18.6,-13.47],[92.9,-18.56,-13.48]],
  [[92.9,-20.56,-13.48],[93.85,-20.56,-13.48],[136,-20.42,-16.62]],
  [[-125,-5.2,5.2],[109.6,-4.7,5.5]],
  [[109.6,2.61,5.5],[171.55,2.47,5.57]],
  [[-225,19.2,28.7],[-180.6,18.51,28.78],[172.1,18.96,29.41],[211.4,20.38,29.48]],
  [[-177.4,37.16,43.66],[-170.9,37.17,45.63],[-145.4,37.2,47.22],
    [59.8,37.49,48.51],[242.1,37.74,48.47],[257.6,37.76,47.65]],
  [[-21.15,75.54,82.84],[229.35,76.03,83.33]],
];
const mix = (a,b,t) => a+(b-a)*t;

// Use the nearest actual way's grade, even where an unrelated polygon,
// a footbridge or the platform would win a general ground height query.
export function railHead(world,x,z,reach=.15) {
  const hit = {};
  let height;
  for (const way of world?.city?.chunkIndex?.get(chunkKey(x,z))?.rails ?? []) {
    if (way.t!=='rail' || way.br) continue;
    const along = nearestSeg(way,x,z,reach,hit);
    if (hit.d>=reach) continue;
    const y = railGradeY(way,along,world.terrain);
    if (!Number.isFinite(y)) continue;
    reach = hit.d;
    height = y + LAYER_Y.rail + .04;
  }
  return height;
}

// Sample once. The meshes, landings, passengers and walker interpolate
// exactly the same chords, also after the supporting tile streams out.
export function platformPlan(s,world) {
  const plan = [];
  function level(u,a,b) {
    const p = worldAt(s,u,(a+b)/2);
    const y = world.terrain.heightAt(p.x,p.z);
    const edge = worldAt(s,u,b<0 || (a>2 && a<4) ? b+1.9 : a-1.9);
    const top = railHead(world,edge.x,edge.z,1.15) ?? y+LAYER_Y.rail+.04;
    // Platform 1 opens directly into the hall. Keep the two stair
    // landings and doors at the same grade, rising beyond the building.
    const rise = b<0 ? Math.min(1,Math.max(0,(Math.abs(u)-53)/17)) : 1;
    return mix(y+.18,top+.55,rise);
  }
  for (const knots of rows) {
    const first = knots[0], last = knots.at(-1);
    const gaps = s.flights.filter(f=>f.axis==='u' && f.c>first[1] && f.c<first[2]
      && f.span.u0>=first[0] && f.span.u1<=last[0]).map(f=>f.span);
    const cuts = new Set([...knots.map(p=>p[0]), ...gaps.flatMap(r=>[r.u0,r.u1])]);
    for (let u=Math.ceil(first[0]/5)*5;u<last[0];u+=5) cuts.add(u);
    const sections = [...cuts].sort((a,b)=>a-b).map(u=>{
      let i=1;
      while (u>knots[i][0]) i++;
      const [x,a,b]=knots[i-1], [xx,aa,bb]=knots[i], k=(u-x)/(xx-x);
      const lo=mix(a,aa,k), hi=mix(b,bb,k);
      return {u,lo,hi,y:level(u,lo,hi)};
    });
    // At a change of width, retain the previous landing across the joint.
    const previous=plan.at(-1)?.sections.at(-1);
    if (previous?.u===first[0]) sections[0].y=previous.y;
    plan.push({sections,gaps});
  }
  function surface(u,v) {
    for (const {sections} of plan) {
      if (u<sections[0].u || u>sections.at(-1).u) continue;
      let lo=0, hi=sections.length-1;
      while (hi-lo>1) {
        const mid=(hi+lo)>>1;
        if (sections[mid].u>u) hi=mid; else lo=mid;
      }
      const a=sections[lo], b=sections[hi], k=(u-a.u)/(b.u-a.u);
      if (v>=mix(a.lo,b.lo,k) && v<=mix(a.hi,b.hi,k)) return mix(a.y,b.y,k);
    }
    return null;
  }
  return {plan,surface};
}

// A 2.4 m repeat of precast concrete. The joints follow the station,
// including at the bevel of the exposed lip. Mips resolve the fine grit.
function concrete() {
  const n=512, pixels=new Uint8Array(n*n*4);
  let seed=783;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const slabs=Array.from({length:16},()=>rand()*17);
  for (let y=0,i=0;y<n;y++) for (let x=0;x<n;x++) {
    const d=Math.min(x%128,y%128,127-x%128,127-y%128);
    const tone=223+slabs[(x>>7)+4*(y>>7)]+(rand()-.5)*24;
    const shade=d===0 ? .53 : d===1 ? .86 : d===2 ? 1.03 : 1;
    const grit=rand()<.027 ? .76 : 1;
    const value=tone*shade*grit;
    pixels[i++]=value;
    pixels[i++]=value;
    pixels[i++]=value;
    pixels[i++]=255;
  }
  const map=new THREE.DataTexture(pixels,n,n);
  map.colorSpace=THREE.SRGBColorSpace;
  map.wrapS=map.wrapT=THREE.RepeatWrapping;
  map.generateMipmaps=true;
  map.minFilter=THREE.LinearMipmapLinearFilter;
  map.magFilter=THREE.LinearFilter;
  map.needsUpdate=true;
  return map;
}

// Cross section in metres from the platform edge inward. The coping,
// raised guide ribs and inset warning stripe meet at shared edges.
const edgeProfile=[
  [.09,-1.05,0x645e58],[.09,-.16,0x474440],[0,-.16,0xa69e90],
  [0,-.022,0xdedacc],[.022,0,0xeee9da],[.29,0,0x968e80],
  [.31,0,0xbfb8a9],
];
for (let i=0;i<6;i++) {
  const x=.344+i*.068;
  edgeProfile.push([x,0,0x8e867a],[x+.009,.006,0xd6cfc0],
    [x+.032,.006,0x9b9586],[x+.041,0,0xbdb6a9]);
}
edgeProfile.push([.76,0,0x756f64],[.79,0,0xffcb37],[.94,0,0x78736b],[.96,0]);

export function buildPaving(parent,plan) {
  const positions=[], colors=[], uv=[], indices=[];
  const tint=new THREE.Color();
  function face(p,q,r,t,color) {
    const i=positions.length/3;
    tint.setHex(color);
    for (const [u,h,v,across] of [p,q,r,t]) {
      positions.push(u,h-parent.position.y,v);
      colors.push(tint.r,tint.g,tint.b);
      uv.push(u/2.4,across/2.4);
    }
    indices.push(i,i+1,i+2,i,i+2,i+3);
  }
  function cap({u,y,lo,hi},other,sign) {
    // Consecutive sections share their southern edge. Only the exposed
    // return of the wider one needs a wall at a narrowing.
    if (other?.u===u) hi=Math.min(hi,other.lo);
    if (hi<=lo) return;
    if (sign<0) [lo,hi]=[hi,lo];
    face([u,y,lo,lo],[u,y,hi,hi],[u,y-1.05,hi,hi],[u,y-1.05,lo,lo],0x827d72);
  }
  for (const [j,{sections,gaps}] of plan.entries()) {
    cap(sections[0],plan[j-1]?.sections.at(-1),-1);
    cap(sections.at(-1),plan[j+1]?.sections[0],1);
    for (let i=1;i<sections.length;i++) {
      const a=sections[i-1], b=sections[i];
      const gap=gaps.find(r=>r.u0<=a.u && b.u<=r.u1);
      const hall=a.hi<0;
      for (const side of [1,-1]) {
        const at=(s,[d,h])=>[s.u,s.y+h,side===1 ? s.lo+d : s.hi-d, d+h+.1];
        const [p,q]=side===1 ? [a,b] : [b,a];
        if (hall && side===1) {
          face(at(p,[0,-1]),at(p,[0,0]),at(q,[0,0]),at(q,[0,-1]),0x837f75);
          continue;
        }
        for (let j=1;j<edgeProfile.length;j++) {
          const l=edgeProfile[j-1], r=edgeProfile[j];
          face(at(p,l),at(p,r),at(q,r),at(q,l),l[2]);
        }
      }
      const tile=(s,v)=>[s.u,s.y,v,v];
      const band=(l,r)=>face(tile(a,l(a)),tile(a,r(a)),tile(b,r(b)),tile(b,l(b)),0xb5b3ac);
      const north=s=>hall ? s.lo : s.lo+.96, south=s=>s.hi-.96;
      if (gap) {
        band(north,()=>gap.v0);
        band(()=>gap.v1,south);
      } else band(north,south);
    }
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const mesh=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({
    map:concrete(),vertexColors:true,roughness:.89,
  }));
  mesh.name='Pardubice • hrany a dlažba';
  mesh.receiveShadow=true;
  parent.add(mesh);
}
