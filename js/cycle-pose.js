import { Quaternion, Vector3 } from 'three';
import { makeRidePose } from './poses.js';
import { makePedal } from './gait.js';
import { riderRig } from './motocross/rider.js';

const centre = new Vector3(), head = new Quaternion();

// Both the street cast and the player use the actual steering pivot, palm
// orientation and crank. A baked idle/walk row has no cycling equivalent.
export function makeCyclePose(c, bike) {
  const { fit } = bike;
  if (!c.avatar) {
    const ride = makeRidePose(c.parts), pedal = makePedal(c.parts);
    c.sitPose(1);
    return (steer,stand,crank,roll) => {
      ride(fit,steer,stand);
      pedal(fit,crank,stand,roll);
      c.fist?.(.76);
    };
  }
  const { j, scale, left, right, spine, chest, neck, q, hipY } = riderRig(c,bike);
  return (steer,stand,crank,roll) => {
    const sway = .028*Math.sin(crank)*(1-stand);
    const lean = Math.max(.37,fit.lean + .105)*(1-.3*stand);
    j.pelvis.rotation.set(-lean*.28,0,sway);
    j.torso.rotation.set(-lean*.72,-steer*.14,-sway*.46);
    j.chest.rotation.set(-lean*.28,-steer*.19,0);
    chest.multiplyQuaternions(spine,j.chest.quaternion);
    j.head.rotation.set(lean*.84,-steer*.18,roll*.53);
    head.multiplyQuaternions(chest,j.head.quaternion);
    neck.copy(chest).slerp(head,.5);
    left.joints(q);
    right.joints(q);
    centre.set(0,fit.seatY-fit.standDrop*stand,-fit.seatF-fit.standF*stand);
    centre.addScaledVector(left.hip,-.5).addScaledVector(right.hip,-.5);
    left.support(centre,stand,roll);
    left.hold(centre,steer);
    right.hold(centre,steer);
    j.body.position.copy(centre).multiplyScalar(scale);
    j.body.position.y -= hipY;
    left.reach(centre,q,0,0);
    right.reach(centre,q,0,0);
    left.pedal(centre,crank,stand,roll);
    right.pedal(centre,crank,stand,roll);
    c.fist(.76);
  };
}
