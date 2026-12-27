import * as THREE from 'three';
import { YZ } from './spec.js';

// The world pass can sample a shared alpha map on a transparent ground
// plane. Place the two footprints separately so the front can unload.
let quad, mask;
function footprint(width, length) {
  if (!mask) {
    const n = 64, rgba = new Uint8Array(4*n*n);
    for (let j=0; j<n; j++) for (let i=0; i<n; i++) {
      const r2 = ((i+.5)/n-.5)**2 + ((j+.5)/n-.5)**2;
      rgba[4*(j*n+i)+3] = 255 * (.67*Math.exp(-32*r2) + .33*Math.exp(-15*r2));
    }
    mask = new THREE.DataTexture(rgba,n,n);
    mask.magFilter = mask.minFilter = THREE.LinearFilter;
    mask.needsUpdate = true;
    quad = new THREE.PlaneGeometry().rotateX(-Math.PI/2);
  }
  const mesh = new THREE.Mesh(quad,new THREE.MeshBasicMaterial({
    map:mask, transparent:true, depthWrite:false, polygonOffset:true, polygonOffsetUnits:-2,
  }));
  mesh.scale.set(width,1,length);
  return mesh;
}

export function contactShadow(scene) {
  const shadow = footprint(1.05,2.1);
  const front = footprint(.51, .95), rear = footprint(.59,1.04);
  front.position.z = -YZ.frontF / shadow.scale.z;
  rear.position.z = -YZ.rearF / shadow.scale.z;
  for (const patch of [front,rear]) patch.scale.divide(shadow.scale);
  shadow.add(front,rear);
  scene.add(shadow);
  return shadow;
}

export function shadeTyres(mesh,b) {
  const pitch = b.grade == null ? b.pitch : Math.atan(b.grade);
  const rise = Math.max(0, (b.height ?? b.y) - (b.floor ?? b.y));
  mesh.visible = !b.far && rise < 1;
  if (!mesh.visible) return;
  const load = Math.max(0, 1 - rise * 4);
  mesh.material.opacity = .19 * (1-rise);
  mesh.children[0].material.opacity = .74 * load * Math.max(0, 1 - (b.lift || 0) * 12);
  mesh.children[1].material.opacity = .79 * load;
  mesh.position.set(b.x,(b.floor ?? b.y)+.018,b.z);
  mesh.rotation.set(pitch,b.heading,0,'YXZ');
  mesh.scale.set(1.05*b.scale,b.scale,2.1*b.scale);
}
