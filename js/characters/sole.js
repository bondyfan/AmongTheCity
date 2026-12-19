import {Matrix4,Vector3} from 'three';

// Calibrate against the underside of each model's actual shoe, once. A boot
// and a pump have different heel heights and different contact points.
const soles = new WeakMap();
const v = new Vector3(), m = new Matrix4();
function samples(av, sign) {
  const pos = av.geometry.attributes.position;
  const ids = new Set();
  for (const pitch of [-1.6,-.6,-.18,0,.18,.6,1.6]) {
    let best = Infinity, at = -1;
    for (let i=0; i<pos.count; i++) {
      const y = pos.getY(i);
      if (y > av.rig.dims.ankleY || sign * pos.getX(i) <= 0) continue;
      const d = y - pitch * pos.getZ(i);
      if (d < best) { best = d; at = i; }
    }
    if (at >= 0) ids.add(at);
  }
  return [...ids].sort((a,b)=>pos.getZ(b)-pos.getZ(a));
}

export function solesFor(av) {
  if (soles.has(av)) return soles.get(av);
  const pair = [samples(av,-1), samples(av,1)];
  soles.set(av,pair);
  return pair;
}

// The engine uses detached skeletons. Read weights from the same buffer as
// the vertex shader, bypassing Three's placeholder bones.
export function readVertex(attributes, matrices, id, point) {
  const { position, skinIndex, skinWeight } = attributes;
  point.set(0,0,0);
  for (let j=0;j<4;j++) {
    const w=skinWeight.getComponent(id,j);
    if (w>0) point.addScaledVector(v.fromBufferAttribute(position,id)
      .applyMatrix4(m.fromArray(matrices,skinIndex.getComponent(id,j)*16)),w);
  }
  return point;
}
