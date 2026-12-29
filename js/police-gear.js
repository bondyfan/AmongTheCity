import * as THREE from 'three';
import * as model from './police-vehicles.js';
import { syncPatrolHalo } from './patrol-halo.js';
export { equipOfficer } from './police-uniform.js';

const specs = {
  tactical: { len: 5.2, wid: 2.1, mass: 3.7 },
  army: { len: 5.4, wid: 2.32, mass: 7.8 },
  tank: { len: 6.4, wid: 3.12, mass: 38 },
};
export function responseSize(kind) {
  return specs[kind] ?? {len:4.8,wid:1.9};
}
const vehicles = new WeakMap();
const assets = {};
let metal;
const TREADS = 64, HALF_RUN = 2.63, RADIUS = .483;
const ARC = Math.PI * RADIUS, LOOP = 4*HALF_RUN + 2*ARC;
const matrix = new THREE.Matrix4();

function fit(parent, name, make, count = 0) {
  const geo = assets[name] ??= make();
  metal ??= new THREE.MeshStandardMaterial({ vertexColors: true, metalness: .18, roughness: .7 });
  const m = count ? new THREE.InstancedMesh(geo, metal, count) : new THREE.Mesh(geo, metal);
  m.name = name;
  m.castShadow = m.receiveShadow = true;
  m.renderOrder = 1;
  parent.add(m);
  return m;
}

// A pad pair travels along two straight runs joined by half circles. One
// instance buffer for both belts, separate from the shared static road wheels.
function rollTracks(v, travel) {
  const step = LOOP / TREADS;
  v.phase = THREE.MathUtils.euclideanModulo(v.phase + travel, step);
  for (let i = 0; i < TREADS; i++) {
    const d = i*step + v.phase;
    let angle, z;
    if (d < 2*HALF_RUN) {
      angle = 0;
      z = d-HALF_RUN;
    } else if (d < 2*HALF_RUN + ARC) {
      angle = (d-2*HALF_RUN)/RADIUS;
      z = HALF_RUN + RADIUS*Math.sin(angle);
    } else if (d < LOOP-ARC) {
      angle = Math.PI;
      z = 3*HALF_RUN + ARC - d;
    } else {
      angle = (d-4*HALF_RUN)/RADIUS;
      z = -HALF_RUN + RADIUS*Math.sin(angle);
    }
    matrix.makeRotationX(-angle).setPosition(0, .52-RADIUS*Math.cos(angle), z);
    v.tracks.setMatrixAt(i, matrix);
  }
  v.tracks.instanceMatrix.needsUpdate = true;
}

export function equipVehicle(car, kind) {
  if (vehicles.get(car)?.kind === kind) return;
  releaseVehicle(car);
  const root = car?.mesh;
  if (!Object.hasOwn(specs, kind) || !root?.isObject3D || !root.getObjectByProperty('isMesh', true)) return;
  // Hide via an ancestor: vehicles.setCarLod can switch both wheel visibility
  // and the far shell independently, including members of the instanced pools.
  const hidden = new THREE.Group();
  hidden.visible = false;
  hidden.add(...root.children);
  const group = new THREE.Group();
  group.name = 'police-' + kind;
  root.add(hidden, group);
  car.armourModel = group;
  const original = {};
  for (const key of Object.keys(specs[kind])) if (Object.hasOwn(car, key)) original[key] = car[key];
  Object.assign(car, specs[kind]);
  const v = { root, group, hidden, original, kind, phase: 0 };
  vehicles.set(car, v);

  if (kind === 'tank') {
    fit(group, 'hull', model.hull);
    v.tracks = fit(group, 'tracks', model.tread, TREADS);
    v.tracks.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    v.tracks.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, .52, 0), 3.65);
    rollTracks(v, 0);
    v.turret = fit(group, 'turret', model.turret);
    v.turret.position.y = 1.65;
    v.gun = fit(v.turret, 'barrel', model.gun);
    v.gun.position.set(0, .34, -1.05);
    v.muzzle = { x: 0, y: 0, z: 0, ready: false };
    return;
  }
  const army = kind === 'army';
  fit(group, kind, () => model.carrier(army));
  v.wheels = [];
  for (const z of [-1.68, 1.68]) for (const s of [-1, 1]) {
    const w = fit(group, 'tyre', model.tyre);
    w.rotation.order = 'YXZ';
    w.position.set((army ? .97 : .86)*s, .48, z);
    v.wheels.push(w);
  }
  if (!army && car._cop?.l?.isMesh && car._cop.r?.isMesh) {
    // Let Traffic drive the visible pair while this shell replaces the car.
    v.lamps = [car._cop.l, car._cop.r].map((src, i) => {
      const m = new THREE.Mesh(src.geometry, src.material);
      m.position.set(i ? .318 : -.318, 2.541, -.428);
      m.scale.x = 1.26;
      m.renderOrder = 1;
      group.add(m);
      return m;
    });
    car._cop.carrier = v.lamps;
    syncPatrolHalo(car._cop);
  }
}

const attitude = new THREE.Quaternion(), euler = new THREE.Euler();
const target = new THREE.Vector3(), muzzle = new THREE.Vector3();
export function updateVehicle(car, dt, px, pz, py = car?.y) {
  const v = vehicles.get(car);
  if (!v) return null;
  const travel = (car.speed ?? 0)*dt;
  if (v.wheels) {
    for (const w of v.wheels) {
      w.rotation.x = (w.rotation.x-travel/.48) % (2*Math.PI);
      if (w.position.z < 0) w.rotation.y = -(car.steer ?? 0);
    }
    return null;
  }
  if (travel) rollTracks(v, travel);
  // Police moves before Vehicles syncs the mesh. Use the same YXZ attitude
  // here so a moving or tilted tank still fires from the end of its barrel.
  attitude.setFromEuler(euler.set(car._gp ?? 0, car.heading ?? 0, car._gr ?? 0, 'YXZ'));
  const rise = Number.isFinite(py) && Number.isFinite(car.y) ? py-car.y : 0;
  target.set(px-car.x, rise + 1, pz-car.z).applyQuaternion(attitude.invert());
  attitude.invert();
  target.y -= v.turret.position.y + v.gun.position.y;
  const delta = Math.atan2(-target.x, -target.z) - v.turret.rotation.y;
  const turn = Math.atan2(Math.sin(delta), Math.cos(delta));
  const move = THREE.MathUtils.clamp(turn, -dt*1.65, dt*1.65);
  v.turret.rotation.y = (v.turret.rotation.y + move) % (2*Math.PI);
  const pitch = Math.atan2(target.y, Math.hypot(target.x, target.z) + v.gun.position.z);
  v.gun.rotation.x = THREE.MathUtils.clamp(pitch, -.14, .28);
  muzzle.set(0, 0, -model.BARREL).applyQuaternion(v.gun.quaternion).add(v.gun.position)
    .applyQuaternion(v.turret.quaternion).add(v.turret.position).applyQuaternion(attitude);
  const m = v.muzzle;
  m.x = car.x + muzzle.x;
  m.y = (car.y ?? 0) + muzzle.y;
  m.z = car.z + muzzle.z;
  m.ready = Math.abs(turn-move) < .08 && Math.abs(pitch-v.gun.rotation.x) < .08;
  return m;
}

export function releaseVehicle(car) {
  const v = vehicles.get(car);
  if (!v) return;
  v.tracks?.dispose(); // only the instance buffer belongs to a particular tank
  delete car.armourModel;
  v.root.remove(v.group, v.hidden);
  v.root.add(...v.hidden.children);
  if (v.lamps) {
    delete car._cop.carrier;
    syncPatrolHalo(car._cop);
  }
  for (const key of Object.keys(specs[v.kind])) {
    if (Object.hasOwn(v.original, key)) car[key] = v.original[key];
    else delete car[key];
  }
  vehicles.delete(car);
}
