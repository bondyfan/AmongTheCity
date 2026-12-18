// Transform the displayed skin, including twist bones, fingers and accessories,
// from its pose at contact. All constraints are solved in world metres.
import { Vector3, Quaternion, Matrix4 } from 'three';
import { SLOTS } from './skeletonmap.js';
import { Fall } from '../fall.js';

export function jointsOf(rig, fig, matrix) {
  const points = {};
  for (const [name,i] of Object.entries(rig.map)) {
    const j = i*16+12;
    points[name] = new Vector3(fig[j],fig[j+1],fig[j+2]).applyMatrix4(matrix);
  }
  return points;
}

function frame(p) {
  const up = new Vector3().subVectors(p.chest,p.hips).normalize();
  const across = new Vector3().subVectors(p.upperArmR,p.upperArmL);
  const front = new Vector3().crossVectors(across,up).normalize();
  across.crossVectors(up,front);
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(across,up,front));
}

export function fallingPose(rig, fig, mesh, group, p, blow, world, floor, velocity) {
  if (!p.head || !p.chest || !p.hips || !Number.isFinite(p.head.y)) return;
  const solver = new Fall(p, blow, world, floor, velocity);
  const base = frame(p).invert(), bones = [], segments = {};
  const v = new Vector3(), q = new Quaternion(), inv = new Matrix4(), mat = new Matrix4();
  function link(name, end, inherit) {
    const parent = segments[inherit];
    segments[name] = { start:p[name].clone(), end, parent,
      dir:end && new Vector3().subVectors(p[end],p[name]).normalize(),
      rotation:new Quaternion(), transform:new Matrix4() };
  }
  link('hips');
  link('chest',null,'hips');
  link('head',null,'chest');
  for (const side of ['L','R']) {
    for (const [a,b,c] of [['upperArm','lowerArm','hand'],['upperLeg','lowerLeg','foot']]) {
      link(a+side,b+side,'hips');
      link(b+side,c+side,a+side);
      link(c+side,null,b+side);
    }
  }
  for (let i=0;i<rig.n;i++) {
    const name = SLOTS[rig.boneSlot[i]];
    const segment = segments[name] ?? bones[rig.parent[i]]?.segment ?? segments.hips;
    bones.push({ segment, bind:new Matrix4().fromArray(fig,i*16).premultiply(mesh.matrixWorld) });
  }
  return dt => {
    const done = solver.step(dt);
    // Keep the game record, shadow and ambulance pickup at the pelvis.
    group.position.set(p.hips.x,solver.ground,p.hips.z);
    mesh.updateWorldMatrix(true,false);
    inv.copy(mesh.matrixWorld).invert();
    segments.hips.rotation.copy(frame(p)).multiply(base);
    for (const [name,s] of Object.entries(segments)) {
      if (s.parent) s.rotation.copy(s.parent.rotation);
      if (s.end) {
        v.copy(s.dir).applyQuaternion(s.rotation);
        q.setFromUnitVectors(v,solver.axis.subVectors(p[s.end],p[name]).normalize());
        s.rotation.premultiply(q);
      }
      v.copy(s.start).applyQuaternion(s.rotation).negate().add(p[name]);
      s.transform.makeRotationFromQuaternion(s.rotation).setPosition(v).premultiply(inv);
    }
    for (let i=0;i<bones.length;i++) {
      const b = bones[i];
      mat.multiplyMatrices(b.segment.transform,b.bind).toArray(fig,i*16);
    }
    return done;
  };
}
