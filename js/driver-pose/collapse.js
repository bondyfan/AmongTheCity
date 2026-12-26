import { MathUtils, Matrix4, Vector3 } from 'three';
import { hash32, rng } from '../seeded.js';
import { SLOT } from '../characters/skeletonmap.js';
import { SIT_DROP } from '../seating.js';

const { clamp, smoothstep } = MathUtils;
const v = new Vector3(), m = new Matrix4();

// Traffic shares the trip (including generation) with the room. A pursuit
// instead has its own driver seed. Never use the rendering order or clock.
export function chooseCollapse(car, driver, inward, occupied) {
  const owner = car.ai ?? car.pursuit;
  const trip = owner?.trip ?? [owner?.seed ?? driver.pid,owner?.gen ?? 0].join('/');
  const random = rng(hash32('driver/' + trip));
  const draw = random();
  const kind = draw < .21 ? 'nod' : draw < .46 ? 'bow' : draw < .64 ? 'wheel' :
    draw < .81 ? 'window' : draw < .92 || occupied ? 'inward' : 'across';
  const bias = random()*2-1;
  const dir = kind==='window' ? -inward : inward;
  const pace = .83+.17*random();
  return { kind, dir, bias, pace, delay:.055+.103*random(), first:random()<.5 ? -1 : 1,
    bend:.93+.13*random(), twist:random()*.23+.08 };
}

function angles(plan, occupied) {
  const {kind,bias,bend,dir} = plan;
  // Angles relative to the reclined driving position. The neck flexes
  // separately so even the slightest fall changes the outline of the head.
  switch (kind) {
    case 'nod': return [.055*bend, bias*.053, .88*bend, bias*.21];
    case 'bow': return [.49*bend, bias*.13, .70*bend, bias*.16];
    case 'wheel': return [1.32, bias*.072, .53*bend, bias*.11];
    case 'window': return [.29+.08*bias, .62*dir, .48*bend, .46*dir];
    case 'across': if (!occupied) return [.43+.065*bias, 1.12*dir, .52*bend, .30*dir];
    // An arriving passenger limits the travel, without rolling a new case.
    default: return [.38+.07*bias, (occupied ? .45 : .62)*dir*bend, .60*bend, .31*dir];
  }
}

function bendBody(body, angles, plan, trunk, neck) {
  const {torso,chest,head} = body.parts;
  const [pitch,roll,nod,tilt] = angles;
  const yaw = roll*plan.twist;
  torso.rotation.set(.16 - pitch*.72*trunk, -yaw*trunk, -roll*.74*trunk);
  chest.rotation.set(-pitch*.28*trunk,0,-roll*.26*trunk);
  head.rotation.set(-nod*neck, (plan.bias*.22+yaw)*neck, -tilt*neck);
}

// Measure on the resolved character, not the reference mannequin. Rigs have
// different neck lengths, root scales and joint axes. Coordinates are metres
// in the sprung car body, shared with the wheel, door cards and dashboard.
function point(rig,slot,dy,out) {
  const { cit,scale } = rig;
  const { slotBone, worldP } = cit.avatar.rig;
  const bone = slotBone[slot];
  const skin = cit.parts.cluster.skeleton.boneMatrices;
  out.fromArray(worldP,bone*3);
  out.y += dy;
  out.applyMatrix4(m.fromArray(skin,bone*16)).multiplyScalar(scale).add(cit.group.position);
  return out;
}

export function headCentre(rig,out) {
  return point(rig,SLOT.head,rig.cit.avatar.height-rig.cit.avatar.rig.dims.headY-.115,out);
}

function fit(rig, plan, spec, wheel, occupied) {
  const aim = angles(plan,occupied);
  const window = plan.kind==='window', rim = plan.kind==='wheel';
  if (!window && !rim) return aim;
  const i = window ? 1 : 0, limit = aim[i];
  const up = Math.cos(spec.rake), back = Math.sin(spec.rake);
  // A sphere swept against the angled rim plane. Stop at contact with
  // the top arc, accounting for the rim's section and the brow.
  const {tube,yoke}=wheel.geometry.userData.grip;
  // The Roadster has no top arc. Its central airbag pad projects forward.
  const height=yoke ? .060 : spec.wheelR;
  const depth=yoke ? .048 : tube;
  const lift = rig.lift*rig.scale;
  let lo=0, hi=1;
  for (let k=0;k<8;k++) {
    const t=(lo+hi)*.5;
    aim[i]=limit*t;
    bendBody(rig.cit,aim,plan,1,1);
    rig.cit.pose(-10-k);
    headCentre(rig,v).y+=lift;
    let clear;
    if (window) {
      const height=clamp((v.y-spec.beltY)/(spec.roofY-spec.beltY),0,1);
      const wall=spec.iwF+(spec.iwT-spec.iwF)*height;
      clear=Math.abs(v.x)+.102<wall;
      point(rig,plan.dir<0 ? SLOT.upperArmL : SLOT.upperArmR,0,v);
      clear &&= Math.abs(v.x)+.077<spec.dw;
    } else {
      const z=v.z-wheel.position.z, y=v.y-wheel.position.y;
      const above=Math.max(0,y*up-z*back-height);
      clear=v.z>spec.dashZ+.134 && Math.hypot(above,Math.max(0,z*up+y*back))>.111+depth;
    }
    if (clear) lo=t;
    else hi=t;
  }
  aim[i]=limit*lo;
  return aim;
}

// Absolute time, including on the very first frame after streaming back in.
// Only the free directions overshoot. Never drive through a support surface.
export function collapsePose(rig, f, wheel) {
  const plan=f.plan, body=rig.cit;
  const occupied=f.limited ||= !!(f.st.passenger || f.car.seats?.[1]);
  body.sitPose(1,1);
  if (!rig.portraitHead) {
    body.pose(-9);
    rig.portraitHead=headCentre(rig,new Vector3()).sub(body.group.position);
    rig.portraitHead.y-=SIT_DROP;
  }
  if (!rig.angles || (occupied && !rig.limited)) {
    rig.angles=fit(rig,plan,rig.spec,wheel,occupied);
    rig.limited=occupied;
  }
  const time=f.t/plan.pace;
  const trunk=smoothstep(time,.048,.654);
  const neck=smoothstep(time,plan.delay,.69+plan.delay*.44);
  const settle=Math.sin(Math.PI*smoothstep(time,.57,.84));
  const free=plan.kind!=='window' && plan.kind!=='wheel';
  bendBody(body,rig.angles,plan,trunk+(free ? .033 : 0)*settle,neck+(free ? .071 : 0)*settle);
  rig.relax=smoothstep(time,.018,.245);
  for (const arm of rig.arms) {
    const wait=arm.side===plan.first ? .044 : .093+plan.delay*.44;
    arm.release=smoothstep(time,wait,wait+.392);
  }
}

// A small snapshot for the ordinary window shader beyond the detail budget.
// The torso and head follow the true bones, including during the transition.
export function silhouette(rig, f) {
  const a=f.silhouette ??= new Float32Array(32);
  point(rig,SLOT.hips,0,v).toArray(a,0);
  v.addVectors(rig.arms[0].shoulder,rig.arms[1].shoulder)
    .multiplyScalar(.5*rig.scale).add(rig.cit.group.position).toArray(a,4);
  headCentre(rig,v).toArray(a,8);
  const {head,chest,torso}=rig.cit.parts;
  v.set(0,1,0).applyQuaternion(head.quaternion).applyQuaternion(chest.quaternion).applyQuaternion(torso.quaternion).toArray(a,12);
  v.set(1,0,0).applyQuaternion(head.quaternion).applyQuaternion(chest.quaternion).applyQuaternion(torso.quaternion);
  a[7]=v.x; a[11]=v.y; a[15]=v.z;
  for (const arm of rig.arms) {
    const offset=arm.side===-1 ? 16 : 24;
    v.copy(arm.elbow).multiplyScalar(rig.scale).add(rig.cit.group.position).toArray(a,offset);
    v.copy(arm.wrist).multiplyScalar(rig.scale).add(rig.cit.group.position).toArray(a,offset+4);
  }
  a[19]=rig.portraitHead.y;
  a[23]=rig.portraitHead.z;
}

// Before a character has streamed in there is no skeleton to measure. Fold
// the plain cabin figure from its cushion using the same trip and clock.
export function plainSilhouette(f) {
  const {plan,x,y,z}=f;
  const occupied=f.limited ||= !!(f.st.passenger || f.car.seats?.[1]);
  const a=f.plain ??= new Float32Array(32);
  const u=f.st.body.material.userData.glassU;
  const wall=u.uCabA.value.x-.16;
  const [pitch,roll,nod,tilt]=angles(plan,occupied);
  const t=f.t/plan.pace, trunk=smoothstep(t,.048,.654), neck=smoothstep(t,plan.delay,.69+plan.delay*.44);
  const lean=clamp(roll,-1.12,1.12)*trunk;
  const bend=Math.min(pitch,.85)*trunk-.12;
  const axis=(p,r)=>v.set(Math.sin(r),Math.cos(r)*Math.cos(p),-Math.cos(r)*Math.sin(p));
  v.set(x,y+.05,z).toArray(a,0);
  axis(bend,lean).multiplyScalar(.47);
  v.x+=x; v.y+=y+.05; v.z+=z;
  v.x=clamp(v.x,-wall+.085,wall-.085);
  v.toArray(a,4);
  axis(bend+nod*neck,lean+tilt*neck).toArray(a,12);
  v.multiplyScalar(.19);
  v.x+=a[4]; v.y+=a[5]; v.z+=a[6];
  v.x=clamp(v.x,-wall,wall);
  v.z=Math.max(v.z,u.uCabB.value.y+.14);
  v.toArray(a,8);
  return a;
}
