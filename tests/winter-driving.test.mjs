import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import './car-canvas.mjs';
register(new URL('./three-alias.mjs', import.meta.url));

const { Scene, PerspectiveCamera, Matrix4, Vector3 } = await import('three');
const { climate } = await import('../js/climate.js');
const { windscreen } = await import('../js/driver-rain.js');
const { cabinSpec, Vehicles, attachCabin, eyeAnchor, detachCabin } = await import('../js/vehicles.js');
const { getSettings } = await import('../js/settings.js');
const { seat, capture } = await import('../js/driver-optics.js');
const { glowMaterial } = await import('../js/lampglow.js');
const { SnowRuts } = await import('../js/snow-ruts.js');
const { updatePrecipitation } = await import('../js/precipitation.js');

function weather(t, flakes) {
  const previous = { ...climate };
  t.after(() => Object.assign(climate, previous));
  Object.assign(climate, { rain: 0, snow: 1, flakes });
}

test('the contact shadow clears a level track on a cross slope without lifting the car', t => {
  weather(t, .6);
  const fleet = new Vehicles(new Scene());
  const matrix = new Matrix4();
  for (const kind of ['golf4', 'octavia', 'van']) {
    const car = fleet.add(kind, 0, 0, 0, 0x014680);
    // At the cut end of a path one side is still on the raised deck.
    car._gr = .044;
    car.offroad = 1;
    fleet.update(1/60);
    fleet._blobs.getMatrixAt(0,matrix);
    const wheel = new Vector3(-.3,0,0).applyMatrix4(matrix);
    assert.ok(wheel.y > .05, kind);
    assert.equal(car.mesh.position.y, 0);
    car.offroad = 0;
    fleet.update(1/60);
    fleet._blobs.getMatrixAt(0,matrix);
    assert.ok(Math.abs(matrix.elements[13]-.035) < .001);
    fleet.remove(car);
  }
});

test('street lamp scatter follows moving weather independently of snow cover', t => {
  weather(t, 0);
  climate.fog = 0;
  const lamp = glowMaterial({ range: 120, size: .3, defines: { STREET_LENS: 1 } });
  t.after(() => lamp.dispose());
  const { uScatter } = lamp.uniforms;
  assert.equal(uScatter.value, 0);
  climate.flakes = .6;
  assert.equal(uScatter.value, .6);
  climate.fog = .8;
  assert.equal(uScatter.value, 1);
});

test('centre and door mirrors share the capture budget and release both targets', t => {
  weather(t, 1);
  const scene = new Scene(), fleet = new Vehicles(scene), settings = getSettings();
  const car = fleet.add('golf4', 0, 0, 0, 0x384f79);
  const ruts = new SnowRuts(scene);
  const ground = { x: 0, y: 0, z: 5, sx: 0, sz: 0, depth: 1 };
  ruts.add({}, ground, { ...ground, z: 4 }, 0, -1, 1, .12, 0);
  ruts.age(3);
  const preset = settings.preset;
  t.after(() => {
    settings.preset = preset;
    seat(null);
    detachCabin(car);
    fleet.remove(car);
    ruts.dispose();
  });
  const camera = new PerspectiveCamera(68, 1.65, .05, 100);
  attachCabin(car);
  camera.position.copy(eyeAnchor(car));
  camera.rotation.x = -.126;
  settings.preset = 'high';
  seat(car, .016);
  let draws = 0, disposed = 0;
  const renderer = {
    shadowMap: { autoUpdate: true, needsUpdate: true },
    getRenderTarget: () => null, getClearAlpha: () => 1, getClearColor() {}, setClearColor() {},
    setRenderTarget(target) { target?.addEventListener('dispose', () => disposed++); },
    render(rear) {
      draws++;
      const trail = rear.children.find(o => o.geometry === ruts.mesh.geometry);
      assert.ok(trail?.visible);
      assert.equal(trail.material.uniforms.uRutTime.value, ruts.clock.value);
    },
    info: { render: { calls: 1, triangles: 1 } },
  };
  capture(renderer, scene, camera);
  assert.equal(draws, 1);
  ruts.age(.2);
  capture(renderer, scene, camera);
  assert.equal(draws, 2);
  const mirrors = [0, -1].map(side => car.mesh.getObjectByName('Driver lens ' + side).material.uniforms);
  assert.ok(mirrors.every(m => m.live.value && m.rear.value?.isTexture));
  assert.notEqual(mirrors[0].rear.value, mirrors[1].rear.value);
  settings.preset = 'low';
  seat(car, .016);
  capture(renderer, scene, camera);
  assert.equal(draws, 2);
  assert.equal(disposed, 2);
  assert.ok(mirrors.every(m => !m.live.value && !m.rear.value));
  assert.equal(renderer.shadowMap.needsUpdate, true);
});

test('only falling snow wets the screen, faster driving shortens the wipe interval', t => {
  weather(t, 0);
  const glass = windscreen(cabinSpec('fabia'));
  const u = glass.mesh.material.uniforms;
  const car = { speed: 0 };
  const tick = n => { for (let i = 0; i < n; i++) glass.update(.05, car, false); };
  tick(30);
  assert.equal(u.amount.value, 0);
  assert.equal(u.phase.value, 1);
  climate.flakes = 1;
  const strokes = () => u.cycle.value + u.phase.value;
  const start = strokes();
  tick(160);
  const stopped = strokes(), wet = u.amount.value;
  assert.equal(u.slush.value, 1);
  assert.ok(wet > 0 && stopped > start);
  car.speed = 28;
  tick(160);
  assert.ok(strokes() - stopped > stopped - start);
  assert.ok(u.amount.value > wet);
  climate.flakes = 0;
  tick(60);
  assert.equal(u.phase.value, 1);
  assert.equal(u.amount.value + u.slush.value, 0);
});

test('snow reads the live light maps, tracks sliding and reversing, hides under cover', t => {
  weather(t, 1);
  const scene = new Scene(), sky = { time: 12, nightK: 1 };
  const pools = { _on: 1, count: 0, beams: { count: 1 } };
  const car = { speed: 15, _lat: -1, heading: 0 };
  const update = (low, covered) => updatePrecipitation(scene, sky, low, covered, pools, car);
  const renderer = { getRenderTarget: () => ({ height: 850 }) };
  update(false, false);
  const { drops } = sky, u = drops.material.uniforms;
  const full = drops.geometry.drawRange.count;
  assert.deepEqual(u.uVelocity.value.toArray(), [-1, -15]);
  drops.onBeforeRender(renderer);
  assert.equal(u.uPools.value.z, 0);
  pools.map = { out: { tex: {}, beamTex: {}, cx: 3, cz: 4, size: 400, baseY: 215,
    bx: 2, bz: 5, beamSize: 384 } };
  drops.onBeforeRender(renderer);
  assert.equal(u.uBeam.value, pools.map.out.beamTex);
  assert.deepEqual(u.uPools.value.toArray(), [3, 4, 1 / 400, 215]);
  assert.deepEqual(u.uBeams.value.toArray(), [2, 5, 1 / 384]);
  pools.beams.count = 0;
  car.speed = -6;
  update(true, false);
  drops.onBeforeRender(renderer);
  assert.equal(u.uBeam.value, null);
  assert.equal(u.uVelocity.value.y, 6);
  assert.ok(drops.geometry.drawRange.count < full);
  assert.equal(scene.children.length, 1);
  update(false, true);
  assert.equal(drops.visible, false);
  climate.flakes = 0;
  update(false, false);
  assert.equal(drops.visible, false);
});
