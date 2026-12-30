import * as THREE from 'three';
import * as model from './police-vehicles.js';
import { syncPatrolHalo } from './patrol-halo.js';
import { armour } from './armour-drive.js';
import { parts } from './police-gear-parts.js';
export { equipOfficer } from './police-uniform.js';

const specs = {
  tactical: { len: 5.2, wid: 2.1, mass: 3.7, tallY:armour.tactical.height },
  army: { len: 5.4, wid: 2.32, mass: 7.8, tallY:armour.army.height },
  tank: { len: 6.4, wid: 3.12, mass: 38, tallY:armour.tank.height },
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

// One instance buffer per belt. They turn in opposite directions in a pivot.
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
  car.armourKind = kind;
  car.armourDrive = { ...specs[kind], ...armour[kind], step:stepArmour, release:releaseVehicle };
  const original = {};
  for (const key of Object.keys(specs[kind])) if (Object.hasOwn(car, key)) original[key] = car[key];
  Object.assign(car, specs[kind]);
  const v = { root, group, hidden, original, kind };
  vehicles.set(car, v);

  if (kind === 'tank') {
    fit(group, 'hull', model.hull);
    // The driver's sliding lid clears the gun even at full depression.
    fit(group, 'hatch-rim', () => {
      const a=parts();
      a.tube(0x282e21,.366,.046,-.533,1.535,-1.84);
      a.tube(0x10130c,.319,.049,-.533,1.536,-1.84);
      return a.geometry();
    });
    const lid=fit(group, 'driver-hatch', () => {
      const a=parts();
      a.tube(0x59644a,.346,.06,0,0,0);
      a.box(0x2d372f,.19,.04,.055,0,.048,-.19);
      return a.geometry();
    });
    lid.position.set(-.533,1.593,-1.84);
    car.armourDrive.lid=lid;
    v.belts = [-1,1].map(side => {
      const tracks = fit(group, side===1 ? 'tracks-right' : 'tracks', () => model.tread(side), TREADS);
      tracks.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      tracks.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, .52, 0), 3.65);
      const belt = { side, tracks, phase:0 };
      rollTracks(belt,0);
      return belt;
    });
    v.turret = fit(group, 'turret', model.turret);
    v.turret.position.y = 1.65;
    v.gun = fit(v.turret, 'barrel', model.gun);
    v.gun.position.set(0, .34, -1.05);
    v.muzzle = { x: 0, y: 0, z: 0, ready: false, direction:new THREE.Vector3(), breech:new THREE.Vector3() };
    v.recoil = 0;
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
export function bore(car) { return vehicles.get(car)?.muzzle; }

export function kickGun(car,dust) {
  const v=vehicles.get(car);
  if (!v?.gun) return;
  v.recoil=.62;
  const m=v.muzzle, d=m.direction;
  for (let i=0; i<10; i++) {
    const a=2.4*i, spread=1.1+.2*i, speed=4+.65*i;
    dust?.puff?.(m.x,m.y,m.z,.46,2.4+i*.18,.8+.09*i,.54,0xcac5b9,
      d.x*speed+d.z*Math.cos(a)*spread, d.y*speed+Math.sin(a)*spread+.85, d.z*speed-d.x*Math.cos(a)*spread);
  }
}

// Called only after leaving the pursuit pool. Keep the last turret bearing
// on an empty hull, and let the breech finish loading even after an exit.
export function stepArmour(car,dt) {
  if (car.cannonReload>0) car.cannonReload=Math.max(0,car.cannonReload-dt);
  const a=car.gunAim;
  if (!a) return updateVehicle(car,dt);
  return updateVehicle(car,dt,car.x-150*Math.sin(a.yaw),car.z-150*Math.cos(a.yaw),
    car.y+.99+149*Math.tan(a.pitch));
}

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
  const turnDistance=(car.yaw ?? 0)*dt*1.219;
  if (travel || turnDistance) for (const b of v.belts) rollTracks(b,travel+b.side*turnDistance);
  v.recoil=Math.max(0,v.recoil-dt);
  v.gun.position.z=-1.05+.49*Math.min(1,(.62-v.recoil)/.06)*(v.recoil/.62)**2;
  // Police moves before Vehicles syncs the mesh. Use the same YXZ attitude
  // here so a moving or tilted tank still fires from the end of its barrel.
  attitude.setFromEuler(euler.set(car._gp ?? 0, car.heading ?? 0, car._gr ?? 0, 'YXZ'));
  const m = v.muzzle;
  if (Number.isFinite(px) && Number.isFinite(pz)) {
    const rise = Number.isFinite(py) && Number.isFinite(car.y) ? py-car.y : 0;
    target.set(px-car.x, rise + 1, pz-car.z).applyQuaternion(attitude.invert());
    attitude.invert();
    target.y -= v.turret.position.y + v.gun.position.y;
    const delta = Math.atan2(-target.x, -target.z) - v.turret.rotation.y;
    const turn = Math.atan2(Math.sin(delta), Math.cos(delta));
    const move = THREE.MathUtils.clamp(turn, -dt*1.65, dt*1.65);
    v.turret.rotation.y = (v.turret.rotation.y + move) % (2*Math.PI);
    const pitch = Math.atan2(target.y, Math.hypot(target.x, target.z) + v.gun.position.z);
    const desired=THREE.MathUtils.clamp(pitch,-.14,.28);
    v.gun.rotation.x+=THREE.MathUtils.clamp(desired-v.gun.rotation.x,-dt*.62,dt*.62);
    m.ready = Math.abs(turn-move) < .08 && Math.abs(pitch-v.gun.rotation.x) < .08;
  }
  muzzle.set(0, 0, -model.BARREL).applyQuaternion(v.gun.quaternion).add(v.gun.position)
    .applyQuaternion(v.turret.quaternion).add(v.turret.position).applyQuaternion(attitude);
  m.x = car.x + muzzle.x;
  m.y = (car.y ?? 0) + muzzle.y;
  m.z = car.z + muzzle.z;
  m.direction.set(0,0,-1).applyQuaternion(v.gun.quaternion).applyQuaternion(v.turret.quaternion).applyQuaternion(attitude);
  m.breech.copy(m).addScaledVector(m.direction,-model.BARREL);
  return m;
}

export function releaseVehicle(car) {
  const v = vehicles.get(car);
  if (!v) return;
  for (const b of v.belts ?? []) b.tracks.dispose();
  delete car.armourKind;
  delete car.armourDrive;
  delete car.armourTheft;
  delete car.armourZoom;
  delete car.gunAim;
  delete car.cannonReload;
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
