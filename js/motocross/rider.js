import { Euler, Quaternion, Vector3 } from 'three';
import { SLOT } from '../characters/skeletonmap.js';
import { riderSide } from './rider-ik.js';

const clamp = (x, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));
const angles = new Euler(0,0,0,'YXZ');
const centre = new Vector3(), head = new Quaternion();
const riding = new WeakSet();

// Wrist and ankle rotations have three degrees of freedom here. Walking
// normally writes only the ankle pitch, so give the joints back neutral.
export function releaseRider(c) {
  if (!riding.delete(c)) return;
  const j = c.parts;
  j.elbowL.children[0].quaternion.identity();
  j.elbowR.children[0].quaternion.identity();
  j.footL.quaternion.identity();
  j.footR.quaternion.identity();
}

export function riderRig(c, cycle) {
  // There is no riding row in the far crowd atlas. Even a remote rider
  // getting on outside the camera must be ready on the first close frame.
  if (c.state?.far && c.human) {
    c.setLod('near');
    c.setLod(null);
  }
  c.sitPose(1,1,true);
  riding.add(c);
  const j = c.parts, scale = -j.kneeL.position.y / .415;
  const left = riderSide(c, 'L', scale, cycle), right = riderSide(c, 'R', scale, cycle);
  const spine = j.torso.quaternion, pelvis = j.pelvis.quaternion;
  const chest = new Quaternion(), neck = new Quaternion();
  const q = [];
  q[SLOT.hips] = pelvis;
  q[SLOT.spine] = spine;
  q[SLOT.chest] = chest;
  q[SLOT.neck] = neck;
  const hipY = c.avatar ? c.avatar.rig.dims.pelvisY * j.cluster.scale.y : j.legL.position.y;
  return { j, scale, left, right, pelvis, spine, chest, neck, q, hipY };
}

export function makeMotoPose(c) {
  const { j, scale, left, right, pelvis, spine, chest, neck, q, hipY } = riderRig(c);
  let pace = 0, drive = 0, brake = 0, turn = 0, rise = 0, absorb = 0, landing = 0;
  let initial = true;

  return (b, dt, speed) => {
    const stand = b.stand, moving = 1 - stand;
    const step = Math.max(0, Math.min(.12, dt));
    const smooth = initial ? 1 : 1 - Math.exp(-11 * step);
    const quick = initial ? 1 : 1 - Math.exp(-22 * step);
    initial = false;
    const run = clamp(speed / 15);
    const weight = b.weight ?? 0;
    const pull = clamp(.68 * (b.throttle ?? 0) + .32 * clamp(weight / .054));
    const stop = clamp(Math.max(b.brake ?? 0, -weight / .092));
    // Roll already has steering inertia. The eyes and shoulders start to
    // lead it as the fork turns, but no hanging off at parking speed.
    const bank = clamp((b.roll + .08 * stand) / .37, -1, 1);
    const look = clamp(b.steer * 4, -1, 1);
    pace += (run - pace) * smooth;
    drive += (moving * pull * (b.air ? .25 : 1) - drive) * smooth;
    brake += (moving * stop * (b.air ? 0 : 1) - brake) * smooth;
    turn += (moving * (.78 * bank + .22 * look) - turn) * quick;

    // Separate unloading over the crest from folding into the landing.
    // The impact is a one-step impulse, the spring displacement continuous.
    const heave = clamp(b.spring ?? 0, -.09, .09);
    landing = Math.max(landing * Math.exp(-10*step), clamp((b.impact ?? 0) / 5));
    absorb += (landing - absorb) * quick;
    const rough = clamp((b.crank - .14) / .86);
    const travel = b.air ? 1 : clamp(rough + Math.abs(heave)*2.5);
    rise += (moving * travel - rise) * smooth;
    // Let the knees take part of a bump instead of kicking the helmet up
    // by the full frame travel. A landing actively folds both legs.
    const lift = clamp(.145 * rise - .082 * absorb - .63 * heave * (1-landing), 0, .151);
    const load = clamp(.64 * drive + .48 * pace + .42 * rise + .36 * absorb);
    const lean = .51 + .19 * moving + .13 * pace + .185 * drive - .22 * brake
      + .105 * rise + .105 * absorb + .045 * Math.abs(turn);
    const yaw = -.16 * turn - .34 * b.steer;
    const side = -.155 * turn;
    pelvis.setFromEuler(angles.set(-lean*.4, yaw*.28, side*.32 + .19*stand));
    spine.setFromEuler(angles.set(-lean*.81, yaw*.62, side*.83 + .15*stand));
    chest.setFromEuler(angles.set(-lean, yaw, side));
    j.chest.quaternion.copy(spine).invert().multiply(chest);
    // Keep the horizon stable without locking the neck on steep climbs.
    head.setFromEuler(angles.set(-.035 - .68*clamp(b.pitch, -.52, .55),
      -.32*turn - .42*b.steer, .73*b.roll));
    j.head.quaternion.copy(chest).invert().multiply(head);
    neck.copy(chest).slerp(head, .5);

    left.joints(q);
    right.joints(q);
    centre.set(.052*turn - .05*stand, 1.095 - .031*stand + lift + .009*brake,
      .126 - .046*stand - .051*drive + .059*brake + .024*rise);
    centre.addScaledVector(left.hip, -.5).addScaledVector(right.hip, -.5);
    left.hold(centre, b.steer, brake);
    right.hold(centre, b.steer, brake);
    left.support(centre, stand, b.roll);
    j.body.position.copy(centre).multiplyScalar(scale);
    j.body.position.y -= hipY;
    left.reach(centre, q, turn, load);
    right.reach(centre, q, turn, load);
    left.plant(centre, stand, b.roll, turn, load);
    right.plant(centre, stand, b.roll, turn, load);
  };
}
