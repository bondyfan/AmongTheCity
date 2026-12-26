import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
register(new URL('./three-alias.mjs', import.meta.url));

const { Scene, Vector3, MeshStandardMaterial } = await import('three');
const { Police } = await import('../js/police.js');
const { CopTargets, copBody } = await import('../js/copfists.js');
const { trace } = await import('../js/foot-trace.js');
const { chunkKey } = await import('../js/geo.js');
const { AIR_CREW, MAX_OFFICERS } = await import('../js/policetune.js');

function pursuit(t, opts = {}) {
  const scene = new Scene(), cars = [], shots = [];
  const city = { scene, walkY: (x, z) => 230 + x * 0.015, ...opts };
  const wanted = { stars: 5 };
  let time = 0, dead = false;
  const police = new Police({
    scene, city, wanted, traffic: { cars: new Set() }, vehicles: {}, cars: () => cars,
    vitals: { down: () => dead, damage() {} }, rnd: () => 0.5,
  });
  t.after(() => police.dispose());
  police.clock = () => time;
  const shooter = police.gunfire.shoot.bind(police.gunfire);
  police.gunfire.shoot = (...args) => {
    const result = shooter(...args);
    if (result !== 'blocked') shots.push({ y: args[1], gunship: !!args[9]?.gunship, time });
    return result;
  };
  const player = { x: 0, z: 0, y: 230, onFoot: true, car: null };
  const tick = (frames = 1) => {
    for (let i = 0; i < frames; i++) {
      time += 1 / 30;
      police.update(1 / 30, player);
    }
  };
  function until(check, limit = 450) {
    for (let i = 0; i < limit && !check(); i++) tick();
    assert.ok(check(), 'condition did not occur by ' + time.toFixed(2) + ' s');
  }
  tick();
  return { scene, city, player, wanted, cars, shots, police, tick, until,
    lift: police.air.units[1], crew: police.officers.out, die() { dead = true; } };
}

test('one armed escort covers a hovering transport, two rope descents and a single ground team', t => {
  const { crew, tick, until, police, city, shots, lift, scene } = pursuit(t);
  const heli = scene.getObjectByName('Police transport');
  const doors = heli.getObjectsByProperty('name', 'Sliding door');
  const ropes = heli.getObjectsByProperty('name', 'Fast rope');
  assert.equal(doors.length, 2);
  assert.equal(ropes.length, 2);
  assert.ok(doors.every(d => d.position.z === 0) && ropes.every(r => !r.visible));
  until(() => lift.drop?.hover);
  const hover = heli.position.clone();
  const beam = scene.getObjectsByProperty('name', 'Searchlight')[1];
  const lit = beam.localToWorld(new Vector3(0, -1, 0));
  assert.ok(lit.distanceTo(new Vector3(hover.x, city.walkY(hover.x, hover.z), hover.z)) < 1e-5);
  until(() => crew.length === 1);
  const first = crew[0], body = first.body, start = first.y;
  assert.ok(first.body.group.getObjectByName('officer-tactical'));
  assert.ok(doors.every(d => d.position.z > 2));
  assert.ok(ropes.every(r => r.visible && r.scale.y < 18));
  until(() => crew.length === 2);
  tick(24);
  assert.ok(crew.every(r => r.state === 'rappel' && r.aimK === 0 && !r.body.servicePistol.visible));
  assert.ok(first.y < start && first.y < crew[1].y && first.y > 232);
  assert.equal(police.blockers.length, 0);
  assert.ok(heli.position.distanceTo(hover) < 1e-6);
  assert.ok(shots.length && shots.every(s => s.gunship));
  for (const r of crew) {
    const rope = ropes[r.slot], anchor = rope.getWorldPosition(new Vector3());
    const tip = rope.localToWorld(new Vector3(0, -1, 0));
    assert.ok(Math.abs(tip.y - city.walkY(tip.x, tip.z)) < 1e-5);
    for (const hand of ['handL', 'handR']) {
      const wrist = r.body.parts[hand].getWorldPosition(new Vector3());
      assert.ok(Math.hypot(wrist.x - anchor.x, wrist.z - anchor.z) < 0.035);
    }
  }
  until(() => crew.every(r => r.state === 'chase'));
  assert.equal(crew[0].body, body);
  assert.equal(police.blockers.length, 2);
  assert.ok(crew.every(r => r.y === city.walkY(r.x, r.z)));
  until(() => lift.delivered);
  assert.ok(ropes.every(r => !r.visible) && doors.every(d => d.position.z === 0));
  assert.ok(shots.some(s => !s.gunship && s.y < 233));
  tick(600);
  assert.equal(police.officers.stats.deployed, 2);
  assert.ok(heli.position.distanceTo(hover) > 20);
});

test('officers are targets on the rope, retain injuries, and a casualty is never deployed again', t => {
  const { crew, tick, until, police, city, lift } = pursuit(t);
  until(() => crew.length === 2);
  tick(27);
  const targets = new CopTargets(police.officers);
  for (const r of crew) {
    const hit = trace(city, { x: r.x, z: r.z + 2, y: r.y + 1.1 }, { x: 0, y: 0, z: -1 }, 3, [], [targets]);
    assert.equal(hit?.object.r, r);
    assert.ok(targets.hurt(hit.object, { by: 'bullet', dmg: r.slot ? 20 : 100, world: city }));
  }
  until(() => lift.delivered);
  assert.equal(crew[0].state, 'down');
  assert.ok(crew[0].body.group.position.y < 231);
  assert.equal(crew[1].state, 'chase');
  assert.equal(crew[1].hp, 80);
  assert.equal(police.officers.dead(lift), 1);
  tick(300);
  assert.equal(police.officers.count(lift), 1);
});

test('both imported police rigs grip a rope and release it before aiming', async t => {
  const { GLTFLoader } = await import('../libs/GLTFLoader.js');
  const { prepareAvatar, clearPeople } = await import('../js/characters/avatars.js');
  const { makeHuman } = await import('../js/characters/human.js');
  const bodies = [];
  for (const id of ['pm03','pf01']) {
    const bytes = readFileSync(new URL('../public/assets/people/avatars/' + id + '.glb', import.meta.url));
    const { scene } = await new GLTFLoader().parseAsync(new Uint8Array(bytes).buffer, '');
    const parts = [];
    scene.traverse(mesh => {
      if (mesh.isSkinnedMesh && !mesh.name.startsWith('far')) {
        parts.push({ mesh, name: mesh.name.startsWith('near_head') ? 'head' : 'body' });
      }
    });
    const av = prepareAvatar({ scene, parts, id, sex:id[1], kind:'police', material:new MeshStandardMaterial() });
    bodies.push(makeHuman(av, { role: 'police' }, { near:true, seed:0.5 }));
  }
  const { crew, tick, until, police, scene } = pursuit(t);
  t.after(clearPeople);
  police.officers.makeBody = () => bodies.shift();
  until(() => crew.length === 2);
  const ropes = scene.getObjectsByProperty('name', 'Fast rope');
  for (let frame = 0; frame < 3; frame++) {
    tick(20);
    for (const r of crew) {
      const anchor = ropes[r.slot].getWorldPosition(new Vector3());
      r.body.pose();
      for (const hand of ['handL', 'handR']) {
        const wrist = r.body.parts[hand].getWorldPosition(new Vector3());
        const gap = Math.hypot(wrist.x - anchor.x, wrist.z - anchor.z);
        assert.ok(gap < 0.035, r.body.avatar.id + ' ' + hand + ' gap ' + gap);
      }
    }
  }
  until(() => crew.every(r => r.aimK > 0.9));
  for (const r of crew) for (const joint of ['elbowL','elbowR']) {
    const { y, z } = r.body.parts[joint].rotation;
    assert.equal(Math.abs(y) + Math.abs(z), 0);
  }
});

test('the approach leads a runner and waits out fast vehicles', t => {
  const { player, crew, lift, tick } = pursuit(t);
  for (let i = 0; i < 350 && crew.length < 2; i++) {
    player.z -= 5.6 / 30;
    tick();
  }
  assert.equal(crew.length, 2);
  assert.ok(lift.z < player.z && Math.abs(lift.x) > 4, JSON.stringify([lift.z,player.z,lift.x]));
  const car = pursuit(t);
  car.player.onFoot = false;
  car.player.car = { x: 0, y: 230, z: 0, speed: 20, heading: 0 };
  for (let i = 0; i < 270; i++) {
    car.player.z = car.player.car.z -= 20 / 30;
    car.tick();
  }
  assert.equal(car.crew.length, 0);
  car.player.car.speed = 0;
  car.until(() => car.crew.length === 2);
});

test('taking cover before deployment or after landing interrupts contact and fire', t => {
  let hidden = false;
  const { lift, until, tick, shots, crew } = pursuit(t, {
    supportY: (x, z) => hidden && Math.hypot(x, z) < 1 ? 235 : 230,
  });
  until(() => lift.drop?.open > 0.35);
  hidden = true;
  tick(60);
  assert.equal(crew.length, 0);
  hidden = false;
  until(() => lift.delivered && shots.some(s => !s.gunship));
  const fired = shots.length;
  hidden = true;
  tick(60);
  assert.equal(shots.length, fired);
  assert.ok(crew.every(r => !r.sees && !r.aimK));
});

test('a full patrol roster leaves exactly two slots for the transport', t => {
  const { police, crew, lift, until, tick, wanted } = pursuit(t);
  const officers = police.officers;
  officers.makeBody = null;
  for (let i = 0; i < MAX_OFFICERS - AIR_CREW; i += 2) {
    assert.equal(officers.deploy({ car:{ x:80, y:230, z:i * 2 } }, 2), 2);
  }
  assert.equal(officers.deploy({ car:{ x:60, y:230, z:0 } }, 2), 0);
  until(() => lift.delivered);
  assert.equal(crew.length, MAX_OFFICERS);
  assert.equal(officers.count(lift), 2);
  wanted.stars = 4;
  tick();
  assert.equal(crew.length, MAX_OFFICERS - AIR_CREW);
});

test('water, overhead cover, unloaded ground and invalid targets prevent deployment', t => {
  const flooded = { water: [{ o: [[-90,-90],[90,-90],[90,90],[-90,90]] }] };
  const cells = new Map();
  for (const x of [-30, 30]) for (const z of [-30, 30]) cells.set(chunkKey(x, z), flooded);
  for (const world of [
    { city: { chunkIndex: cells } }, { supportY: () => 235 }, { walkY: () => NaN },
    { buildingAt: () => true }, { walkY() { throw new Error('loading'); } },
    { terrain: { ready: () => false, heightAt: () => 230 } },
  ]) {
    const { tick, police } = pursuit(t, world);
    tick(420);
    assert.equal(police.officers.stats.deployed, 0);
  }
  const { tick, player, police } = pursuit(t);
  player.lying = true;
  tick(420);
  assert.equal(police.officers.stats.deployed, 0);
});

test('a blocked landing is aborted and a change of heat or death clears ropes and troops', t => {
  const { crew, cars, tick, until, lift, scene, wanted, police, die } = pursuit(t);
  until(() => crew.length === 2);
  const injured = copBody(crew[0]), body = crew[0].body;
  assert.ok(new CopTargets(police.officers).hurt(injured, { by: 'bullet', dmg: 32 }));
  cars.push({ x: crew[0].x, z: crew[0].z, y: 230, len: 5 });
  until(() => lift.drop?.abort);
  until(() => !lift.drop);
  assert.equal(crew.length, 0);
  assert.ok(injured.gone && !body.group.visible);
  assert.equal(police.officers.count(lift), 0);
  assert.ok(scene.getObjectsByProperty('name', 'Fast rope').every(r => !r.visible));
  cars.length = 0;
  until(() => crew.length === 2);
  assert.equal(crew[0].body, body);
  assert.equal(crew[0].hp, 68);
  assert.equal(police.officers.stats.deployed, 2);
  wanted.stars = 4;
  tick();
  assert.equal(crew.length, 0);
  assert.equal(scene.getObjectByName('Police transport'), undefined);
  wanted.stars = 5;
  until(() => crew.length === 2 && crew.every(r => r.state === 'chase'));
  die();
  tick();
  assert.equal(crew.length + police.air.units.length + police.blockers.length, 0);
  assert.equal(scene.getObjectByName('Fast rope'), undefined);
});
