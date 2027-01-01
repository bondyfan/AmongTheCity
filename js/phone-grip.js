import { Euler, MathUtils, Matrix4, Quaternion, Vector3 } from 'three';
import { SLOT } from './characters/skeletonmap.js';
import { adjustSkin } from './characters/leg.js';
import { makeFist } from './characters/fist.js';
import { palmFrame } from './driver-pose/rig.js';

const shoulder = new Vector3(), elbow = new Vector3(), wrist = new Vector3();
const axis = new Vector3(), pole = new Vector3(), bend = new Vector3(), end = new Vector3();
const a = new Vector3(), b = new Vector3(), q = new Quaternion(), angles = new Euler();
const basis = new Matrix4();
function turn(matrix, start, target, rotation) {
  matrix.makeRotationFromQuaternion(rotation)
    .setPosition(a.copy(start).applyQuaternion(rotation).negate().add(target));
}
function align(matrix, from, to, start, target) {
  q.setFromUnitVectors(a.subVectors(to, from).normalize(), b.subVectors(target, start).normalize());
  turn(matrix, from, start, q);
}

// Fit only the local avatar's right arm after locomotion, using the actual
// shoulder, elbow and wrist of this frame. The socket inherits foot planting.
export class PhoneGrip {
  upper = new Matrix4();
  lower = new Matrix4();
  palm = new Matrix4();
  links = [];
  position = new Vector3();
  rotation = new Quaternion();
  constructor(cit) {
    const { rig } = cit.avatar;
    this.scale = cit.parts.cluster.scale.x;
    this.top = rig.slotBone[SLOT.upperArmR];
    this.mid = rig.slotBone[SLOT.lowerArmR];
    this.tip = rig.slotBone[SLOT.handR];
    const { bind, length } = palmFrame(rig, this.tip, this.mid);
    this.bind = bind;
    this.offset = new Vector3(.063, -.065, length * this.scale - .017);
    this.socket = new Quaternion().fromArray(rig.C, this.tip * 4).multiply(bind.clone().invert());
    const mapping = { [SLOT.upperArmR]: this.upper, [SLOT.lowerArmR]: this.lower, [SLOT.handR]: this.palm };
    for (let i = 0; i < rig.n; ++i) this.links[i] = mapping[rig.boneSlot[i]] ?? this.links[rig.parent[i]];
    this.fingers = makeFist(rig);
    for (const [i, bone] of this.fingers.bones.entries()) {
      if (this.links[bone] !== this.palm) this.fingers.ang[i] = 0;
      else if (/thumb|finger0/i.test(rig.names[bone])) this.fingers.ang[i] *= .58;
    }
  }
  hold(mesh, lift, sway) {
    this.weight = MathUtils.smoothstep(lift, 0, .34);
    this.curl = .66 * this.weight;
    const t = MathUtils.smoothstep(lift, .21, 1);
    this.position.set(.19 - .088*t + .045*Math.sin(t*Math.PI), -.49 + .485*t + sway, -.119 - .29*t);
    this.rotation.setFromEuler(angles.set(-1.06 + .63*t, -.67 + .43*t, -.24 + .18*t, 'YXZ'));
    mesh.quaternion.copy(this.socket);
    mesh.position.copy(this.offset).negate().applyQuaternion(this.socket);
  }
  fit(fig) {
    shoulder.fromArray(fig, this.top*16+12);
    elbow.fromArray(fig, this.mid*16+12);
    wrist.fromArray(fig, this.tip*16+12);
    const u = shoulder.distanceTo(elbow), v = elbow.distanceTo(wrist);
    end.copy(this.offset).applyQuaternion(this.rotation).add(this.position).divideScalar(this.scale);
    end.x += shoulder.x * .22;
    end.y += shoulder.y;
    end.z += shoulder.z;
    end.lerp(wrist, 1 - this.weight);
    axis.subVectors(end, shoulder).clampLength(Math.abs(u-v)+.002, u+v-.001);
    end.copy(shoulder).add(axis);
    const d = axis.length(), along = (u*u - v*v + d*d) / (2*d);
    axis.normalize();
    pole.set(.42, -1, .2).lerp(a.subVectors(elbow, shoulder).normalize(), 1-this.weight);
    pole.addScaledVector(axis, -pole.dot(axis)).normalize();
    bend.copy(shoulder).addScaledVector(axis, along).addScaledVector(pole, Math.sqrt(Math.max(0, u*u-along*along)));
    align(this.upper, shoulder, elbow, shoulder, bend);
    align(this.lower, elbow, wrist, bend, end);
    q.setFromRotationMatrix(basis.extractRotation(this.palm.fromArray(fig, this.tip*16))).invert()
      .premultiply(this.bind).premultiply(this.rotation);
    turn(this.palm, wrist, end, q.slerp(identity, 1-this.weight));
    adjustSkin(fig, this.links.length, 0, this.links);
  }
}
const identity = new Quaternion();
