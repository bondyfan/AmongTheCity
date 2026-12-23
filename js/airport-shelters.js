// Fit doors to the broad runway-facing openings in the existing row of
// surveyed bunkers. Keep the footprints, interiors and traffic unchanged.
import * as THREE from 'three';
import { groundFor } from './terrain.js';
import { CHUNK } from './config.js';

export function shelters(world) {
  const found=new Set();
  for(let i=-14;i<=-6;i++) for(let j=13;j<=14;j++) {
    for(const f of world.city.chunkIndex.get(i+','+j)?.buildings??[]) {
      if(f.t==='bunker' && f.o) found.add(f);
    }
  }
  const pivot=new THREE.Object3D(), tint=new THREE.Color(), parts=[];
  for(const f of found) {
    // At LKPD the north service apron runs just south of the shelters.
    // The short slanting rear corners and side annexes are not entrances.
    const wall=f.o.findIndex(([x,z],i)=>{
      const [x1,z1]=f.o[(i+1)%f.o.length];
      return z>14*CHUNK+30 && Math.abs(x1-x)>20 && Math.abs(z1-z)<3;
    });
    if(wall<0)continue;
    const [x,z]=f.o[wall], [x1,z1]=f.o[(wall+1)%f.o.length];
    const w=Math.hypot(x1-x,z1-z);
    const y=groundFor(f,world.terrain), h=f.h;
    const ux=Math.abs(x1-x)/w,uz=(z1-z)*Math.sign(x1-x)/w;
    const box=(s,r,e,width,height,depth,colour)=>{
      pivot.position.set((x+x1)/2+ux*s-uz*e, y+r, (z+z1)/2+uz*s+ux*e);
      pivot.rotation.y=-Math.atan2(uz,ux);
      pivot.scale.set(width,height,depth);
      pivot.updateMatrix();
      parts.push([pivot.matrix.clone(),colour]);
    };
    const shades=[0x495954,0x69716a,0x545e58,0x667468];
    const door=shades[Math.abs(Math.round(x))%shades.length];
    box(0,h/2-.45,.083,w,h+1,.18,0xb7b5a2);
    box(0,h*.4,.195,w*.85,h*.88,.12,0x273129);
    for(let i=-4;i<4;i++) {
      box(w*(i+.5)*.103,h*.4,.29,w*.1,h*.805,.115,door);
    }
    box(0,h-.34,.38,w+.28,.62,.86,0x727d74);
    box(0,h-.83,.72,w*.85,.29,.45,0x3c453f);
    box(0,.15,.22,w*.91,.24,.46,0x666762);
    for(const side of [-1,1]) {
      box(w*.453*side,h*.42,.36,.78,h*.87,.53,0x89887a);
      box(w*.453*side,h*.7,.71,.63,.94,.18,0xe39c37);
    }
  }
  if(!parts.length)return null;
  const mesh=new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshLambertMaterial(),parts.length);
  parts.forEach(([matrix,colour],i)=>{
    mesh.setMatrixAt(i,matrix);
    mesh.setColorAt(i,tint.setHex(colour));
  });
  mesh.name='LKPD • aircraft shelter doors';
  return mesh;
}
