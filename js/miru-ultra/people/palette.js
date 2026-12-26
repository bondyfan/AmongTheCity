// The human resolver writes its own palette in the mesh render hook. Use a
// separate palette for the draw, the following shadow pass and sole contacts.
// Physics, mixed heads, clips and the game sockets keep their original inputs.
import { MathUtils, Matrix4, Quaternion, Skeleton, Vector3 } from 'three';
import { SLOT } from '../../characters/skeletonmap.js';
import { makeFist } from '../../characters/fist.js';

const matrix = new Matrix4(), offset = new Vector3(), unit = new Vector3(1,1,1);
const a = new Vector3(), b = new Vector3(), c = new Vector3();
const axis = new Vector3(), lift = new Vector3(), delta = new Quaternion();

// A custom haircut can be fitted either before the Ultra layer takes
// ownership or while it is active. Its skeleton must survive both swaps.
function swapSkin(mesh, from, to) {
  mesh.skeleton = to;
  for (const list of [mesh.children,mesh.parent?.children ?? []]) {
    for (const m of list) if (m.isSkinnedMesh && m.skeleton === from) m.skeleton = to;
  }
}

export function displaySkin(mesh) {
  const source = mesh.skeleton;
  const skin = new Skeleton(source.bones, source.boneInverses);
  skin.update = () => {};
  const length = skin.boneMatrices.length;
  // Three may have padded the source array to a square bone texture.
  skin.boneMatrices.set(source.boneMatrices.subarray(0, length));
  swapSkin(mesh,source,skin);
  return {
    source, skin,
    copy() {
      skin.boneMatrices.set(source.boneMatrices.subarray(0, length));
      if (skin.boneTexture) skin.boneTexture.needsUpdate = true;
    },
    dispose() {
      if (mesh.skeleton === skin) swapSkin(mesh,skin,source);
      skin.dispose();
    },
  };
}

function joint(rig, i) {
  return {
    index: i, rest: new Vector3().fromArray(rig.worldP, i*3),
    p: new Vector3(), q: new Quaternion(),
    from: new Vector3(), base: new Quaternion(),
  };
}

export function sampleJoints(rig) {
  const bones = rig.names.map((_, i) => joint(rig, i));
  const get = name => bones[rig.slotBone[SLOT[name]]];
  const fist = makeFist(rig);
  const arms = ['L','R'].map((side,i) => {
    const hand = get('hand'+side);
    const fingers = [];
    for (let k=0;k<fist.bones.length;k++) {
      const n = fist.bones[k];
      let root = n;
      while (root >= 0 && rig.parent[root] !== hand.index) root = rig.parent[root];
      if (root < 0) continue;
      const axis = new Vector3().fromArray(fist.axis,3*k)
        .applyQuaternion(new Quaternion().fromArray(rig.worldQ,4*n));
      const digit = Number(rig.names[root].at(-1));
      fingers.push({ bone:bones[n], parent:bones[rig.parent[n]], axis,
        angle:fist.ang[k] * ([.78,.65,.82,1,1.14][digit] ?? 1) });
    }
    const knuckles = fingers.filter(f => f.parent === hand && !/Finger0$/.test(rig.names[f.bone.index]));
    if (!knuckles.length) return null;
    const direction = new Vector3();
    for (const f of knuckles) direction.add(f.bone.rest).sub(hand.rest);
    const along = direction.normalize();
    const palm = new Vector3().crossVectors(knuckles[0].axis,along).normalize();
    return { sign:i*2-1, shoulder:get('upperArm'+side), elbow:get('lowerArm'+side), hand, fingers,
      inverse:basis(along,palm,new Quaternion()).invert(),
      hip:get('upperLeg'+side), knee:get('lowerLeg'+side), ankle:get('foot'+side), toes:get('toes'+side) };
  });
  if (arms.some(arm=>!arm)) return;
  const torso = bones.filter(j=>/spine|neck|head|jaw/i.test(rig.names[j.index]));
  return {
    bones, get, arms, torso,
    read(palette) {
      for (const j of bones) {
        matrix.fromArray(palette,16*j.index);
        j.from.copy(j.rest).applyMatrix4(matrix);
        j.base.setFromRotationMatrix(matrix).normalize();
        j.p.copy(j.from);
        j.q.copy(j.base);
      }
    },
    write(palette) {
      for (const j of bones) {
        offset.copy(j.rest).applyQuaternion(j.q).multiplyScalar(-1).add(j.p);
        matrix.compose(offset,j.q,unit).toArray(palette,16*j.index);
      }
    },
  };
}

function basis(along, palm, out) {
  a.copy(along).normalize();
  c.crossVectors(a,palm).normalize();
  b.crossVectors(c,a);
  return out.setFromRotationMatrix(matrix.makeBasis(a,b,c)).normalize();
}

// Apply the parent's change in figure space to one descendant.
export function inherit(j, parent) {
  delta.copy(parent.base).invert().premultiply(parent.q);
  j.p.subVectors(j.from,parent.from).applyQuaternion(delta).add(parent.p);
  j.q.multiplyQuaternions(delta,j.base);
}

function swing(root, tip) {
  a.subVectors(tip.from,root.from).normalize();
  b.subVectors(tip.p,root.p).normalize();
  root.q.multiplyQuaternions(delta.setFromUnitVectors(a,b),root.base);
}

// Two rigid links. Interpolate the target before solving so the arms keep
// their lengths on both sides of a transition to a game animation.
export function reach(root, mid, end, target, pole, weight) {
  const upper = root.from.distanceTo(mid.from), lower = mid.from.distanceTo(end.from);
  end.p.lerpVectors(end.from,target,weight);
  axis.subVectors(end.p,root.p);
  const length = MathUtils.clamp(axis.length(),Math.abs(upper-lower)+.0001,upper+lower-.0001);
  axis.normalize();
  end.p.copy(root.p).addScaledVector(axis,length);
  const x = (length*length + upper*upper - lower*lower)/(2*length);
  const h = Math.sqrt(Math.max(0,upper*upper-x*x));
  lift.subVectors(mid.from,root.from);
  lift.addScaledVector(axis,-lift.dot(axis)).normalize();
  pole.addScaledVector(axis,-pole.dot(axis)).normalize();
  lift.lerp(pole,weight).normalize();
  mid.p.copy(root.p).addScaledVector(axis,x).addScaledVector(lift,h);
  swing(root,mid);
  swing(mid,end);
}

export function fingers(arm, along, palm, curl, weight) {
  const hand = arm.hand;
  basis(along,palm,delta).multiply(arm.inverse);
  hand.q.slerpQuaternions(hand.base,delta,weight);
  for (const f of arm.fingers) {
    const { bone, parent } = f;
    bone.p.subVectors(bone.rest,parent.rest).applyQuaternion(parent.q).add(parent.p);
    bone.q.copy(parent.q).multiply(delta.setFromAxisAngle(f.axis,curl*weight*f.angle));
  }
}
