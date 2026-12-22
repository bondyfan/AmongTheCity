import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';

register(new URL('./three-alias.mjs', import.meta.url));
const THREE = await import('three');
const { equipVehicle, updateVehicle, releaseVehicle, equipOfficer } = await import('../js/police-gear.js');
const { makeCitizen } = await import('../js/citizen.js');
const { Vehicles, setCarLod } = await import('../js/vehicles.js');
const { Traffic } = await import('../js/traffic.js');
await import('./car-canvas.mjs');

function patrol(t) {
  const vehicles = new Vehicles(new THREE.Scene());
  const traffic = new Traffic({ roads: [], signals: [], onTileLoaded() {} }, vehicles);
  const car = traffic.spawnPatrol(0, 0, 0);
  t.after(() => {
    traffic.setSiren(car, false);
    releaseVehicle(car);
    vehicles.remove(car);
  });
  return { car, traffic, vehicles };
}

test('a station patrol settles on the kerb and stays there when the player jumps', t => {
  const { car, vehicles } = patrol(t);
  const kerb = 220.2;
  vehicles.world = {
    terrain: { ready: () => true, heightAt: () => 220 },
    surfaceY: (x, z, near) => ({ road: true, y: near > kerb + 1 ? kerb + 4 : kerb }),
  };
  vehicles.focus = { x: 2, y: kerb, z: 0 };
  for (const height of [0, .6, 1.25, 1.8, 1.25, .6, 0]) {
    vehicles.focus.y = kerb + height;
    vehicles.update(1 / 60);
    assert.equal(car.y, kerb);
    assert.equal(car.mesh.position.y, kerb);
  }
});

test('patrol and meshless simulations need no extra resources', t => {
  const { car } = patrol(t);
  const original = [...car.mesh.children];
  equipVehicle(car, 'patrol');
  assert.deepEqual(car.mesh.children, original);
  for (const empty of [null, {}, { mesh: {} }, { mesh: new THREE.Group() }]) {
    equipVehicle(empty, 'tank');
    assert.equal(updateVehicle(empty, .1, 0, 10), null);
    releaseVehicle(empty);
    equipOfficer(empty, 'army');
    assert.equal(empty?.mass, undefined);
  }
});

test('both armoured carriers replace even far and instanced parts, restore a patrol on release', t => {
  const { car, vehicles, traffic } = patrol(t);
  const root = car.mesh, original = [...root.children], { len, wid } = car;
  for (const kind of ['tactical', 'army']) {
    equipVehicle(car, kind);
    equipVehicle(car, kind);
    const model = root.getObjectByName('police-'+kind);
    assert.ok(model && car.mass > 3 && car.len > len && car.wid > wid);
    const bounds = new THREE.Box3().setFromObject(model);
    assert.ok(bounds.max.z < car.len/2+.01 && bounds.min.z > -car.len/2-.01);
    assert.ok(bounds.max.x < car.wid/2+.01 && Math.abs(bounds.min.y) < .01);
    for (const far of [true, false]) {
      setCarLod(root, far);
      const visible = [];
      root.traverseVisible(o => visible.push(o));
      assert.ok(visible.includes(model));
      assert.ok(!original.some(o => visible.includes(o)));
      assert.ok(!root.userData.members.some(m => visible.includes(m.node)));
    }
    car.speed = 8;
    traffic.setSiren(car, true);
    traffic._tickSirens(.01);
    vehicles.update(.02);
    assert.equal(updateVehicle(car, .02, 0, -30), null);
    assert.ok(model.getObjectByName('tyre').rotation.x < 0);
    if (kind === 'tactical') assert.ok(model.children.some(m => m.material === car._cop.l.material));
    releaseVehicle(car);
    releaseVehicle(car);
    assert.deepEqual(root.children, original);
    assert.equal(car.len, len);
    assert.equal(car.wid, wid);
    assert.equal('mass' in car, false);
  }
});

test('tank rolls its belts, respects turret slew and reports the rendered muzzle on a slope', t => {
  const { car, vehicles } = patrol(t);
  equipVehicle(car, 'tank');
  const tracks = car.mesh.getObjectByName('tracks');
  const barrel = car.mesh.getObjectByName('barrel');
  let disposed = 0;
  tracks.addEventListener('dispose', () => disposed++);
  const before = tracks.instanceMatrix.version;
  Object.assign(car, { x: 104.5, y: 207.8, z: -132, _gp: .048, _gr: -.025, speed: 5, heading: -.7 });
  const point = [car.x-45, car.z+19, car.y+3];
  assert.equal(updateVehicle(car, .01, ...point).ready, false);
  assert.ok(tracks.instanceMatrix.version > before);
  for (let i=0; i<100; i++) updateVehicle(car, .02, ...point);
  const m = updateVehicle(car, .02, ...point);
  assert.ok(m.ready);
  vehicles.update(.02);
  barrel.geometry.computeBoundingBox();
  const tip = barrel.localToWorld(new THREE.Vector3(0, 0, barrel.geometry.boundingBox.min.z));
  const axis = tip.clone().sub(barrel.getWorldPosition(new THREE.Vector3())).normalize();
  const target = new THREE.Vector3(point[0], point[2]+1, point[1]);
  assert.ok(axis.angleTo(target.sub(tip)) < .001);
  assert.ok(tip.distanceTo(m) < .001);
  releaseVehicle(car);
  assert.equal(disposed, 1);
  assert.equal(updateVehicle(car, .1, ...point), null);
});

function checkUniform(body) {
  const { cluster: base, handR } = body.parts;
  const { material, geometry } = base;
  const pistol = new THREE.Group();
  handR.add(pistol);
  body.setLod('far');
  equipOfficer(body, 'tactical');
  equipOfficer(body, 'tactical');
  const gear = base.getObjectByName('officer-tactical');
  assert.ok(gear?.isSkinnedMesh && gear.skeleton === base.skeleton);
  assert.equal(base.userData.force, false);
  assert.equal(base.visible, true);
  assert.ok(base.material !== material);
  assert.equal(gear.geometry.attributes.skinIndex.count, gear.geometry.attributes.position.count);
  const bones = new Set(gear.geometry.attributes.skinIndex.array.filter((_,i) => i%4 === 0));
  assert.equal(bones.size, 2);
  assert.ok(Math.max(...bones) < base.skeleton.bones.length);
  equipOfficer(body, 'army');
  assert.equal(gear.parent, null);
  const army = base.getObjectByName('officer-army');
  equipOfficer(body, 'tank');
  assert.ok(army && army.parent === base);
  equipOfficer(body, 'patrol');
  assert.equal(army.parent, null);
  assert.equal(base.userData.force, true);
  assert.ok(base.material === material && base.geometry === geometry);
  assert.ok(pistol.parent === handR);
  assert.equal(base.getObjectByName('officer-tactical'), undefined);
  body.dispose();
}

test('pooled procedural officers keep the pistol when changing outfits', () => {
  for (const archetype of ['m30', 'f30']) checkUniform(makeCitizen({ role: 'police', archetype }));
});

test('real male and female police avatars keep their own skin and skeleton after reuse', async () => {
  const { GLTFLoader } = await import('../libs/GLTFLoader.js');
  const { prepareAvatar, clearPeople } = await import('../js/characters/avatars.js');
  const { makeHuman } = await import('../js/characters/human.js');
  for (const id of ['pm03','pf01']) {
    const bytes = readFileSync(new URL('../public/assets/people/avatars/'+id+'.glb', import.meta.url));
    const { scene } = await new GLTFLoader().parseAsync(new Uint8Array(bytes).buffer, '');
    const parts = [];
    scene.traverse(mesh => {
      if (!mesh.isSkinnedMesh || mesh.name.startsWith('far')) return;
      parts.push({ mesh, name: mesh.name.startsWith('near_head') ? 'head' : 'body' });
    });
    const avatar = prepareAvatar({ scene, parts, id, sex:id[1], material:new THREE.MeshStandardMaterial() });
    checkUniform(makeHuman(avatar, { role: 'police' }, { near:true }));
  }
  clearPeople();
});

test('bullets hit the actual armour above the former patrol roof, even at far LOD', async t => {
  const { traceCar } = await import('../js/shot-car.js');
  const { car } = patrol(t);
  const from = new THREE.Vector3(8, 1.94, 0), dir = new THREE.Vector3(-1, 0, 0);
  for (const kind of ['tank', 'army', 'tactical']) {
    equipVehicle(car, kind);
    for (const far of [false, true]) {
      setCarLod(car.mesh, far);
      const hit = traceCar(car, from, dir, 20);
      assert.equal(hit?.material, 'metal', kind);
      assert.ok(car.armourModel.getObjectById(hit.anchor.id));
    }
    releaseVehicle(car);
    assert.ok(!car.armourModel);
    assert.ok(!traceCar(car, from, dir, 20));
  }
});

test('the patrol halo follows the lit lamp and stops with the siren', t => {
  const { car, traffic } = patrol(t);
  const bar = car._cop;
  assert.equal(bar.glow, undefined);
  traffic.setSiren(car, true);
  traffic._tickSirens(.01);
  const halo = bar.glow;
  assert.ok(halo.visible && halo.material.depthTest && !halo.material.depthWrite);
  assert.equal(halo.position.x, bar.l.position.x);
  traffic._tickSirens(.25);
  assert.equal(halo.position.x, bar.r.position.x);
  traffic.setSiren(car, false);
  assert.equal(halo.visible, false);
  traffic.setSiren(car, true);
  traffic._tickSirens(.51);
  assert.equal(bar.glow, halo);
  assert.ok(halo.visible);
});
