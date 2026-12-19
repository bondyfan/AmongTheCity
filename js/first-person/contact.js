import * as THREE from 'three';
import { pose } from './arms.js';

const target = new THREE.Vector3(),
  local = new THREE.Vector3();
const inverse = new THREE.Quaternion(),
  turn = new THREE.Quaternion();
const { smoothstep } = THREE.MathUtils;

// Reacquire the lever after each door animation step. Both the lever and
// the leaf change their world transforms as the hinge turns.
export function doorContact(arm, action, house, camera) {
  const { hand } = arm;
  let distance = Infinity,
    handle;
  for (const leaf of house.solids) {
    if (leaf.target?.d !== action.d || !leaf.grip) continue;
    const choose = (g) => {
      const d = camera.position.distanceToSquared(g);
      if (d < distance) {
        handle = g;
        distance = d;
      }
    };
    choose(leaf.grip);
    if (leaf.reverseGrip) choose(leaf.reverseGrip);
  }
  if (!handle) return;
  target.copy(handle).sub(camera.position).applyQuaternion(inverse.copy(camera.quaternion).invert());
  const k = smoothstep(action.t, 0, 0.085) * (1 - smoothstep(action.t, 0.295, 0.46));
  if (target.z > -0.12 || k <= 0) return;
  // Never lengthen an arm to match the interaction key's generous radius.
  local.set(0.18, -0.21, 0.018);
  target.sub(local).clampLength(0, 0.655).add(local);
  hand.position.lerp(target, k);
  turn.setFromAxisAngle(local.set(0, 1, 0), handle.yaw);
  if (local.set(0, 0, 1).applyQuaternion(turn).dot(toward.subVectors(camera.position, handle)) < 0)
    turn.multiply(inverseHalfTurn);
  turn.premultiply(inverse);
  if (handle.hx > handle.hy) turn.multiply(lever);
  hand.quaternion.slerp(turn, k);
  pose(arm, 0, k);
}
const toward = new THREE.Vector3();
const inverseHalfTurn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
const lever = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2);

// The local axes match stores/props.js. The carrier is in world space, so
// looking away from a trolley never rotates it or the hands with the view.
export function shopping(arm, stores, camera) {
  const { hand, side } = arm,
    carry = stores.carry;
  const scan = stores.scanning;
  if (side === 1 && (stores.reachT > 0 || (scan?.self && scan.t < scan.n * scan.per))) {
    const pick = stores.reachT > 0;
    const w = pick ? Math.sin((stores.reachT / 0.55) * Math.PI) : Math.sin((scan.t / scan.per) * 2 * Math.PI);
    hand.position.set(0.16 - 0.1 * w, pick ? -0.23 + 0.14 * w : -0.25, -0.41 - (pick ? 0.21 * w : 0.09));
    pose(arm, 0, 0, pick ? w : 0.23);
    return;
  }
  if (!carry || (carry.kind !== 'trolley' && side < 0)) return;
  const push = carry.kind === 'trolley';
  if (push) target.set(side * 0.169, 1.0525, 0.3725);
  else target.set(0, 0.25, 0);
  inverse.copy(camera.quaternion).invert();
  hand.position
    .copy(target)
    .applyQuaternion(carry.quaternion)
    .add(carry.position)
    .sub(camera.position)
    .applyQuaternion(inverse);
  hand.quaternion.multiplyQuaternions(inverse, carry.quaternion);
  if (push) hand.rotateZ((side * Math.PI) / 2);
  else {
    hand.rotateZ(Math.PI / 2);
    hand.rotateX(-Math.PI / 2);
  }
  pose(arm, push ? 0 : 0.53, push ? 1 : 0.47);
}
