import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
register(new URL('./three-alias.mjs', import.meta.url));
Object.defineProperty(globalThis, 'navigator', { value: { userAgent:'iPhone', maxTouchPoints:5 }, configurable:true });

// Run the same menu initialisation as a returning phone, before creating a world.
test('a phone keeps existing personal preferences and starts with its own graphics profile', async () => {
  const desktop = JSON.stringify({ preset: 'ultra', volume: .31, resScale: 2, mouseLook: true });
  const store = new Map([['atc-settings', desktop]]);
  globalThis.innerWidth = 956;
  globalThis.innerHeight = 440;
  store.set('atc-settings-mobile-quality-estimate', JSON.stringify({
    v:2, level:4, ratio:1, scale:0, gi:true, pixels:956*440,
  }));
  globalThis.localStorage = { getItem: key => store.get(key) ?? null, setItem: (key,v) => store.set(key,v) };
  globalThis.location = new URL('https://example.invalid/');
  const dom = new Proxy(() => {}, {
    get(_, key) {
      if (key === 'length') return 0;
      if (key === Symbol.iterator) return [][Symbol.iterator].bind([]);
      if (key === 'value') return '';
      return dom;
    },
    set: () => true, apply: () => dom,
  });
  globalThis.document = globalThis.window = dom;
  const settings = await import('../js/settings.js');
  settings.initSettings(() => {});
  const s = settings.getSettings();
  assert.equal(s.preset, 'low');
  assert.equal(s.viewChunks, 2);
  assert.equal(settings.quality.choice, 'auto');
  assert.equal(s.resScale, 0);
  assert.equal(settings.quality.ratio, .625);
  assert.equal(s.volume, .31);
  assert.equal(s.colorGrading, true);
  for (const key of ['mouseLook','shadows','bloom','ao','mblur','rays','flare','grass','ortho','streetDetails'])
    assert.equal(s[key], false, key);
  assert.equal(store.get('atc-settings'), desktop);
});

test('overlapping downloads decode one tile at a time and retry after an error', async () => {
  const { loadCity } = await import('../js/geo.js');
  const tiles = [0,1,2].map(tx => ({ tx, tz:0, f:tx+'.json' }));
  const requests = [];
  let active = 0, peak = 0, fail = true;
  globalThis.fetch = async url => {
    if (url === 'manifest') return { ok:true, json:async () => ({ tile:4800, tiles }) };
    requests.push(url);
    return { ok:true, json: async () => {
      peak = Math.max(peak, ++active);
      await new Promise(resolve => setImmediate(resolve));
      active--;
      if (fail && url === '0.json') { fail = false; throw Error('bad tile'); }
      return { roads:[], buildings:[] };
    }};
  };
  const city = await loadCity('manifest');
  const second = new Promise(resolve => city.onTileLoaded(resolve));
  await assert.rejects(city.ensureTiles(4800,100), /bad tile/);
  assert.equal((await second).tx, 1);
  await city.ensureTiles(4800,100);
  assert.deepEqual(requests.sort(), ['0.json','0.json','1.json']);
  assert.equal(peak, 1);
  assert.equal(city.tileAt(0,0).state, 2);
});

test('phone post-processing reads the single-sample depth buffer from the world pass', async () => {
  const { WORLD_SAMPLES } = await import('../js/webgpu/world-samples.js');
  const { postShader } = await import('../js/webgpu/post-shader.js');
  assert.equal(WORLD_SAMPLES, 1);
  assert.match(postShader, /var zmap:texture_depth_2d;/);
  assert.doesNotMatch(postShader, /texture_depth_multisampled_2d/);
});
