// Local detail bank for Pardubice 09/27. The runway lives on one Czech
// map tile. All airfield details sleep outside the airfield.
import * as THREE from 'three';
import { pointInPolygon } from './geo.js';
import { SP, rnd } from './treeshapes.js';
import { nearestSeg } from './roadsegments.js';
import { CHUNK } from './config.js';
import { RUNWAY } from './airport-plan.js';
import { climate } from './climate.js';
import { standMaterial, standMesh, distant } from './woodland.js';
import { TREE_U } from './treeshader.js';
import { runwaySurface } from './airport-asphalt.js';
import { shelters } from './airport-shelters.js';

const key=RUNWAY.mid.map(v=>Math.floor(v/CHUNK)).join(',');

function* woodland(world) {
  const trees=[];
  for(const z of [912,2256,72]) for(let x=-3360;x<0;x+=840) {
    const row=yield* distant(world,x,z,840,false,z===912?10:20);
    for(let i=0;i<row.length;i+=10) {
      row[i]+=x+3360;
      row[i+2]+=z-72;
      row[i+4]*=1.16;
    }
    trees.push(...row);
  }
  // The regional sampler skips dense building cells wholesale. Preserve
  // tall crowns between airport buildings, excluding roofs and roads.
  const hit={};
  for(let z=1160;z<=1680;z+=10) {
    for(let x=-2850;x<-80;x+=10) {
      const h=world.canopy.heightAt(x,z);
      if(h<14 || h>32) continue;
      const cell=world.city.chunkIndex.get(Math.floor(x/CHUNK)+','+Math.floor(z/CHUNK));
      if(!cell || cell.buildings.length<=5)continue;
      if(cell.buildings.some(b=>b.o && pointInPolygon(x,z,b.o)))continue;
      if(cell.roads.some(r=>{
        nearestSeg(r,x,z,(r.w??3)/2+1,hit);
        return hit.d!==Infinity;
      }))continue;
      const k=rnd(x,z), y=world.terrain.heightAt(x,z);
      trees.push(x+3360,y-1.6,z-72,h,5+k*4,2*(k>.7?SP.LINDEN:SP.OAK)+Number(k>.5),
        1,.061+k*.041,.107+k*.071,.047+k*.017);
    }
    if(z%50===0)yield;
  }
  return trees;
}

function treeLine(group) {
  const ring={value:new THREE.Vector4(0,0,190,285)};
  const air={value:1};
  const mat=standMaterial({uWoodRing:ring,uWoodRange:{value:new THREE.Vector4(2060,0,0,0)}},true);
  // A continuous far ring can share the horizon range across the open
  // airfield without showing the near chunks' cutoff. Keep weather fog.
  mat.userData.airfield={air,ring};
  const patch=mat.onBeforeCompile;
  mat.onBeforeCompile=shader=>{
    patch(shader);
    shader.uniforms.uAirfieldDepth=air;
    shader.vertexShader='uniform float uAirfieldDepth;\n'+shader.vertexShader.replace('#include <fog_vertex>',`
      #include <fog_vertex>
      #ifdef USE_FOG
        vFogDepth *= uAirfieldDepth;
        vAtcRay *= uAirfieldDepth;
      #endif
    `);
  };
  mat.customProgramCacheKey=()=>'lkpd-tree-line';
  let job,mesh;
  return {
    update(eye,world,range,altitude) {
      if(!world.canopy?.ready?.(...RUNWAY.mid) || !TREE_U.uTreeImp.value) return;
      ring.value.x=eye.x;
      ring.value.y=eye.z;
      const weather=climate.fog+climate.rain*.65+climate.flakes;
      const edge=Math.max((range-440)/320,(altitude-45)/140);
      air.value=.29+.71*Math.min(1,Math.max(weather,edge));
      if(mesh!==undefined)return;
      job??=woodland(world);
      for(let i=0;i<4;i++) {
        const {value,done}=job.next();
        if(!done)continue;
        mesh=standMesh(value,mat,-3360,72,3360);
        if(mesh) { mesh.name='LKPD • measured canopy'; group.add(mesh); }
        job=null;
        break;
      }
    },
    dispose() { mesh?.geometry.dispose(); mat.dispose(); },
  };
}

export function airfield(scene) {
  let group,surface,forest,road,doors;
  function dispose() {
    if(!group)return;
    group.removeFromParent();
    surface.geometry.dispose();
    surface.material.dispose();
    doors?.geometry.dispose();
    doors?.material.dispose();
    doors?.dispose();
    forest.dispose();
    group=null;
    road=null;
  }
  function update(eye,world) {
    const rw=world?.city?.chunkIndex?.get(key)?.roads?.find(r=>r._runway && r.ref===RUNWAY.ref);
    if(!rw || !world.terrain?.ready?.(...RUNWAY.mid)) { dispose(); return; }
    const {dx,dz}=rw._runway;
    const x=eye.x-rw.p[0][0],z=eye.z-rw.p[0][1];
    const s=x*dx+z*dz,e=z*dx-x*dz,altitude=eye.y-world.terrain.heightAt(eye.x,eye.z);
    const distance=Math.hypot(Math.max(0,-s,s-rw._runway.length),e,altitude);
    if(distance>950) { dispose(); return; }
    if(road!==rw) {
      dispose();
      road=rw;
      group=new THREE.Group();
      group.name='LKPD • runway environment';
      surface=runwaySurface(road,world.terrain);
      group.add(surface);
      doors=shelters(world);
      if(doors)group.add(doors);
      forest=treeLine(group);
      scene.add(group);
    }
    surface.visible=distance<275;
    surface.material.uniforms.strength.value=1-.6*climate.wet;
    forest.update(eye,world,distance,altitude);
  }
  return {update,dispose};
}
