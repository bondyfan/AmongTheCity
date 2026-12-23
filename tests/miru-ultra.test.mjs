import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register(new URL('./three-alias.mjs', import.meta.url));
const { Scene, TextureLoader, Texture } = await import('three');
const { MiruUltra, avenueWeight } = await import('../js/miru-ultra.js');
const { _setRegionForTest } = await import('../js/regions.js');
const { cafePaving } = await import('../js/miru-ultra/apron.js');
const { Grass } = await import('../js/grass.js');
const { updateStreetDetail } = await import('../js/street-detail.js');
const { updateWater, waterUniforms } = await import('../js/water/surface.js');

const view = () => ({
  scene: new Scene(),
  camera: { position: { x: 1257, y: 222, z: -569 } },
  settings: { preset: 'ultra' },
});

test('all six optional layers can be loaded on demand', async () => {
  const { loaders } = new MiruUltra();
  assert.deepEqual(Object.keys(loaders).sort(), ['architecture', 'life', 'light', 'materials', 'people', 'trees']);
  for (const [name, load] of Object.entries(loaders)) {
    const module = await load();
    assert.equal(typeof module.createLayer, 'function', name);
  }
});

test('grass only clears the cafe paving while its textures are ready and active', async t => {
  assert(cafePaving(1266, -588));
  assert(cafePaving(1264, -592.76));
  assert(!cafePaving(1257, -569));
  assert(!cafePaving(1278, -611));
  const { createLayer } = await import('../js/miru-ultra/materials.js');
  const pending = [];
  t.mock.method(TextureLoader.prototype, 'load', (url, loaded) => pending.push(loaded));
  const grass = Object.create(Grass.prototype);
  grass.status = { ready: true };
  const ctx = { grass, renderer: { capabilities: { getMaxAnisotropy: () => 4 } },
    world: { built: new Map() }, weight: 1, dt: .05 };
  const layer = createLayer(ctx);
  assert.equal(pending.length, 3);
  pending.shift()(new Texture());
  layer.update(ctx);
  assert.equal(grass.localPaving, undefined);
  for (const loaded of pending) loaded(new Texture());
  layer.update(ctx);
  assert.equal(grass.localPaving, cafePaving);
  assert.equal(grass.status.ready, false);
  assert.equal(grass._needRefill, true);
  grass._needRefill = false;
  layer.update(ctx);
  assert.equal(grass._needRefill, false);
  layer.dispose();
  assert.equal(grass.localPaving, null);
  assert.equal(grass._needRefill, true);
});

test('the whole avenue has full weight, fading at both ends and above roofs', () => {
  for (const [x, z] of [[1225, -556], [1257, -569], [1438, -643]]) {
    assert.equal(avenueWeight({ x, y: 223, z }), 1);
    const fade = avenueWeight({ x, y: 290, z });
    assert(fade > 0 && fade < 1);
    assert.equal(avenueWeight({ x, y: 400, z }), 0);
  }
  assert.equal(avenueWeight({ x: 25, y: 220, z: -122 }), 0);
  assert.equal(avenueWeight({ x: 1730, y: 220, z: -760 }), 0);
});

test('no loading on High or outside town, one owner per layer, release on exit and preset change', async () => {
  const events = [];
  const layer = name => async () => {
    events.push('load ' + name);
    return { createLayer(ctx) {
      assert.equal(ctx.group.parent, ctx.scene);
      events.push('make ' + name);
      return {
        update(frame) { assert.equal(frame.group, ctx.group); events.push('draw ' + name); },
        dispose() { events.push('release ' + name); },
      };
    } };
  };
  const system = new MiruUltra({ a: layer('a'), b: layer('b') });
  const frame = view();
  frame.settings.preset = 'high';
  system.update(frame);
  frame.settings.preset = 'ultra';
  frame.camera.position.x = 100;
  system.update(frame);
  assert.deepEqual(events, []);
  frame.camera.position.x = 1257;
  system.update(frame);
  await Promise.resolve();
  system.update(frame);
  system.update(frame);
  assert.deepEqual(events, ['load a','load b','make a','draw a','make b','draw b','draw a','draw b']);
  assert.equal(frame.scene.children.length, 2);
  frame.settings.preset = 'medium';
  system.update(frame);
  system.dispose();
  assert.deepEqual(events.slice(-2), ['release b', 'release a']);
  assert.equal(frame.scene.children.length, 0);
  frame.settings.preset = 'ultra';
  system.update(frame);
  await Promise.resolve();
  system.update(frame);
  assert.equal(frame.scene.children.length, 2);
  frame.camera.position.x = -400;
  system.update(frame);
  assert.equal(frame.scene.children.length, 0);
});

test('a late import can never attach to a departed scene', async () => {
  let finish, created = 0;
  const system = new MiruUltra({ detail: () => new Promise(resolve => { finish = resolve; }) });
  const frame = view();
  system.update(frame);
  system.dispose();
  finish({ createLayer() { created++; } });
  await Promise.resolve();
  frame.settings.preset = 'low';
  system.update(frame);
  assert.equal(created, 0);
  assert.equal(frame.scene.children.length, 0);
});

test('foot contacts follow visible promenade visitors and leave with Ultra', async t => {
  const { Group, Mesh, Vector3 } = await import('three');
  const { addBlob, removeBlob, blobsIn, disposeBlobs } = await import('../js/groundblob.js');
  const frame = view(), { scene, camera } = frame;
  camera.position = new Vector3(1257, 222, -569);
  const system = new MiruUltra({ life: async () => ({
    createLayer() { return { update() {}, dispose() {} }; },
  }) });
  system.update(frame);
  await Promise.resolve();
  system.update(frame);
  const layer = scene.getObjectByName('miru-ultra:life');
  const ordinary = new Group();
  scene.add(ordinary);
  blobsIn(scene);
  const shade = scene.children.find(o => o.material?.uniforms?.contacts);
  const count = () => {
    shade.onBeforeRender(null, scene, camera);
    return shade.count;
  };
  t.after(() => { system.dispose(); disposeBlobs(); });
  for (const [i, parent] of [scene, layer, ordinary].entries()) {
    const root = new Group(), mesh = new Mesh();
    root.position.set(1257 + i, 220, -569);
    root.add(mesh);
    parent.add(root);
    const entry = addBlob(root, mesh);
    t.after(() => { removeBlob(entry); mesh.geometry.dispose(); mesh.material.dispose(); });
  }
  assert.equal(count(), 2);
  assert.equal(shade.material.uniforms.contacts.value.image.data[20], 1258);
  layer.visible = false;
  assert.equal(count(), 1);
  layer.visible = true;
  assert.equal(count(), 2);
  frame.settings.preset = 'high';
  system.update(frame);
  assert.equal(count(), 1);
});

test('orbiting along the release boundary does not keep recreating layers', async () => {
  const frame = view();
  let loads = 0;
  const system = new MiruUltra({ one: async () => {
    loads++;
    return { createLayer: () => ({ update() {}, dispose() {} }) };
  } });
  const step = async height => {
    frame.camera.position.y = 220 + height;
    system.update(frame);
    await Promise.resolve();
    system.update(frame);
  };
  await step(117);
  assert.equal(loads, 0);
  await step(103);
  await step(117);
  assert.equal(frame.scene.children.length, 1);
  await step(121);
  await step(117);
  assert.equal(frame.scene.children.length, 0);
  assert.equal(loads, 1);
});

test('a scene replacement drops the previous groups and matching coordinates overseas do not load them', async () => {
  const first = view(), second = view();
  let loads = 0, releases = 0;
  const system = new MiruUltra({ detail: async () => {
    loads++;
    return { createLayer: () => ({ update() {}, dispose() { releases++; } }) };
  } });
  try {
    for (const frame of [first, second]) {
      system.update(frame);
      await Promise.resolve();
      system.update(frame);
    }
    assert.equal(first.scene.children.length, 0);
    assert.equal(second.scene.children.length, 1);
    assert.equal(releases, 1);
    _setRegionForTest('mahe');
    system.update(second);
    system.update(first);
    assert.equal(second.scene.children.length, 0);
    assert.equal(releases, 2);
    assert.equal(loads, 2);
  } finally {
    _setRegionForTest(null);
    system.dispose();
  }
});

test('a failed layer releases its changes once and leaves other layers running', async t => {
  const log = t.mock.method(console, 'error', () => {});
  const frame = view();
  let releases = 0, frames = 0;
  const system = new MiruUltra({
    broken: async () => ({ createLayer: () => ({
      update() { throw new Error('test'); },
      dispose() { releases++; },
    }) }),
    ok: async () => ({ createLayer: () => ({ update() { frames++; }, dispose() {} }) }),
  });
  system.update(frame);
  await Promise.resolve();
  system.update(frame);
  system.update(frame);
  assert.deepEqual(frame.scene.children.map(c => c.name), ['miru-ultra:ok']);
  assert.equal(log.mock.callCount(), 1);
  assert.equal(frames, 2);
  system.dispose();
  assert.equal(releases, 1);
});

test('Ultra never loses distant street detail or water quality compared to High', () => {
  const world = { built: new Map() };
  const water = { uniforms: waterUniforms(), userData: {} };
  for (const preset of ['high','ultra']) {
    updateStreetDetail(world, {x: 0, z: 0}, 1000, preset);
    assert.equal(world.streetFocus.range, 385);
    updateWater(water, 0, null, null, { rain: 0, cloud: 0, fog: 0 }, preset);
    assert.equal(water.uniforms.uQuality.value, 2);
  }
});
