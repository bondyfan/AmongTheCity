// The animation drives the shoulders, spine and elbow timing. Re-solve a
// loaded limb in figure space so short and tall drivers share contact points.
import { Vector3, Quaternion, Matrix4, MathUtils } from 'three';
import { gripFrame } from './driver-pose/wheel.js';
import { DOOR_MAX } from './cardoor.js';

const axis = new Vector3(), pole = new Vector3(), along = new Vector3();
const X = new Vector3(), Y = new Vector3(), Z = new Vector3();
const basis = new Matrix4(), q = new Quaternion(), parent = new Quaternion();
const base = new Vector3(), point = new Vector3(), palm = new Quaternion();
const up = new Vector3(0,1,0);

// Use the avatar's real spine pivot. In particular HG's first moving
// vertebra sits above the hip hinge used by the game controller.
export function contacts(cit) {
  const {rig} = cit.avatar, {map} = rig;
  const pos = i => new Vector3().fromArray(rig.worldP,i*3).multiplyScalar(cit.parts.cluster.scale.x);
  const spine = pos(map.spine ?? map.chest), chest = pos(map.chest);
  const arm = sd => {
    const shoulder=pos(map['upperArm'+sd]), elbow=pos(map['lowerArm'+sd]);
    return { upper:shoulder.distanceTo(elbow), fore:elbow.distanceTo(pos(map['hand'+sd])),
      offset:shoulder.sub(chest) };
  };
  return { spine, chest:chest.clone().sub(spine), L:arm('L'), R:arm('R') };
}

// Target is an offset from the upper joint, in the unscaled figure. Preserve
// the game's single-axis hinges, including on an interrupted boarding.
function bend(upper, lower, a, b, goal, weight, arm) {
  const d = MathUtils.clamp(goal.length(), Math.abs(a-b)+.002, a+b-.001);
  axis.copy(goal).normalize();
  if (axis.lengthSq()<.5) return;
  pole.addScaledVector(axis,-pole.dot(axis));
  if (pole.lengthSq()<1e-8) return;
  pole.normalize();
  const x = (a*a+d*d-b*b)/(2*d);
  const y = Math.sqrt(Math.max(0,a*a-x*x));
  along.copy(axis).multiplyScalar(x).addScaledVector(pole,y);
  Y.copy(along).normalize().negate();
  // Elbows bend toward local -Z, knees away from it.
  X.crossVectors(Y,pole).normalize().multiplyScalar(arm ? 1 : -1);
  Z.crossVectors(X,Y);
  q.setFromRotationMatrix(basis.makeBasis(X,Y,Z));
  if (arm) q.premultiply(parent.invert());
  upper.quaternion.slerp(q,weight);
  const angle = Math.acos(MathUtils.clamp((d*d-a*a-b*b)/(2*a*b),-1,1));
  lower.rotation.x += ((arm ? angle : -angle)-lower.rotation.x)*weight;
}

function relative(frame,x,y,z) {
  return point.set(x-frame.x,y-frame.y,z-frame.z)
    .applyAxisAngle(up,-frame.yaw).divideScalar(frame.scale);
}

function reach(frame,side,x,y,z,w,offset) {
  if (w<=0) return;
  const j = frame.j, sd = side<0 ? 'L' : 'R';
  const arm = j['arm'+sd], elbow = j['elbow'+sd];
  const collar = arm.parent;
  const link=frame.links[sd];
  base.copy(link.offset).applyQuaternion(j.chest.quaternion)
    .add(frame.links.chest).applyQuaternion(j.torso.quaternion)
    .add(frame.links.spine).add(j.body.position);
  parent.multiplyQuaternions(j.torso.quaternion,j.chest.quaternion).multiply(collar.quaternion);
  relative(frame,x,y,z).sub(base);
  // The target is under the fingers. Aim the wrist slightly short.
  point.setLength(Math.max(.09,point.length()-offset/frame.scale));
  pole.set(side*.55,-1,.46);
  bend(arm,elbow,link.upper,link.fore,point,w,true);
}

// The hinge, exterior handle and armrest pull are the dimensions of cardoor.js.
export function handle(frame,open,inside,w,edgeHand=0) {
  const d = frame.d, side = d.side;
  const a = side*open*DOOR_MAX, c = Math.cos(a), s = Math.sin(a);
  const dx = (inside ? side*(d.cardX-.03) : d.handle.x)-side*d.hingeX;
  const dz = (edgeHand ? d.zB+.015 : inside ? (d.zB+d.zF)/2+.025 : d.handle.z)-d.zF;
  const x = side*d.hingeX+dx*c+dz*s, z = d.zF-dx*s+dz*c;
  const y = edgeHand ? d.yBelt+.026 : inside ? d.yBelt-.10 : d.handle.y;
  reach(frame,edgeHand || side,x,y,z,w,.067);
}

// Keep the supporting fingers on the handle while the other wrist makes
// short adjustments below it. Work in the same car frame as the entry take.
export function workHandle(frame,motion,w) {
  const {side,handle:h} = frame.d;
  reach(frame,side,h.x+side*.025,h.y+.018,h.z-.072,w,.063);
  reach(frame,-side,h.x+side*(.064+.019*motion),h.y-.048+.029*motion,h.z+.04,w,.077);
}

export function wheel(frame,side,w) {
  const steering = frame.car.mesh.userData.cabin?.userData.steering;
  if (!steering?.geometry.userData.grip || frame.seat!==0 || w<=0) return;
  gripFrame(steering,side,point,palm);
  reach(frame,side,point.x,point.y,point.z,w,.073);
}

export function plant(frame,side,x,y,z,w,lift) {
  if (w<=0) return;
  const j = frame.j, sd = side<0 ? 'L' : 'R';
  const hip = j['leg'+sd], knee = j['knee'+sd], foot = j['foot'+sd];
  const ankle = hip.position.y+knee.position.y+foot.position.y;
  relative(frame,x,y+lift,z).sub(hip.position).sub(j.body.position);
  point.y += ankle;
  pole.set(side*.14,.35,-1).applyAxisAngle(up,-frame.yaw*.7);
  bend(hip,knee,-knee.position.y,-foot.position.y,point,w,false);
  // Bring the sole level as weight settles on it.
  axis.copy(up).applyQuaternion(q.multiplyQuaternions(hip.quaternion,knee.quaternion).invert());
  const angle=MathUtils.clamp(Math.atan2(axis.z,axis.y),-1.1,.85);
  foot.rotation.x += (angle-foot.rotation.x)*w;
}
