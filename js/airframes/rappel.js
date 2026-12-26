import { MathUtils, Matrix4, Quaternion, Vector3 } from 'three';

export const GRIP_OFFSET = 0.32;
const reach = new Vector3(), elbow = new Vector3(), hinge = new Vector3(), back = new Vector3();
const basis = new Matrix4(), upper = new Quaternion();

// Place the two wrists at different heights on the same vertical line.
// The collar and limb lengths come from the actual character's driver rig.
function grip(arm, joint, sign, height, shoulderZ) {
  const a = -joint.position.y, b = -joint.children[0].position.y;
  reach.set(-arm.parent.position.x, 0, -GRIP_OFFSET - shoulderZ);
  // Shorter arms grip a little lower. Keep the rope between both palms.
  const maxRise = Math.sqrt(Math.max(0, (a + b - 0.005) ** 2 - reach.lengthSq()));
  reach.y = MathUtils.clamp(height, -maxRise, maxRise);
  const d = MathUtils.clamp(reach.length(), Math.abs(a - b) + 0.001, a + b - 0.001);
  reach.normalize();
  const along = (a * a + d * d - b * b) / (2 * d);
  elbow.set(sign, -1, 0.25);
  elbow.addScaledVector(reach, -elbow.dot(reach)).setLength(Math.sqrt(Math.max(0, a * a - along * along)));
  elbow.addScaledVector(reach, along);
  // Keep the elbow a single-axis hinge, as in the walking and aiming poses.
  reach.multiplyScalar(d).sub(elbow).normalize();
  elbow.normalize();
  joint.rotation.set(elbow.angleTo(reach), 0, 0);
  hinge.crossVectors(elbow, reach).normalize();
  elbow.negate();
  upper.setFromRotationMatrix(basis.makeBasis(hinge, elbow, back.crossVectors(hinge, elbow)));
  arm.quaternion.copy(arm.parent.quaternion).invert().multiply(upper);
}

export function rappelPose(r, time, landing) {
  const b = r.body;
  if (!b) return;
  b.group.position.set(r.x, r.y, r.z);
  b.group.rotation.set(0, r.heading, 0);
  const p = b.parts;
  if (!p?.armL || !p.kneeL) return;
  b.sitPose(0, 1, true);
  b.fist?.(1);
  p.torso.rotation.set(0, 0, 0);
  p.chest.rotation.set(0, 0, 0);
  p.head.rotation.x = -0.34;
  const sway = Math.sin(time * 5 + r.slot);
  const bend = 0.48 * (1 - landing) + 0.39 * Math.sin(Math.PI * landing);
  for (const sign of [-1, 1]) {
    const side = sign < 0 ? 'L' : 'R';
    const knee = bend + 0.08 * sign * sway * (1 - landing);
    p['leg' + side].rotation.set(knee, 0, sign * 0.13);
    p['knee' + side].rotation.x = -2 * knee;
    p['foot' + side].rotation.x = knee;
    const rig = b.avatar?.rig;
    const shoulderZ = rig ? rig.worldP[rig.map['upperArm' + side] * 3 + 2] * p.cluster.scale.y : 0;
    grip(p['arm' + side], p['elbow' + side], sign, (sign < 0 ? 0.27 : -0.06) + 0.035 * sway, shoulderZ);
  }
  p.body.position.y = landing * (p.kneeL.position.y + p.footL.position.y) * (1 - Math.cos(bend));
}
