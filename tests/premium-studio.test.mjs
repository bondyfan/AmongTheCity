import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, PerspectiveCamera, Vector3 } from '../libs/three.module.js';
import { cameraBlock, createDirector, defaults, interpolate, poseChoices } from '../js/premium/studio/director.js';
import { drawWorld, watchScene } from '../js/premium/studio/frames.js';
import { crop, record } from '../js/premium/studio/media.js';
import { getPhoto, listPhotos, saveShot, deleteShot, MAX_FILE } from '../js/premium/studio/album.js';
import { install } from '../js/premium/studio/install.js';

function host() {
  const state = { act: { clip: 'previous' }, actOn: false };
  const ctx = {
    game: { mode: 'play' }, graphicsApi: 'webgpu', gpuCanvas: { isConnected: true },
    camera: new PerspectiveCamera(60, 16/9, .3, 840),
    scene: {}, world: {}, profileKey: () => 'solo:a', signal: new AbortController().signal,
    player: { mesh: new Group(), grounded: true, speed: 0, pos: { x: 2, z: 8 }, y: 1, heading: 0,
      _cit: { state, actDur: role => role === 'wave' ? 3 : 0,
        act(role, time) { Object.assign(state.act, { role, time }); } } },
    isBusy: ({ except }) => except !== 'studio',
  };
  return ctx;
}

test('camera refuses network players, dangerous activities, lost GPU and moving vehicles', () => {
  const ctx = host();
  assert.equal(cameraBlock(ctx), '');
  for (const props of [{ net: { online: false } }, { career: { multiplayerKey: () => 'room' } },
    { isBusy: () => true }, { graphicsApi: null }, { gpuCanvas: null }, { profileKey: () => null },
    { inInterior: () => true }, { waterPlay: { active: true } }, { worldMap: { open: true } }]) {
    assert.ok(cameraBlock({ ...ctx, ...props }));
  }
  ctx.player.mesh.layers.set(4);
  assert.ok(cameraBlock(ctx));
  ctx.player.mesh.layers.set(0);
  ctx.player.inCar = ctx.game.car = { speed: -1 };
  assert.ok(cameraBlock(ctx));
  ctx.game.car.speed = 0;
  assert.equal(cameraBlock(ctx), '');
  assert.equal(poseChoices(ctx.player).length, 1);
});

test('one frame owns the pose and camera, including renderer errors', () => {
  const ctx = host(), frame = { scene: ctx.scene, camera: ctx.camera, blur: 1 };
  const { state } = ctx.player._cit, previous = state.act;
  assert.deepEqual(poseChoices(ctx.player).map(([role]) => role), ['', 'wave']);
  const director = createDirector(ctx);
  let presented = 0, normal = 0;
  const off = watchScene(ctx.scene, {
    before: f => director(f, defaults(false), 'wave', .5),
    present: () => presented++,
    failed: error => assert.fail(error.message),
  });
  const gpu = { render(f) {
    if (f === frame) { normal++; return; }
    assert.notEqual(f.camera, ctx.camera);
    assert.equal(f.camera.far, 840);
    assert.equal(f.blur, 0);
    assert.equal(state.act.time, 1.5);
    state.actOn = true;
  } };
  drawWorld(gpu, frame, null);
  drawWorld(gpu, frame, 'webgpu');
  assert.equal(presented, 1);
  assert.equal(state.act, previous);
  assert.equal(state.actOn, false);
  assert.throws(() => drawWorld({ render() { throw Error('interrupted'); } }, frame, 'webgpu'), /interrupted/);
  assert.equal(state.act, previous);
  assert.deepEqual(previous, { clip: 'previous' });
  assert.equal(ctx.camera.fov, 60);
  assert.deepEqual(ctx.camera.position.toArray(), [0, 0, 0]);
  off();
  drawWorld(gpu, frame, 'webgpu');
  assert.equal(normal, 2);
});

test('an encoder failure is isolated, while the game can keep drawing', () => {
  const ctx = host(), frame = { scene: ctx.scene, camera: ctx.camera };
  let failures = 0, renders = 0;
  const off = watchScene(frame.scene, { before: () => ({ frame, restore() {} }),
    present() { throw Error('tainted'); }, failed() { failures++; off(); } });
  const gpu = { render() { renders++; } };
  drawWorld(gpu, frame, 'webgpu');
  drawWorld(gpu, frame, 'webgpu');
  assert.equal(failures, 1);
  assert.equal(renders, 2);
});

test('camera stops before a wall, movement is bounded, crops do not upscale', () => {
  const ctx = host();
  let rays = 0;
  ctx.world.interiors = { traceImpact: () => { rays++; return { distance: 1 }; } };
  const lens = defaults(false), end = { ...lens, yaw: lens.yaw + 90 };
  const target = new Vector3(2, 2, 8);
  const direct = createDirector(ctx);
  const shot = direct({ camera: ctx.camera }, lens);
  assert.ok(Math.abs(shot.frame.camera.position.distanceTo(target) - .82) < 1e-6);
  direct({ camera: ctx.camera }, lens);
  assert.equal(rays, 1);
  ctx.world.interiors.damageVersion = 2;
  direct({ camera: ctx.camera }, lens);
  assert.equal(rays, 2);
  assert.deepEqual(interpolate(lens, end, -1), lens);
  assert.equal(interpolate(lens, end, .5).yaw, 60);
  assert.deepEqual(interpolate(lens, end, 2), end);
  assert.deepEqual(crop(3840, 2160, 'wide', 1280), { width: 1280, height: 720 });
  assert.deepEqual(crop(800, 450, 'square', 1280), { width: 450, height: 450 });
  assert.deepEqual(crop(3840, 2160, 'portrait', 1920), { width: 1080, height: 1920 });
});

test('missing profile, stale owner, unsafe files and invalid ids fail before opening storage', async () => {
  const ctx = host();
  assert.deepEqual(await listPhotos({ profileKey: () => null }), []);
  assert.equal(await getPhoto(ctx, '../name'), null);
  const jpeg = new Blob(['frame'], { type: 'image/jpeg' });
  const shot = { file: jpeg, poster: jpeg, kind: 'photo', width: 800, height: 600 };
  await assert.rejects(saveShot(ctx, 'solo:b', shot), /profile/);
  await assert.rejects(deleteShot(ctx, 'solo:b', crypto.randomUUID()), /profile/);
  await assert.rejects(saveShot(ctx, 'solo:a', { ...shot, file: new Blob(['x'], { type: 'text/html' }) }), /format/);
  await assert.rejects(saveShot(ctx, 'solo:a', { ...shot, file: new Blob([new Uint8Array(MAX_FILE + 1)], { type: 'image/jpeg' }) }), /format/);
});

test('the recorder stops its tracks on setup failure', async t => {
  let stopped = 0;
  const previous = globalThis.MediaRecorder;
  t.after(() => { if (previous) globalThis.MediaRecorder = previous; else delete globalThis.MediaRecorder; });
  globalThis.MediaRecorder = class {
    static isTypeSupported() { return true; }
    constructor() { throw Error('unsupported'); }
  };
  const recording = record({ captureStream: () => ({ getTracks: () => [{ stop() { stopped++; } }] }) }, 2);
  await assert.rejects(recording.done, /unsupported/);
  assert.equal(stopped, 1);
});

test('one app and activity per world, both unregistered on abort', () => {
  const ctx = host(), controller = new AbortController();
  let removed = 0;
  ctx.signal = controller.signal;
  ctx.phoneHome = { registerApp(app) { assert.equal(app.id, 'studio'); return () => removed++; } };
  ctx.registerActivity = (id, active) => {
    assert.equal(id, 'studio');
    assert.equal(active(), false);
    return () => removed++;
  };
  const app = install(ctx);
  controller.abort();
  app.step(.01);
  app.dispose();
  assert.equal(removed, 2);
});
