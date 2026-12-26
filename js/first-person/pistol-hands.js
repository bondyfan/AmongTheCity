import * as THREE from 'three';

const { smoothstep } = THREE.MathUtils;

// Indexed Blender cages from scripts/pistol-hands.py. Coordinates are in
// hundredths of a millimetre. The three left poses share the support UVs.
export function readPistolHands(buffer) {
  const view = new DataView(buffer);
  if (view.getUint32(0) !== 0x50414c31) throw Error('Invalid hand asset');
  let at = 4;
  function read(names) {
    const n = view.getUint32(at, true), count = view.getUint32(at + 4, true);
    at += 8;
    const geometry = new THREE.BufferGeometry(), wrists = [];
    geometry.setIndex(new THREE.BufferAttribute(new Uint16Array(buffer, at, count), 1));
    at += count * 2;
    for (const name of names) {
      function attribute(type, length, scale) {
        const values = new type(buffer, at, length);
        at += values.byteLength;
        return Float32Array.from(values, v => v / scale);
      }
      wrists.push(new THREE.Vector3().fromArray(attribute(Int16Array, 3, 100000)));
      const position = attribute(Int16Array, 3 * n, 100000);
      const normal = attribute(Int8Array, 3 * n, 127);
      const color = attribute(Uint8Array, 3 * n, 255);
      for (const [key, values] of Object.entries({ position, normal, color })) {
        const a = new THREE.BufferAttribute(values, 3);
        if (!name) geometry.setAttribute(key, a);
        else {
          a.name = name;
          (geometry.morphAttributes[key] ??= []).push(a);
        }
      }
      if (!name) {
        const uv = new Float32Array(n * 2);
        for (let i = 0; i < n; i++) {
          const x = position[3*i], y = position[3*i+1], z = position[3*i+2];
          uv[i*2] = (x*.76 + z)*19;
          uv[i*2+1] = (y + x*.43 - z*.27)*19;
        }
        geometry.setAttribute('uv',new THREE.BufferAttribute(uv,2));
      }
    }
    geometry.userData.poseHand = names.length > 1;
    return { geometry, wrists };
  }
  const right = read(['']), left = read(['','release','magazine','slide']);
  if (buffer.byteLength !== at) throw Error('Unexpected hand asset length');
  return [left,right];
}

let pending;
export function loadPistolHands() {
  const url = new URL('./pistol-hands.bin', import.meta.url);
  // No network access for the server-side rig or local geometry tests.
  if (url.protocol === 'file:') return;
  return pending ??= fetch(url).then(response => {
    if (!response.ok) throw Error('Hand mesh HTTP ' + response.status);
    return response.arrayBuffer();
  }).then(readPistolHands).catch(error => {
    console.warn('Using standard first-person hands',error);
    pending = null;
  });
}

// Rotate the support palm over the slide. In this frame -Z points across
// the slide, +Y towards the rear, and the back of the hand faces up.
const over = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(
  new THREE.Vector3(0,-1,0), new THREE.Vector3(0,0,1), new THREE.Vector3(-1,0,0),
));
const heel = new THREE.Vector3(), delta = new THREE.Vector3();

export function pistolPose(arm, model, phase) {
  const { hand, grip, anchor } = arm;
  const { wrists } = grip;
  hand.scale.setScalar(1);
  hand.position.set(0,0,0);
  hand.quaternion.identity();
  anchor.copy(wrists[0]);
  if (arm.side > 0) return;

  // Open outside the knuckles before dropping to the magazine. Both
  // contacts follow the moving parts, including their tilt and recoil.
  const k = phase;
  const enter = smoothstep(k,.034,.14);
  const out = smoothstep(k,.616,.68);
  const arc = smoothstep(k,.643,.735);
  const lower = smoothstep(k,.89,.971);
  const carry = enter * (1-out);
  const turn = arc * (1-lower);
  const weights = hand.morphTargetInfluences;
  weights[1] = smoothstep(k,.115,.173) * (1-smoothstep(k,.610,.655));
  weights[2] = smoothstep(k,.698,.764) * (1-smoothstep(k,.895,.945));
  const unclasp = smoothstep(k,.017,.081) * (1-smoothstep(k,.944,.991));
  weights[0] = unclasp * (1-weights[1]-weights[2]);
  for (let i=0; i<3; i++)
    anchor.addScaledVector(delta.subVectors(wrists[i+1],wrists[0]), weights[i]);

  heel.set(0,-.0695,.017).applyQuaternion(model.magazine.quaternion).add(model.magazine.position);
  hand.position.copy(heel).multiplyScalar(carry);
  hand.quaternion.slerp(model.magazine.quaternion, carry).slerp(over,turn);
  hand.position.y += .064*turn;
  hand.position.z += (.022 + model.moving.position.z)*turn;

  // Peel forwards, then curl the fingers up from below the magazine heel.
  const peel = smoothstep(k,0,.063) * (1-smoothstep(k,.10,.176));
  const under = smoothstep(k,.066,.126)*(1-smoothstep(k,.15,.19))
    + smoothstep(k,.60,.625)*(1-smoothstep(k,.625,.66));
  hand.position.x -= .061*peel;
  hand.position.z -= .036*peel;
  hand.position.y -= .049*under;

  // Arc around the side first. Close the pinch along the vertical axis
  // so the fingertips descend on opposite sides of the slide.
  const sweep = smoothstep(k,.616,.663)*(1-smoothstep(k,.683,.739))
    + smoothstep(k,.91,.949)*(1-smoothstep(k,.955,1));
  const rise = smoothstep(k,.646,.705)*(1-smoothstep(k,.709,.77))
    + smoothstep(k,.88,.933)*(1-smoothstep(k,.94,.98));
  hand.position.x -= .112*sweep;
  hand.position.y += .088*rise;
  hand.position.z -= .042*sweep;
}
