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
  let initial = true, shoulderPitch = 0, shoulderRate = 0;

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
    // Both tyres settling into snow lowers the whole bike. The rider
    // responds to spring travel relative to that bed and to the fork.
    const heave = clamp((b.spring ?? 0) - (b.terrain?.heave ?? 0), -.09, .09);
    const compression = clamp((b.dive ?? 0) + weight * .775, -.065, .065);
    // Let the shoulders trail the fork. The wrists still follow the
    // grips exactly, so the elbows yield as the suspension comes up.
    const targetPitch = moving * (compression * 1.45 + .041 * clamp(b.springV ?? 0,-1,1));
    const slices = Math.max(1, Math.ceil(step * 90));
    for (let i=0; i<slices; i++) {
      shoulderRate += (320 * (targetPitch - shoulderPitch) - 24 * shoulderRate) * step / slices;
      shoulderPitch += shoulderRate * step / slices;
    }
    landing = Math.max(landing * Math.exp(-10*step), clamp((b.impact ?? 0) / 5));
    absorb += (landing - absorb) * quick;
    const rough = clamp((b.crank - .14) / .86);
    // Keep the rider seated on flat snow. Save the full rise for a jump.
    const travel = b.air ? 1 : clamp(.08 * rough + Math.max(0, -heave - .03) * 4);
    rise += (moving * travel - rise) * smooth;
    // Let the knees take part of a bump instead of kicking the helmet up
    // by the full frame travel. A landing actively folds both legs.
    const lift = clamp(.135 * rise - .082 * absorb - .31 * heave * (1-landing), -.01, .14);
    const load = clamp(.49 * drive + .32 * pace + .18 * rough + .42 * rise + .36 * absorb);
    const lean = .51 + .09 * moving + .08 * pace + .145 * drive - .16 * brake + shoulderPitch
      + .105 * rise + .105 * absorb + .045 * Math.abs(turn);
    const yaw = -.16 * turn - .34 * b.steer;
    const side = -.155 * turn;
    pelvis.setFromEuler(angles.set(-lean*.31, yaw*.28, side*.32 + .19*stand));
    spine.setFromEuler(angles.set(-lean*.71, yaw*.62, side*.83 + .15*stand));
    chest.setFromEuler(angles.set(-lean, yaw, side));
    j.chest.quaternion.copy(spine).invert().multiply(chest);
    // Keep the horizon stable without locking the neck on steep climbs.
    head.setFromEuler(angles.set(-.13 - .68*clamp(b.pitch, -.52, .55) - .22*shoulderPitch,
      -.32*turn - .42*b.steer, .73*b.roll));
    j.head.quaternion.copy(chest).invert().multiply(head);
    neck.copy(chest).slerp(head, .5);

    left.joints(q);
    right.joints(q);
    centre.set(.052*turn - .05*stand, 1.078 - .014*stand + lift + .005*brake,
      .234 - .154*stand - .031*drive + .032*brake - .05*rise);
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
