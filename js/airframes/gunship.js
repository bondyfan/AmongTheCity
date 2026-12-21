import * as T from 'three';
import { Parts, sides, tau } from './parts.js';

const olive = 0x4c5844, dark = 0x273128, steel = 0x545e58, black = 0x141b1c;
const glass = 0x254556, stripe = 0xb9c2a8;
const muzzle = [0, -1.56, -3.64];
const point = new T.Vector3(), angles = new T.Euler();

export function gunMuzzle(u) {
  return point.fromArray(muzzle).applyEuler(angles.set(u.pitch, u.heading, u.roll, 'YXZ')).add(u);
}

// One indexed shell, including the raised rear cockpit, stub wings, engine
// pods, rocket tubes, tailwheel and the gun blister below the nose. Nose = -Z.
function fuselage() {
  const p = new Parts();
  p.oval(olive, 0, 0, 0, 1.08, 1.18, 3.95, 16);
  p.oval(dark, 0, -0.5, -0.5, 0.91, 0.85, 3.45);
  p.oval(glass, 0, 0.75, -1.86, 0.78, 0.9, 1.78);
  p.oval(glass, 0, 0.32, -2.96, 0.68, 0.84, 1.01);
  p.rod(olive, 0.91, [0, 0, 1.2], [0, 0.75, 8.3], 0.22);
  p.box(olive, 0, 1.52, 8.18, 0.21, 2.92, 0.91, 0.41);
  p.box(stripe, 0, 2.63, 8.66, 0.22, 0.23, 0.93, 0.41);
  p.box(dark, 0, 0.69, 6.98, 3.11, 0.13, 0.93);
  p.rod(steel, 0.13, [0, 0, 7.59], [0, -0.85, 7.9]);
  p.rod(black, 0.26, [-0.11, -0.9, 7.9], [0.11, -0.9, 7.9]);
  p.rod(steel, 0.21, [0, 1, 0], [0, 2.23, 0]);
  p.oval(dark, 0, 2.16, 0, 0.61, 0.21, 0.61);
  p.oval(black, 0, -1.04, -2.62, 0.46, 0.45, 0.62);
  p.rod(steel, 0.12, [0, -1.04, -2.62], muzzle);
  for (const s of sides) {
    p.line(olive, 0.071, [[0, 1.63, -1.91], [s * 0.73, 1.06, -1.91], [s * 0.73, 0, -2.1]]);
    p.line(olive, 0.066, [[0, 1.31, -2.92], [s * 0.65, 0.85, -2.95], [s * 0.65, 0, -3.2]]);
    p.box(olive, s * 2.01, 0.05, 0.07, 3.82, 0.19, 1.17, 0, -s * 0.13, -s * 0.09);
    p.box(stripe, s * 3.64, -0.1, 0.29, 0.17, 0.21, 1.17, 0, -s * 0.13);
    p.rod(dark, 0.55, [s * 0.95, 0.7, -0.54], [s * 0.95, 0.7, 2.36], 0.42);
    p.rod(black, 0.43, [s * 0.95, 0.7, -0.54], [s * 0.95, 0.7, -0.6]);
    p.rod(steel, 0.39, [s * 0.95, 0.7, 2.3], [s * 0.98, 0.8, 2.78]);
    p.rod(black, 0.33, [s * 0.98, 0.8, 2.76], [s * 0.98, 0.8, 2.83]);
    p.rod(dark, 0.41, [s * 2.31, -0.45, -1.43], [s * 2.31, -0.45, 0.99]);
    p.rod(black, 0.36, [s * 2.31, -0.45, -1.43], [s * 2.31, -0.45, -1.47]);
    p.rod(steel, 0.1, [s * 0.61, -0.51, -0.95], [s * 1.44, -1.52, -1.27]);
    p.rod(black, 0.38, [s * 1.32, -1.57, -1.28], [s * 1.6, -1.57, -1.28]);
  }
  return p.mesh('Armoured fuselage');
}

// Single draw per rotor. Four tapered trails keep the sweeping arc visible
// even when the frame rate happens to match blade passage frequency.
function rotor(radius) {
  const p = new Parts(), colors = [];
  for (let i = 0; i < 4; i++) {
    p.patch(black, 10, 3, (u, v, col, row) => {
      const a = i * Math.PI / 2 - u * 1.55;
      const r = radius * [0.04, 0.92, 0.97, 1][row];
      const c = row === 2 ? 0.94 : 0.025;
      colors.push(c, c, c * 0.8, 0.085 + 0.87 * (1 - u) ** 14);
      return [r * Math.cos(a), 0, -r * Math.sin(a)];
    });
  }
  const mesh = p.mesh('Rotor', 'distant');
  mesh.geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 4));
  mesh.material = new T.MeshLambertMaterial({
    vertexColors: true, transparent: true, depthWrite: false, side: T.DoubleSide,
  });
  mesh.material.forceSinglePass = true;
  return mesh;
}

const down = new T.Vector3(0, -1, 0);
export function makeGunship(scene) {
  const root = new T.Group(), main = rotor(7.7), tail = rotor(1.48);
  root.name = 'Police gunship';
  main.position.y = 2.24;
  tail.position.set(0.33, 2.05, 8.4);
  tail.rotation.set(0, 0, Math.PI / 2, 'ZYX');
  const beacon = new Parts().oval(0xff3e1a, 0, 2.99, 8.74, 0.17, 0.16, 0.17).mesh('Beacon', 'glow');
  const lamp = new Parts().oval(0xfff1b1, 0, -0.76, -3.32, 0.27, 0.21, 0.21).mesh('Lamp', 'glow');
  root.add(fuselage(), main, tail, beacon, lamp);
  // A transparent searchlight is the visible warning for an incoming burst.
  // Its length ends at the target, with no extra real-time shadow camera.
  const beam = new T.Mesh(new T.ConeGeometry(1, 1, 18, 1, true).translate(0, -0.5, 0),
    new T.MeshBasicMaterial({ color: 0xffecbc, transparent: true, depthWrite: false,
      blending: T.AdditiveBlending, opacity: 0.09, side: T.DoubleSide }));
  beam.material.forceSinglePass = true;
  beam.name = 'Searchlight';
  const dir = new T.Vector3();
  scene.add(root, beam);
  let blink = 0;
  return {
    update(u, dt, ctx) {
      root.position.set(u.x, u.y, u.z);
      root.rotation.set(u.pitch, u.heading, u.roll, 'YXZ');
      main.rotation.y = (main.rotation.y + dt * 4.5 * tau) % tau;
      tail.rotation.y = (tail.rotation.y + dt * 19 * tau) % tau;
      blink = (blink + dt) % 1.2;
      beacon.visible = blink < 0.11 || (blink > 0.22 && blink < 0.31);
      lamp.visible = beam.visible = u.sees && Number.isFinite(ctx.py);
      if (!beam.visible) return;
      beam.position.copy(lamp.position).applyQuaternion(root.quaternion).add(root.position);
      dir.set(ctx.px, ctx.py, ctx.pz).sub(beam.position);
      beam.scale.set(4.2, dir.length(), 4.2);
      beam.quaternion.setFromUnitVectors(down, dir.normalize());
      beam.material.opacity = u.aim > 0 ? 0.105 : 0.05;
    },
    dispose() {
      scene.remove(root, beam);
      root.traverse(part => part.geometry?.dispose());
      // Parts materials are shared with player aircraft.
      main.material.dispose();
      tail.material.dispose();
      beam.geometry.dispose();
      beam.material.dispose();
    },
  };
}
