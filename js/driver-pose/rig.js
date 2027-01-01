import { Euler, MathUtils, Matrix4, Quaternion, Vector3 } from 'three';
import { SLOT } from '../characters/skeletonmap.js';
import { makeFist } from '../characters/fist.js';
import { adjustSkin, solveLeg } from '../characters/leg.js';
import { gripFrame, shoulderReach } from './wheel.js';

const a = new Vector3(), b = new Vector3(), axis = new Vector3(), pole = new Vector3();
const q = new Quaternion(), m = new Matrix4(), basis = new Matrix4();
const bone = (fig, index, out) => out.fromArray(fig, index*16+12);
const grips = new WeakMap();
const handRest = new Quaternion(), handAngles = new Euler(), lap = new Vector3();

function rimFingers(rig) {
  if (grips.has(rig)) return grips.get(rig);
  const fingers = makeFist(rig);
  // The shorter outer fingers start farther back. Leave their first
  // knuckle open enough to clear the leather before curling their tips.
  for (let k=0;k<fingers.bones.length;k++) {
    const name=rig.names[fingers.bones[k]];
    if (/finger4$|pinky1$|little1$/i.test(name)) fingers.ang[k]*=.42;
    else if (/finger3$|ring1$/i.test(name)) fingers.ang[k]*=.83;
    else if (/finger1$|index1$/i.test(name)) fingers.ang[k]*=.92;
  }
  grips.set(rig,fingers);
  return fingers;
}

// The palm's long axis points into the wheel (-Z), the index finger
// sits above the little finger (+Y). Measure these on the actual bind
// pose. A test mannequin without digits has just a straight wrist.
export function palmFrame(rig, wrist, elbow) {
  const pos = i => new Vector3().fromArray(rig.worldP, i*3);
  const fingers = [];
  let thumb;
  for (let i=0; i<rig.n; i++) {
    if (rig.parent[i] !== wrist) continue;
    if (/thumb|finger0$/i.test(rig.names[i])) thumb = pos(i);
    else if (/finger|index|middle|ring|pinky|little/i.test(rig.names[i])) fingers.push(pos(i));
  }
  const center = new Vector3();
  for (const p of fingers) center.add(p);
  center.multiplyScalar(1 / Math.max(1,fingers.length));
  const z = pos(wrist).sub(fingers.length ? center : pos(elbow));
  const length = fingers.length ? z.length() : .088;
  z.normalize();
  if (!fingers.length) z.negate();
  let y = new Vector3(0,1,0);
  if (thumb && fingers.length > 1) {
    fingers.sort((l,r) => l.distanceToSquared(thumb) - r.distanceToSquared(thumb));
    y.subVectors(fingers[0], fingers.at(-1));
  }
  const x = new Vector3().crossVectors(y,z).normalize();
  y.crossVectors(z,x);
  const bind = new Quaternion().setFromRotationMatrix(m.makeBasis(x,y,z)).invert()
    .multiply(q.fromArray(rig.worldQ,wrist*4));
  return {bind,length};
}

function armFor(rig, side, slots) {
  const first = side < 0 ? SLOT.upperArmL : SLOT.upperArmR;
  const [upper,lower,hand] = rig.slotBone.slice(first,first+3);
  const sleeve = slots[first] = new Matrix4();
  const fore = slots[first+1] = new Matrix4();
  const palm = slots[first+2] = new Matrix4();
  const collar = rig.slotBone[first-1];
  if (collar>=0) slots[first-1] = new Matrix4();
  return { side, upper, lower, hand, sleeve, fore, palm, ...palmFrame(rig,hand,lower),
    collar, clavicle:slots[first-1], base:new Vector3(), anchor:new Vector3(),
    position:new Vector3(), rotation:new Quaternion(), shoulder:new Vector3(),
    elbow:new Vector3(), wrist:new Vector3(), start:new Vector3(), mid:new Vector3(), end:new Vector3() };
}

function move(out, start, goal, rotation) {
  out.makeRotationFromQuaternion(rotation)
    .setPosition(a.copy(start).applyQuaternion(rotation).negate().add(goal));
}

function swing(out, start, end, goal, tip) {
  q.setFromUnitVectors(a.subVectors(end,start).normalize(), b.subVectors(tip,goal).normalize());
  move(out,start,goal,q);
}

function solveArm(arm, fig, wheel, origin, scale, lift, rig) {
  const { side, position, rotation, shoulder, elbow, wrist, start, mid, end } = arm;
  bone(fig,arm.upper,start);
  bone(fig,arm.lower,mid);
  bone(fig,arm.hand,end);
  const upper = start.distanceTo(mid), fore = mid.distanceTo(end);
  const open = gripFrame(wheel,side,position,rotation);
  const action = rig.action;
  const weight = action?.side === side ? action.weight : 0;
  const reach = shoulderReach(wheel,position)*(1-weight);
  if (weight) action.transfer(position,rotation);
  const tube = wheel.geometry.userData.grip.tube;
  // Contact is at the curled fingers. The wrist lies behind and slightly
  // outside the leather, with the thumb towards the instruments.
  wrist.set(side*(tube+.011), -.006, arm.length*scale - .0135 + .001*open)
    .applyQuaternion(rotation).add(position).sub(origin).divideScalar(scale);
  shoulder.copy(start);
  const release = arm.release || 0;
  const drape = MathUtils.smoothstep(-side*shoulder.x*scale,.012,.165)*release;
  shoulder.y += lift + .024*reach*(1-release)/scale;
  shoulder.z -= ((.037 + .037*reach)*(1-release)+.054*drape)/scale;
  if (release) {
    // Let the palm come off the leather before it travels down. The inside
    // hand follows the shoulder on a long fall across the centre console.
    const carry = shoulder.x*scale-side*.17;
    const x = MathUtils.clamp(origin.x+side*.154+carry*(.76-.34*drape),-rig.spec.dw+.105,rig.spec.dw-.105);
    lap.set(x,rig.seat.y+.151+side*.018+.048*drape,Math.max(rig.spec.dashZ+.235,rig.seat.z-.23));
    wrist.lerp(lap.sub(origin).divideScalar(scale),release);
    wrist.z += .06*Math.sin(release*Math.PI)/scale;
    rotation.slerp(handRest.setFromEuler(handAngles.set(-.42,-.22*side,-side*1.14)),release);
  }
  const extension = shoulder.distanceTo(wrist) - (upper+fore)*.94;
  // Protract the shoulder as the hand moves over the top of the rim.
  // Smooth the onset to avoid a snap at a straight elbow.
  const extra = .5*(extension + Math.hypot(extension,.027));
  shoulder.addScaledVector(axis.subVectors(wrist,shoulder).normalize(),extra*(1-release));
  if (release) {
    axis.subVectors(wrist,shoulder).clampLength(Math.abs(upper-fore)+.015,upper+fore-.003);
    wrist.copy(shoulder).add(axis);
  }
  const distance = Math.max(.001,axis.subVectors(wrist,shoulder).length());
  axis.divideScalar(distance);
  const along = (upper*upper - fore*fore + distance*distance)/(2*distance);
  const bend = Math.sqrt(Math.max(0, upper*upper-along*along));
  // A low outward pole keeps the elbows off the console and inside the door.
  // Keep the high arm draped in front of the ribs during a lateral fall.
  pole.set(side*(.29-.18*release+1.36*drape), -1, .14+.66*release-1.42*drape);
  // Keep the elbow inside the door when presenting a card at the window.
  if (weight && action.tuck) pole.x-=side*action.tuck*weight;
  pole.addScaledVector(axis,-pole.dot(axis)).normalize();
  elbow.copy(shoulder).addScaledVector(axis,along).addScaledVector(pole,bend);
  if (arm.collar>=0) {
    bone(fig,arm.collar,arm.base);
    arm.anchor.copy(arm.base).y+=lift;
    swing(arm.clavicle,arm.base,start,arm.anchor,shoulder);
  }
  swing(arm.sleeve,start,mid,shoulder,elbow);
  swing(arm.fore,mid,end,elbow,wrist);
  // The character bank includes centimetre-based skeletons. A scale in
  // the rotation matrix would twist and shrink the hand when it turns.
  q.setFromRotationMatrix(basis.extractRotation(m.fromArray(fig,arm.hand*16))).invert()
    .premultiply(arm.bind).premultiply(rotation);
  move(arm.palm,end,wrist,q);
}

function legFor(rig, first, slots) {
  const [thigh,calf,foot] = rig.slotBone.slice(first,first+3);
  const upper = slots[first] = new Matrix4();
  const lower = slots[first+1] = new Matrix4();
  const shoe = slots[first+2] = slots[first+3] = new Matrix4();
  return {thigh,calf,foot,upper,lower,shoe,turn:new Quaternion(),
    hip:new Vector3(),knee:new Vector3(),ankle:new Vector3(),target:new Vector3()};
}

// A one-frame adjustment between resolving the seated pose and uploading
// skin matrices. All coordinates stay local to the sprung chassis. The
// underlying animation and the next non-driving pose remain independent.
export class DriverRig {
  constructor(cit, seat, spec, origin=cit.group.position) {
    this.cit = cit;
    this.origin = origin;
    this.spec = spec;
    this.seat = seat;
    const { rig } = cit.avatar;
    const slots = [];
    this.arms = [armFor(rig,-1,slots), armFor(rig,1,slots)];
    this.legs = [legFor(rig,SLOT.upperLegL,slots),legFor(rig,SLOT.upperLegR,slots)];
    this.links = [];
    for (let i=0; i<rig.n; i++) this.links[i] = slots[rig.boneSlot[i]] ?? this.links[rig.parent[i]];
    this.fingers = rimFingers(rig);
    this.scale = cit.group.scale.x * cit.parts.cluster.scale.x;
    const hip = rig.dims.hipY * this.scale;
    const rise = (cit.avatar.height-rig.dims.hipY)*this.scale;
    const clearance = spec.linerY - seat.y - rise - .026;
    this.lift = (seat.y + MathUtils.clamp(clearance, -.056, .076) - origin.y - hip)/this.scale;
    this.heel = (spec.floorY + .103 - origin.y)/this.scale;
    this.pedals = (spec.cowlZ + .235 - origin.z)/this.scale;
  }

  update(wheel, frame, action = null) {
    this.wheel = wheel;
    this.action = action;
    this.curl = MathUtils.clamp(.65-(wheel.geometry.userData.grip.tube-.017)*6,.60,.68);
    if (this.relax) this.curl *= 1-.85*this.relax;
    this.cit.pose(frame,this);
  }

  fit(fig) {
    for (const arm of this.arms) solveArm(arm,fig,this.wheel,this.origin,this.scale,this.lift,this);
    // Keep soles above the floor when headroom forces a lower driving pose.
    for (const leg of this.legs) {
      bone(fig,leg.thigh,leg.hip);
      bone(fig,leg.calf,leg.knee);
      bone(fig,leg.foot,leg.ankle);
      leg.target.copy(leg.ankle);
      leg.target.y = Math.max(this.heel,leg.ankle.y+this.lift);
      leg.target.z = Math.max(this.pedals,leg.ankle.z);
      solveLeg(leg,this.lift,1);
    }
    adjustSkin(fig,this.links.length,this.lift,this.links);
  }
}
