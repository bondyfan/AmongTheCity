import * as T from 'three';
import { AIRLINER, seatAt, WINDOW } from './airliner-layout.js';

export function flightCamera(row = 14) {
  const seat = seatAt(row, 'A'),
    floor = AIRLINER.floorY;
  const clamp = T.MathUtils.clamp;
  const eye = new T.Vector3(seat.x, floor + 1.205, seat.z + 0.033);
  const target = new T.Vector3(seat.x, floor + 0.65, seat.z - 0.12);
  const buckle = target.clone().sub(eye).normalize();
  const down = Math.asin(buckle.y);
  const port = new T.Vector3(-1.686, floor + WINDOW.centreAbove + 0.012, seat.z - 0.021);
  // A second view forward of the wing keeps the coast clear of the engine.
  const starboard = new T.Vector3(1.686, port.y, seatAt(6, 'F').z);
  const look = new T.Quaternion(),
    e = new T.Euler(0, 0, 0, 'YXZ'),
    v = new T.Vector3();

  let mode = 'seat',
    yaw = 1.56,
    pitch = -0.12,
    chaseYaw = null,
    orbit = 0,
    lift = 0.22,
    time = 0;
  let right = false,
    walking = false,
    stride = 0;
  const set = (name, y, p) => {
    mode = name;
    yaw = y;
    pitch = p;
    chaseYaw = null;
  };
  function reset() {
    set('seat', 1.56, -0.12);
  }
  return {
    get inside() {
      return mode !== 'chase';
    },
    get mode() {
      return mode;
    },
    get savedView() {
      return right && mode === 'window' ? 'starboard' : mode;
    },
    get lookingDown() {
      return mode === 'seat' && pitch < -0.78;
    },
    get yaw() {
      return yaw;
    },
    // Cone around the actual buckle, evaluated before the small vibration.
    get aimed() {
      return (
        mode === 'seat' &&
        v
          .set(0, 0, -1)
          .applyEuler(e.set(pitch, yaw, 0, 'YXZ'))
          .dot(buckle) > 0.986
      );
    },
    reset,
    lap() {
      set('seat', 0, down);
    },
    forward() {
      set('seat', 0, -0.17);
    },
    meal() {
      set('seat', 0, -0.86);
    },
    service() {
      set('seat', -1.42, 0.02);
    },
    window(starboard = false) {
      if (mode === 'window') reset();
      else {
        right = starboard;
        set('window', right ? -1.6 : 1.45, right ? -0.43 : -0.29);
      }
    },
    side(x) {
      if (mode === 'window' && Math.abs(x) > 0.5 && x > 0 !== right) {
        right = x > 0;
        set('window', right ? -1.6 : 1.45, right ? -0.43 : -0.29);
      }
    },
    toggle() {
      if (mode === 'chase') reset();
      else {
        set('chase', 0, 0);
        orbit = 0.42;
        lift = 0.24;
      }
      return true;
    },
    walk(on) {
      walking = on;
      if (on) set('aisle', Math.PI, -0.095);
      else reset();
    },
    turn(y, p) {
      set('aisle', y, p);
    },
    step(distance) {
      stride += distance * 5;
    },
    movingSeat(camera, group, head) {
      group.updateWorldMatrix(true, false);
      // Duck under the overhead bins while shuffling along the row.
      const ceiling = 1.61 - 0.205 * T.MathUtils.smoothstep(Math.abs(head.x), 0.19, 0.51);
      const h = Math.min(head.h, ceiling);
      const lean = 0.18 * T.MathUtils.smoothstep(h, 1.21, 1.39);
      const x = clamp(head.x, seat.x + lean, 0);
      camera.position.set(x, floor + h, head.z).applyMatrix4(group.matrixWorld);
      camera.quaternion.copy(group.quaternion).multiply(look.setFromEuler(e.set(-0.19, head.yaw, 0, 'YXZ')));
      lens(camera, 0.026, 74);
      return 'inside';
    },
    frame(camera, dt, drag, group, ground, walker, shake) {
      time += dt;
      const dx = (drag?.x ?? 0) * 0.0034,
        dy = (drag?.y ?? 0) * 0.0034;
      if (mode !== 'chase') {
        const window = mode === 'window';
        yaw = walking
          ? yaw - dx
          : window
            ? right
              ? clamp(yaw - dx, -2.4, -0.82)
              : clamp(yaw - dx, 0.82, 2.4)
            : clamp(yaw - dx, -1.62, 2.6);
        pitch = clamp(pitch - dy, window ? -0.97 : -1.52, window ? 0.69 : 0.96);
        group.updateWorldMatrix(true, false);
        const point = walking
          ? v.set(walker.x, floor + 1.57 + 0.014 * Math.sin(stride), walker.z)
          : window
            ? right
              ? starboard
              : port
            : eye;
        camera.position.copy(point).applyMatrix4(group.matrixWorld);
        const r = shake * (0.005 * Math.sin(time * 34) + 0.003 * Math.sin(time * 16.8));
        camera.position.y += r;
        e.set(pitch + r * 0.65, yaw + r * 0.44, shake * 0.004 * Math.sin(time * 22), 'YXZ');
        camera.quaternion.copy(group.quaternion).multiply(look.setFromEuler(e));
        lens(camera, 0.026, window ? 72 : walking ? 78 : 70);
        return 'inside';
      }
      orbit -= dx;
      lift = clamp(lift + dy, 0.02, 1.1);
      const h = group.rotation.y;
      chaseYaw ??= h;
      chaseYaw += Math.atan2(Math.sin(h - chaseYaw), Math.cos(h - chaseYaw)) * Math.min(1, dt * 1.4);
      const a = chaseYaw + orbit,
        d = 56;
      v.copy(group.position);
      v.y += 4;
      camera.position.set(
        v.x + Math.sin(a) * Math.cos(lift) * d,
        v.y + Math.sin(lift) * d + 2,
        v.z + Math.cos(a) * Math.cos(lift) * d
      );
      camera.position.y = Math.max(camera.position.y, ground(camera.position.x, camera.position.z) + 1.5);
      camera.lookAt(v);
      lens(camera, 0.3, 55);
      return 'outside';
    },
  };
}

function lens(camera, near, fov) {
  if (camera.near === near && camera.fov === fov) return;
  camera.near = near;
  camera.fov = fov;
  camera.updateProjectionMatrix();
}
