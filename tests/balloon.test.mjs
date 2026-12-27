import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { register } from 'node:module';

register(new URL('./three-alias.mjs', import.meta.url));
const T = await import('three');
const { BalloonSky } = await import('../js/balloon/index.js');
const { routes, plan, position, crossingHour, crossing, flightLevel, halfFlight, lift, range } =
  await import('../js/balloon/flight.js');
const { Terrain } = await import('../js/terrain.js');
const { Canopy } = await import('../js/canopy.js');
const { heightsFromBytes } = await import('../js/mapgrid.js');
const { decodeMap } = await import('../js/mapcodec.js');
const { REGIONS } = await import('../js/regions.js');
const { DAY_LENGTH } = await import('../js/config.js');
const { sampleClimate, sunHeight } = await import('../js/climate.js');
const { RUNWAY } = await import('../js/airport-plan.js');
const { LKPR_12_30 } = await import('../js/airport-lights-plan.js');
const { LKPR_PLAN } = await import('../js/flight-lkpr.js');

const ms = Date.UTC(2026, 6, 15);
const clear = { ...sampleClimate(ms, REGIONS.cz, { season: 'summer', weather: 'clear' }), wind: .3 };
const am = crossingHour(clear.solar, false) / 24;
const flat = { ready: () => true, heightAt: () => 218 };
const eye = { ...routes[0], y: 223 };
const frame = (sky, t, view = eye, weather = clear, terrain = flat, dt = .1) =>
  sky.update(view, terrain, weather, am + t / DAY_LENGTH, ms + t * 1000, dt);
function arrive(sky, t = 0, view = eye) {
  for (let i = 65; i >= 0; i--) frame(sky, t - i / 10, view);
  return sky.model;
}

test('one occasional flight per site, fully in daylight across all four seasons', () => {
  for (const season of ['winter', 'spring', 'summer', 'autumn']) {
    const { solar } = sampleClimate(ms, REGIONS.cz, { season });
    for (const route of routes) {
      let count = 0;
      for (let t = 0; t < DAY_LENGTH; t++) {
        const pass = crossing(route, t / DAY_LENGTH, solar);
        if (!pass) continue;
        count++;
        assert.equal(pass.route, route);
        assert.ok(sunHeight(solar, t * 24 / DAY_LENGTH) > 0);
      }
      assert.equal(count, 2 * halfFlight);
    }
  }
  assert.equal(crossing(eye, 0, clear.solar), null);
  assert.equal(crossing(eye, .5, clear.solar), null);
  assert.equal(crossing({x: 40000, z: 40000}, am, clear.solar), null);
});

test('bad weather and absent grids never spawn a balloon, even at the crossing', () => {
  for (const change of [{ rain: .7 }, { flakes: .5 }, { fog: .9 }, { wind: 1.2 }, { cloud: .94 }]) {
    const scene = new T.Scene();
    frame(new BalloonSky(scene), 0, eye, { ...clear, ...change });
    assert.equal(scene.children.length, 0);
  }
  const sky = new BalloonSky(new T.Scene());
  frame(sky, 0, eye, clear, { ready: () => false, heightAt: assert.fail });
  assert.equal(sky.scene.children.length, 0);
  const model = arrive(sky, 7);
  const y = model.root.position.y;
  frame(sky, 7.1, eye, clear, { ready: assert.fail, heightAt: assert.fail });
  assert.ok(Math.abs(y - model.root.position.y) < .11);
});

test('independent arrivals agree on the track, including across a world tile edge', () => {
  const a = new BalloonSky(new T.Scene()), b = new BalloonSky(new T.Scene());
  const view = { x: 139199, y: 491, z: 97460 };
  const time = crossingHour(clear.solar, true) / 24;
  const step = (sky, t, dx) => sky.update({ ...view, x: view.x + dx }, flat, clear,
    time + t / DAY_LENGTH, ms + t * 1000, .1);
  for (let i = -600; i <= 0; i++) step(a, i / 10, 0);
  for (let i = -85; i <= 0; i++) step(b, i / 10, 275);
  assert.deepEqual(a.model.root.position, b.model.root.position);
  const before = a.model.root.position.clone();
  step(a, .1, 2);
  assert.ok(a.model.root.position.distanceTo(before) < .46);
  assert.equal(a.model.bag.material.opacity, 1);
});

test('smooth wind integration, bounded climb and short burner pulses', () => {
  const flight = plan(routes[0], ms);
  let p = position(flight, -halfFlight), h = lift(-halfFlight, flight.phase).height, hot = 0;
  for (let i = 1; i <= 2000; i++) {
    const t = -halfFlight + i / 10;
    const q = position(flight, t), { height, fire } = lift(t, flight.phase);
    assert.ok(q.x > p.x && q.z > p.z && Math.hypot(q.x - p.x, q.z - p.z) < .45);
    assert.ok(Math.abs(height - h) < .11 && Math.abs(height) < 16);
    if (fire > .2) hot++;
    p = q;
    h = height;
  }
  assert.ok(hot > 110 && hot < 240);
});

test('distance fade, hysteresis, open skirt, local heat and resource disposal', () => {
  const sky = new BalloonSky(new T.Scene());
  const model = arrive(sky);
  const { root, bag, basket, jet } = model;
  const detail = bag.geometry;
  assert.ok(model.close && root.visible && bag.material.opacity === 1);
  const p = detail.attributes.position;
  let min = Infinity, radius = 0, top = 0;
  for (let i = 0; i < p.count; i++) {
    const r = Math.hypot(p.getX(i), p.getZ(i)), y = p.getY(i);
    if (y < 4.2) min = Math.min(min, r);
    radius = Math.max(radius, r);
    top = Math.max(top, y);
  }
  assert.ok(min > 1.2 && radius > 8.8 && radius < 9 && top > 25 && top < 26);
  for (const distance of [241, 220, 196, 194, 212, 239, 250, 1400, range + 1]) {
    const { x, y, z } = root.position;
    frame(sky, 0, { x: x + distance, y: y + 14, z });
    if (distance === 220 || distance === 196 || distance === 250) assert.equal(model.close, false);
    if (distance === 212 || distance === 239) assert.equal(model.close, true);
    if (distance === 1400) assert.ok(bag.material.opacity > 0 && bag.material.opacity < .5);
  }
  assert.ok(!root.visible && bag.geometry.index.count < detail.index.count / 6);
  let lit = false;
  for (let i = 1; i < 310; i++) {
    frame(sky, i / 10);
    if (jet.visible && bag.material.emissiveIntensity > .5) lit = true;
  }
  assert.ok(lit);
  const map = bag.material.emissiveMap.image;
  assert.ok(Math.max(...map.data.slice(-map.width * 4).filter((_, i) => i % 4 === 0)) === 0);
  const resources = [...model.near, ...model.far, jet.geometry, jet.material,
    basket.material, bag.material, bag.material.map, bag.material.emissiveMap];
  let disposed = 0;
  for (const obj of resources) obj.addEventListener('dispose', () => disposed++);
  sky.dispose();
  sky.dispose();
  assert.equal(sky.scene.children.length, 0);
  assert.equal(disposed, resources.length);
});

test('no pose jump or hard cut on a storm, a clock step or the scheduled end', () => {
  for (const kind of ['storm', 'clock', 'end']) {
    const sky = new BalloonSky(new T.Scene());
    const time = kind === 'end' ? 65 : 0;
    const { root, bag } = arrive(sky, time);
    let alpha = 1, p = root.position.clone();
    for (let i = 1; i <= 390; i++) {
      frame(sky, time + i / 10 + (kind === 'clock' ? 300 : 0), eye,
        kind === 'storm' ? { ...clear, rain: .95 } : clear);
      const next = root.parent ? bag.material.opacity : 0;
      assert.ok(Math.abs(alpha - next) < .03 && root.position.distanceTo(p) < .46);
      p = root.position.clone();
      alpha = next;
    }
    assert.equal(alpha, 0);
  }
});

function lateral(x, z, [[ax, az], [bx, bz]], approach) {
  const u = bx - ax, v = bz - az, length = Math.hypot(u, v);
  const along = ((x - ax) * u + (z - az) * v) / length;
  if (along < -approach || along > length + approach) return Infinity;
  return Math.abs((x - ax) * v - (z - az) * u) / length;
}

test('all Czech flights clear real ATC terrain, canopy, buildings and runway axes', t => {
  const { threshold, far } = LKPR_PLAN.runway;
  const axes = [[RUNWAY.a, RUNWAY.b], LKPR_12_30, [[threshold.x, threshold.z], [far.x, far.z]]];
  const terrain = new Terrain(), canopy = new Canopy();
  const read = path => gunzipSync(readFileSync(new URL('../public/data/regions/cz/' + path, import.meta.url)));
  let ground = Infinity, cover = Infinity, roofs = Infinity, runway = Infinity, local = Infinity;
  const strips = [], nearby = new Map();
  for (const route of routes) {
    const buildings = [];
    nearby.set(route, buildings);
    // Include every tile touched by the whole wind envelope, up to 400 m
    // either side of the midpoint. Read the same ATG and ATC as the game.
    for (let a = Math.floor((route.x - 420) / 4800); a <= Math.floor((route.x + 420) / 4800); a++)
      for (let b = Math.floor((route.z - 230) / 4800); b <= Math.floor((route.z + 230) / 4800); b++) {
        const key = a + '_' + b, grid = a + ',' + b;
        terrain.grids.set(grid, heightsFromBytes(read('terrain/' + key + '.atg'), terrain.n));
        canopy.grids.set(grid, read('canopy/' + key + '.atg'));
        const tile = decodeMap(read('tiles/' + key + '.atc'));
        for (const road of tile.roads)
          if (road.t === 'runway') strips.push([road.p[0], road.p.at(-1)]);
        for (const f of tile.buildings) {
          if (!f.o.some(([x,z]) => Math.abs(x - route.x) < 510 && Math.abs(z - route.z) < 300)) continue;
          const xs = f.o.map(p => p[0]), zs = f.o.map(p => p[1]);
          const top = Math.max(...f.o.map(([x,z]) => terrain.heightAt(x,z))) + f.h;
          buildings.push({ minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs), top });
        }
      }
  }
  // A small airstrip in the Labe tile also faces the adjacent hill tile.
  // Compare each route with all the mapped strips from the survey.
  for (const [route, buildings] of nearby) {
    for (let day = 0; day < 8; day++) {
      const flight = plan(route, ms + day * DAY_LENGTH * 1000);
      const level = flightLevel(flight, terrain);
      assert.ok(Number.isFinite(level), route.name);
      for (let i = -halfFlight; i <= halfFlight; i++) {
        const { x, z } = position(flight, i);
        const y = level + lift(i, flight.phase).height;
        ground = Math.min(ground, y - terrain.heightAt(x, z));
        for (const dx of [-10, 0, 10]) for (const dz of [-10, 0, 10])
          cover = Math.min(cover, y - terrain.heightAt(x + dx, z + dz) - canopy.heightAt(x + dx, z + dz));
        for (const b of buildings)
          if (x + 12 >= b.minX && x - 12 <= b.maxX && z + 12 >= b.minZ && z - 12 <= b.maxZ)
            roofs = Math.min(roofs, y - b.top);
        for (const axis of axes) runway = Math.min(runway, lateral(x, z, axis, 16000));
        for (const axis of strips) local = Math.min(local, lateral(x, z, axis, 5000));
      }
    }
  }
  t.diagnostic(JSON.stringify({ ground, cover, roofs, runway, local }));
  assert.ok(ground > 120 && cover > 75 && roofs > 60 && runway > 2300 && local > 700);
});
