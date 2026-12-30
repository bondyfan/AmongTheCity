import { Quaternion, Vector3 } from 'three';
import { SLOT } from './skeletonmap.js';

// Foot deltas are relative to the source bind pose. Rocketbox points
// each foot about 14 degrees out, whereas the HG toe bones face -Z.
function heading(rig, slot) {
  const ankle = rig.slotBone[slot], toes = rig.slotBone[slot + 1];
  if (ankle < 0 || toes < 0) return null;
  const p = rig.worldP;
  return Math.atan2(p[3 * ankle] - p[3 * toes], p[3 * ankle + 2] - p[3 * toes + 2]);
}

export function walkFeet(source, target) {
  const feet = [];
  for (const slot of [SLOT.footL, SLOT.footR]) {
    const from = heading(source, slot), to = heading(target, slot);
    if (from == null || to == null) return null;
    // On the HG meshes the line through the heel and forefoot centres
    // points another three degrees inward relative to the toe bone.
    const side = slot === SLOT.footL ? -1 : 1;
    const axis = new Vector3(-Math.sin(from), 0, -Math.cos(from));
    feet.push({ index: target.slotBone[slot] * 4, side, axis, yaw: from - to - side * Math.PI / 60 });
  }
  return feet;
}

const up = new Vector3(0, 1, 0), turn = new Quaternion(), foot = new Quaternion(), direction = new Vector3();

export function alignWalkFeet(feet, weight, local, world) {
  // HG has identity bind rotations. Apply the reference in foot space,
  // leaving the ankle position and local toe flexion in the recording.
  for (const { index, yaw, side, axis } of feet) {
    // At toe-off the shoe can point almost straight down. A horizontal
    // atan2 there would spin the foot. Ease the lateral component instead,
    // keeping individual angles around a small outward heading.
    direction.copy(axis).applyQuaternion(foot.fromArray(world, index));
    const forward = Math.max(0, -direction.z);
    const outward = forward * (.09 + .06 * Math.tanh(9 * (side * direction.x - .09 * forward)));
    const lateral = Math.asin(Math.max(-1, Math.min(1, direction.x)));
    turn.setFromAxisAngle(up, weight * (yaw + lateral - side * outward));
    foot.fromArray(local, index).multiply(turn).toArray(local, index);
  }
}
