import { MathUtils, Matrix4, Quaternion, Vector3 } from 'three';
import { makeFist } from '../../../characters/fist.js';

function basis(along,across) {
  across.addScaledVector(along,-across.dot(along)).normalize();
  const normal = new Vector3().crossVectors(along,across);
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(along,across,normal));
}

// Use the actual knuckles of each citizen. The thumb side points up on
// both handles and towards the chest when the left palm opens to push.
export function grip(rig,side,kind) {
  const pos = i => new Vector3().fromArray(rig.worldP,i*3);
  const wrist = pos(rig.map['hand'+side]);
  const finger = i => pos(rig.names.indexOf('Bip01_'+side+'_Finger'+i));
  const mid = finger(1).add(finger(2)).add(finger(3)).add(finger(4)).multiplyScalar(.25).sub(wrist);
  const rest = basis(mid.clone().normalize(),finger(1).sub(finger(4)));
  const push = kind === 'push', sign = kind === 'bottle' ? 1 : -1;
  const along = push ? new Vector3(0,1,0) : new Vector3(sign,0,0);
  const across = push ? new Vector3(0,0,1) : new Vector3(0,1,0);
  const rotation = basis(along,across).multiply(rest.invert());
  const palm = new Vector3().crossVectors(along,across).multiplyScalar(side==='R' ? -1 : 1);
  const radius = {bottle:.037,neck:.017,cup:.035,push:0}[kind];
  const offset = mid.applyQuaternion(rotation).multiplyScalar(push ? .71 : .8)
    .addScaledVector(palm,radius+.015);
  if (kind==='cup') offset.y += .009;
  return {rotation,offset};
}

// The walking rig stores the curl axes in bone space. This shot poses
// the same joints in figure axes, so rotate each axis out of bind once.
export function fingers(rig,bones,front,right) {
  const fist = makeFist(rig);
  const curls = Array.from(fist.bones,(i,j)=>({
    joint:bones[i], active:rig.names[i].includes('_'+front+'_'),
    axis:new Vector3().fromArray(fist.axis,j*3)
      .applyQuaternion(new Quaternion().fromArray(rig.worldQ,4*i)),
    angle:fist.ang[j],
    finger:Number(rig.names[i].match(/Finger([0-4])/)?.[1] ?? 2),
  }));
  return open=>{
    for (const {joint,axis,angle,active,finger} of curls) {
      // The thumb unlocks first. The pinky keeps curling around the neck
      // a little longer, without changing either of the firm grips.
      const release = MathUtils.smoothstep(open,.065*finger,.74+.065*finger);
      const amount = active ? (right ? .63-.54*release : .46) : (right ? .44 : .07);
      joint.quaternion.setFromAxisAngle(axis,angle*amount);
    }
  };
}
