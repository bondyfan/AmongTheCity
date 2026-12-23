import * as THREE from 'three';
import { SLOT } from './characters/skeletonmap.js';

// Only the two bare-headed patrol models. Both have the same head joint
// and hairline. Keep the cap in bind space so it follows crouches and falls
// and disappears with the near mesh, including on a pooled uniform change.
const caps = new WeakMap();

export function patrolCap(avatar) {
  if (avatar.id !== 'pm06' && avatar.id !== 'pm07') return null;
  if (caps.has(avatar)) return caps.get(avatar);

  const pos = [], uv = [], indices = [], bones = [], weights = [];
  const head = avatar.rig.slotBone[SLOT.head];
  function vertex(x,y,z,u,v) {
    pos.push(x,y,z);
    uv.push(u,v);
    bones.push(head,0,0,0);
    weights.push(1,0,0,0);
  }
  function strip(a,b,n,reverse=false) {
    for (let i=0; i<n; i++,a++,b++) {
      if (reverse) indices.push(a,b,a+1, b,b+1,a+1);
      else indices.push(a,a+1,b, b,a+1,b+1);
    }
  }

  // Sewn panels, a doubled lower band and a small button on the crown.
  const sides = 48;
  const rings = [
    [.079,1.719,.095],[.091,1.719,.114],[.093,1.724,.116],
    [.092,1.729,.115],[.094,1.736,.116],[.093,1.767,.114],
    [.087,1.789,.107],[.073,1.805,.091],[.05,1.818,.064],
    [.025,1.823,.032],[.007,1.824,.009],[.006,1.827,.006],[0,1.828,0],
  ];
  for (const [w,y,d] of rings) {
    const row = pos.length / 3;
    for (let i=0; i<=sides; ++i) {
      const t = (i/sides-.5)*Math.PI*2;
      const seam = i%8 === 4 ? .985 : 1;
      const front = Math.cos(t);
      vertex(w*Math.sin(t)*seam, y+.01*front*(w/.094), -.02-d*front*seam, i/sides, 0);
    }
    if (row) strip(row-sides-1,row,sides,true);
  }

  // Curved peak with separate top, piping and underside.
  const segments = 28;
  const first = pos.length / 3;
  let last;
  for (const [reach,lift] of [[0,0],[.75,0],[.96,0],[1,-.002],[.99,-.005],[0,-.005]]) {
    const row = pos.length / 3;
    for (let i=0; i<=segments; ++i) {
      const u = 2*i/segments-1;
      const x = u*(.081-.009*reach);
      const y = 1.741-.011*u*u - reach*(.016+.009*u*u) + lift;
      const z = -.024-.096*Math.sqrt(1.-.7*u*u)-reach*(.076-.032*u*u);
      vertex(x,y,z,reach,1);
    }
    if (last != null) strip(last,row,segments);
    last = row;
  }
  // Close the slim side walls without stretching the piping across them.
  for (const edge of [0,segments]) {
    const root = first+edge;
    for (let i=root+segments+1; i<last+edge; i+=segments+1) {
      if (edge) indices.push(root,i+segments+1,i);
      else indices.push(root,i,i+segments+1);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geo.setAttribute('skinIndex',new THREE.Uint16BufferAttribute(bones,4));
  geo.setAttribute('skinWeight',new THREE.Float32BufferAttribute(weights,4));
  geo.setAttribute('feature',new THREE.BufferAttribute(new Uint8Array(pos.length/3).fill(3),1));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  caps.set(avatar,geo);
  return geo;
}
