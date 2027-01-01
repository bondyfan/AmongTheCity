import * as THREE from 'three';
import { cabinMaterial } from '../cabin-light.js';
import { handGeometry, sleeveGeometry, WRIST } from './anatomy.js';
import { markPistol } from './pistol-focus.js';
import { loadPistolHands } from './pistol-hands.js';
import { forearmGeometry, surfaceTile } from './forearm.js';

const to = new THREE.Vector3(),
  elbow = new THREE.Vector3(),
  wrist = new THREE.Vector3();
const axis = new THREE.Vector3(),
  across = new THREE.Vector3(),
  up = new THREE.Vector3();
const basis = new THREE.Matrix4();

function segment(mesh, a, b, hand, length, size) {
  axis.subVectors(b, a);
  mesh.position.copy(a);
  mesh.scale.set(size, size, axis.length() / length);
  axis.normalize();
  up.set(0, 1, 0).applyQuaternion(hand.quaternion);
  across.crossVectors(up, axis).normalize();
  up.crossVectors(axis, across);
  mesh.quaternion.setFromRotationMatrix(basis.makeBasis(across, up, axis));
}

export function linkArm(arm, shoulder, reach = 0) {
  const { side, hand, fore, upper, size } = arm;
  if (arm.grip) wrist.copy(arm.anchor);
  else {
    wrist.copy(WRIST);
    const grip = hand.morphTargetInfluences[4] + hand.morphTargetInfluences[5];
    wrist.x += 0.0143 * grip;
    wrist.y -= 0.0376 * grip;
  }
  wrist.multiply(hand.scale).applyQuaternion(hand.quaternion).add(hand.position);
  to.subVectors(wrist, shoulder);
  const d = Math.max(0.001, to.length());
  to.divideScalar(d);
  const a = 0.31 * size,
    b = 0.272 * size;
  const along = Math.min((d * a) / (a + b) + 0.03, (d * d + a * a - b * b) / (2 * d));
  // The elbow pole moves out for a hook. The shoulder comes forward during
  // extension, so the forearm can straighten without growing through a fist.
  elbow.set(side * (0.4 + reach), -1, 0.16);
  elbow
    .addScaledVector(to, -elbow.dot(to))
    .normalize()
    .multiplyScalar(Math.sqrt(Math.max(0, a * a - along * along)))
    .addScaledVector(to, along)
    .add(shoulder);
  segment(fore, wrist, elbow, hand, 0.267, size);
  segment(upper, elbow, shoulder, hand, 0.31, size);
}

export function makeArms(root, grips) {
  const palm = handGeometry(),
    cuff = sleeveGeometry(),
    sleeve = sleeveGeometry(true);
  const skin = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.74 });
  const cloth = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.94 });
  palm.userData.poseHand = true;
  const holding = { value: false };
  for (const mat of [skin, cloth]) {
    mat.onBeforeCompile = shader => markPistol(shader, holding);
    cabinMaterial(mat);
  }
  const arms = [-1, 1].map((side) => {
    const hand = new THREE.Mesh(palm, skin),
      fore = new THREE.Mesh(cuff, cloth),
      upper = new THREE.Mesh(sleeve, cloth);
    hand.name = side < 0 ? 'Left hand' : 'Right hand';
    root.add(hand, fore, upper);
    return { hand, fore, upper, side, size: 1, anchor: new THREE.Vector3() };
  });
  let body, requested, detailed = false, skinTile, clothTile, covered, bare;
  return {
    arms,
    dress(cit, pistol = false, p12 = false) {
      if (p12 && !grips && !requested) {
        requested = true;
        loadPistolHands()?.then(data => { grips = data; });
      }
      if (!p12) requested = false;
      holding.value = pistol;
      // The ambient floor for the dashboard would wash out the grip under
      // street lamps. Only reduce it while the pistol is in these hands.
      skin.emissiveIntensity = pistol ? .012 : .08;
      cloth.emissiveIntensity = pistol ? .008 : .06;
      const active = p12 && !!grips;
      if (body === cit && active === detailed) return;
      body = cit;
      detailed = active;
      const short = cit.clothes?.tee && !cit.clothes.coat;
      const meta = cit.avatar?.meta,
        look = cit.look;
      skin.color.set(meta?.skin ?? look.skin ?? 0xd49b78);
      cloth.color.set(cit.clothes?.coat?.color ?? cit.clothes?.tee?.color ?? cit.avatar?.meta?.top ?? look.jacket ?? 0x455469);
      skin.map = detailed ? (skinTile ??= surfaceTile()) : null;
      skin.roughness = detailed ? .77 : .74;
      if (detailed) skin.color.multiplyScalar(1.34);
      cloth.map = detailed ? (clothTile ??= surfaceTile(true)) : null;
      skin.emissive.copy(skin.color);
      cloth.emissive.copy(cloth.color);
      const size = THREE.MathUtils.clamp((cit.headTop || 1.77) / 1.77, 0.9, 1.08);
      for (const arm of arms) {
        arm.size = size;
        arm.grip = detailed ? grips[arm.side < 0 ? 0 : 1] : null;
        arm.hand.geometry = arm.grip?.geometry ?? palm;
        arm.hand.updateMorphTargets();
        arm.fore.material = short ? skin : cloth;
        arm.fore.geometry = !detailed ? cuff :
          short ? (bare ??= forearmGeometry(true)) : (covered ??= forearmGeometry(false));
      }
    },
  };
}

export function pose(arm, fist = 0, grip = 0, release = 0, trigger = 0) {
  const { hand, side, size } = arm;
  hand.scale.set(side * size, size, size);
  const m = hand.morphTargetInfluences;
  m[0] = fist;
  m[1] = grip;
  m[2] = release;
  m[3] = trigger;
  m[4] = m[5] = 0;
  if (m.length>6) m[6] = 0;
  if (m.length>7) m[7] = 0;
}
