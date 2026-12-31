import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFile } from 'node:fs/promises';

register(new URL('./three-alias.mjs', import.meta.url));
const T = await import('three');
const { PLAYER_SCALE, WALK } = await import('../js/config.js');
const { bodySpec } = await import('../js/characters/civilian-body.js');
const { addClipSource, clearPeople, setRoles } = await import('../js/characters/avatars.js');
const { readClipFile } = await import('../js/characters/rawclips.js');
const { loadHG } = await import('../js/characters/hg.js');
const { makeHuman } = await import('../js/characters/human.js');
const { readVertex, solesFor } = await import('../js/characters/sole.js');
const { bakeFar, writeWalkRows } = await import('../js/characters/farbody.js');
const { SceneDraws } = await import('../js/webgpu/scene.js');

const root = new URL('../public/assets/people/', import.meta.url);
const read = file => readFile(new URL(file, root));
const bank = JSON.parse(await read('manifest.json'));
const models = JSON.parse(await read('hg/manifest.json')).avatars;
addClipSource(readClipFile(new Uint8Array(await read(bank.clipFile)).buffer));
setRoles(bank.roles, bank.clips);
after(clearPeople);

async function actor(t, id, seed, player = false) {
  t.mock.method(globalThis, 'fetch', async file => new Response(await read(file)));
  const e = models.find(m => m.id === id);
  const av = await loadHG('', e, new T.Texture(), false);
  const c = player
    ? makeHuman(av, bodySpec({ uid: 'hero' }, av, true), { near: true, seed, unit: WALK.jog })
    : makeHuman(av, { archetype: e.sex + '30', seed, street: true }, { near: true });
  c.group.scale.setScalar(PLAYER_SCALE);
  t.after(() => { c.group.removeFromParent(); c.dispose(); });
  av.selectDetail(1, av.geometry);
  await av.detailWait;
  await av.streetWait;
  assert.ok(av.nearGeometry);
  return c;
}

// Use the visible shoe rather than the toe bone or a single off-centre
// vertex. Find both edges of a transverse section in the undeformed mesh.
function shoe(av, sign) {
  const pos = av.nearGeometry.attributes.position, sole = [];
  let front = Infinity, back = -Infinity;
  for (let i = 0; i < pos.count; i++) {
    if (pos.getX(i) * sign <= 0 || pos.getY(i) >= av.rig.dims.ankleY * .92) continue;
    sole.push(i);
    front = Math.min(front, pos.getZ(i));
    back = Math.max(back, pos.getZ(i));
  }
  function section(at) {
    const ids = sole.filter(i => Math.abs((pos.getZ(i) - front) / (back - front) - at) < .055);
    ids.sort((a, b) => pos.getX(a) - pos.getX(b));
    assert.ok(ids.length > 1);
    return [ids[0], ids.at(-1)];
  }
  return { sole, toe: section(.15), heel: section(.85) };
}

for (const [id, seed, speed] of [
  ['hg_kamila', 572, 1.28], ['hg_miroslav', -2004359653, 1.19],
  ['hg_radka', 27234, 1.57],
  ['hg_owen', 921, .65],
]) test(id + ' walks forward on both soles for a complete stride', async t => {
  const c = await actor(t, id, seed), av = c.avatar, mesh = c.parts.cluster;
  const scene = new T.Scene(), camera = new T.PerspectiveCamera();
  const world = { interiors: { models: new Map() }, antiStrike: { floor: () => 0 } };
  globalThis.__atc = { scene, world, player: {}, settings: {} };
  t.after(() => { delete globalThis.__atc; });
  scene.add(c.group);
  camera.position.set(0, 1, -3);
  camera.updateMatrixWorld(true);
  const shoes = [-1, 1].map(s => shoe(av, s)), last = [], samples = [0, 0];
  const skin = mesh.skeleton.boneMatrices;
  const read = i => readVertex(mesh.geometry.attributes, skin, i, new T.Vector3());
  const center = ([i, j]) => read(i).lerp(read(j), .5);
  let now = 1000;
  t.mock.method(performance, 'now', () => now);
  c.walk(0, 1, 0, speed);
  const stride = c.state.gait.stride * PLAYER_SCALE;
  const frames = Math.ceil(60 * stride / speed);
  for (let frame = 0; frame < 2 * frames; frame++) {
    now += 1000 * stride / (frames * speed);
    const distance = frame * stride / frames;
    c.group.position.z = -distance;
    c.walk(distance * 1.6, speed / 1.4, 0, speed);
    c.group.updateMatrixWorld(true);
    mesh.onBeforeRender({ info: { render: { frame } } }, scene, camera);
    if (frame < frames) continue;
    assert.equal(mesh.geometry, av.nearGeometry);
    const toes = shoes.map(f => center(f.toe));
    assert.ok(toes[1].x - toes[0].x > .06);
    for (const [i, f] of shoes.entries()) {
      const phase = (c.state.phase + .5 * i) % 1;
      const axis = toes[i].clone().sub(center(f.heel));
      const yaw = Math.atan2((i ? 1 : -1) * axis.x, -axis.z);
      if (phase > .06 && phase < .46) assert.ok(yaw > -.01 && yaw < .21, 'shoe yaw ' + yaw);
      const h = Math.min(...f.sole.map(j => read(j).y)) * PLAYER_SCALE;
      if (phase > .65 && phase < .82) assert.ok(h > .014, 'swing clearance ' + h);
      if (phase < .09 || phase > .5) { last[i] = null; continue; }
      samples[i]++;
      if (phase < .33) assert.ok(h > -.002 && h < .006, 'sole height ' + h);
      const pin = readVertex(av.geometry.attributes, skin, solesFor(av)[i].at(-1), new T.Vector3())
        .applyMatrix4(mesh.matrixWorld);
      if (last[i]) assert.ok(Math.hypot(pin.x - last[i].x, pin.z - last[i].z) < .0005);
      last[i] = pin;
    }
  }
  assert.ok(samples.every(n => n > frames * .36));
});

for (const id of ['hg_marek', 'hg_kamila']) test(id + ' keeps both shoes facing forward at player walk speed', async t => {
  const c = await actor(t, id, .37, true), mesh = c.parts.cluster;
  const { state, avatar } = c;
  assert.equal(state.posture, null);
  assert.equal(state.style, 0);
  const shoes = [-1, 1].map(s => shoe(avatar, s));
  const read = i => readVertex(avatar.nearGeometry.attributes, mesh.skeleton.boneMatrices, i, new T.Vector3());
  const center = ([i, j]) => read(i).lerp(read(j), .5);
  const scene = new T.Scene(), camera = new T.PerspectiveCamera();
  const world = { interiors: { models: new Map() }, antiStrike: { floor: () => 0 } };
  globalThis.__atc = { scene, world, player: { mesh: c.group, grounded: true }, settings: {} };
  t.after(() => { delete globalThis.__atc; });
  scene.add(c.group);
  camera.position.set(0, 1, -3);
  camera.updateMatrixWorld(true);
  let now = 1000;
  t.mock.method(performance, 'now', () => now);
  const sampled = [0, 0];
  for (let frame = 0; frame < 90; frame++) {
    now += 1000 / 60;
    const distance = frame * WALK.walk / 60;
    c.group.position.z = -distance;
    c.walk(distance * 1.6, WALK.walk / WALK.jog, 0, WALK.walk);
    c.group.updateMatrixWorld(true);
    mesh.onBeforeRender({ info: { render: { frame } } }, scene, camera);
    if (frame < 30) continue;
    assert.equal(mesh.geometry, avatar.nearGeometry);
    for (const [i, f] of shoes.entries()) {
      // At the player's quicker pace the heel lifts earlier than on a street walker.
      const phase = (state.phase + .5 * i) % 1;
      if (phase < .09 || phase > .32) continue;
      const axis = center(f.toe).sub(center(f.heel));
      const yaw = Math.atan2((i ? 1 : -1) * axis.x, -axis.z);
      assert.ok(yaw > 0 && yaw < .21, 'player shoe yaw ' + yaw);
      sampled[i]++;
    }
  }
  assert.ok(sampled.every(n => n > 4));
  for (const [speed, run, reverse, weight] of [[WALK.walk, 0, true, 0], [WALK.jog, 0, false, 0],
    [WALK.sprint, 1, false, 0], [WALK.walk, 0, false, 1]]) {
    c.walk(0, speed / WALK.jog, run, speed, reverse);
    assert.equal(state.gait.footWeight, weight);
  }
});

test('street foot locks release on the bus deck for the player and other passengers', async t => {
  const c=await actor(t,'hg_miroslav',77);
  const scene=new T.Scene(), camera=new T.PerspectiveCamera(), mesh=c.parts.cluster;
  const player={mesh:c.group,grounded:true}, world={interiors:{models:new Map()},antiStrike:{floor:()=>0}};
  globalThis.__atc={scene,world,player,settings:{}};
  t.after(()=>{delete globalThis.__atc;});
  scene.add(c.group);
  camera.position.set(0,1,-3);
  camera.updateMatrixWorld(true);
  let frame=0;
  const soles=solesFor(c.avatar).flat();
  function height(y) {
    c.group.position.y=y;
    c.standPose();
    c.group.updateMatrixWorld(true);
    mesh.onBeforeRender({info:{render:{frame:++frame}}},scene,camera);
    return Math.min(...soles.map(i=>readVertex(c.avatar.geometry.attributes,mesh.skeleton.boneMatrices,i,
      new T.Vector3()).applyMatrix4(mesh.matrixWorld).y));
  }
  assert.ok(Math.abs(height(0))<.05);
  player.transitRide={};
  assert.ok(height(.48)>.4);
  player.transitRide=null;
  player.mesh=null;
  c.group.userData.transitDeck=true;
  assert.ok(height(.48)>.4);
  c.group.userData.transitDeck=false;
  assert.ok(Math.abs(height(0))<.05);
});

test('WebGPU walker batches keep the foot pose, while reverse and run retain the original clip', async t => {
  const c = await actor(t, 'hg_julie', 665);
  const av = c.avatar, state = c.state;
  bakeFar(av);
  const color = new T.InstancedBufferAttribute(new Float32Array(3), 3);
  const mesh = { instanceColor: color, userData: {} };
  const upload = { bones: new Float32Array(16), boneCount: 16 };
  for (const [speed, run, reverse, expected] of [[1.28, 0, false, 1], [1.28, 0, true, 0],
    [1.28, 1, false, 0], [4, 1, false, 0]]) {
    c.walk(0, 1, run, speed, reverse);
    assert.equal(state.gait.footWeight, expected);
    for (const phase of [0, .24, .52, .71, .99999]) {
      state.phase = phase;
      c.pose();
      writeWalkRows(av, state, color, 0);
      upload.boneCount = 16;
      SceneDraws.prototype.pose.call(upload, mesh, 0, av.farTex);
      assert.deepEqual(upload.bones.slice(16, upload.boneCount), c.parts.cluster.skeleton.boneMatrices);
    }
  }
});
