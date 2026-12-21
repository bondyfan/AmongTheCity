import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { GardenContacts, withContacts } from '../js/brozanska-ultra/contacts.js';

register(new URL('./three-alias.mjs', import.meta.url));
const { Scene } = await import('three');
const { MiruUltra, avenueWeight } = await import('../js/miru-ultra.js');
const { BrozanskaUltra, brozanskaWeight } = await import('../js/brozanska-ultra.js');
const { _setRegionForTest } = await import('../js/regions.js');
const { CityWorld } = await import('../js/city.js');
const { driveStep, kindOf } = await import('../js/vehicles.js');

const miru = { x: 1257, y: 223, z: -569 };
const junction = { x: 1621, y: 224, z: -3753 };
const away = { x: 1640, y: 224, z: -3450 };
const view = () => ({
  scene: new Scene(), camera: { position: junction }, settings: { preset: 'ultra' }, world: {},
});

test('street footprint includes approaches and both pavements, fades above the roofs and excludes Míru', () => {
  for (const [x, z] of [[1621,-3753], [1555,-3764], [1675,-3746], [1599,-3770], [1604,-3744]]) {
    assert.equal(brozanskaWeight({ x, z, y: 224 }), 1);
    assert.equal(avenueWeight({ x, z, y: 224 }), 0);
  }
  const fade = brozanskaWeight({ ...junction, y: 280 });
  assert(fade > 0 && fade < 1);
  for (const p of [miru, away, { ...junction, y: 325 }]) assert.equal(brozanskaWeight(p), 0);
});

test('all three optional entries are loadable without a running game', async () => {
  const local = new BrozanskaUltra();
  assert.deepEqual(Object.keys(local.loaders).sort(), ['gardens','houses','street']);
  for (const load of Object.values(local.loaders)) assert.equal(typeof (await load()).createLayer, 'function');
});

test('real shared lighting and pavement textures change owners on both routes, never surviving exit', async t => {
  const T = await import('three');
  const { streetLighting } = await import('../js/postfx.js');
  const prev = globalThis.document;
  globalThis.document ??= {createElement:()=>({getContext:()=>({})})};
  t.after(() => { if (!prev) delete globalThis.document; });
  const live = new Set();
  t.mock.method(T.TextureLoader.prototype,'load',(url,cb)=>{
    const texture = new T.Texture();
    live.add(texture);
    texture.addEventListener('dispose',()=>live.delete(texture));
    cb(texture);
    return texture;
  });
  const f = {
    ...view(), camera:new T.PerspectiveCamera(), dt:1/60,
    world:{built:new Map(),interiors:{models:new Map()}},
    sky:{sun:new T.DirectionalLight(),nightK:0,sunDir:new T.Vector3(.2,.8,.42)},
    renderer:{capabilities:{getMaxAnisotropy:()=>8}},
    climate:{wet:0,snow:0,autumn:0,cloud:0,bare:false},
  };
  const avenue = new MiruUltra(), street = new BrozanskaUltra();
  // Keep the avenue's light and all three Brozanská layers. Resolve the
  // real imports up front so the two-frame timeline is deterministic.
  avenue.loaders = { light:avenue.loaders.light };
  const sites = [avenue, street];
  for (const site of sites) {
    const loaders = {};
    for (const [name, load] of Object.entries(site.loaders)) {
      const module = await load();
      loaders[name] = async () => module;
    }
    site.loaders = loaders;
  }
  t.after(()=>sites.forEach(s=>s.dispose()));
  const errors = t.mock.method(console,'error',()=>{});
  let last;
  for (const pos of [miru,junction,away,junction,miru,away]) {
    f.camera.position.copy(pos);
    for (let i=0; i<3; ++i) {
      for (const site of sites) site.update(f);
      await Promise.resolve();
    }
    const current = streetLighting.get(f.scene);
    assert.equal(errors.mock.callCount(),0);
    assert.equal(!!current,pos !== away);
    if (last) assert.notEqual(current,last);
    last = current;
    assert.equal(f.sky._streetFocus,pos === away ? 0 : 1);
    assert.equal(live.size,pos === junction ? 2 : 0);
    assert.equal(!!f.world.gardenContacts,pos === junction);
    assert.equal(f.scene.children.length,pos === away ? 0 : pos === miru ? 1 : 3);
  }
});

test('Míru, Brozanská, outside, re-entry and lower presets only touch the active site', async () => {
  const events = [], f = view();
  const layer = name => async () => {
    events.push('load ' + name);
    return { createLayer(ctx) {
      assert.equal(ctx.group.parent, f.scene);
      assert.equal(ctx.group.name, name + '-ultra:test');
      return { update() {}, dispose() { events.push('release ' + name); } };
    } };
  };
  const sites = [new MiruUltra({ test: layer('miru') }), new BrozanskaUltra({ test: layer('brozanska') })];
  const sample = async (position, preset, name) => {
    f.camera.position = position;
    f.settings.preset = preset;
    for (let i=0; i<3; i++) {
      for (const site of sites) site.update(f);
      assert(f.scene.children.length <= 1);
      await Promise.resolve();
    }
    assert.deepEqual(f.scene.children.map(c => c.name), name ? [name + '-ultra:test'] : []);
  };
  try {
    for (const preset of ['low','medium','high','custom']) await sample(junction, preset);
    _setRegionForTest('mahe');
    await sample(junction, 'ultra');
    _setRegionForTest(null);
    assert.deepEqual(events, []);
    await sample(miru, 'ultra', 'miru');
    await sample(junction, 'ultra', 'brozanska');
    await sample(away, 'ultra');
    for (let i=0; i<2; ++i) {
      await sample(junction, 'ultra', 'brozanska');
      await sample(junction, 'high');
    }
    assert.deepEqual(events, ['load miru','release miru',
      ...Array(3).fill(['load brozanska','release brozanska']).flat()]);
  } finally {
    _setRegionForTest(null);
    for (const site of sites) site.dispose();
  }
});

test('late garden imports, layer failure and replacing the world cannot leave invisible walls', async t => {
  const f = view(), original = f.world;
  let finish;
  const late = new BrozanskaUltra({ gardens: () => new Promise(resolve => { finish = resolve; }) });
  late.update(f);
  f.camera.position = away;
  late.update(f);
  let attached = 0;
  finish({ createLayer() { attached++; } });
  await Promise.resolve();
  late.update(f);
  assert.equal(attached, 0);
  const errors = t.mock.method(console, 'error', () => {});
  let fail = false, disposed = 0;
  const local = new BrozanskaUltra({ gardens: async () => ({
    createLayer: ctx => withContacts(ctx, ({ contacts }) => {
      contacts.disc(1, 2, .15, 0, 3);
      return {
        update() { if (fail) throw new Error('test'); },
        dispose() { disposed++; },
      };
    }),
  }) });
  f.camera.position = junction;
  local.update(f);
  await Promise.resolve();
  local.update(f);
  assert.equal(original.gardenContacts.posts.size, 1);
  f.world = {};
  local.update(f);
  assert.equal(original.gardenContacts, undefined);
  await Promise.resolve();
  local.update(f);
  assert(f.world.gardenContacts);
  fail = true;
  local.update(f);
  local.dispose();
  assert.equal(errors.mock.callCount(), 1);
  assert.equal(disposed, 2);
  assert.equal(f.world.gardenContacts, undefined);
  assert.equal(f.scene.children.length, 0);
});

test('fence blocks walkers from both sides, an open gate stays clear and removal is immediate', () => {
  const c = new GardenContacts(), walker = { interior: true, yLo: 222.4, yHi: 223.8 };
  const drop = c.segment(1595,-3760,1600,-3760,.06,221.8,223.2);
  c.segment(1601.2,-3760,1605,-3760,.06,221.8,223.2);
  for (const side of [-1,1]) {
    const p = { x:1599.5, z:-3760 + .09 * side };
    assert(!c.collide(p,.38,{yLo:224,yHi:226}));
    assert(c.collide(p,.38,walker));
    assert(Math.abs(p.z + 3760 - side * .44) < 1e-6);
    assert(!c.collide(p,.38,walker));
  }
  assert(!c.collide({x:1600.6,z:-3760},.38,walker));
  assert(c.collide({x:1598,z:-3760},.38,walker));
  drop();
  drop();
  assert(!c.collide({x:1598,z:-3760},.38,walker));
  const remove = c.disc(1600,-3764,.15,221.9,225);
  assert(c.collide({x:1599.99,z:-3764},.38,walker));
  remove();
  assert(!c.collide({x:1599.99,z:-3764},.38,walker));
});

test('sloping path support shares the rendered triangles and respects step height and existing interiors', () => {
  const w = Object.assign(Object.create(CityWorld.prototype), {
    heightAt: () => 221.3, roofY: () => -Infinity, interiors: { supportY: () => 221.4 },
    gardenContacts: new GardenContacts(),
  });
  const a = [1599,221.5,1], b = [1601,221.5,1], c = [1599,222,3], d = [1601,222,3];
  const remove = w.gardenContacts.triangle(c,b,a);
  w.gardenContacts.triangle(b,d,c);
  assert.equal(w.supportY(1600,2,222),221.75);
  assert.equal(w.supportY(1600,2,221.7),221.4);
  assert.equal(w.supportY(1600.9,2.5,222),221.875);
  assert.equal(w.supportY(1598.99,2,222),221.4);
  remove();
  assert.equal(w.supportY(1599.1,1.1,222),221.4);
});

test('real car solver stops at a central tree and a fence, drives through a clear drive', () => {
  for (const kind of ['tree', 'fence', 'drive']) {
    const c = new GardenContacts();
    const w = {
      gardenContacts: c, trunksNear: CityWorld.prototype.trunksNear,
      heightAt: () => 0, surfaceY: () => ({ y:0, road:true }),
      collide: (p,r,opts) => c.collide(p,r,opts),
    };
    if (kind === 'tree') c.disc(0,-14,.19,0,4);
    if (kind === 'fence') c.segment(-4,-14,4,-14,.055,0,1.2);
    if (kind === 'drive') {
      c.segment(-5,-14,-2,-14,.055,0,1.2);
      c.segment(2,-14,5,-14,.055,0,1.2);
    }
    const { len, wid } = kindOf('fabia');
    const car = { kind:'fabia', len, wid, x:0, z:0, heading:0, speed:14, steer:0, _lat:0,
      yaw:0, offroad:0, y:0, mesh:{userData:{}} };
    let impact = 0;
    for (let i=0; i<120; ++i) {
      driveStep(car,{ gas:.45, steer:0, brake:false },1/60,w,null);
      impact = Math.max(impact, car.impactV ?? 0);
      if (kind !== 'drive') assert(car.z - len / 2 > -14.05, kind + ' penetrated');
    }
    if (kind === 'drive') assert(car.z < -24 && !impact);
    else assert(impact > 5);
  }
});

test('a post across the cell boundary appends once, preserving existing city tree probes', () => {
  const c = new GardenContacts(), out = [1596, -3759, .23];
  const remove = c.disc(1600.05, -3760.05, .32, 221, 225);
  assert.equal(c.appendPosts(1599.8, -3759.8, .10, 222, out, 1), 2);
  assert.deepEqual(out, [1596, -3759, .23, 1600.05, -3760.05, .32]);
  assert.equal(c.appendPosts(1599.8, -3759.8, 3, 227, out, 1), 1);
  const spawn = {x:1598.1,z:-3759.9};
  assert(c.collide(spawn, 2.4));
  assert(Math.hypot(spawn.x-1600.05,spawn.z+3760.05) >= 2.72-1e-8);
  remove();
  assert.equal(c.appendPosts(1599.8, -3759.8, 3, 222, out, 1), 1);
});

test('service cabinet follows the green gable, leaves the footway clear and unloads with its plot', async () => {
  const { serviceCabinet } = await import('../js/brozanska-ultra/cabinet.js');
  const { Batch, site, worldPoint } = await import('../js/brozanska-ultra/gardens/geometry.js');
  const c = new GardenContacts(), world = { terrain: { heightAt: () => 221.52 } };
  const lot = { ...site(world,c), metal:new Batch() };
  const ring = [[1610.6,-3747.7],[1608.2,-3739]];
  serviceCabinet(lot, { ring,entrance:{i:0} });
  assert.equal(lot.metal.indices.length,0);
  serviceCabinet(lot, { ring,entrance:{i:3} });
  assert(lot.metal.indices.length);
  const len = Math.hypot(2.4,8.7);
  for (let i=0; i<lot.metal.positions.length; i+=3) {
    const [u,y,v] = lot.metal.positions.slice(i,i+3);
    const [x,,z] = worldPoint({x:u,y,z:v});
    const dist = ((x-1609.8)*8.7 + (z+3744.8)*2.4)/len;
    assert(dist>.007 && dist<.4 && y>221.38 && y<222.72);
  }
  const probe = d => c.collide({x:1609.8+d*8.7/len,z:-3744.8+d*2.4/len},.38,{yLo:222,yHi:223});
  assert(probe(.45));
  assert(!probe(.79));
  lot.clear();
  assert(!probe(.45));
});

test('raised pavement at the beige house meets the floor without a drop on either route', async () => {
  const { pavementEntry } = await import('../js/brozanska-ultra/pavement-entry.js');
  const { Batch, elevations } = await import('../js/brozanska-ultra/houses/geometry.js');
  const plan = {
    y0:221.2064, floors:[{ y:221.5064 }], entrance:{i:4,w:2,t:.5},
    ring:[[1589.3,-3754.5],[1587.2,-3747.5],[1577.7,-3749.7],[1577.8,-3750.7],[1580,-3757.4]],
  };
  const edge = elevations(plan,[]).find(e=>e.door);
  const batch = new Batch(), c = new GardenContacts(), floor = plan.floors[0].y;
  const bind = pavementEntry(batch,edge,plan,{heightAt:()=>221.731});
  assert.equal(batch.indices.length,12);
  bind(c);
  bind(c);
  for (const u of [-.57,0,.57]) {
    let h = floor;
    for (let d=-1.05; d<.04; d+=.1) {
      const {x,z} = edge.at(edge.door.s+u,0,d);
      const next = c.floor(x,z,h+.55);
      assert(Math.abs(next-h)<.04);
      h = next;
    }
    assert(Math.abs(h-221.731)<.01);
  }
  bind(undefined);
  assert.equal(c.paths.size,0);
});

test('the real garden loader installs and removes only the visible lot and its matching contacts', async () => {
  const { Group, Vector3 } = await import('three');
  const { createLayer } = await new BrozanskaUltra().loaders.gardens();
  const terrain = { ready: () => true, heightAt: () => 221.52 };
  const id = 141563488;
  const plan = { id, y0:221.47, floors:[{ y:221.55 }], entrance:{x:1599.45,z:-3768,nx:-.19885,nz:.98003,w:2} };
  const models = new Map([[id,{ plan,shelled:true }]]);
  const world = { interiors:{ models }, terrain, heightAt: () => 221.86 };
  const frame = {
    world, settings:{preset:'ultra'}, group:new Group(), camera:{ position:new Vector3(1606,224,-3760) },
    sky:{ time:1, nightK:0 }, climate:{ bare:false, rain:0, autumn:0 }, dt:1/60, weight:1,
  };
  const instance = createLayer(frame);
  try {
    instance.update(frame);
    frame.group.updateMatrixWorld(true);
    instance.update(frame);
    assert.equal(frame.group.children.length, 1);
    const contacts = world.gardenContacts;
    assert(contacts.walls.size && contacts.paths.size);
    for(let d=0; d<3.6; d+=.1) {
      const q = {x:plan.entrance.x+d*plan.entrance.nx, z:plan.entrance.z+d*plan.entrance.nz};
      assert.equal(contacts.collide(q,.38,{interior:true,yLo:222.26,yHi:223.4}),false);
    }
    models.clear();
    instance.update(frame);
    assert.equal(frame.group.children.length,0);
    for (const index of [contacts.walls,contacts.paths,contacts.posts]) assert.equal(index.size,0);
    // At the green door an interior obstacle nudges the character .38 m
    // off centre. Test the narrow gap at the inner edge of the old sill.
    const door = {x:1602.45,z:-3750.1,nx:.28547659,nz:-.95838568,w:2};
    models.set(141563563,{shelled:true,plan:{
      id:141563563,y0:221.3455,floors:[{y:221.6455}],entrance:door,
    }});
    instance.update(frame);
    for (const side of [-.38,0,.38]) {
      for (let d=-.71; d<-.56; d+=.01) {
        const x = door.x + d*door.nx - side*door.nz;
        const z = door.z + d*door.nz + side*door.nx;
        assert(Math.abs(contacts.floor(x,z,222)-221.6455)<.01);
      }
    }
  } finally { instance.dispose(); }
  assert.equal(world.gardenContacts,undefined);
});
