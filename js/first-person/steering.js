import { MathUtils, Vector3 } from 'three';
import { linkArm, pose } from './arms.js';
import { gripFrame, shoulderReach } from '../driver-pose/wheel.js';

export { contact } from '../driver-pose/wheel.js';

const shoulder = new Vector3();

export class Steering {
  step(arms, wheel, seat, dt, time, action) {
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
      const weight = action?.side === side ? action.weight : 0;
      const reach = shoulderReach(wheel, hand.position) * (1-weight);
      if (weight) {
        action.transfer(hand.position,hand.quaternion);
        const m = hand.morphTargetInfluences;
        m[4] *= 1-weight;
        m[5] *= 1-weight;
        m[action.phone ? 6 : 1] = weight*(action.grasp-action.trigger);
        m[2] = weight*(1-action.grasp);
        m[3] = weight*action.trigger;
        hand.scale.x = side*MathUtils.lerp(thickness,size,weight);
        hand.scale.z = MathUtils.lerp(hand.scale.z,size,weight);
      }
      shoulder.set(seat.x + side * .176 * size, seat.y - .235 + breath + .024*reach, seat.z + .035 - .043*reach);
      linkArm(arm, shoulder);
    }
  }
}
