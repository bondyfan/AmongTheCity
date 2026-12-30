import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import './car-canvas.mjs';
import { MOVES } from '../js/fightmoves.js';
import { Armory } from '../js/armory.js';

register(new URL('./three-alias.mjs', import.meta.url));
const THREE = await import('three');
const { FirstPerson, FootView, indoorSpace, underEntrance } = await import('../js/first-person/view.js');
const { extension } = await import('../js/first-person/indoor.js');
const { PistolLens } = await import('../js/first-person/pistol-focus.js');
const { attachCabin, detachCabin, eyeAnchor, CAR_KINDS } = await import('../js/vehicles.js');

function fixture() {
  const view = new FirstPerson(),
    scene = new THREE.Scene(),
    camera = new THREE.PerspectiveCamera(75, 1.7, 0.075, 100);
  const player = { speed: 0, walkT: 0, _cit: { look: { skin: 0xbba888, jacket: 0x112535 }, headTop: 1.75 } };
  const interiors = { visit: {}, traceImpact: () => null };
  const combat = { stance: false, _blocking: false },
    foot = { arms: new Armory() };
  function step(inside = true, car = null, seat = null, dt = 1 / 60) {
    view.step(dt, scene, camera, player, car, seat, inside, interiors, combat, foot);
    scene.updateMatrixWorld();
    view.root.traverse((m) => assert.ok(m.matrixWorld.elements.every(Number.isFinite), m.name));
  }
  return { view, scene, camera, player, step, combat, foot, interiors };
}

test('one rig, all car kinds, both locks, sloping and flat steering rims', () => {
  const { step, scene, view } = fixture();
  const variants = new Set();
  for (const kind of [...CAR_KINDS, 'roadster', 'semi', 'trolleybus']) {
    const car = { kind, color: 0x2f4f72, mesh: new THREE.Group() };
    scene.add(car.mesh);
    const cabin = attachCabin(car),
      wheel = cabin.userData.steering;
    const { path, type } = wheel.geometry.userData.grip;
    variants.add(type);
    const seat = { ...eyeAnchor(car), driver: true };
    for (let i = 0; i < 100; i++) {
      wheel.rotation.z = 6.82 * Math.sin((i * Math.PI) / 44);
      step(false, car, seat);
      assert.equal(view.root.parent, cabin);
      for (const { hand } of view.rig.arms) {
        const q = hand.position.clone().sub(wheel.position).applyQuaternion(wheel.quaternion.clone().invert());
        let near = Infinity;
        for (let j = 0; j < path.length; j += 2)
          near = Math.min(near, Math.hypot(path[j] - q.x, path[j + 1] - q.y, q.z));
        assert.ok(near < 0.032, kind + ' lost contact ' + near);
        assert.ok(hand.position.z < seat.z - 0.18, kind);
      }
    }
    const passenger = eyeAnchor(car, 1);
    step(false, car, passenger);
    for (const { hand } of view.rig.arms) assert.ok(Math.abs(hand.position.x - passenger.x) < 0.14);
    detachCabin(car);
    step(false);
    assert.equal(view.root.parent, null);
    scene.remove(car.mesh);
  }
  assert.equal(variants.size, 3);
});

test('both hands stay finite through idle, walking, blocking, local and remote knocks, and switching views', () => {
  const { step, view, interiors, player, combat } = fixture();
  step(false);
  assert.equal(view.rig, undefined);
  step();
  const [left, right] = view.rig.arms;
  const start = right.hand.position.clone();
  assert.equal(view.root.children.length, 6);
  assert.equal(left.hand.geometry, right.hand.geometry);
  assert.ok(right.hand.geometry.index.count < 12000);
  for (const attr of right.hand.geometry.morphAttributes.position) assert.ok(attr.array.every(Number.isFinite));
  interiors.visit.house = { response: { t: 0.163, remote: true } };
  step();
  assert.equal(right.hand.position.z, start.z);
  interiors.visit.house.response.remote = false;
  step();
  assert.ok(right.hand.position.z < start.z - 0.15);
  interiors.visit.house.response = null;
  player.speed = 2;
  for (let i = 0; i < 32; i++) {
    player.walkT = i * 0.25;
    step();
  }
  assert.notEqual(left.hand.position.z, right.hand.position.z);
  combat._blocking = combat.stance = true;
  for (let i = 0; i < 30; i++) step();
  assert.ok(right.hand.position.y > -0.09);
  assert.ok(right.hand.morphTargetInfluences[0] > 0.98);
  step(false);
  assert.equal(view.root.parent, null);
  step();
  assert.equal(view.rig.arms[1], right);
});

test('the striking hand peaks in the recorded hit window, retracts at cover and releases on interruption', () => {
  const { step, view, interiors, combat } = fixture();
  for (const move of Object.values(MOVES)) {
    Object.assign(combat, { move: move.key, _move: move, _t0: 1, now: 1, stance: true });
    const side = move.hand === 'L' ? -1 : 1;
    assert.equal(extension(combat, side), 0);
    combat.now += (move.open + 0.03) / move.speed;
    assert.equal(extension(combat, side), ['kick','pushKick','carKick'].includes(move.key) ? 0 : 1);
    assert.equal(extension(combat, -side), 0);
    step();
    combat.now = 1 + move.end / move.speed;
    assert.equal(extension(combat, side), 0);
  }
  combat.now = 1 + 0.2 / MOVES.jab.speed;
  combat._move = MOVES.jab;
  combat.move = 'jab';
  interiors.traceImpact = () => ({ distance: 0.29 });
  step();
  assert.ok(view.rig.arms[0].hand.position.length() < 0.29);
  combat.move = null;
  assert.equal(extension(combat, -1), 0);
});

test('weapon poses follow the existing draw and reload without changing the inventory or leaving a second model', () => {
  const { step, foot, view } = fixture();
  for (const slot of [1, 2, 1]) {
    const a = foot.arms;
    a.equip(slot);
    a.ammo.rounds--;
    a.startReload();
    for (let i = 0; i < 90; i++) {
      a.step(1 / 45, { aim: true });
      const rounds = a.ammo.rounds,
        reload = a.reload;
      step();
      assert.equal(view.root.children.length, 7);
      assert.equal(a.ammo.rounds, rounds);
      assert.equal(a.reload, reload);
    }
    a.equip(0);
    step();
    assert.equal(view.root.children.length, 6);
  }
});

test('pistol sights settle below the centre ray while walking and the slide cycles independently', () => {
  const { step, view, player, foot, camera } = fixture();
  const { arms } = foot;
  player.speed = 2.5;
  camera.position.set(80, 11, -60);
  camera.rotation.set(-.2, 1, 0, 'YXZ');
  camera.updateMatrixWorld();
  const aim = camera.getWorldDirection(new THREE.Vector3());
  for (const slot of [1, 11, 12, 13]) {
    arms.equip(slot);
    arms.step(1, { aim: true });
    step();
    const { moving, root, tip, sight } = view.indoor.model;
    const frame = root.getObjectByName('Frame');
    assert.ok(frame.material.roughness > moving.material.roughness);
    assert.ok(frame.material.metalness < moving.material.metalness);
    const bounds = new THREE.Box3().setFromBufferAttribute(moving.geometry.attributes.position);
    assert.ok(bounds.max.x - bounds.min.x < .039);
    assert.ok(Math.abs(bounds.max.y - sight) < .0005);
    for (let i = 0; i < 80; i++) {
      player.walkT += .13;
      step();
      const top = new THREE.Vector3(0, sight, tip.position.z).applyMatrix4(root.matrixWorld).applyMatrix4(camera.matrixWorldInverse);
      assert.ok(Math.abs(top.x) < .0015 && top.y < 0 && top.y > -.005);
      assert.ok(top.z < -.63 && top.z > -.78);
      assert.ok(view.indoor.pistolFocus > .4 && view.indoor.pistolFocus < .5);
    }
    assert.equal(arms.step(1 / 60, { aim: true, pressed: true }), 'shot');
    const muzzle = tip.position.clone();
    step();
    assert.equal(view.indoor.pistolFocus, 1);
    assert.ok(moving.position.z > 0);
    assert.ok(tip.position.equals(muzzle));
    assert.ok(camera.getWorldDirection(new THREE.Vector3()).equals(aim));
    assert.equal(arms.ammo.rounds, arms.gun.mag - 1);
  }
});

test('pistol focus releases at cover, on reload, at rest and on a change of view or weapon', () => {
  const { step, view, foot, interiors } = fixture();
  const a = foot.arms;
  a.equip(1);
  a.step(1, {});
  step();
  assert.equal(view.indoor.pistolFocus, 0);
  a.step(1, { aim: true });
  step();
  assert.ok(view.indoor.pistolFocus > .4);
  interiors.traceImpact = () => ({ distance: .22 });
  step();
  assert.equal(view.indoor.pistolFocus, 0);
  interiors.traceImpact = () => null;
  a.ammo.rounds--;
  a.startReload();
  a.step(a.gun.reload / 2, { aim: true });
  step(true, null, null, .5);
  assert.equal(view.indoor.pistolFocus, 0);
  a.step(1, { aim: true });
  step();
  assert.ok(view.indoor.pistolFocus > .4);
  step(false);
  assert.equal(view.indoor.pistolFocus, 0);
  for (const slot of [2, 0]) {
    a.equip(slot);
    a.step(1, { aim: true });
    step();
    assert.equal(view.indoor.pistolFocus, 0);
  }
});

test('a live pistol shot drives the focus pulse from the hip, an empty trigger does not', () => {
  const { step, view, foot } = fixture();
  const a = foot.arms;
  for (const slot of [1, 11, 12, 13]) {
    a.equip(slot);
    a.step(1, {});
    assert.equal(a.step(1 / 60, { pressed: true }), 'shot');
    step();
    assert.equal(view.indoor.pistolFocus, 1);
    a.step(.2, {});
    step();
    assert.ok(view.indoor.pistolFocus > .3 && view.indoor.pistolFocus < 1);
    a.step(.4, {});
    step();
    assert.equal(view.indoor.pistolFocus, 0);
    a.ammo.reserve = a.ammo.rounds = 0;
    assert.equal(a.step(1 / 60, { pressed: true }), 'empty');
    step();
    assert.equal(view.indoor.pistolFocus, 0);
  }
});

test('pistol metering keeps one frame of focus history, resets after holstering and follows resolution', () => {
  const calls = [];
  const post = {
    rtScene: { width: 1920, height: 1080 }, _blank: new THREE.Texture(),
    compositeMat: { uniforms: {} },
    _pass(material, target) { calls.push([material, target]); },
  };
  const lens = new PistolLens(post);
  lens.render(post, post.compositeMat, 1 / 60);
  const first = lens.plane;
  assert.equal(first.width * first.height, 1);
  assert.deepEqual(calls, [[post.compositeMat, lens.lit], [lens.meter, first], [lens.resolve, null]]);
  assert.equal(lens.meter.uniforms.uHistory.value, 0);
  post.rtScene.width = 1280;
  lens.render(post, post.compositeMat, 1 / 60);
  assert.equal(lens.lit.width, 1280);
  assert.notEqual(first, lens.plane);
  assert.equal(lens.meter.uniforms.tPlane.value, first.texture);
  assert.equal(lens.resolve.uniforms.tPlane.value, lens.plane.texture);
  assert.ok(lens.meter.uniforms.uHistory.value > 0 && lens.meter.uniforms.uHistory.value < 1);
  lens.reset();
  lens.render(post, post.compositeMat, 1 / 60);
  assert.equal(lens.meter.uniforms.uHistory.value, 0);
  assert.equal(lens.meter.uniforms.tPlane.value, post._blank);
  lens.dispose();
});

test('the local muzzle follows the camera and withdraws at cover without moving the camera aim', () => {
  const { step, view, foot, camera, interiors } = fixture();
  camera.position.set(13, 1.55, -4);
  camera.rotation.set(-0.2, 1.2, 0, 'YXZ');
  const q = camera.quaternion.clone();
  for (const slot of [1, 2]) {
    foot.arms.equip(slot);
    for (let i = 0; i < 50; i++) {
      foot.arms.step(1 / 60, { aim: true });
      step();
    }
    const tip = view.indoor.model.tip.getWorldPosition(new THREE.Vector3());
    assert.ok(view.indoor.muzzle(camera).distanceTo(tip) < 1e-6);
    interiors.traceImpact = () => ({ distance: 0.23 });
    step();
    assert.equal(view.indoor.muzzle(camera), null);
    assert.ok(view.indoor.model.tip.getWorldPosition(tip).distanceTo(camera.position) < 0.23);
    assert.ok(q.equals(camera.quaternion));
    interiors.traceImpact = () => null;
  }
});

test('C switches on the run and overrides the automatic view for just one visit', () => {
  const view = new FootView();
  for (const outside of [false, true]) {
    assert.equal(view.update(false), outside);
    view.toggle();
    for (let i = 0; i < 80; i++) assert.equal(view.update(false), !outside);
    assert.equal(view.update(true), true);
    view.toggle();
    for (let i = 0; i < 80; i++) assert.equal(view.update(true), false);
    view.toggle();
    assert.equal(view.update(true), true);
    view.toggle();
    assert.equal(view.update(false), !outside);
    assert.equal(view.update(true), true);
    assert.equal(view.update(false), !outside);
  }
});

test('automatic interior view excludes rooftops and returns on entering a shop', () => {
  const player = { pos: { x: 1, z: 2 }, y: 1 };
  const world = { interiors: { visit: {}, modelAt: () => ({ plan: { y0: 0, top: 9 } }) } };
  assert.ok(indoorSpace(world, player));
  player.y = 10;
  assert.ok(!indoorSpace(world, player));
  world.stores = { covered: () => true };
  assert.ok(indoorSpace(world, player));
});

test('switching back in a lobby keeps a chase camera below the canopy even at an angled entry', () => {
  const house = {
    fi: 0,
    floor: { y: 120, h: 2.67 },
    p: { block: { entrances: [{ x: 8, z: 9, nx: 0.6, nz: -0.8, w: 1.8 }] } },
  };
  assert.ok(underEntrance(house, 8.9, 122.6, 7.8) < 122.2);
  assert.equal(underEntrance(house, 8.9, 121.7, 7.8), 121.7);
  assert.equal(underEntrance(house, 6.8, 122.6, 10.6), 122.6);
  assert.equal(underEntrance(house, 14, 122.6, 9), 122.6);
  house.fi = 1;
  assert.equal(underEntrance(house, 8.9, 125.6, 7.8), 125.6);
});

test('a sprint alternates the leading arm and folds the fingers more than walking', () => {
  const { step, view, player } = fixture();
  player.speed = 2;
  for (let i = 0; i < 30; i++) step();
  const [left, right] = view.rig.arms;
  const walk = left.hand.morphTargetInfluences[0];
  player.speed = 12;
  player.walkT = Math.PI / 2;
  for (let i = 0; i < 30; i++) step();
  assert.ok(left.hand.morphTargetInfluences[0] > walk + 0.25);
  assert.ok(right.hand.position.y > left.hand.position.y + 0.09);
  player.walkT += Math.PI;
  step();
  assert.ok(left.hand.position.y > right.hand.position.y + 0.09);
  assert.ok(left.hand.position.z < right.hand.position.z - 0.14);
});

test('turning the head leaves a trolley grip on its actual handle and a local lever follows the hinge', () => {
  const { step, view, camera, interiors } = fixture();
  const carry = new THREE.Group();
  carry.kind = 'trolley';
  carry.position.set(1, 0, 1.1);
  camera.position.set(1, 1.55, 2);
  interiors.world = { stores: { here: true, carry } };
  const world = new THREE.Vector3();
  for (const yaw of [-1, 0, 1]) {
    camera.rotation.set(-0.42, yaw, 0, 'YXZ');
    step();
    for (const { hand, side } of view.rig.arms) {
      hand.getWorldPosition(world);
      assert.ok(world.distanceTo(new THREE.Vector3(1 + side * 0.169, 1.0525, 1.4725)) < 1e-6);
    }
  }
  interiors.world.stores.here = false;
  camera.rotation.set(0, 0, 0);
  const d = {},
    grip = { x: 1.19, y: 1.06, z: 1.62, yaw: 0, hx: 0.09, hy: 0.02 };
  interiors.visit.house = { solids: [{ target: { d }, grip }] };
  view.indoor.reachFor(d);
  for (let i = 0; i < 8; i++) step();
  const hand = view.rig.arms[1].hand;
  assert.ok(hand.getWorldPosition(world).distanceTo(grip) < 1e-5);
  grip.z -= 0.09;
  step();
  assert.ok(hand.getWorldPosition(world).distanceTo(grip) < 1e-5);
});

test('bike, helm, swim and train views track their carrier and release the seated model', async () => {
  const { Travel } = await import('../js/first-person/travel.js');
  const { types } = await import('../js/boating/models.js');
  const { view, scene, camera, player, interiors, combat, foot, step } = fixture();
  const travel = new Travel();
  player.pos = { x: 8, z: 11 };
  player.mesh = new THREE.Group();
  player.heading = -1;
  player.y = 5;
  function ride(water, seated = false) {
    assert.ok(travel.select(player, water, seated));
    travel.frame(camera, player, player.heading, 0.26);
    view.step(1 / 60, scene, camera, player, null, null, true, interiors, combat, foot, travel);
    scene.updateMatrixWorld();
    assert.ok(camera.position.toArray().every(Number.isFinite));
    view.root.traverse((m) => assert.ok(m.matrixWorld.elements.every(Number.isFinite)));
  }
  for (const type of [0, 1, 2]) {
    player.bike = {
      type,
      x: 3,
      y: 5,
      z: 9,
      roll: 0.1,
      heading: 0.8,
      pitch: -0.03,
      stand: 0.2,
      steer: 0,
      scale: 0.92,
    };
    ride();
    const hand = view.rig.arms[0].hand;
    const pos = hand.position.clone();
    player.bike.steer = 0.43;
    ride();
    assert.ok(pos.distanceTo(hand.position) > 0.05);
    assert.equal(view.root.children.length, 6);
  }
  player.bike = null;
  for (const type of types) {
    const mesh = new THREE.Group();
    mesh.position.set(45, 12, 8);
    mesh.rotation.set(0.013, -1, 0.05);
    ride({ ride: { type, mesh, heading: -1 } });
    const [x, y, z] = type.seat;
    const hub = new THREE.Vector3(x, y + 0.315, z - 0.35);
    for (const arm of view.rig.arms) assert.ok(Math.abs(arm.hand.position.distanceTo(hub) - 0.164) < 0.001);
    assert.equal(view.root.children.length, 7);
  }
  const swim = { phase: 0, effort: 1 };
  ride({ swim });
  const [left, right] = view.rig.arms;
  assert.ok(left.hand.position.z > right.hand.position.z);
  swim.phase = Math.PI;
  ride({ swim });
  assert.ok(left.hand.position.z < right.hand.position.z);
  assert.equal(view.root.children.length, 6);
  player.mesh.position.y = player.y - 0.425;
  ride(null, true);
  assert.ok(Math.abs(camera.position.y - (player.mesh.position.y + 1.55)) < 1e-6);
  assert.equal(view.root.children.length, 7);
  travel.reset();
  step();
  assert.equal(view.root.children.length, 6);
  assert.equal(view.body.mesh.parent, null);
});
