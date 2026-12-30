import { register } from 'node:module';
import assert from 'node:assert/strict';
import test from 'node:test';
import { CRANES, GRADE, collideYard } from '../js/pernerka/plan.js';

register(new URL('./three-alias.mjs', import.meta.url));
const T = await import('three');
const { Pernerka } = await import('../js/pernerka/world.js');
const { createShot } = await import('../js/welcome/film/pernerka/index.js');
const { lens, validView } = await import('../js/welcome/film/lens.js');
const ground = (x, z) => GRADE + .02*(z + 156);

function setup(aspect, reduced = false, extended = false) {
  const scene = new T.Scene(), root = new T.Group();
  const pernerka = new Pernerka(scene);
  pernerka.update({x: 25, z: -122});
  scene.add(root);
  const camera = new T.PerspectiveCamera(54, aspect, .12, 1500);
  const ctx = {camera, scene, world: {pernerka}};
  const shot = createShot({ctx, root, mobile: aspect < 1, reduced, ground, extended});
  scene.updateMatrixWorld(true);
  return {ctx, root, camera, pernerka, shot};
}

test('Pernerka: the free cut covers the whole push at double speed, up to the last frame', () => {
  for (const aspect of [16/9, 390/844]) {
    const original = setup(aspect).shot;
    const free = setup(aspect, false, true).shot;
    const still = setup(aspect, true, true).shot;
    for (let i = 0; i <= 49; i++) {
      assert.deepEqual(free.sample(i / 40), original.sample(i / 20));
    }
    assert.ok(free.sample(1.225).eye[2] < free.sample(1.2).eye[2]);
    assert.deepEqual(free.sample(2.45), free.sample(1.225));
    assert.deepEqual(still.sample(0), still.sample(2.45));
    for (const shot of [original, free, still]) shot.dispose();
  }
});

for (const aspect of [16/9, 390/844]) {
  test('Pernerka: pedestrian view from the station towards the cranes at ' + aspect, () => {
    const {camera, shot, root, pernerka} = setup(aspect);
    const rig = lens(camera);
    const inFrame = (x, y, z) => {
      const p = new T.Vector3(x, GRADE + y, z).project(camera);
      return Math.abs(p.x) < 1 && Math.abs(p.y) < .916 && Math.abs(p.z) < 1;
    };
    for (let i = 0; i <= 98; i++) {
      const t = i / 40, view = shot.sample(t);
      assert.ok(validView(view));
      const [x,y,z] = view.eye;
      assert.ok(z > -160 && z < -155 && Math.abs(x - 17.3) < .6, 'outside the station footway');
      assert.ok(Math.abs(y - ground(x,z) - 1.66) < .001, 'eye height');
      assert.ok(view.target[2] < -192 && view.target[1] > y, 'look up towards the site');
      assert.equal(collideYard({x,z}, 3, y), false);
      rig.frame(view, 13.4 + t);
      assert.ok(inFrame(38, 1.04, -192), 'Pernerka sign off frame at ' + t);
      const masts = CRANES.filter(c => inFrame(c.x, c.top, c.z));
      assert.ok(masts.length >= (aspect > 1 ? 5 : 3), 'cranes at ' + t + ': ' + masts.length);
      assert.ok(masts.some(c => c.number === 6));
      rig.restore();
    }
    const end = shot.sample(2.45);
    assert.ok(Math.abs(end.target[0] - 61.58) < .001 && end.target[2] === -247);
    const sign = pernerka.root.getObjectByName('Pernerka / sign');
    const eye = new T.Vector3(...end.eye);
    const centre = new T.Vector3(38, GRADE + 1.04, -191.898);
    const ray = new T.Raycaster(eye, centre.sub(eye).normalize());
    assert.equal(ray.intersectObject(pernerka.root)[0].object, sign);
    assert.equal(root.userData.column, 1563);
    assert.equal(root.userData.slab, 1542);
    shot.dispose();
  });
}

test('Pernerka: deterministic seeking, reduced motion and ownership of the live site', () => {
  for (const reduced of [true, false]) {
    const {shot, root, ctx, pernerka, camera} = setup(16/9, reduced);
    const start = shot.sample(0);
    const end = shot.sample(3);
    assert.deepEqual(end, shot.sample(2.45));
    assert.deepEqual(start, shot.sample(-1));
    if (reduced) assert.deepEqual(start, end);
    else assert.notDeepEqual(start.eye, end.eye);
    assert.equal(root.children.length, 0);
    assert.equal(camera.position.length(), 0);
    shot.dispose();
    shot.dispose();
    assert.equal(shot.sample(1), undefined);
    assert.equal(pernerka.root.parent, ctx.scene);
    assert.ok(pernerka.root.visible);
  }
});

test('Pernerka: skip an absent, hidden or unloaded site without trying to stream it', () => {
  const {ctx, pernerka, shot, root} = setup(16/9);
  pernerka.update({x: 1700, z: -122});
  assert.equal(shot.sample(1), undefined);
  pernerka.update({x: 2800, z: -122});
  assert.equal(shot.sample(1), undefined);
  assert.equal(createShot({ctx, root}).sample(0), undefined);
  assert.equal(pernerka.root, null);
});
