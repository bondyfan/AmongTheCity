import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { shots, captions, filmEnd, needsSeek } from '../js/welcome/film/cut.js';
import { downtown, holdCourtyard } from '../js/welcome/film/downtown.js';
register(new URL('./three-alias.mjs', import.meta.url));
const T = await import('three');
const { direct } = await import('../js/welcome/film/director.js');

test('Palác uses the existing panes without losing the live storefront on exit', async () => {
  const { glaze } = await import('../js/welcome/film/palac/glass.js');
  const root = new T.Group(), shell = new T.Group();
  shell.name = 'Plášť';
  root.add(shell);
  const materials = { streetGlass: new T.MeshBasicMaterial(), streetBack: new T.MeshBasicMaterial() };
  const sheet = new T.BufferGeometry();
  sheet.setAttribute('position',new T.Float32BufferAttribute([0,0,0,3.7,0,0,3.7,4,0,0,4,0],3));
  sheet.setAttribute('color',new T.Float32BufferAttribute(Array(12).fill(1),3));
  sheet.setIndex([0,1,2,0,2,3]);
  const a = new T.Mesh(sheet,materials.streetGlass), b = new T.Mesh(sheet,materials.streetBack);
  const streetView = a.onBeforeRender = () => assert.fail('Unexpected street render');
  shell.add(a,b);
  const restore = glaze({root,materials});
  a.onBeforeRender();
  assert.equal(a.geometry.attributes.position,sheet.attributes.position);
  assert.equal(a.geometry.attributes.uv1.getX(2),.25);
  assert.equal(a.geometry.attributes.uv1.getY(2),.25);
  assert.equal(a.geometry.attributes.normal.getZ(0),1);
  assert.equal(sheet.attributes.color.getX(0),1);
  assert.equal(b.visible,false);
  restore();
  assert.equal(a.onBeforeRender,streetView);
  assert.equal(a.material,materials.streetGlass);
  assert.equal(b.visible,true);
  assert.equal(a.geometry,sheet);
  assert.equal(b.geometry,sheet);
});

function setup({ narrow = false, sites, pending } = {}) {
  const record = { ended: 0, sound: 0, titles: 0, pause: 0, disposed: [], samples: [], frames: [] };
  const scene = new T.Scene(), player = { pos: { x: 25, z: -122 }, y: 223, heading: Math.PI, mesh: new T.Group() };
  player.mesh.rotation.y = Math.PI;
  const camera = new T.PerspectiveCamera(61, narrow ? .5 : 16/9, .15, 700);
  camera.position.set(1, 2, 3);
  const live = new T.Group();
  scene.add(live);
  const ctx = { scene, camera, player, world: { terrain: { heightAt: () => 223 } },
    loanCar: {x: 27.3, z: -119.7}, camReset() { record.yaw = player.heading; },
    finishFilm() { record.ended++; film.dispose(); } };
  const factories = {};
  for (const shot of shots) factories[shot.name] = ({ root, reduced, mobile, ground }) => {
    assert.equal(root.parent, scene);
    assert.equal(reduced && mobile, narrow);
    assert.equal(ground(25, -122), 223);
    return {
      sample(t) {
        record.samples.push([shot.name, t]);
        assert.ok(t >= 0 && t <= shot.end - shot.start);
        assert.ok(root.visible || (shot.name === 'kitchen' && t === 0));
        return { eye: [10, 12, 14], target: [0, 0, 0], fov: 40, far:shot.name==='palac' ? 185 : undefined };
      },
      dispose() { record.disposed.push(shot.name); },
    };
  };
  let time = 0;
  const film = direct(ctx, factories, {
    reduced: narrow, mobile: narrow, now: () => time, sites,
    sound: { pending, sync(t) { record.track = t; }, pause() { record.pause++; }, dispose() { record.sound++; } },
    overlay: { show(t, name) { record.frames.push([name,t]); }, dispose() { record.titles++; } },
  });
  function step(dt, wall = dt) {
    time += wall;
    film.update(dt);
    film.afterCamera(dt);
    film.presented();
  }
  function clean(ended = 1) {
    assert.equal(record.ended, ended);
    assert.equal(record.sound, 1);
    assert.equal(record.titles, 1);
    assert.deepEqual(scene.children, [live]);
    assert.equal(camera.near, .15);
    assert.equal(camera.fov, 61);
    assert.equal(camera.far, 700);
  }
  return { film, step, record, factories, clean, ctx };
}

test('one continuous clock, one visible set and one handoff to the moving rig', () => {
  const { step, film, ctx, record, clean } = setup();
  const { camera, scene } = ctx;
  const count=filmEnd*20;
  for (let frame = 1; frame <= count; frame++) {
    film.update(.05);
    assert.equal(camera.fov, 61);
    camera.position.set(frame,2,3);
    camera.rotation.set(.01,.21,0);
    const rig = camera.quaternion.clone();
    film.afterCamera(.05);
    film.presented();
    if (frame < count) {
      assert.equal(scene.children.filter(o => o.visible).length, 2);
      assert.ok(scene.children.length <= 3);
      assert.equal(record.track, record.frames.at(-1)[1]);
    }
    if (frame === count-1) {
      assert.ok(camera.position.distanceTo(new T.Vector3(frame,2,3)) < 1e-6);
      assert.ok(camera.quaternion.angleTo(rig) < 1e-6);
    }
  }
  step(.05);
  assert.deepEqual(record.disposed, shots.map(s => s.name));
  assert.equal(camera.position.x, count);
  assert.ok(captions.every(([a, b]) => a < b && record.frames.some(([, t]) => t >= a && t <= b)));
  film.skip();
  clean();
});

test('a skip or full orbit leaves the walker facing the city with the parked car in place', () => {
  for (const t of [0,14.4,19.65,23.89,38.2,filmEnd]) {
    const {step,ctx,clean,record,film} = setup();
    assert.equal(record.yaw,0);
    ctx.player._cit = {state:{calm:false}};
    ctx.camera.position.set(25,226,-117.17);
    if (t) step(t);
    assert.equal(ctx.camera.far,t===19.65 ? 185 : 700);
    assert.equal(ctx.player._cit.state.calm,t===38.2);
    if (t < filmEnd) film.skip();
    assert.equal(ctx.player._cit.state.calm,false);
    assert.equal(ctx.player.heading,0);
    assert.equal(ctx.player.mesh.rotation.y,0);
    assert.equal(ctx.camera.position.z,-117.17);
    assert.deepEqual(ctx.loanCar,{x:27.3,z:-119.7});
    clean();
  }
});

test('the site and drill share a cut, missing cranes do not cost the drill or its sync', () => {
  for (const wide of [true,false]) {
    const {step,film,record,clean} = setup({sites:{
      ready: name => name !== 'pernerka' || wide, interior: () => true, leave() {},
    }});
    step(13.39);
    step(.01);
    if (wide) {
      assert.deepEqual(record.frames.at(-1),['pernerka',13.4]);
      step(2.45);
    }
    assert.equal(record.frames.at(-1)[0],'mason');
    assert.ok(Math.abs(record.track - 15.85) < 1e-8);
    film.skip();
    clean();
  }
});

test('the mobile window flight has ground, parked cars and a city behind the cat', () => {
  const world = {built:new Map()};
  const yard = holdCourtyard(world);
  const held = world._streamHold;
  // Sample the centre and sides of the actual 185 m, 33 degree camera
  // at the end of the tracking shot, in a landscape Safari tab.
  for (const z of [0,45,95,140,185]) for (const u of [-1,0,1]) {
    const side = z * Math.tan(16.5 * Math.PI / 180) * 956 / 376 * u;
    const cx = Math.floor((361 + z*.664 + side*.741) / 120);
    const cz = Math.floor((-294 - z*.741 + side*.664) / 120);
    assert.equal(held.cells.get(cx+','+cz)?.lod,'full');
  }
  assert.equal(held.cells.has('7,-5'),false);
  yard.prepareDoors();
  assert.ok(world._streamHold.cells.has('7,-5'));
  assert.ok(world._streamHold.cells.has('3,-3'));
  assert.equal(held.cells.has('7,-5'),false);
  yard.release();
  assert.equal(world._streamHold,undefined);
  const replacement = holdCourtyard(world);
  const external = world._streamHold = {cells:new Map()};
  assert.equal(holdCourtyard(world),undefined);
  replacement.prepareDoors();
  replacement.release();
  assert.equal(world._streamHold,external);
});

test('return only new courtyard blocks still outside the player view and chase', () => {
  const dropped = [];
  const world = {built:new Map([['4,-5',{}]]),edgeX:25,edgeZ:-122,edgeR:240,
    _requeueCells(keys){ dropped.push(...keys); }};
  const yard = holdCourtyard(world);
  yard.prepareDoors();
  yard.release();
  yard.release();
  assert.deepEqual(dropped.sort(),['3,-4','3,-5','4,-3','4,-4']);
});

test('a covered mobile transfer requests the complete downtown route in order', () => {
  const world = {built:new Map()};
  const route = downtown(world,true,true);
  const start = world._streamHold;
  assert.deepEqual([...start.cells.keys()],['7,-5','8,-5']);
  route.advance(0);
  assert.equal(world._streamHold,start);
  route.advance(.5);
  assert.equal(world._streamHold.cells.size,11);
  assert.equal(start.cells.size,2);
  route.advance(1);
  const expected={built:new Map()};
  downtown(expected,true);
  assert.deepEqual(world._streamHold,expected._streamHold);
  route.releaseCentre();
  route.advance(1);
  assert.equal(world._streamHold.cells.size,5);
  route.release();
  assert.equal(world._streamHold,undefined);
  const second=downtown(world,true,true);
  const external=world._streamHold={cells:new Map()};
  second.advance(.7);
  second.release();
  assert.equal(world._streamHold,external);
});

test('only the two sight lines are held and an external route is never evicted', () => {
  let releases=0;
  const world={
    interiors:{palac:{k:{root:{parent:{}}}}},built:new Map(),_detail:new Map(),
    mats:{ortho:{holdTiles:()=>({release(){releases++;}})}},
  };
  const stop=downtown(world);
  assert.ok(!stop.ready('miru') && !stop.ready('palac'));
  for (const [key,cell] of world._streamHold.cells) {
    assert.equal(cell.lod,'full');
    world.built.set(key,{visible:true});
    world._detail.set(key,'full');
  }
  assert.ok(stop.ready('miru') && stop.ready('palac'));
  world._detail.set('13,-6','shell');
  assert.ok(!stop.ready('miru') && stop.ready('palac'));
  stop.release();
  stop.release();
  assert.equal(releases,1);
  assert.equal(world._streamHold,undefined);
  const external=world._streamHold={cells:new Map()};
  downtown(world).release();
  assert.equal(world._streamHold,external);
});

test('a missing kitchen and a broken shot skip their own audio and release their groups', () => {
  const { step, factories, record, film, clean } = setup();
  delete factories.kitchen;
  delete factories.pernerka;
  delete factories.palac;
  delete factories.miru;
  factories.mason = () => ({ sample() { return { eye:[NaN,1,1] }; },
    dispose() { record.disposed.push('broken'); } });
  step(6.54);
  step(.1);
  assert.deepEqual(record.frames.at(-1), ['street', 26.55]);
  assert.equal(record.track, 26.55);
  film.skip();
  assert.deepEqual(record.disposed, ['arrival','broken','street']);
  clean();
});

test('no assets and no car still give a real, finite over-shoulder view', () => {
  const { factories, ctx, step, clean, record } = setup({ narrow: true });
  delete ctx.loanCar;
  for (const key of Object.keys(factories)) delete factories[key];
  step(.1);
  assert.equal(record.track, 37.4);
  assert.ok(ctx.camera.position.toArray().every(Number.isFinite));
  assert.ok(ctx.camera.fov > 51);
  step(3.2);
  clean();
});

test('skip also disposes the next prepared shot and restores the current walking camera', () => {
  const { film, step, ctx, clean, record } = setup({ narrow: true });
  step(6);
  film.update(.01);
  ctx.camera.position.set(3,4,5);
  film.afterCamera(.01);
  film.skip();
  film.skip();
  step(42);
  assert.deepEqual(record.disposed, ['arrival','kitchen']);
  assert.deepEqual(ctx.camera.position.toArray(), [3,4,5]);
  clean();
});

test('skip during loading and owner teardown are independent and idempotent', () => {
  for (const finish of [false,true]) {
    const { film, step, factories, clean, record } = setup();
    factories.arrival = null;
    step(.12);
    if (finish) film.skip();
    film.dispose();
    film.skip();
    step(1);
    assert.deepEqual(record.frames, []);
    clean(Number(finish));
  }
});

test('sound has a limited head start without consuming the opening frame', () => {
  for (const slow of [false,true]) {
    let decoding = true;
    const {film, step, record, clean} = setup({ pending: () => decoding });
    step(.05);
    assert.equal(record.frames.length,0);
    assert.deepEqual(record.samples,[['arrival',0]]);
    assert.equal(record.track,undefined);
    decoding = slow;
    step(.05, slow ? 1.46 : .07);
    assert.equal(record.track,.001);
    film.skip();
    clean();
  }
});

test('physics substeps cannot slow the dialogue, hidden time cannot advance it', () => {
  const { film, step, clean, record } = setup();
  step(.01);
  step(.05, .25);
  assert.equal(record.track, .26);
  film.pause();
  step(.05, 100);
  assert.equal(record.pause, 1);
  assert.equal(record.track, .31);
  film.skip();
  clean();
});

test('alternating render latency does not drift ahead of the sound track', () => {
  const { step, film, clean, record } = setup();
  step(.016);
  for (let i=0; i<600; i++) step(.016, i%2 ? .022 : .010);
  assert.ok(Math.abs(record.track - 9.616) < 1e-8);
  film.skip();
  clean();
});

test('a late furniture upload does not restart audio, sustained drift and missing shots do', () => {
  assert.equal(needsSeek(.163,.001),false);
  assert.equal(needsSeek(.004,.163),false);
  assert.equal(needsSeek(.17,.163),true);
  assert.equal(needsSeek(-3.15,.003),true);
});

test('a slow first apartment frame does not rewind the soundtrack', () => {
  const {step, film, record, clean} = setup();
  step(6.6);
  step(.05,.785);
  assert.ok(Math.abs(record.track-7.385)<1e-8);
  film.skip();
  clean();
});

test('a late flat may still arrive before its cut, losing it cuts both sound and picture', () => {
  let ready = false, inside = true, left = 0;
  const { step, film, ctx, record, clean } = setup({ sites: {
    ready: name => name !== 'kitchen' || ready,
    interior: () => inside,
    leave: () => left++,
  } });
  step(4.5);
  assert.equal(ctx.scene.children.length, 2);
  ready = true;
  step(.1);
  assert.equal(ctx.scene.children.length, 3);
  assert.equal(ctx.scene.children.at(-1).visible, false);
  step(2.1);
  assert.equal(record.frames.at(-1)[0], 'kitchen');
  inside = false;
  step(.1);
  assert.deepEqual(record.frames.at(-1), ['pernerka',13.4]);
  assert.equal(record.track, 13.4);
  film.skip();
  assert.equal(left, 1);
  clean();
});

test('a failed warmup releases its resources and is looked up only once more at the cut', () => {
  const {step, film, factories, record, clean} = setup();
  const loaded = factories.kitchen;
  let attempts = 0, disposed = 0;
  factories.kitchen = input => ++attempts > 1 ? loaded(input) :
    { sample:() => undefined, dispose:() => disposed++ };
  step(6.41);
  step(.04);
  assert.equal(disposed,1);
  assert.equal(attempts,1);
  step(.16);
  assert.equal(attempts,2);
  assert.equal(record.frames.at(-1)[0], 'kitchen');
  film.skip();
  clean();
});

test('Cars by the film camera borrow the near model for one draw, including all four wheels', async () => {
  const { locations } = await import('../js/welcome/film/locations.js');
  const { ctx, film, clean } = setup();
  function parked(x,z,far=true) {
    const mesh=new T.Group();
    const wheels=Array.from({length:4},()=>({visible:!far}));
    mesh.userData.lod={near:{visible:!far},far:{visible:far},far_:far,wheels};
    return {x,z,mesh};
  }
  const parkedCar=parked(365,-295), farther=parked(440,-294), hidden=parked(363,-294);
  const alreadyNear=parked(362,-295,false);
  hidden.mesh.visible=false;
  const cars=new Set([parkedCar,farther,hidden,alreadyNear]);
  ctx.vehicles={cars,focus:ctx.player.pos};
  const sites=locations(ctx);
  const lod=parkedCar.mesh.userData.lod;
  try {
    ctx.camera.position.set(361,220.6,-294);
    sites.detailCars();
    sites.detailCars();
    assert.ok(lod.near.visible && !lod.far.visible && lod.wheels.every(w=>w.visible));
    assert.ok(hidden.mesh.userData.lod.far_ && farther.mesh.userData.lod.far_);
    assert.equal(ctx.vehicles.focus,ctx.player.pos);
    await Promise.resolve();
    assert.ok(!lod.near.visible && lod.far.visible && lod.wheels.every(w=>!w.visible));
    assert.equal(alreadyNear.mesh.userData.lod.far_,false);
    sites.detailCars();
    assert.equal(lod.far_,false);
  } finally { sites.dispose(); film.skip(); clean(); }
  assert.equal(lod.far_,true);
});

test('only the live apartment can light the main camera and the game retains its render hook', async () => {
  const { locations } = await import('../js/welcome/film/locations.js');
  const { flatLight, updateRoom } = await import('../js/roomlight.js');
  const { ctx, film, clean } = setup();
  const { world, scene, camera } = ctx;
  let calls = 0;
  const original = scene.onBeforeRender = () => { calls++; };
  const house = {
    detail:true, m:{}, floor:{y:224,h:2.7}, lights:[],
    flat:{door:{u:1,v:2},side:1,span:6,depth:7,windows:[]},
    p:{fr:{cx:356,cz:-277,ux:0,uz:1,vx:-1,vz:0,hu:12,hv:9},block:{middle:0,hall:1}},
  };
  ctx.sky = {nightK:0, warm:.2, exposure:1};
  const lights=[new T.PointLight(0xffffff,0), new T.PointLight(0xffffff,0)];
  world.interiors = {models: new Map([[1,{house}]]), visit:{lights}};
  const sites = locations(ctx);
  assert.equal(sites.ready('arrival'),false);
  assert.equal(sites.ready('mason'),false);
  assert.equal(sites.ready('pernerka'),false);
  world.pernerka = {root:new T.Group()};
  scene.add(world.pernerka.root);
  assert.ok(sites.ready('pernerka') && sites.ready('mason'));
  world.pernerka.root.visible = false;
  assert.ok(!sites.ready('pernerka') && !sites.ready('mason'));
  scene.remove(world.pernerka.root);
  assert.equal(sites.interior([75,288,-205]), false);
  assert.equal(sites.interior([356,228,-277]), false);
  const bubble = new T.Sprite(new T.SpriteMaterial({map:new T.CanvasTexture({})}));
  bubble.renderOrder = 13;
  scene.add(bubble);
  assert.ok(sites.interior([353,225,-276]));
  assert.ok(lights.every(l=>l.visible));
  updateRoom(world.interiors.visit, ctx.sky); // sky.js, just before rendering
  scene.onBeforeRender(null,scene,new T.Camera());
  assert.equal(bubble.layers.mask,1);
  assert.equal(flatLight.flatOrigin.value.w, 0);
  scene.onBeforeRender(null,scene,camera);
  assert.equal(bubble.layers.mask,0);
  assert.deepEqual(flatLight.flatOrigin.value.toArray(),[354,224,-276,1]);
  assert.equal(calls,2);
  assert.deepEqual(world.interiors.visit,{lights});
  sites.leave();
  assert.ok(lights.every(l=>l.visible));
  assert.equal(flatLight.flatOrigin.value.w,0);
  sites.dispose();
  assert.equal(bubble.layers.mask,1);
  scene.remove(bubble);
  assert.equal(scene.onBeforeRender,original);
  film.skip();
  clean();
});

test('camera preparation alone cannot play a cue or resurrect it after skip',()=>{
  const {film,record,clean}=setup();
  film.update(.05);
  film.afterCamera(.05);
  assert.equal(record.track,undefined);
  film.presented();
  assert.equal(record.track,.05);
  film.update(.05);
  film.afterCamera(.05);
  film.skip();
  film.presented();
  assert.equal(record.track,.05);
  clean();
});
