// The seat follows the car immediately. Ease only the driver's gaze and
// the small movement of the head relative to the seat.
const clamp = (v, limit) => Math.max(-limit, Math.min(limit, v));

// Load optical effects only for a seated camera. The rear target is drawn
// before the main colour pass, never from inside an object's render callback.
let optics, loading;
export function reflectBehind(renderer, scene, camera) {
  optics?.capture(renderer, scene, camera);
}

export function makeDriverView() {
  let car, turn = 0, lean = 0, surge = 0, offset = 0;
  const result = {};
  return function headPose(c, dt, drag, auto) {
    const cabin = c?.mesh?.userData.cabin;
    if (cabin && !loading) {
      loading = import('./driver-optics.js').then(m => { optics = m; }).catch(err => {
        console.warn('Driver optics unavailable', err);
      });
    }
    optics?.seat(c, dt);
    if (!c) { car = null; return; }
    if (car !== c) {
      car = c;
      turn = lean = surge = offset = 0;
    }
    const f = 1 - Math.exp(-7 * dt);
    const yaw = c.yaw || 0;
    const corner = clamp(yaw * c.speed / 9, 1);
    // Keep the horizon level. Look a few degrees into a bend and let
    // braking bring the head slightly closer to the wheel.
    turn += ((auto && c.speed > 2 ? clamp(yaw * .19, .13) : 0) - turn) * f;
    lean += (corner * .022 - lean) * f;
    surge += (clamp(c._acc || 0, 9) * .0024 - surge) * f;
    offset = clamp(offset + drag, 1.75);
    if (auto && Math.abs(c.speed) > 1.5) offset *= Math.exp(-3.2 * dt);
    result.yaw = c.heading + clamp(offset + turn, 1.75);
    result.x = lean;
    result.z = surge;
    result.pitch = -.126 + surge * .62;
    return result;
  };
}

// Follow the sprung seat, including pitch and roll at the eye's lever arm.
// The driver's gaze stays independent of suspension tilt. A remote passenger
// may only have a network pose until the vehicle mesh arrives.
export function positionDriverEye(camera, car, seat, view) {
  const eye = camera.position.set(seat.x + view.x, seat.y, seat.z + view.z);
  const frame = car.mesh?.userData.cabin ?? car.mesh;
  if (frame) frame.localToWorld(eye);
  else {
    eye.applyAxisAngle(camera.up, car.heading);
    eye.x += car.x; eye.y += car.y ?? 0; eye.z += car.z;
  }
}

export function chaseRig(c, zoom, speed, aspect) {
  // Leave enough frame for the tail even on a narrow phone. On long
  // vehicles the driver's cab and the rear axle must both be in shot.
  const length = Math.max(0, (c.len ?? 4.7) - 4.7);
  const height = c.kind === 'van' ? .45 : length > 1 ? 1.4 : 0;
  const portrait = Math.max(0, 1 / Math.max(.4, aspect) - .85);
  return {
    distance: zoom + 1.14 + speed * 1.06 + length * .63 + portrait * 2.8,
    lift: .51 + speed * .27 + height * .32,
    aim: 1.48 + height * .85 + speed * .14,
    pitchScale: .61,
    fov: 54 + speed * 8,
  };
}
