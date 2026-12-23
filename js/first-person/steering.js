import * as THREE from 'three';
import { linkArm, pose } from './arms.js';

const { clamp, smoothstep } = THREE.MathUtils;
const tau = 2 * Math.PI;
const shoulder = new THREE.Vector3();
const zAxis = new THREE.Vector3(0, 0, 1),
  twist = new THREE.Quaternion();

// Ray in the wheel plane against the actual polygonal centreline.
// Use a short chord for the tangent so a grip spans the seam smoothly.
export function contact(path, angle, out) {
  const x = Math.cos(angle),
    y = Math.sin(angle);
  for (let i = 0; i < path.length; i += 2) {
    const j = (i + 2) % path.length;
    const a = path[i],
      b = path[i + 1],
      dx = path[j] - a,
      dy = path[j + 1] - b;
    const den = x * dy - y * dx;
    if (den <= 0) continue;
    const f = (a * y - b * x) / den;
    if (f < -0.00001 || f > 1.00001) continue;
    out.set(a + f * dx, b + f * dy, 0);
    return;
  }
  out.set(x * path[0], y * path[0], 0);
}
const before = new THREE.Vector3(),
  after = new THREE.Vector3();

function grip(arm, wheel, seat, turn, release, breath) {
  const { hand, side, size } = arm;
  const { path, tube, type, yoke } = wheel.geometry.userData.grip;
  const spin = wheel.rotation.z;
  // A yoke has no upper rim to feed through the fingers. Stay on
  // the same point of each upright in its rotating local frame.
  const angle = (side < 0 ? Math.PI : 0) + (yoke ? 0 : side * turn - spin);
  contact(path, angle, hand.position);
  contact(path, angle - 0.18, before);
  contact(path, angle + 0.18, after);
  const tangent = after.sub(before).multiplyScalar(side);
  const heading = Math.atan2(-tangent.x, tangent.y);
  // Loosen fingertips at a spoke, keeping the heel on the outside of the rim.
  const rel = angle + (side < 0 ? Math.PI : 0);
  const spoke =
    type === 2
      ? Math.min(
          Math.abs(Math.sin(rel - 0.22)),
          Math.abs(Math.sin(rel + 0.22)),
          Math.abs(Math.sin(rel + 0.9)),
          Math.abs(Math.sin(rel - 0.9)),
        )
      : Math.abs(Math.sin(rel));
  const open = Math.max(release, 0.23 * (1 - smoothstep(spoke, 0.06, 0.32)));
  pose(arm);
  hand.morphTargetInfluences[4] = 1 - open;
  hand.morphTargetInfluences[5] = open;
  const thickness = clamp(tube / 0.018, 0.94, 1.28);
  hand.scale.x *= thickness / size;
  hand.scale.z *= 1 + 0.45 * (thickness - 1);
  hand.quaternion.copy(wheel.quaternion).multiply(twist.setFromAxisAngle(zAxis, heading));
  hand.rotateX(wheel.rotation.x < -0.8 ? 0.31 : 0.135);
  hand.rotateY(-side * 0.29);
  hand.position.z = 0.002 + release * 0.018;
  hand.position.applyQuaternion(wheel.quaternion).add(wheel.position);
  hand.translateX(side * release * 0.014);
  shoulder.set(seat.x + side * 0.176 * size, seat.y - 0.235 + breath, seat.z + 0.035);
  linkArm(arm, shoulder);
}

// At low steering rates the hands travel with the wheel. The key controls
// can spin it a full revolution in a fraction of a second. Feed the rim
// through the fingers then, alternating which hand returns to the top.
export class Steering {
  reset(wheel) {
    this.wheel = wheel;
    this.previous = wheel.rotation.z;
    this.offset = 0;
    this.speed = 0;
    this.travel = 0;
  }
  step(arms, wheel, seat, dt, time) {
    if (this.wheel !== wheel) this.reset(wheel);
    if (wheel.geometry.userData.grip.yoke) {
      for (const arm of arms) grip(arm, wheel, seat, 0, 0, Math.sin(time * 1.94) * .004);
      return;
    }
    const angle = wheel.rotation.z;
    const delta = angle - this.previous;
    this.previous = angle;
    this.speed += (Math.abs(delta) / Math.max(0.001, dt) - this.speed) * (1 - Math.exp(-dt * 17));
    const slip = smoothstep(this.speed, 3, 14);
    this.offset = clamp(this.offset + clamp(delta, -dt * 5, dt * 5), -0.53, 0.53);
    this.travel += clamp(delta, -dt * 9, dt * 9);
    // Re-centre on a straight road after a large steering input.
    if (Math.abs(angle) < 0.07 && Math.abs(delta) < 0.035) this.offset *= Math.exp(-dt * 12);
    const held = this.offset * (1 - 0.56 * slip);
    const breath = Math.sin(time * 1.94) * 0.004;
    for (const arm of arms) {
      const feed = Math.sin((this.travel * tau) / 2.6) * arm.side;
      const release = slip * smoothstep(feed, -0.08, 0.88) * 0.78;
      const turn = 0.41 + held * arm.side + release * 0.2;
      grip(arm, wheel, seat, turn, release, breath);
    }
  }
}
