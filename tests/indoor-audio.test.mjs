import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildingPlan, planToWorld } from '../js/interiors.js';
import { pointInPolygon } from '../js/geo.js';
import { toWorld } from '../js/airport-plan.js';
import { PRG, SEZ } from '../js/airport-halls.js';
import { indoorSound, listenerProbe } from '../js/indoor-audio.js';

const tile = JSON.parse(readFileSync(new URL('../public/data/tiles/0_-1.json', import.meta.url)));
const slab = tile.buildings.find(b => b.o[0][0] === 281.8 && b.o[0][1] === -1523.2);
const p = buildingPlan({ ...slab, _id: 7076 }, tile.roads, [], 216);
const flat = p.floors[1].units.find(r => r.door.num === 17);
const { u, v } = flat.door;
const point = (a, b, fi = 1) => {
  const { x, z } = planToWorld(p.fr, a, b, {});
  return [x, p.floors[fi].y, z];
};
const hall = point(u, v + 1.12), living = point(u, v - 2.8);
const pane = point(u - 0.68, v - flat.depth + 1.1);
function fixture() {
  const house = { read: d => ({ hp: 100 }), opening: d => 0 };
  const m = { plan: p, house };
  const interiors = {
    modelAt: (x, z) => pointInPolygon(x, z, p.ring) ? m : null,
    traceImpact() { throw Error('audio should not cast rays'); },
  };
  return { interiors, house };
}

test('Polabiny, Gagarinova: slab, corridor, flat, glass and open stairwell have distinct transmission', () => {
  const world = fixture();
  const corridor = indoorSound(world, ...hall);
  const room = indoorSound(world, ...living);
  const window = indoorSound(world, ...pane);
  const upper = indoorSound(world, ...point(u, v - 2.8, 8));
  const s = p.block.cores[0].shaft;
  const stair = indoorSound(world, ...point((s.u0 + s.u1) / 2, (s.v0 + s.v1) / 2));
  assert.ok(corridor.gain < room.gain && room.gain < window.gain && window.gain < 0.4);
  assert.ok(corridor.hz < room.hz && room.hz < window.hz && window.hz < 1500);
  assert.ok(stair.gain > corridor.gain && upper.gain < room.gain);
  assert.ok(room.inside(living[0], living[1] + 1.6, living[2]));
  assert.ok(!room.inside(living[0], living[1] + p.sH + 1.6, living[2]));
  assert.equal(indoorSound(world, living[0], p.top + 1, living[2]), null);
  assert.equal(indoorSound(world, living[0], p.y0 - 4, living[2]), null);
});

test('one broken pane opens only its own floor and works without the damage extension', () => {
  const world = fixture(), closed = indoorSound(world, ...pane);
  const [wx, wy, wz] = point(u - 0.68, v - flat.depth - 0.4);
  world.interiors.brokenWindowNear = (x, y, z, r) =>
    Math.hypot(x - wx, Math.max(0, Math.abs(y - wy - 1.6) - 0.75), z - wz) <= r;
  const open = indoorSound(world, ...pane);
  assert.ok(open.gain > 2 * closed.gain && open.hz > 3 * closed.hz);
  assert.ok(indoorSound(world, pane[0], pane[1] + p.sH, pane[2]).gain < closed.gain);
  assert.ok(indoorSound(world, ...living).gain < closed.gain);
});

test('animated street and flat doors couple to the hallway, broken leaves stay open', () => {
  const world = fixture();
  const d = p.floors[0].doors.find(d => d.entry);
  const entry = point(d.u, d.v + 1.1, 0);
  const closed = indoorSound(world, ...entry);
  const quiet = indoorSound(world, ...hall);
  world.house.opening = door => door === d ? 0.5 : 0;
  const half = indoorSound(world, ...entry);
  world.house.opening = door => door === d ? 1 : 0;
  const full = indoorSound(world, ...entry);
  assert.ok(closed.gain < half.gain && half.gain < full.gain && full.hz > 4000);
  assert.equal(indoorSound(world, ...hall).gain, quiet.gain);
  world.house.opening = door => door === flat.door ? 1 : 0;
  assert.ok(indoorSound(world, ...hall).gain > quiet.gain);
  world.house.read = door => ({ hp: door === d ? 0 : 100 });
  assert.equal(indoorSound(world, ...entry).gain, full.gain);
});

test('teleports and vehicle changes invalidate the probe, stationary doors are polled at a bounded rate', () => {
  const world = fixture(), sample = listenerProbe();
  const outside = point(u, -15);
  const a = sample(world, ...hall, 0);
  world.house.opening = () => 1;
  for (let t = 1; t < 80; t++) assert.equal(sample(world, ...hall, t), a);
  assert.ok(sample(world, ...hall, 81).gain > a.gain);
  assert.equal(sample(world, ...outside, 82), null);
  assert.ok(sample(world, ...hall, 83));
  assert.equal(sample(null, ...hall, 84), null);
  assert.ok(sample(world, ...hall, 85));
});

test('shop shutters, terminal doors, concourse entrances and enclosed station passages', () => {
  const store = { base: 20, site: { floor: 1 }, doorX: 0, doorZ: 5, doorK: 0,
    f: { o: [[0, 0], [20, 0], [20, 20], [0, 20]] } };
  const world = { stores: { at: () => store, lid: () => 25 } };
  const shut = indoorSound(world, 1, 21, 5);
  store.doorK = 1;
  assert.ok(indoorSound(world, 1, 21, 5).gain > shut.gain * 3);
  assert.equal(indoorSound(world, 1, 25, 5), null);
  const door = { u: 5, v: -25.3, k: 0 }, pt = toWorld(5, -24);
  const airport = { covered: () => true, floor: () => 20, lid: () => 30, terminal: { doors: [door] } };
  const quiet = indoorSound({ airport }, pt.x, 20, pt.z);
  door.k = 1;
  assert.ok(indoorSound({ airport }, pt.x, 20, pt.z).hz > quiet.hz * 4);
  assert.equal(indoorSound({ airport }, pt.x, 35, pt.z), null);
  airport.concourse = { covered: () => true };
  for (const hall of [PRG, SEZ]) {
    const [x, z] = hall.point(0, hall.front - 1);
    assert.ok(indoorSound({ airport }, x, 20, z).gain > 0.6);
  }
  const stationPassages = { covered: () => true, inside: (x, z, y) => y < 5 };
  assert.equal(indoorSound({ stationPassages }, 0, 10, 0), null);
  assert.ok(indoorSound({ stationPassages }, 0, 1, 0).gain < 0.2);
});

test('the street glides both ways without moving game volume or the cabin filter', async () => {
  const { initAudio, setListener, audioGraph, setVolume } = await import('../js/audio.js');
  const param = () => ({ value: 1, events: [], setTargetAtTime(value, t, tau) { this.events.push([value, t, tau]); } });
  class AudioContext {
    state = 'running';
    sampleRate = 48000;
    currentTime = 0;
    destination = {};
    createGain() { return { gain: param(), connect(node) { this.next = node; } }; }
    createBiquadFilter() { return { ...this.createGain(), Q: param(), frequency: param() }; }
  }
  const previous = globalThis.window;
  try {
    globalThis.window = { AudioContext };
    initAudio();
    const { ctx, master, dry, exterior } = audioGraph();
    assert.equal(exterior.next.next, master);
    const inside = indoorSound(fixture(), ...living);
    for (const [t, space] of [[0, inside], [0.01, inside], [0.03, null], [0.06, inside], [1, null]]) {
      ctx.currentTime = t;
      setListener(0, 0, 0, -1, space);
    }
    const freq = exterior.frequency.events, gain = exterior.next.gain.events;
    assert.deepEqual(freq.map(e => e[0]), [inside.hz, 24000, inside.hz, 24000]);
    assert.deepEqual(gain.map(e => e[0]), [inside.gain, 1, inside.gain, 1]);
    assert.ok([...freq, ...gain].every(e => e[2] > 0));
    assert.deepEqual(master.next.frequency.events, []);
    assert.deepEqual(master.gain.events, []);
    assert.deepEqual(dry.gain.events, []);
    setVolume(0);
    assert.equal(master.gain.events[0][0], 0);
    assert.equal(dry.gain.events[0][0], 0);
  } finally {
    if (previous === undefined) delete globalThis.window;
    else globalThis.window = previous;
  }
});
