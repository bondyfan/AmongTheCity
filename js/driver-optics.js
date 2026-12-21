import * as THREE from 'three';
import { driverLenses } from './cardetail.js';
import { cabinSpec } from './vehicles.js';
import { getSettings } from './settings.js';
import { lens } from './driver-mirror.js';
import { fitDoorTrim } from './dashboard.js';
import { windscreen } from './driver-rain.js';
import { cabinSeals } from './driver-seals.js';
import { rearCamera } from './driver-rear.js';

let current, cabin, seals, rain, trim=[], mirrors=[], rear, selected, next=0;
const point=new THREE.Vector3();
const vp=new THREE.Matrix4();

function release() {
  cabin?.removeEventListener('removed', release);
  for(const item of [...mirrors,rain,seals]) if(item) {
    item.mesh.removeFromParent();
    item.mesh.geometry.dispose();
    item.mesh.material.dispose();
  }
  for(const mesh of trim) mesh.removeFromParent();
  trim=[];
  rear?.dispose();
  selected=rear=seals=rain=cabin=current=null;
  mirrors=[];
}

export function seat(car,dt) {
  const root=car?.mesh?.userData.cabin;
  if (root!==cabin || current!==car) {
    release();
    if (!root) return;
    current=car;
    cabin=root;
    const faces=driverLenses.get(car.kind) ?? [];
    const spec=cabinSpec(car.kind);
    trim=fitDoorTrim(root,spec);
    seals=cabinSeals(spec,faces,car);
    mirrors=faces.map(f=>lens(f,car));
    for (const l of mirrors) car.mesh.userData.body.add(l.mesh);
    rain=windscreen(spec,root.userData.steering.position.x);
    root.add(rain.mesh,seals.mesh);
    root.addEventListener('removed', release);
  }
  const preset=getSettings().preset;
  if(preset!=='high' && preset!=='ultra' && rear) {
    for(const l of mirrors) {l.u.live.value=false;l.u.rear.value=null;}
    rear.dispose();
    rear=selected=null;
  }
  seals?.update();
  rain?.update(dt,car,preset==='low');
}

// Only the most central, actually projected lens gets a target. Outside
// the frustum the cheap material is ready but Three culls the mesh itself.
export function capture(renderer,scene,camera) {
  const preset=getSettings().preset;
  if(!current || (preset!=='high' && preset!=='ultra') || !mirrors.length) return;
  camera.updateMatrixWorld();
  vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
  let best=null, nearest=Infinity;
  for (const l of mirrors) {
    l.mesh.updateWorldMatrix(true,false);
    l.pose();
    const arr=l.mesh.geometry.attributes.position;
    let score=Infinity;
    for(let i=0;i<arr.count;i++) {
      point.fromBufferAttribute(arr,i).applyMatrix4(l.mesh.matrixWorld).applyMatrix4(vp);
      if(Math.abs(point.z)<1 && Math.abs(point.x)<1 && Math.abs(point.y)<1)
        score=Math.min(score,point.x*point.x+point.y*point.y);
    }
    if(score<nearest){best=l;nearest=score;}
    l.u.live.value=false;
  }
  if(!best){ selected=null;return; }
  const now=performance.now();
  if (best!==selected || now>=next) {
    rear ??= rearCamera();
    const u=best.u;
    u.rear.value=rear.render(renderer,scene,current,u.eye.value,u.back.value,best.mesh.userData);
    next=now+1000/14;
    selected=best;
  }
  best.u.live.value=true;
}
