import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { cast, crowdSize, along, across, xAt, zAt, yaw } from '../js/miru-ultra/life/walks.js';
import { observe, move } from '../js/miru-ultra/life/passing.js';
import { hullContains } from '../js/carhull.js';

register(new URL('./three-alias.mjs', import.meta.url));

const dt = 0.05;
const at = (u, v) => ({ x: xAt(u, v), z: zAt(u, v) });
function simulate(seconds, frame, check) {
  const people = cast();
  for (const a of people) a.active = true;
  for (let n = 0; n < seconds / dt; n++) {
    const t = n * dt;
    const context = frame(t);
    move(people, observe(context), t, dt);
    check(people, context, t);
  }
  return people;
}

test('the first approach has a pair, oncoming foot traffic, a cyclist and window visits', () => {
  const pauses = new Set();
  simulate(
    13,
    () => ({}),
    (people, _, t) => {
      const [a, b, oncoming, bike] = people;
      if (t < 6) {
        assert(a.du > 0 && b.du > 0 && oncoming.du < 0 && bike.du < 0);
        assert(Math.abs(a.u - b.u) < 0.6 && Math.abs(a.v - b.v) > 0.78);
        assert(bike.v > oncoming.v && oncoming.v > b.v && a.v < b.v);
      }
      for (const a of people)
        if (a.pause && a.speed < 0.04) {
          assert(Math.abs(a.u - a.shop) < 0.14);
          if (Math.cos(a.heading - yaw(0, a.row)) > 0.98) pauses.add(a.row);
        }
    },
  );
  assert.deepEqual([...pauses].sort(), [-1, 1]);
});

test('eight minutes on the pavement, continuous turnarounds, no bench, table or doorway use', () => {
  const previous = new Map();
  const people = simulate(
    480,
    () => ({}),
    (arr) => {
      const bike = arr.find((a) => a.bike);
      const fx = -Math.sin(bike.heading),
        fz = -Math.cos(bike.heading);
      for (const a of arr) {
        assert(Number.isFinite(a.heading));
        const prev = previous.get(a);
        if (prev) assert(Math.hypot(a.x - prev.x, a.z - prev.z) < 0.21);
        previous.set(a, { x: a.x, z: a.z });
        assert(Math.abs(along(a.x, a.z) - a.u) < 1e-8 && Math.abs(across(a.x, a.z) - a.v) < 1e-8);
        if (a.row > 0) assert(a.u < 79 || a.u > 94);
        else if (a.row < 0) assert(a.v <= -4.98 && (a.u < 86 || a.u > 90));
        else assert(a.v >= -1.52 && a.v <= 3.34);
        for (const b of arr) {
          if (b.id < a.id) assert(Math.hypot(a.u - b.u, a.v - b.v) > 0.64);
        }
        if (a !== bike) {
          const x = a.x - bike.x,
            z = a.z - bike.z;
          const nearest = Math.max(-0.62, Math.min(0.62, x * fx + z * fz));
          assert(Math.hypot(x - fx * nearest, z - fz * nearest) > 0.64);
        }
      }
    },
  );
  assert(people.every((a) => a.stride > (a.bike ? 1100 : 350)));
});

test('a westbound 12.2 m trolleybus passes repeatedly without a collision or a schedule edit', () => {
  const people = simulate(
    200,
    (t) => {
      const u = 186 - ((t * 5.56) % 194);
      const car = Object.freeze({
        ...at(u, -0.995 + u * 0.00346),
        speed: 5.56,
        heading: yaw(-1, -0.00346),
        wid: 2.55,
        len: 12.2,
      });
      return { traffic: { cars: Object.freeze([car]) } };
    },
    (arr, frame) => {
      for (const a of arr) assert(!hullContains(frame.traffic.cars[0], a.x, a.z, 0.41));
    },
  );
  assert(people.every((a) => a.stride > 130));
});

test('walkers and rider go around a standing car, then clear the same section again', () => {
  const car = Object.freeze({ ...at(73, 2.85), speed: 0, heading: yaw(1, 0), wid: 1.8, len: 4.7 });
  let passes = 0;
  simulate(
    145,
    () => ({ peds: { hulls: [car] }, traffic: { cars: [car] } }),
    (arr) => {
      for (const a of arr) {
        assert(!hullContains(car, a.x, a.z, 0.36));
        if (a.bike && a.startU >= 73 && a.u < 73) passes++;
      }
    },
  );
  assert(passes >= 2);
});

test('a player standing on either U-turn leaves the cyclist room to turn earlier', () => {
  for (const u of [46, 139]) {
    const player = Object.freeze({ pos: at(u, 0.77), heading: 0, speed: 0 });
    const people = simulate(
      125,
      () => ({ player }),
      (arr) => {
        const bike = arr.find((a) => a.bike);
        assert(Math.hypot(bike.x - player.pos.x, bike.z - player.pos.z) > 1.1);
        assert(Math.hypot(bike.u - bike.startU, bike.v - bike.startV) < 0.22);
      },
    );
    assert(people.find((a) => a.bike).stride > 330);
  }
});

test('room for the running player, including approaches from behind', () => {
  for (const speed of [5.6, 14])
    simulate(
      124,
      (t) => {
        const pos = at(-32 + ((t * speed) % 252), 0.1);
        return { player: Object.freeze({ pos, speed, heading: yaw(1, 0) }) };
      },
      (arr, { player }) => {
        for (const a of arr) assert(Math.hypot(a.x - player.pos.x, a.z - player.pos.z) > 0.76);
      },
    );
});

test('the local cast yields to ordinary pedestrians on both pavements', () => {
  simulate(
    135,
    (t) => {
      const peds = [-5.2, 6.6, -6.8, 7.2].map((v, i) =>
        Object.freeze({
          ...at(180 - ((t * 1.35 + i * 47) % 177), v),
          heading: yaw(-1, 0),
          speed: 1.35,
          state: 'walk',
        }),
      );
      return { peds: { peds: Object.freeze(peds) } };
    },
    (arr, { peds }) => {
      for (const a of arr) for (const b of peds.peds) assert(Math.hypot(a.x - b.x, a.z - b.z) > 0.69);
    },
  );
});

test('density, climate and daylight cap the same fixed cast', () => {
  assert.equal(crowdSize(14, 0), 0);
  assert(crowdSize(14, 12) < crowdSize(14, 34));
  const day = crowdSize(14, 60);
  assert.equal(day, cast().length);
  assert(crowdSize(20, 60) < day && crowdSize(23, 60) < crowdSize(20, 60));
  assert(crowdSize(14, 60, true) < day && crowdSize(14, 60, false, true) < day);
  assert.equal(new Set(cast().map((a) => a.avatar)).size, day);
});

test('only local models are attached, including the rider, and disposal can be repeated', async (t) => {
  const { Group, Scene, PerspectiveCamera } = await import('three');
  const { dummyScene } = await import('../js/characters/dummy.js');
  const { prepareAvatar, clearPeople, setPeopleReady } = await import('../js/characters/avatars.js');
  const { promenade } = await import('../js/miru-ultra/life/promenade.js');
  t.after(clearPeople);
  for (const a of cast()) {
    const d = dummyScene();
    prepareAvatar({
      id: a.avatar,
      sex: 'm',
      family: 'dummy',
      scene: d.scene,
      mesh: d.mesh,
      material: d.mesh.material,
    });
  }
  setPeopleReady(true);
  const scene = new Scene(),
    group = new Group(),
    camera = new PerspectiveCamera();
  scene.add(group);
  camera.position.set(1257, 222, -569);
  const frame = {
    group,
    scene,
    camera,
    dt,
    world: { walkY: () => 220 },
    settings: { peds: 60 },
    climate: {},
    sky: {},
    peds: { peds: Object.freeze([]) },
  };
  const street = promenade();
  t.after(street.dispose);
  const count = () => group.children.filter((c) => c.name.startsWith('Míru ')).length;
  street.update(frame, 14);
  assert.equal(count(), 12);
  assert(group.children.some((m) => m.isInstancedMesh && m.visible));
  const pair = group.children.find((m) => m.name.startsWith('Míru 0 '));
  street.update(frame, 23.99);
  assert.equal(count(), 2);
  street.update(frame, 0.01);
  assert.equal(pair.parent, group);
  street.update(frame, 14);
  assert.equal(count(), 12);
  assert.equal(pair.parent, group);
  frame.peds.keepOut = { x: 1285, z: -570, r: 6 };
  street.update(frame, 14);
  assert.equal(group.children.length, 0);
  frame.peds.keepOut = null;
  frame.settings.season = 'winter';
  street.update(frame, 14);
  assert(count() > 0 && count() < 12);
  assert(!group.children.some((m) => m.isInstancedMesh));
  camera.position.x = 0;
  street.update(frame, 14);
  assert.equal(group.children.length, 0);
  camera.position.x = 1257;
  street.update(frame, 14);
  street.dispose();
  street.dispose();
  assert.equal(group.children.length, 0);
  assert.deepEqual(scene.children, [group]);
});
