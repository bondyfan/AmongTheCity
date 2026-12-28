import { Vector3 } from 'three';

// Local grip centre in the current pose. Independent of the render pass,
// so props also follow a single frame sampled out of order.
export function rightPalm(rig, matrices) {
  const wrist = rig.map.handR;
  const knuckles = [];
  for (let i=0;i<rig.n;i++) if (rig.parent[i]===wrist) knuckles.push(i);
  const point = new Vector3();
  return out => {
    out.fromArray(matrices,wrist*16+12);
    for (const i of knuckles) out.add(point.fromArray(matrices,i*16+12));
    return out.multiplyScalar(1/(knuckles.length+1));
  };
}

export function citizenPalm(J) {
  return out => {
    out.set(0,-.069,0);
    for (let p=J.handR;p!==J.group;p=p.parent)
      out.applyQuaternion(p.quaternion).add(p.position);
    return out;
  };
}
