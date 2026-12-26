import { Euler, Matrix4, Quaternion, Vector3 } from 'three';
import { SLOT } from '../characters/skeletonmap.js';
import { solesFor } from '../characters/sole.js';
import { forkAxis, forkPivot } from './lamps.js';

// Work in the unscaled frame of the bike. +X right, -Z forward. All four
// chains share this scratch space, never a scene traversal or a matrix upload.
const dir = new Vector3(), pole = new Vector3(), hinge = new Vector3();
const up = new Vector3(), back = new Vector3(), basis = new Matrix4();
const parent = new Quaternion(), joint = new Quaternion(), rotation = new Quaternion();
const angles = new Euler(), target = new Vector3(), origin = new Vector3();
const fork = new Quaternion(), offset = new Vector3(), across = new Vector3();
const along = new Vector3(), normal = new Vector3();

function bend(limb, flexSign, end) {
  const { root, middle, tip, a, b } = limb;
  dir.subVectors(target, origin);
  const distance = Math.max(.001, dir.length());
  dir.multiplyScalar(1 / distance);
  const d = Math.max(Math.abs(a - b) + .001, Math.min(distance, a + b - .0001));
  const cosine = (a*a + d*d - b*b) / (2*a*d);
  const sine = Math.sqrt(Math.max(0, 1 - cosine*cosine));
  pole.addScaledVector(dir, -pole.dot(dir)).normalize();
  hinge.crossVectors(pole, dir).multiplyScalar(flexSign);
  up.copy(dir).multiplyScalar(-cosine).addScaledVector(pole, -sine);
  back.crossVectors(hinge, up);
  joint.setFromRotationMatrix(basis.makeBasis(hinge, up, back));
  root.quaternion.copy(joint).premultiply(parent.invert());
  middle.rotation.set(flexSign * Math.acos((d*d - a*a - b*b) / (2*a*b)), 0, 0);
  tip.quaternion.copy(joint.multiply(middle.quaternion).invert()).multiply(end);
}

// A modelled rider's wrist socket is a render output. Drive the actual hand
// bone below the elbow and measure the palm in its hanging reference pose.
function palm(rig, side) {
  const grip = new Quaternion().setFromAxisAngle(across.set(1,0,0), Math.PI/2);
  const hand = rig?.slotBone[SLOT['hand' + side]];
  if (hand == null || hand < 0) return grip;
  const fingers = [];
  for (let i = 0; i < rig.n; i++) {
    if (rig.parent[i] === hand && /finger[1-4]$/i.test(rig.names[i]))
      fingers.push(new Vector3().fromArray(rig.worldP, i*3));
  }
  if (fingers.length < 2) return grip;
  along.set(0,0,0);
  for (const point of fingers) along.add(point);
  along.multiplyScalar(1 / fingers.length).sub(offset.fromArray(rig.worldP, hand*3)).normalize();
  across.subVectors(fingers[0], fingers[fingers.length-1]);
  across.addScaledVector(along, -across.dot(along)).normalize();
  normal.crossVectors(along, across);
  grip.setFromRotationMatrix(basis.makeBasis(along, across, normal));
  // Map the hanging hand to fingers forward, index finger toward the stem.
  rotation.fromArray(rig.C, hand*4).multiply(joint.fromArray(rig.worldQ, hand*4).invert());
  grip.premultiply(rotation).invert();
  const sign = side === 'R' ? 1 : -1;
  along.set(0,0,-1);
  across.set(-sign,0,0);
  normal.crossVectors(along, across);
  return grip.premultiply(rotation.setFromRotationMatrix(basis.makeBasis(along, across, normal)));
}

// In the skin rig the thigh can start below the first spine bone and the
// clavicle below the neck. Cache the bind offsets per rotating ancestor so
// the solve starts where the *drawn* shoulder/hip will be, even on a twist.
function anchor(rig, scale, slot, fallback) {
  if (!rig) return () => origin.copy(fallback);
  const deltas = [];
  let i = rig.slotBone[slot];
  const p = new Vector3().fromArray(rig.worldP, 3*i);
  while (i !== rig.hips && i >= 0) {
    i = rig.parent[i];
    if (i < 0) break;
    const s = rig.boneSlot[i];
    if (s < SLOT.hips || s > SLOT.neck) continue;
    const delta = p.clone();
    p.fromArray(rig.worldP, 3*i);
    delta.sub(p).multiplyScalar(scale);
    deltas.push({ s, delta });
  }
  return rotations => {
    origin.set(0, 0, 0);
    for (let i=0; i<deltas.length; i++) {
      const {s, delta} = deltas[i];
      origin.add(offset.copy(delta).applyQuaternion(rotations[s]));
    }
    return origin;
  };
}

// Measure the reach to the toe once, using the same cached shoe samples
// as walking. The left foot takes the weight on the low side at a stop.
const restPitch = .97;
function toeHeight(av, size) {
  if (!av) return .195;
  const {rig, geometry} = av;
  const ankle = new Vector3().fromArray(rig.worldP, rig.slotBone[SLOT.footL]*3);
  let height = 0;
  for (const id of solesFor(av)[0]) {
    offset.fromBufferAttribute(geometry.attributes.position, id).sub(ankle);
    height = Math.max(height, -offset.y*Math.cos(restPitch) - offset.z*Math.sin(restPitch));
  }
  return height * size;
}

export function riderSide(c, side, scale, cycle) {
  const j = c.parts, rig = c.avatar?.rig, sign = side === 'R' ? 1 : -1;
  const size = c.parts.cluster.scale.y / scale;
  function chain(name, hingeName, slot, start) {
    const root = j[name + side], middle = j[hingeName + side], tip = middle.children[0];
    return { root, middle, tip, a: -middle.position.y / scale, b: -tip.position.y / scale,
      anchor: anchor(rig, size, SLOT[slot + side], start) };
  }
  const collar = j['arm'+side].parent;
  const arm = chain('arm', 'elbow', 'upperArm', collar.position.clone().divideScalar(scale));
  const leg = chain('leg', 'knee', 'upperLeg', new Vector3(j['leg'+side].position.x / scale,0,0));
  const grip = palm(rig, side);
  const ankle = rig ? rig.dims.ankleY * size : .085;
  const toe = sign < 0 ? toeHeight(c.avatar, size) : 0;
  const hip = new Vector3(), shoulder = new Vector3();
  const wrist = new Vector3(), hand = new Quaternion();
  const pivot = cycle ? new Vector3(0, cycle.pivot[1], -cycle.pivot[0]) : forkPivot;
  const axis = cycle ? new Vector3(0, cycle.top[1], -cycle.top[0]).sub(pivot).normalize() : forkAxis;

  function joints(q) {
    hip.copy(leg.anchor(q));
    shoulder.copy(arm.anchor(q));
    if (!rig) shoulder.applyQuaternion(q[SLOT.chest])
      .add(offset.copy(j.chest.position).divideScalar(scale).applyQuaternion(q[SLOT.spine]));
  }

  function hold(centre, steer, brake) {
    fork.setFromAxisAngle(axis, -steer);
    if (cycle) {
      const {gripX, gripY, gripF} = cycle.fit;
      wrist.set(sign * gripX, gripY, -gripF);
      // Palms face inward on the brake hoods, down on the swept handles.
      angles.set(-.25, -.18*sign, cycle.key==='road' ? -sign*1.23 : 0, 'YXZ');
    } else {
      wrist.set(sign * .352, 1.1955, -.328);
      angles.set(-.26 + .13 * brake, -.267 * sign, 0, 'YXZ');
    }
    wrist.sub(pivot).applyQuaternion(fork).add(pivot);
    hand.setFromEuler(angles).premultiply(fork);
    wrist.add(offset.set(0, rig ? .035 : 0, .068).applyQuaternion(hand));
    hand.multiply(grip);
    // At full lock a short rider needs to slide up the saddle to keep
    // the outside hand on the bar. Do this before solving either arm.
    dir.addVectors(centre, shoulder).sub(wrist);
    const reach = arm.a + arm.b - .005;
    if (dir.z > 0 && dir.lengthSq() > reach*reach)
      centre.z -= dir.z - Math.sqrt(Math.max(0, reach*reach - dir.x*dir.x - dir.y*dir.y));
  }

  function reach(centre, q, turn, load) {
    const inside = sign * turn;
    target.copy(wrist);
    origin.addVectors(centre, shoulder);
    parent.multiplyQuaternions(q[SLOT.chest], collar.quaternion);
    if (cycle) pole.set(sign*.37, -1, .39);
    else pole.set(sign * (.86 + .24*load + .13*inside), -.58 - .29*inside, 1);
    bend(arm, 1, hand);
  }

  function support(centre, stand, roll) {
    if (stand < .01) return;
    origin.addVectors(centre, hip);
    const height = toe - .29*Math.tan(roll);
    const reach = leg.a + leg.b - .003;
    const limit = height + Math.sqrt(Math.max(0,
      reach*reach - (origin.x + .275)**2 - (origin.z - .072)**2));
    centre.y -= stand * Math.max(0, origin.y - limit);
  }

  function plant(centre, stand, roll, turn, load) {
    const down = sign < 0 ? stand : 0;
    const inside = Math.max(0, turn * sign);
    const tip = .09 + .08*load + .12*inside;
    const angle = tip + (restPitch - tip) * down;
    // Toe reaches out around the peg on the way down. In motion both soles
    // pivot about the knurled top, independently of hip height and roll.
    target.set(sign*.228, .384, .004);
    rotation.setFromEuler(angles.set(-angle, -sign*(.04 + .14*inside + .1*down), 0, 'YXZ'));
    target.add(offset.set(0, ankle, .087).applyQuaternion(rotation));
    if (down > 0) {
      target.lerp(offset.set(-.275, toe - .29*Math.tan(roll), .072), down);
      target.x -= .36*down*(1-down);
    }
    origin.addVectors(centre, hip);
    parent.identity();
    pole.set(sign * (.56 + .48*inside + .09*load + .22*down), 0, -1);
    bend(leg, -1, rotation);
  }
  function pedal(centre, crank, stand, roll) {
    const fit = cycle.fit, phi = sign>0 ? crank : crank+Math.PI;
    const down = sign<0 ? stand : 0;
    const pitch = .24 - .1*Math.cos(phi-.9);
    rotation.setFromEuler(angles.set(-pitch-(restPitch-pitch)*down,0,0));
    target.set(sign*fit.pedalX, fit.bbY+fit.crank*Math.cos(phi)+.012, -fit.crank*Math.sin(phi))
      .add(offset.set(0,ankle,.125).applyQuaternion(rotation));
    if (down) target.lerp(offset.set(-.275,toe-.29*Math.tan(roll),.072),down);
    origin.addVectors(centre,hip);
    parent.identity();
    pole.set(sign*(.09+.25*down),0,-1);
    bend(leg,-1,rotation);
  }
  return { hip, joints, hold, reach, support, plant, pedal };
}
