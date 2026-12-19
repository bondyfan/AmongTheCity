// Reuse the fleet quad, including proxy cars. All four tyre masks and the
// diffuse underbody penumbra resolve into one opacity, even at full lock.
import * as THREE from 'three';
import { climate } from './climate.js';

function setup(mesh) {
  const geo=mesh.geometry, mat=mesh.material, n=mesh.userData.capacity;
  for(const key of ['front','rear','chassis','travel'])
    geo.setAttribute(key,new THREE.InstancedBufferAttribute(new Float32Array(4*n),4).setUsage(THREE.DynamicDrawUsage));
  mat.map=null;
  mat.opacity=1;
  mat.customProgramCacheKey=()=> 'atc-tyre-contact-1';
  mat.onBeforeCompile=shader=>{
    const vary='varying vec4 vFront,vRear,vChassis,vTravel; varying vec2 vRoad;\n';
    shader.vertexShader='attribute vec4 front,rear,chassis,travel;'+vary+shader.vertexShader.replace(
      '#include <begin_vertex>',`#include <begin_vertex>
        vFront=front; vRear=rear; vChassis=chassis; vTravel=travel;
        vRoad=position.xz*chassis.xy;`);
    shader.fragmentShader=vary+`
      float tyre(vec2 p,vec2 axle){
        vec2 d=vec2(dot(p,axle),dot(p,vec2(-axle.y,axle.x)))/vTravel.w;
        float r=dot(d*d,vec2(3.55,2.4));
        return .58*exp2(-r)+.23*exp2(-r*.31);
      }`+shader.fragmentShader.replace('#include <map_fragment>',`
        vec2 q=abs(vRoad)/vChassis.xy;
        float r=length(max(q-vec2(.13,.21),vec2(0.))*vec2(2.78,3.55));
        float body=1.-smoothstep(.24,1.,r);
        float compress=clamp(vTravel.z-vTravel.y*vRoad.x+vTravel.x*vRoad.y,-.11,.16);
        float shadow=body*(.43+.75*compress);
        if(vChassis.w>.001){
          vec2 axle=vec2(cos(vChassis.z),-sin(vChassis.z));
          float f=max(tyre(vRoad-vFront.xy,axle),tyre(vRoad-vFront.zw,axle));
          float b=max(tyre(vRoad-vRear.xy,vec2(1.,0.)),tyre(vRoad-vRear.zw,vec2(1.,0.)));
          shadow+=(1.-shadow)*max(f,b)*vChassis.w;
        }
        diffuseColor.a*=min(.85,shadow);`);
  };
  mat.needsUpdate=true;
}

export function tyreContact(mesh, i, model, size, focus, car=null, air=0) {
  const geo=mesh.geometry;
  if (!geo.attributes.front) setup(mesh);
  const {front,rear,chassis,travel}=geo.attributes;
  if(!i){
    for(const a of [front,rear,chassis,travel]) a.needsUpdate=true;
    mesh.material.opacity=1-.32*climate.wet;
  }
  const wheels=car?.wheels ?? model.userData.lod?.wheels;
  const p=model.position, dist=focus ? (p.x-focus.x)**2+(p.z-focus.z)**2 : 0;
  const near=1-THREE.MathUtils.smoothstep(dist,22*22,41*41);
  const load=near*(1-THREE.MathUtils.smoothstep(air,.015,.28));
  chassis.setXYZW(i,size.x,size.z,wheels?.[0]?.rotation.y || 0,wheels?.length===4 ? load : 0);
  if(wheels?.length===4 && load>0){
    const a=wheels[0].position,b=wheels[1].position,c=wheels[2].position,d=wheels[3].position;
    front.setXYZW(i,a.x,a.z,b.x,b.z);
    rear.setXYZW(i,c.x,c.z,d.x,d.z);
  }
  travel.setXYZW(i,car?._pitch||0,car?._roll||0,.14*(car?._sag||0)-(car?._heave||0)-air,
    THREE.MathUtils.clamp(model.userData.wheelR||.34,.25,.5));
}
