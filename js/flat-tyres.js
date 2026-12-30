import { flatResistance } from './drive-damage.js';

// Corner numbers are the mesh's wheel order: FL FR RL RR, then trailer
// axles in left/right pairs. Store damage on the car, never on a driver.
export function puncture(car, i) {
  const bit = 1 << i;
  if (car.flatTyres & bit) return false;
  car.flatTyres = (car.flatTyres | bit);
  const f = car.flats ??= {count:0, front:0, rear:0, side:0, pitch:0, pull:0};
  const side = i & 1 ? 1 : -1;
  f.count++;
  if (i < 2) f.front++;
  else f.rear++;
  if (i < 4) {
    f.side += side;
    f.pitch += i < 2 ? -1 : 1;
  }
  f.pull += side * (i < 2 ? 1 : i < 4 ? .45 : .16);
  return true;
}

// The remaining tyre still carries its side of the axle. A pair of
// exposed rear rims has less lateral authority than a pair up front.
export function axleGrip(flats,front,speed) {
  const count = front ? flats.front : flats.rear;
  const loss = front ? .34 : .405;
  return 1-count*loss*(.42+.58*Math.min(1,Math.abs(speed)/22));
}

// Act on the resulting body velocity, after the normal tyre and brake
// solver. The extra rolling resistance cannot reverse a stopped car.
export function flatDrag(body, f, dt) {
  if (!f || body.air || !dt) return;
  const v = body.speed, speed = Math.abs(v);
  if (!speed) return;
  const rolling = Math.min(1,speed/4);
  const severity = Math.min(1,speed/24);
  const rims = f.front+f.rear;
  const drag = flatResistance(f.count,speed) + severity*(.055*rims+.25*rims*(rims-1));
  body.speed = Math.sign(v) * Math.max(0, speed - drag*dt);
  const load = rolling * Math.sign(v);
  // The wheel on the loaded side pulls harder. Brake pressure damps the
  // yaw impulse as the vehicle comes to rest. No random spin going straight.
  const braking = Math.min(1,body._serviceBrake || 0);
  const pull = -f.pull * load * (.21 + .54*severity)*(1-.84*braking);
  const corner = (body.steer || 0)*load*Math.min(speed,22)*severity;
  const yaw = pull + corner*(.09*f.front - .16*f.rear);
  body.yaw = (body.yaw || 0) + yaw*dt;
  body.heading += yaw*dt*dt;
  body._lat = (body._lat || 0) + corner*Math.min(f.rear,2)*.34*dt;
}

export function flatBody(car, body) {
  const f = car.flats;
  const drop = car.mesh.userData.wheelR*.19;
  const wobble = Math.min(Math.abs(car.speed)/12, 1)*Math.sin(car.wheels[0].rotation.x);
  body.position.y += drop*(.07*wobble - (f.front+Math.min(f.rear,2))*.25);
  body.rotation.z -= f.side*drop/(2*car.wid);
  body.rotation.x += f.pitch*drop/car.len;
}
