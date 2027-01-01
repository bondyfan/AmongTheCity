import { MathUtils, Quaternion, Vector3 } from 'three';
import { CAR } from '../config.js';

// Vehicles owns this set, including removals and streaming. Keep no second fleet.
export const fleets = new WeakMap();

// Keep one unwrapped angle per driver's seat, across camera cuts. Work in
// road-wheel radians so the normal 11:1 column and the short yoke can still
// use turnWheel's exact lock stops. Only the hands and column read this.
const motions = new WeakMap();
// setDriver supplies a fresh portrait even when the same person re-enters.
const seatKey = car => car.mesh?.userData?.carState?.driver ?? car;

export function handwheelMotion(car) {
  const driver = car.seats?.[0];
  if (!driver || car.ai || car.proxy || car.armourKind) return;
  const key = seatKey(car);
  let m = motions.get(key);
  if (!m || m.driver !== driver || m.rack !== car.steer) {
    m = { driver, angle:car.steer, rack:car.steer, velocity:0, yoke:car.kind==='roadster' };
    motions.set(key,m);
  }
  return m;
}

export function handwheelSteer(car) {
  const m = motions.get(seatKey(car));
  return m && m.driver === car.seats?.[0] && m.rack === car.steer ? m.angle : car.steer;
}

// Follow the same request as the tyres, not their delayed angle. A tap can
// therefore release immediately, without winding further towards full lock.
// Integrate once per tyre substep, never per camera or reflection pass.
export function windWheel(m, target, rack, dt, drifting = false) {
  m.rack = rack;
  const error = target - m.angle;
  const reversing = target*m.angle < 0;
  // About 630 deg/s winding on, faster when feeding the rim back through
  // the palms. The yoke covers a much shorter arc without a hand shuffle.
  const limit = drifting || Math.abs(m.angle) > CAR.steerMax ? 1.9 :
    m.yoke ? 1.8 : reversing ? 1.46 : target === 0 ? 1.21 : 1;
  const wanted = MathUtils.clamp(error*11, -limit, limit);
  m.velocity += (wanted - m.velocity) * (1 - Math.exp(-44*dt));
  const step = m.velocity*dt;
  if (Math.abs(error) < 1e-6 || (step*error > 0 && Math.abs(step) >= Math.abs(error))) {
    m.angle = target;
    m.velocity = 0;
  } else m.angle += step;
}

export function turnWheel(cabin, steer) {
  const { steering, badge, fixedHub } = cabin;
  const ratio = steering.geometry.userData.grip.yoke ? 1.34 / CAR.steerMax : 11;
  const angle = -(steer || 0) * ratio;
  steering.rotation.z = angle;
  if (badge && !fixedHub) badge.rotation.z = angle;
}

// Intersect the actual centreline, including flats on sport wheels.
export function contact(path, angle, out) {
  const x = Math.cos(angle), y = Math.sin(angle);
  for (let i = 0; i < path.length; i += 2) {
    const j = (i + 2) % path.length;
    const a = path[i], b = path[i+1], dx = path[j]-a, dy = path[j+1]-b;
    const den = x*dy - y*dx;
    if (den <= 0) continue;
    const f = (a*y - b*x) / den;
    if (f >= -.00001 && f <= 1.00001) return out.set(a+f*dx, b+f*dy, 0);
  }
  return out.set(x*path[0], y*path[0], 0);
}

const before = new Vector3(), after = new Vector3();
const axis = new Vector3(0,0,1), twist = new Quaternion();

// Both views use the same path through the turn. No integrated offset to
// lose on an LOD change, a camera cut, or when unwinding from full lock.
export function gripFrame(wheel, side, position, orientation) {
  const { path, yoke, type } = wheel.geometry.userData.grip;
  const spin = wheel.rotation.z;
  let angle = side < 0 ? Math.PI : 0;
  let slide = 0;
  if (!yoke) {
    // At small angles both hands ride the wheel. Beyond a comfortable arc
    // alternate the loaded hand, feeding the rim through the other palm.
    const feed = MathUtils.smoothstep(Math.abs(spin), .35, 1.65);
    const phase = spin * 2.08;
    const held = .57 * Math.tanh(spin / .57);
    const shuffle = .27 * Math.sin(phase) - side * .14 * Math.cos(phase);
    angle += side * .39 + held*(1-.49*feed) + shuffle*feed - spin;
    slide = feed * MathUtils.smoothstep(-side * Math.sin(phase), -.1, .9);
  }
  contact(path, angle, position);
  contact(path, angle-.18, before);
  contact(path, angle+.18, after);
  const tangent = after.sub(before).multiplyScalar(side);
  orientation.copy(wheel.quaternion).multiply(twist.setFromAxisAngle(axis, Math.atan2(-tangent.x, tangent.y)));
  position.applyQuaternion(wheel.quaternion).add(wheel.position);
  const spoke = type === 2 ? Math.min(Math.abs(Math.sin(angle-.22)), Math.abs(Math.sin(angle+.22)),
    Math.abs(Math.sin(angle+.9)), Math.abs(Math.sin(angle-.9))) : Math.abs(Math.sin(angle));
  return Math.max(.68*slide, .23*(1-MathUtils.smoothstep(spoke,.06,.32)));
}

// The raised shoulder follows the reaching hand, including on the fixed yoke.
export function shoulderReach(wheel, palm) {
  const { path } = wheel.geometry.userData.grip;
  return MathUtils.clamp((palm.y-wheel.position.y) / Math.hypot(path[0],path[1]), -1, 1);
}
