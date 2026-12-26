import { MathUtils, Vector3 } from 'three';
import { linkArm, pose } from './arms.js';
import { gripFrame, shoulderReach } from '../driver-pose/wheel.js';

export { contact } from '../driver-pose/wheel.js';

const shoulder = new Vector3();

export class Steering {
  step(arms, wheel, seat, dt, time) {
    this.wheel = wheel;
    const thickness = MathUtils.clamp(wheel.geometry.userData.grip.tube / .018, .94, 1.28);
    const breath = Math.sin(time * 1.94) * .004;
    for (const arm of arms) {
      const { hand, side, size } = arm;
      const open = gripFrame(wheel, side, hand.position, hand.quaternion);
      pose(arm);
      hand.morphTargetInfluences[4] = 1 - open;
      hand.morphTargetInfluences[5] = open;
      hand.scale.x *= thickness / size;
      hand.scale.z *= 1 + .45 * (thickness - 1);
      hand.rotateX(wheel.rotation.x < -.8 ? .31 : .135);
      hand.rotateY(-side * .29);
      const reach = shoulderReach(wheel, hand.position);
      shoulder.set(seat.x + side * .176 * size, seat.y - .235 + breath + .024*reach, seat.z + .035 - .043*reach);
      linkArm(arm, shoulder);
    }
  }
}
