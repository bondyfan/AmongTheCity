import * as THREE from 'three';
import { deferSheet } from '../loading/mobile-sheet.js';
import { campaigns } from '../ads/campaigns.js';
import { busSheet, widePrint, smallPrint, digitPrint, fleetMark, WIDTH, HEIGHT } from '../ads/bus-print.js';
import { livery } from './fleet.js';
import { cityBusJoints } from '../transitbody.js';

// All markings share one lit material and one indexed draw per vehicle.
// No depth tricks. The print follows the skin, including the swept tail.
const prints = new Map();
let stock;

export function skinGeometry(S, {id,format,number}) {
  const p=[], uv=[], indices=[];
  function area(face,u0,u1,y0,y1,rect,breaks=[]) {
    const [x,y,w,h] = rect;
    const tail = face === 0;
    const right = face === 1;
    // The viewer's right is -z at the kerb, +z on the driver's side.
    const coords = [u0,...breaks.filter(z=>z>u0 && z<u1),u1];
    const vtx = (u, f) => {
      const t = (u-u0)/(u1-u0), v = y0+(y1-y0)*f;
      const q = tail ? [u,v,S.z1+.008] : [face*(S.halfAt(u,v)+.007),v,u];
      S.warp(q);
      p.push(...q);
      uv.push((x+(right ? 1-t : t)*w)/WIDTH,1-(y+(1-f)*h)/HEIGHT);
      return p.length/3-1;
    };
    for(let i=1;i<coords.length;i++) {
      const lo = coords[i-1]+(i>1 ? .009 : 0);
      const hi = coords[i]-(i<coords.length-1 ? .009 : 0);
      // Match the flank's sampling density for dentCar. The tail has a
      // tighter curve. Only the service joints interrupt the vinyl.
      const n = tail ? 12 : Math.ceil((hi-lo)/.5);
      const rows = Math.ceil((y1-y0)/.34);
      for(let row=0;row<rows;row++) {
        for(let j=0;j<=n;j++) {
          const u=lo+(hi-lo)*j/n;
          const a=vtx(u,row/rows);
          vtx(u,(row+1)/rows);
          if (!j) continue;
          if(right) indices.push(a-2,a-1,a, a,a-1,a+1);
          else indices.push(a-2,a,a-1, a,a+1,a-1);
        }
      }
    }
  }
  const i = campaigns.findIndex(c=>c.id===id);
  if (i>=0 && format==='wide') {
    area(-1,-2.67,2.67,.56,1.235,widePrint(i),cityBusJoints);
    area(1,-2.69,-1.02,.58,1.237,smallPrint(i),cityBusJoints);
  }
  if (i>=0 && format==='short') {
    area(-1,-1.31,-.04,.68,1.205,smallPrint(i));
    area(1,-2.69,-1.02,.58,1.237,smallPrint(i),cityBusJoints);
  }
  if (i>=0 && format!=='short') area(0,-.8,.8,.938,1.585,smallPrint(i));
  for (const face of [-1,1]) {
    const z=face===1 ? -2.94 : -4.43;
    for (let d=0;d<3;d++) {
      const u=z+face*(1-d)*.083;
      area(face,u-.041,u+.041,1.043,1.19,digitPrint(+String(number)[d]));
    }
    area(face,3.985,4.542,.884,.968,fleetMark);
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

const active = new Set();
export function printBus(group,body,shape,index) {
  if (!stock) {
    const map=new THREE.CanvasTexture(busSheet());
    // Keep the vector recipe for re-upload when the last bus leaves view.
    deferSheet(map, g => busSheet(g.canvas), {painted:true});
    map.anisotropy=4;
    map.colorSpace=THREE.SRGBColorSpace;
    stock=new THREE.MeshStandardMaterial({map,roughness:.43,metalness:.03});
  }
  const spec=livery(index);
  group.userData.fleetIndex=index;
  group.addEventListener('added',()=>active.add(group));
  group.addEventListener('removed',()=>active.delete(group));
  if (!prints.has(index)) prints.set(index,skinGeometry(shape,spec));
  const mesh=new THREE.Mesh(prints.get(index),stock);
  mesh.name='Transit print';
  mesh.userData.livery=spec;
  mesh.matrixAutoUpdate=false;
  mesh.receiveShadow=true;
  mesh.renderOrder=1;
  body.add(mesh);
  return mesh;
}

// Run with the existing periodic vehicle material sweep, after the last
// bus (including co-op proxies) has left the scene.
export function sweepPrints() {
  if (active.size || !stock) return;
  for (const geo of prints.values()) geo.dispose();
  prints.clear();
  stock?.map.dispose();
  stock?.dispose();
  stock=null;
}
