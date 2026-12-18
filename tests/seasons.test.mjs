import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { climateChoice, sampleClimate, solarDirection, sunHeight, climate } from '../js/climate.js';
import { REGIONS } from '../js/regions.js';
import { updateStreetDetail } from '../js/street-detail.js';

register(new URL('./three-alias.mjs', import.meta.url));
const THREE = await import('three');
const { nearModel } = await import('../js/treemodels.js');
const { SP } = await import('../js/treeshapes.js');
const { impostorFrame } = await import('../js/treeimpostor.js');
const { makeSky, updateSky, nightKOf } = await import('../js/sky.js');

const winter = Date.UTC(2026, 11, 21, 12);
const summer = Date.UTC(2026, 5, 21, 12);
const cz = (date, settings) => sampleClimate(date, REGIONS.cz, settings);
const withClimate = (c, fn) => {
  const saved = { ...climate };
  try { Object.assign(climate, c); fn(); } finally { Object.assign(climate, saved); }
};

test('Czech solstices, local summer time and the east / south axes agree', () => {
  for (const [ms, noon, elevation, hours] of [[winter, 12, 16.5, 8], [summer, 13, 63.4, 16]]) {
    const { solar } = cz(ms);
    assert.ok(Math.abs(solar.noon - noon) < .15);
    let minutes = 0;
    for (let m = 0; m < 1440; m++) {
      const hour = m / 60;
      const d = solarDirection(solar, hour, new THREE.Vector3());
      assert.ok(Math.abs(d.length() - 1) < 1e-6);
      if (sunHeight(solar, hour) > 0) minutes++;
    }
    assert.ok(Math.abs(minutes / 60 - hours) < .4);
    const high = solarDirection(solar, solar.noon, new THREE.Vector3());
    assert.ok(high.z > 0 && Math.abs(Math.asin(high.y) * 180 / Math.PI - elevation) < .5);
    assert.ok(solarDirection(solar, 9, new THREE.Vector3()).x > 0);
    assert.ok(solarDirection(solar, 15, new THREE.Vector3()).x < 0);
  }
  assert.ok(cz(winter).snow > .65);
  assert.equal(cz(summer).snow, 0);
});

test('a late joiner gets the same front and accumulated snow, including a melt interval', () => {
  let min = Infinity, max = 0, afterRain = false;
  for (let i = 0; i < 288; i++) {
    const t = winter + i * 300000;
    const c = cz(t);
    assert.deepEqual(c, cz(t));
    min = Math.min(min, c.snow);
    max = Math.max(max, c.snow);
    assert.ok(c.flakes >= 0 && c.rain === 0);
    assert.ok(Math.abs(c.snow - cz(t - 1).snow) < .0001);
    const warm = cz(t, { season: 'summer' });
    if (warm.rain === 0 && warm.wet > .22 && !warm.fog) afterRain = true;
  }
  assert.ok(max - min > .12 && afterRain);
});

test('the island stays tropical, story lighting follows its own clock, and solo seasons override the date', () => {
  const forced = { weather: 'snow', season: 'summer' };
  const island = sampleClimate(winter, REGIONS.mahe, forced);
  assert.equal(island.snow + island.flakes, 0);
  assert.equal(island.bare, false);
  assert.equal(island.solar, null);
  const story = sampleClimate(winter, REGIONS.cz, { weather: 'auto' }, true);
  assert.equal(story.solar, null);
  assert.equal(story.flakes, 0);
  assert.ok(story.snow > .7);
  const change = sampleClimate(summer, REGIONS.cz, forced, true);
  assert.equal(change.flakes, 1);
  assert.equal(change.solar, null);
  assert.equal(cz(summer, forced).flakes, 1);
  assert.ok(cz(winter, { season: 'spring' }).spring > .9);
  assert.ok(cz(winter, { season: 'autumn' }).autumn > .9);
  assert.equal(cz(winter, { weather: 'rain' }).rain, 1);
});

test('a season pick escapes forced snow, other weather survives a season change', () => {
  const snow = climateChoice({ season: 'summer' }, 'weather', 'snow');
  assert.deepEqual(snow, { season: 'winter', weather: 'snow' });
  assert.equal(cz(summer, snow).flakes, 1);
  const island = sampleClimate(winter, REGIONS.mahe, snow);
  assert.equal(island.rain, 1);
  assert.equal(island.flakes + island.snow, 0);
  for (const season of ['spring', 'summer', 'autumn', 'auto']) {
    const change = climateChoice(snow, 'season', season);
    assert.deepEqual(change, { season, weather: 'auto' });
    assert.equal(cz(summer, change).flakes, 0);
  }
  for (const weather of ['clear', 'rain', 'fog', 'auto']) {
    const change = climateChoice({ ...snow, weather }, 'season', 'summer');
    assert.deepEqual(change, { season: 'summer', weather });
    assert.equal(cz(winter, change).snow, 0);
  }
});

test('fog shortens visibility and softens daylight, dusk agrees with the lamp clock', () => {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(), sky = makeSky(scene);
  let far, intensity;
  withClimate(cz(winter, { weather: 'clear' }), () => {
    updateSky(sky, .5, camera, scene);
    far = scene.fog.far;
    intensity = sky.sunI;
    updateSky(sky, .75, camera, scene);
    assert.equal(sky.nightK, nightKOf(.75));
    assert.ok(sky.nightK > .7);
  });
  withClimate(cz(winter, { weather: 'fog' }), () => {
    updateSky(sky, .5, camera, scene);
    assert.ok(scene.fog.far < .5 * far && sky.sunI < intensity);
  });
});

test('leafless branches have usable bounds at both distances, evergreens keep needles', () => {
  withClimate(cz(winter), () => {
    for (let sp = 0; sp < 16; sp++) {
      if (sp === SP.SHRUB) continue;
      for (let v = 0; v < 2; v++) {
        const g = nearModel(sp, v);
        assert.ok(g.attributes.position.array.every(Number.isFinite));
        const frame = impostorFrame(g);
        assert.ok(frame.half > 0 && Object.values(frame).every(Number.isFinite));
        if (sp !== SP.PALM) {
          const leaves = g.attributes.uv.array.some((y, i) => i % 2 && y > .5);
          assert.equal(leaves, sp === SP.PINE || sp === SP.SPRUCE);
        }
        g.dispose();
      }
    }
  });
});

test('approaching a distant street restores its full geometry without a second city build', () => {
  const mesh = { userData: { streetEnd: 96 }, geometry: { drawRange: { count: Infinity } } };
  const signs = { userData: {}, name: 'streetDeco' };
  const group = { position: { x: 360, z: 0 }, children: [mesh, signs] };
  const world = { built: new Map([['3,0', group]]) };
  updateStreetDetail(world, { x: 0, z: 0 }, 400, 'medium');
  assert.equal(mesh.geometry.drawRange.count, 96);
  assert.equal(signs.visible, false);
  updateStreetDetail(world, { x: 280, z: 0 }, 400, 'medium');
  assert.equal(mesh.geometry.drawRange.count, Infinity);
  assert.ok(mesh.castShadow && signs.visible);
});

test('grass only submits its outer margin after moving, without losing a visible blade', async () => {
  const { Grass } = await import('../js/grass.js');
  const g = new Grass(new THREE.Scene(), { terrain: { heightAt: () => 212 } }, {});
  g.mask.heightAt = () => 19;
  g._start(0, 0);
  g._fill(Infinity);
  g.update(0, 0, .016);
  for (const layer of g.layers) {
    assert.ok(layer.mesh.count > 0 && layer.mesh.count < layer.full);
    const m = layer.mesh.instanceMatrix.array;
    for (let i = 0; i < layer.full; i++) {
      const r = Math.hypot(m[16 * i + 12], m[16 * i + 14]);
      if (i >= layer.mesh.count) assert.ok(r >= layer.fade1 + 4);
      assert.ok(m[16 * i + 13] > 200 && layer.mesh.instanceColor.array[i * 3] > 0);
    }
  }
  g.update(5, 0, .016);
  for (const layer of g.layers) assert.equal(layer.mesh.count, layer.full);
  g.setEnabled(false);
});
