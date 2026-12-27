import * as T from 'three';
import { Parts, sides, tau } from './parts.js';
import { CAR_CY, FOOT_CY } from '../policetune.js';

const olive = 0x4c5844, dark = 0x273128, steel = 0x545e58, black = 0x141b1c;
const glass = 0x254556, stripe = 0xb9c2a8;
const forward = new T.Vector3(0, 0, -1);
const parked = new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), -0.18);
const BARREL_LENGTH = 1.78;
const TRAVERSE_SPEED = 3.6; // rad/s
const KICK_TIME = 0.03, RETURN_TIME = 0.11;

function cradleMesh() {
  const p = new Parts();
  p.oval(dark, 0, 0, 0, 0.42, 0.36, 0.45);
  p.box(olive, 0, 0, -0.27, 0.54, 0.46, 0.64);
  p.rod(black, 0.24, [0, 0, -0.59], [0, 0, -0.72], 0.2);
  for (const s of sides) {
    p.rod(steel, 0.2, [s * 0.32, 0, 0], [s * 0.44, 0, 0]);
    p.rod(black, 0.1, [s * 0.44, 0, 0], [s * 0.47, 0, 0]);
  }
  return p.mesh('Gun cradle');
}

function barrelMesh() {
  const p = new Parts();
  p.rod(steel, 0.135, [0, 0, -0.58], [0, 0, -1.07], 0.12);
  p.rod(black, 0.098, [0, 0, -1.07], [0, 0, -1.49]);
  p.rod(dark, 0.145, [0, 0, -1.45], [0, 0, -1.66], 0.17);
  p.rod(stripe, 0.17, [0, 0, -1.66], [0, 0, -BARREL_LENGTH + 0.01]);
  p.rod(black, 0.115, [0, 0, -BARREL_LENGTH + 0.01], [0, 0, -BARREL_LENGTH]);
  return p.mesh('Gun barrel');
}

// Keep the same transform chain with or without a scene. The flight controller
// poses it before checking the firing lane, even between rendered frames.
function gunMount(root, visible) {
  const cradle = visible ? cradleMesh() : new T.Object3D();
  const barrel = visible ? barrelMesh() : new T.Object3D();
  cradle.position.set(0, -1.42, -2.63);
  cradle.quaternion.copy(parked);
  cradle.add(barrel);
  root.add(cradle);
  const point = new T.Vector3(), goal = new T.Quaternion();
  let sinceShot = KICK_TIME + RETURN_TIME;
  return {
    aim(u, dt, ctx) {
      root.position.copy(u);
      root.rotation.set(u.pitch, u.heading, u.roll, 'YXZ');
      // Start on the frame after discharge so the flash and bore coincide.
      if (sinceShot < KICK_TIME + RETURN_TIME) {
        sinceShot += dt;
        const stroke = sinceShot < KICK_TIME ? sinceShot / KICK_TIME
          : 1 - T.MathUtils.smoothstep(sinceShot, KICK_TIME, KICK_TIME + RETURN_TIME);
        barrel.position.z = 0.14 * stroke;
      }
      goal.copy(parked);
      let tracking = false;
      if (ctx) {
        const car = ctx.pcar;
        if (car) point.set(car.x, (car.y ?? 0) + CAR_CY, car.z);
        else point.set(ctx.px, ctx.py + FOOT_CY, ctx.pz);
        root.worldToLocal(point).sub(cradle.position);
        const distanceSq = point.lengthSq();
        if (Number.isFinite(distanceSq) && distanceSq > BARREL_LENGTH ** 2) {
          goal.setFromUnitVectors(forward, point.normalize());
          tracking = true;
        }
      }
      cradle.quaternion.rotateTowards(goal, TRAVERSE_SPEED * dt);
      return tracking && cradle.quaternion.angleTo(goal) < 1e-5;
    },
    muzzle() {
      return barrel.localToWorld(point.set(0, 0, -BARREL_LENGTH));
    },
    recoil() { sinceShot = 0; },
  };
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
  p.oval(black, 0, -1.02, -2.63, 0.5, 0.36, 0.62);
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

// The transport has a walk-through cabin. Leave the space between the deck
// and the roof open so both doorways and the crew are visible from below.
export const HOIST_X = 2.26, HOIST_Y = 1.08;
const navy = 0x243546, blue = 0x446582, silver = 0xc3cfce, yellow = 0xf3b332;
function transportHull() {
  const p = new Parts();
  p.oval(navy, 0, -0.89, -0.16, 1.42, 0.58, 3.78, 16);
  p.box(black, 0, -0.89, 0, 2.9, 0.23, 3.65);
  p.box(blue, 0, 1.05, 0, 2.85, 0.32, 3.84);
  p.oval(navy, 0, 0, 2.36, 1.46, 1.31, 1.99, 16);
  p.oval(blue, 0, -0.18, -2.35, 1.48, 1.21, 1.79, 16);
  p.oval(0x162731, 0, 0.41, -2.58, 1.38, 0.88, 1.48, 16);
  p.rod(silver, 0.065, [0, 1.25, -2.83], [0, 0.07, -4.13]);
  p.rod(navy, 0.85, [0, 0.1, 2.64], [0, 0.8, 8.44], 0.24);
  p.box(blue, 0, 1.5, 8.2, 0.23, 2.96, 1.12, 0.4);
  p.box(yellow, 0, 2.66, 8.69, 0.25, 0.23, 1.15, 0.4);
  p.box(navy, 0, 0.76, 6.54, 4.1, 0.14, 0.81);
  p.rod(steel, 0.21, [0, 1, 0], [0, 2.22, 0]);
  p.oval(black, 0, 2.14, 0, 0.64, 0.21, 0.64);
  for (const s of sides) {
    p.rod(blue, 0.43, [s * 0.68, 1.36, -1.24], [s * 0.68, 1.36, 2.25], 0.36);
    p.rod(black, 0.32, [s * 0.68, 1.36, -1.27], [s * 0.68, 1.36, 2.5]);
    p.rod(silver, 0.07, [s * 1.29, 0.11, -3.09], [s * 0.88, 1.2, -2.59]);
    for (const z of [-1.23, 1.23]) {
      p.box(blue, s * 1.23, 0.04, z, 0.33, 1.94, 0.48);
      p.rod(steel, 0.073, [s * 0.84, -0.89, z], [s * 1.32, -1.72, z * 1.76]);
    }
    p.rod(black, 0.091, [s * 1.32, -1.72, -2.77], [s * 1.32, -1.72, 2.87]);
    p.rod(black, 0.091, [s * 1.32, -1.72, -2.77], [s * 1.32, -1.51, -3.29]);
    p.box(yellow, s * 1.46, -0.86, 0, 0.12, 0.14, 2.05);
    p.box(steel, s * 1.75, HOIST_Y, 0, 1.05, 0.17, 0.25);
    p.rod(yellow, 0.14, [s * HOIST_X, HOIST_Y, -0.18], [s * HOIST_X, HOIST_Y, 0.18]);
    p.box(silver, s * 1.38, -0.37, -2.04, 0.085, 0.21, 1.26);
  }
  return p.mesh('Troop cabin');
}

function transportDoors(root) {
  const doors = sides.map(s => {
    const p = new Parts();
    p.box(blue, 0, 0, 0, 0.12, 1.78, 2.13);
    p.box(black, s * 0.06, 0.42, 0, 0.03, 0.67, 1.55);
    p.box(glass, s * 0.08, 0.42, 0, 0.025, 0.56, 1.41);
    p.box(silver, s * 0.065, -0.44, 0, 0.03, 0.21, 2.13);
    p.box(yellow, s * 0.09, -0.13, -0.81, 0.07, 0.08, 0.28);
    const door = p.mesh('Sliding door');
    door.position.set(s * 1.48, 0.07, 0);
    const rope = new Parts().rod(0xc3aa74, 0.036, [0, 0, 0], [0, -1, 0], 0.036, 6).mesh('Fast rope');
    rope.position.set(s * HOIST_X, HOIST_Y, 0);
    rope.visible = false;
    root.add(door, rope);
    return { door, rope };
  });
  return u => {
    for (let i = 0; i < doors.length; i++) {
      const { door, rope } = doors[i];
      door.position.z = 2.14 * (u.drop?.open ?? 0);
      rope.visible = u.drop?.extension > 0;
      if (rope.visible) rope.scale.y = u.drop.extension * (u.y + HOIST_Y - u.drop.lines[i].tip);
    }
  };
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
  const root = new T.Group();
  const gun = gunMount(root, !!scene?.add);
  if (!scene?.add) return gun;
  root.name = 'Police gunship';
  root.add(fuselage());
  return { ...gun, ...flightModel(scene, root, -3.32) };
}

export function makeTransport(scene) {
  if (!scene?.add) return {};
  const root = new T.Group();
  root.name = 'Police transport';
  root.add(transportHull());
  const doors = transportDoors(root);
  const flight = flightModel(scene, root, -3.83);
  return {
    mesh: root,
    update(u, dt, ctx) {
      root.position.copy(u);
      root.rotation.set(u.pitch, u.heading, u.roll, 'YXZ');
      doors(u);
      flight.update(u, dt, ctx);
    },
    dispose: flight.dispose,
  };
}

function flightModel(scene, root, nose) {
  const main = rotor(7.7), tail = rotor(1.48);
  main.position.y = 2.24;
  tail.position.set(0.33, 2.05, 8.4);
  tail.rotation.set(0, 0, Math.PI / 2, 'ZYX');
  const beacon = new Parts().oval(0xff3e1a, 0, 2.99, 8.74, 0.17, 0.16, 0.17).mesh('Beacon', 'glow');
  const lamp = new Parts().oval(0xfff1b1, 0, 0, 0, 0.27, 0.21, 0.21).mesh('Lamp', 'glow');
  lamp.position.set(0, -0.76, nose);
  root.add(main, tail, beacon, lamp);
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
    mesh: root,
    update(u, dt, ctx) {
      const step=dt*(u.rotorSpeed??62)/62;
      main.rotation.y = (main.rotation.y + step * 4.5 * tau) % tau;
      tail.rotation.y = (tail.rotation.y + step * 19 * tau) % tau;
      blink = (blink + dt) % 1.2;
      beacon.visible = !(u.damage>=1) && (blink < 0.11 || (blink > 0.22 && blink < 0.31));
      const landing = u.drop?.hover;
      lamp.visible = beam.visible = landing || (u.sees && Number.isFinite(ctx.py));
      if (!beam.visible) return;
      lamp.getWorldPosition(beam.position);
      if (landing) dir.set(u.x, (u.drop.lines[0].ground + u.drop.lines[1].ground) * 0.5, u.z);
      else dir.set(ctx.px, ctx.py, ctx.pz);
      dir.sub(beam.position);
      beam.scale.set(4.2, dir.length(), 4.2);
      beam.quaternion.setFromUnitVectors(down, dir.normalize());
      beam.material.opacity = landing ? 0.085 : u.aim > 0 ? 0.105 : 0.05;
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
