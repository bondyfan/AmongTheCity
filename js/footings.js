// One nearby strip batch, rebuilt only as its streamed neighbourhood changes.
// Model and tile references never escape the refresh.
import * as THREE from 'three';
import { polygonArea } from './geo.js';
import { climate } from './climate.js';

const MAX = 1024, R = 47;
let strip, lastX=Infinity,lastZ=Infinity,lastCount=-1,age=0;
function make() {
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.BufferAttribute(new Float32Array(MAX*12),3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('color',new THREE.BufferAttribute(new Float32Array(MAX*16),4).setUsage(THREE.DynamicDrawUsage));
  const indices=[];
  for(let i=0;i<MAX*4;i+=4) indices.push(i,i+1,i+2,i+1,i+3,i+2);
  geo.setIndex(indices);
  const mesh=new THREE.Mesh(geo,new THREE.MeshBasicMaterial({transparent:true,depthWrite:false,
    polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2,side:THREE.DoubleSide,vertexColors:true}));
  mesh.material.forceSinglePass=true;
  mesh.renderOrder=-2;mesh.frustumCulled=false;mesh.matrixAutoUpdate=false;
  return mesh;
}
export function updateFootings(world,scene,camera) {
  const models=world?.interiors?.models;
  if(!models || !world.surfaceY){
    if(strip){
      strip.removeFromParent();
      strip.geometry.dispose();
      strip.material.dispose();
      strip=null;
    }
    return;
  }
  const fronts=world.interiors.exteriors;
  const count=models.size+(fronts?.size??0);
  if (!strip)strip=make();
  if (strip.parent!==scene){scene.add(strip); lastX=Infinity;}
  const {x,z}=camera.position;
  strip.material.opacity=1-.39*climate.wet;
  const moved=(x-lastX)**2+(z-lastZ)**2;
  if(moved<6.25 && ++age<75 && (count===lastCount || age<10))return;
  lastX=x;lastZ=z;age=0;lastCount=count;
  const {position,color}=strip.geometry.attributes;
  let n=0;
  for(const m of models.values()){
    const {fr,ring,y0}=m.plan;
    if(!fr || m.damaged || !m.shelled || !m.group.visible ||
       Math.abs(x-fr.cx)>R+fr.hu+fr.hv || Math.abs(z-fr.cz)>R+fr.hu+fr.hv) continue;
    outline(ring,y0);
  }
  // With prefetch off most facades are still part of the street batch.
  // Never create a full building model for its shadow.
  if(fronts)for(const [id,front] of fronts){
    const {f,ground}=front, bb=f._bb;
    if(models.has(id)||front.batch.meshes.paint?.visible===false ||
       (world.built && !world.built.get(f._home)))continue;
    if(bb && (x<bb.minX-R || x>bb.maxX+R || z<bb.minZ-R || z>bb.maxZ+R))continue;
    outline(f.o,ground+(f.y??0));
  }
  function outline(ring,y0) {
    if(n>=MAX || !ring?.length)return;
    const sign=polygonArea(ring)>0 ? 1 : -1;
    for(let i=0;i<ring.length;i++){
      const [ax,az]=ring[i], [bx,bz]=ring[(i+1)%ring.length];
      const len=Math.hypot(ax-bx,az-bz);
      if(len<.2)continue;
      const ux=(bx-ax)/len,uz=(bz-az)/len, vx=sign*uz,vz=-sign*ux;
      const along=(x-ax)*ux+(z-az)*uz, cross=(x-ax)*vx+(z-az)*vz;
      if(Math.abs(cross)>R || along < -R || along > len+R)continue;
      const steps=Math.ceil(len/2.5);
      let prev=-1;
      for(let j=Math.max(0,Math.floor((along-R)*steps/len));j<=Math.min(steps,Math.ceil((along+R)*steps/len));j++){
        const s=j*len/steps, dist=Math.hypot(s-along,cross);
        if(dist>R){prev=-1;continue;}
        const px=ax+s*ux,pz=az+s*uz;
        const sx=px+.24*vx, sz=pz+.24*vz;
        const road=world.surfaceY(sx,sz,y0).y;
        const walk=world.heightAt?.(sx,sz,road+.26,0);
        const h=walk>road && walk-road<.26 ? walk : road;
        if(!Number.isFinite(h)||Math.abs(h-y0)>1.25){prev=-1;continue;}
        if(n>=MAX)break;
        const alpha=.37*(1-THREE.MathUtils.smoothstep(dist,22,R));
        const first=4*n;
        if(prev>=0 && Math.abs(h-position.getY(prev))<.45){
          position.copyAt(first,position,prev); position.copyAt(first+1,position,prev+1);
          color.copyAt(first,color,prev); color.copyAt(first+1,color,prev+1);
          n++;
        }
        prev=first+2;
        position.setXYZ(prev,px-.015*vx,h+.043,pz-.015*vz);
        position.setXYZ(prev+1,px+.56*vx,h+.043,pz+.56*vz);
        color.setXYZW(prev,.009,.011,.014,alpha);
        color.setXYZW(prev+1,.009,.011,.014,0);
      }
    }
  }
  position.needsUpdate=color.needsUpdate=true;
  strip.geometry.setDrawRange(0,6*n);
}
