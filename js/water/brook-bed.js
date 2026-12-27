import * as THREE from 'three';
import { SURF } from '../surfaces.js';
import { nearest, section, ease, sat, inMappedWater } from './brook.js';
import { dressBanks } from './brook-bank.js';

// Lower only the natural bank vertices crossed by an incoming channel.
// The same ranges feed BankContact after worker transfer. Quays, piers,
// locks and retaining walls are deliberately outside these ranges.
export function openStreamMouths(sink,field,terrain) {
  const ranges=sink.naturalBanks;
  if(!ranges || !field?.mouths.length)return;
  const cache=new Map();
  for(let i=0;i<ranges.length;i+=2)for(let j=ranges[i];j<ranges[i+1];j++) {
    const k=j*3,x=sink.pos[k],z=sink.pos[k+2];
    const q=nearest(field,x,z);
    if(!q || q.shore>=q.bank)continue;
    const m=q.a.mouth??q.b.mouth;
    if(!m || (x-m.x)**2+(z-m.z)**2>(m.w+q.bank)**2)continue;
    const s=section(q,x,z,terrain,terrain?.heightAt(x,z)??0,cache);
    const y=s.y-.04*(1-s.k);
    if(y>=sink.pos[k+1])continue;
    sink.pos[k+1]=y;
    sink.ln[j*2+1]=sat(y-s.water+.22);
    const nx=sink.nrm[k]*s.k,nz=sink.nrm[k+2]*s.k;
    sink.nrm[k]=nx;sink.nrm[k+1]=Math.sqrt(Math.max(0,1-nx*nx-nz*nz));sink.nrm[k+2]=nz;
  }
}

// Split only the ground reached by the stream. Subdivision of a shared edge
// depends on its two endpoints alone. Each patch of land is
// replaced once, even at a fork, with no overlapping polygon holes or caps.
export function carveBrook(g,ox,oz,field,terrain,sink,water,detail,wet,sparse,ground=terrain) {
  if(!field?.bins.size || !g)return g;
  const {position,uv,color,surf}=g.attributes;
  const ids=g.index?.array;
  const pos=[],tex=[],bed=[],flow=[],hydro=[],shade=[], cache=new Map();
  // Keep the aerial UV intact. Fade the turf first, then the wider
  // treeless verge, on the ground's own triangles.
  const fringe=uv && !surf ? [] : null;
  const fixed=sink.mark(), before=sink.layer;
  // Elevation tiles can change after a streaming miss. Cache only within
  // this build, never against a long-lived feature or cell.
  const nodes=[], stations=new Map();
  function vertex(x,z,y,u,v){
    let row=cache.get(x);
    if(!row)cache.set(x,row=new Map());
    let a=row.get(z);
    if(a)return a;
    const px=x+ox,pz=z+oz;
    let q=nearest(field,px,pz);
    // At ground-only distance the base quad has no polygon holes.
    if(!wet && q && inMappedWater(field.water,px,pz))q=null;
    const dist=q?q.shore-q.bank:5;
    a={x,z,px,pz,y,u,v,dist,q};
    row.set(z,a);
    return a;
  }
  function prepare(a){
    if(!a.rgb){
      const {q,px,pz,y}=a;
      const profile=section(q,px,pz,terrain,y,stations);
      a.y=profile.y;
      a.q=profile;
      const damp=1-ease((profile.y-profile.water)/.26);
      const moss=ease((profile.k-.15)*1.6)*(.76+.24*Math.sin(px*1.7+pz*.88));
      const light=(1-.42*damp)*(.87+.31*profile.gravel+.08*Math.sin(7*px-3*pz));
      a.rgb=[(.182-.098*moss)*light,(.134+.016*moss)*light,(.093+.015*profile.gravel-.042*moss)*light];
      a.snow=1-damp;
    }
  }
  function base(i){
    return nodes[i]??=vertex(position.getX(i),position.getZ(i),position.getY(i),uv?.getX(i),uv?.getY(i));
  }
  function mid(a,b){
    const x=(a.x+b.x)*.5,z=(a.z+b.z)*.5;
    const old=cache.get(x)?.get(z);
    if(old)return old;
    // New dry vertices must respect the same road cut as the original
    // triangle. The water level in section() still uses the survey.
    const y=ground?.heightAt(x+ox,z+oz)??0;
    return vertex(x,z,y,(a.u+b.u)*.5,(a.v+b.v)*.5);
  }
  function dry(a){
    pos.push(a.x,a.y,a.z);
    if(uv)tex.push(a.u,a.v);
    if(fringe)fringe.push(1-ease((a.dist-.73)/1.15),1-ease((a.dist-2)/2.5));
  }
  function surface(a){
    const q=a.q;
    bed.push(a.px,q.water,a.pz);
    flow.push(.5+.5*q.tx*q.speed,.5+.5*q.tz*q.speed,sat(.11+.72*q.grade-.12*q.pool));
    // uv1.y > 1 marks a brook. x stores true depth in metres. The surf
    // byte carries a local disturbance from an emergent stone.
    hydro.push(q.depth,2+sat(-q.shore/q.w));
    shade.push(0);
  }
  const banks=[];
  // The worker quantises each mesh in its own box. Where dirt meets
  // the photo, extend the soil just UNDER the dry surface so millimetre
  // differences in decoded edge positions cannot expose bright sky.
  function underlap(a,b,c) {
    if(a.dist<0 || b.dist<0)return;
    const dx=b.px-a.px,dz=b.pz-a.pz;
    const len=Math.hypot(dx,dz);
    if(len<.001)return;
    const t=((c.px-a.px)*dx+(c.pz-a.pz)*dz)/(len*len);
    const ox=a.px+t*dx-c.px,oz=a.pz+t*dz-c.pz;
    const inv=.035/Math.max(.001,Math.hypot(ox,oz));
    const x=ox*inv,z=oz*inv;
    const lane=sink.ln.length;
    sink.quad(b.px,b.y,b.pz,a.px,a.y,a.pz,
      a.px+x,a.y-.034,a.pz+z,b.px+x,b.y-.034,b.pz+z,...a.rgb);
    for(let i=lane;i<sink.ln.length;i+=2){sink.ln[i]=1;sink.ln[i+1]=-4;}
  }
  function triangle(a,b,c) {
    if(Math.min(a.dist,b.dist,c.dist)>=0 || !a.q || !b.q || !c.q){
      dry(a);dry(b);dry(c);
      return;
    }
    prepare(a);prepare(b);prepare(c);
    // One layer for the whole bank. Vary soil and shingle continuously
    // in the fragment instead of outlining individual triangles.
    sink.at(SURF.dirt);
    const start=sink.pos.length;
    sink.tri(a.px,a.y,a.pz,b.px,b.y,b.pz,c.px,c.y,c.pz,...a.rgb);
    const lane=sink.ln.length-6;
    let j=0;
    for(const n of [a,b,c]){
      const idx=start+j*3;
      sink.col[idx]=n.rgb[0];sink.col[idx+1]=n.rgb[1];sink.col[idx+2]=n.rgb[2];
      sink.ln[lane+2*j]=n.snow;
      sink.ln[lane+2*j+1]=-3-n.q.k;
      if(!n.indices){ banks.push(n); n.indices=[]; n.nx=n.ny=n.nz=0; }
      n.indices.push(idx);
      n.nx+=sink.nrm[start]; n.ny+=sink.nrm[start+1]; n.nz+=sink.nrm[start+2];
      j++;
    }
    if(Math.min(a.q.shore,b.q.shore,c.q.shore)<0) shoreline(a,b,c);
    if(a.dist<0)underlap(b,c,a);
    else if(b.dist<0)underlap(c,a,b);
    else underlap(a,b,c);
  }
  function shorePoint(a,b){
    // Always interpolate from the wet end so opposite windings agree.
    const da=a.q.water-a.y, db=b.q.water-b.y;
    const t=sat(da/Math.max(.00001,da-db));
    const mix=(u,v)=>u+(v-u)*t;
    const u=a.q,v=b.q;
    return {px:mix(a.px,b.px),pz:mix(a.pz,b.pz),q:{
      water:mix(u.water,v.water),depth:0,shore:0,w:1,tx:mix(u.tx,v.tx),tz:mix(u.tz,v.tz),
      speed:mix(u.speed,v.speed),grade:mix(u.grade,v.grade),pool:mix(u.pool,v.pool)}};
  }
  function shoreline(a,b,c){
    if(a.q.shore>=0){if(b.q.shore<0)return shoreline(b,c,a);return shoreline(c,a,b);}
    if(b.q.shore<0 && c.q.shore<0){surface(a);surface(b);surface(c);return;}
    if(b.q.shore>=0 && c.q.shore>=0){
      surface(a);surface(shorePoint(a,b));surface(shorePoint(a,c));return;
    }
    if(b.q.shore>=0)return shoreline(c,a,b);
    const bc=shorePoint(b,c);
    surface(a);surface(b);surface(bc);
    surface(a);surface(bc);surface(shorePoint(a,c));
  }
  function span(a,b) {
    const d=(a.x-b.x)**2+(a.z-b.z)**2;
    if(d<=.53 || Math.min(a.dist,b.dist)>=Math.sqrt(d)+.35)return 0;
    // Let deep, gently varying water span larger facets. Always refine
    // the actual contact line and both shoulders, independent of LOD.
    if(a.q?.wide && b.q?.wide && Math.max(a.q.shore,b.q.shore)<-1.3 && d<=5)return 0;
    return d;
  }
  function split(a,b,c,depth=0){
    const ab=span(a,b),bc=span(b,c),ca=span(c,a);
    const max=Math.max(ab,bc,ca);
    if(max && depth<20){
      if(max===bc){const d=a;a=b;b=c;c=d;}
      else if(max===ca){const d=c;c=b;b=a;a=d;}
      const m=mid(a,b);
      split(a,m,c,depth+1);
      split(m,b,c,depth+1);
    }else triangle(a,b,c);
  }
  for(let i=0,n=ids?.length??position.count;i<n;i+=3)
    split(base(ids?ids[i]:i),base(ids?ids[i+1]:i+1),base(ids?ids[i+2]:i+2));
  for(const a of banks){
    const scale=1/(Math.hypot(a.nx,a.ny,a.nz)||1);
    for(const i of a.indices){
      sink.nrm[i]=a.nx*scale;sink.nrm[i+1]=a.ny*scale;sink.nrm[i+2]=a.nz*scale;
    }
  }
  if(detail && banks.length) dressBanks(sink,banks,bed,shade,wet,field,sparse);
  sink.brookRange=[fixed,sink.mark()];
  sink.fixFrom(fixed);
  sink.at(before);
  if(bed.length) {
    const sheet=new THREE.BufferGeometry();
    sheet.setAttribute('position',new THREE.Float32BufferAttribute(bed,3));
    sheet.setAttribute('color',new THREE.Float32BufferAttribute(flow,3));
    sheet.setAttribute('surf',new THREE.Float32BufferAttribute(shade,1));
    sheet.setAttribute('uv1',new THREE.Float32BufferAttribute(hydro,2));
    sheet.computeVertexNormals();
    water.push(sheet);
  }
  // The original quad might be a shared asset. Leave it intact.
  const out=new THREE.BufferGeometry();
  out.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  if(uv)out.setAttribute('uv',new THREE.Float32BufferAttribute(tex,2));
  if(fringe && banks.length)out.setAttribute('uv1',new THREE.Float32BufferAttribute(fringe,2));
  if(surf)out.setAttribute('surf',new THREE.Float32BufferAttribute(new Float32Array(pos.length/3).fill(surf.getX(0)),1));
  if(color){
    const rgb=new Float32Array(pos.length);
    for(let i=0;i<rgb.length;i+=3)rgb.set(color.array.subarray(0,3),i);
    out.setAttribute('color',new THREE.BufferAttribute(rgb,3));
  }
  out.computeVertexNormals();
  return out;
}

// Clip only low lawn/woodland overlays. A parcel can be drawn from a
// different home cell, while the actual bed belongs to the cell under it.
export function trimBrookFill(g,fieldAt){
  if(!g)return;
  const p=g.attributes.position;
  const pieces=[];
  let changed=false;
  function cut(ax,ay,az,bx,by,bz,cx,cy,cz,n=0){
    const x=(ax+bx+cx)/3,z=(az+bz+cz)/3;
    const field=fieldAt(x,z);
    if(field) {
      const d=Math.max((ax-bx)**2+(az-bz)**2,(bx-cx)**2+(bz-cz)**2,(cx-ax)**2+(cz-az)**2);
      const q=nearest(field,x,z,Math.max(8,field.radius));
      if(q && q.shore-q.bank<Math.sqrt(d)){
        changed=true;
        if(d<=.55 || n>=5) {
          if(q.shore<q.bank+.12)return;
        }else{
          const u=[(ax+bx)/2,(ay+by)/2,(az+bz)/2],v=[(bx+cx)/2,(by+cy)/2,(bz+cz)/2],w=[(cx+ax)/2,(cy+ay)/2,(cz+az)/2];
          cut(ax,ay,az,...u,...w,n+1);
          cut(...u,bx,by,bz,...v,n+1);
          cut(...w,...v,cx,cy,cz,n+1);
          cut(...u,...v,...w,n+1);
          return;
        }
      }
    }
    pieces.push(ax,ay,az,bx,by,bz,cx,cy,cz);
  }
  for(let i=0;i<p.array.length;i+=9)cut(...p.array.subarray(i,i+9));
  if(!changed)return;
  const rgb=g.attributes.color.array.slice(0,3);
  const c=new Float32Array(pieces.length);
  for(let i=0;i<c.length;i+=3)c.set(rgb,i);
  g.setAttribute('position',new THREE.Float32BufferAttribute(pieces,3));
  g.setAttribute('color',new THREE.BufferAttribute(c,3));
  g.setAttribute('surf',new THREE.BufferAttribute(new Float32Array(pieces.length/3).fill(g.attributes.surf.getX(0)),1));
  g.deleteAttribute('normal');
  g.computeVertexNormals();
}
