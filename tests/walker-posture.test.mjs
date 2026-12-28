import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFileSync } from 'node:fs';

register(new URL('./three-alias.mjs', import.meta.url));
const T = await import('three');
const { GLTFLoader } = await import('../libs/GLTFLoader.js');
const { makeHuman } = await import('../js/characters/human.js');
const { SLOT } = await import('../js/characters/skeletonmap.js');
const { readClipFile } = await import('../js/characters/rawclips.js');
const { prepareAvatar, addClipSource, setRoles } = await import('../js/characters/avatars.js');
const { walkerPosture, walkDetail } = await import('../js/characters/walker-posture.js');
const { bakeFar, writeWalkRows } = await import('../js/characters/farbody.js');
const { SceneDraws } = await import('../js/webgpu/scene.js');

// Use the game's actual hierarchy, including thighs parented to the spine.
const asset = path => readFileSync(new URL('../public/assets/people/' + path, import.meta.url));
const manifest = JSON.parse(asset('manifest.json'));
const bytes = path => new Uint8Array(asset(path)).buffer;
addClipSource(readClipFile(bytes(manifest.clipFile)));
setRoles(manifest.roles, manifest.clips);
async function load(id) {
  const meta = manifest.avatars.find(a => a.id === id);
  const { scene } = await new GLTFLoader().parseAsync(bytes(meta.file), '');
  const parts = [];
  scene.traverse(mesh => {
    if (mesh.isSkinnedMesh && mesh.name.startsWith('near_')) parts.push({ name: mesh.name.slice(5), mesh });
  });
  return prepareAvatar({ scene, parts, id, meta, sex: meta.sex, family: manifest.family,
    faces: manifest.faces, material: new T.MeshStandardMaterial() });
}
const man = await load('m08'), woman = await load('f02');
const look = (av, seed) => ({ archetype: av.sex + '30', seed });
const spread = values => Math.max(...values) - Math.min(...values);
function joint(c, slot) {
  const rig = c.avatar.rig, i = rig.slotBone[SLOT[slot]];
  return new T.Vector3().fromArray(rig.worldP, i * 3)
    .applyMatrix4(new T.Matrix4().fromArray(c.parts.cluster.skeleton.boneMatrices, i * 16));
}

test('companions at one speed have repeatable but distinct phases, strides, posture and arm arcs', () => {
  for (const av of [man, woman]) {
    const starts = [], strides = [], heads = [], shoulders = [], arcs = [];
    for (let seed = 0; seed < 32; seed++) {
      const identity = look(av, seed);
      const c = makeHuman(av, identity, { near: true });
      assert.deepEqual(c.state.posture, walkerPosture(av, identity));
      c.walk(0, 1, 0, 1.52);
      starts.push(c.state.phase);
      strides.push(c.state.gait.stride);
      const hand = [];
      for (let frame = 0; frame < 24; frame++) {
        c.state.phase = frame / 24;
        c.pose();
        if (!frame) {
          heads.push(joint(c, 'head').z - joint(c, 'hips').z);
          shoulders.push(joint(c, 'upperArmL').z - joint(c, 'upperArmR').z);
        }
        hand.push(joint(c, 'handR').z - joint(c, 'upperArmR').z);
      }
      arcs.push(spread(hand));
      c.dispose();
    }
    assert.ok(spread(starts) > .85 && spread(strides) > .07);
    assert.ok(spread(heads) > .05 && spread(shoulders) > .03 && spread(arcs) > .12);
  }
});

test('build changes arm clearance and stride while clothing colour and skin tone do not', () => {
  const identity = look(man, 27);
  const strides = [], widths = [];
  for (const build of ['slim', 'regular', 'broad', 'full']) {
    const av = { ...man, meta: { ...man.meta, build } };
    const c = makeHuman(av, identity, { near: true });
    const other = { ...av, meta: { ...av.meta, tone: 3, skin: 1, top: 0xff0000 } };
    assert.deepEqual(c.state.posture, walkerPosture(other, { ...identity, skin: 2 }));
    assert.notEqual(c.state.posture.lean, walkerPosture(av, look(av, 28)).lean);
    c.walk(0, 1, 0, 1.35);
    strides.push(c.state.gait.stride);
    c.state.phase = .25;
    c.pose();
    widths.push(joint(c, 'lowerArmR').x - joint(c, 'lowerArmL').x);
    c.dispose();
  }
  assert.ok(strides.every((s, i) => !i || s < strides[i - 1]));
  assert.ok(widths.at(-1) > widths[0] + .03);
  assert.equal(walkerPosture(man, { ...identity, uid: 'player' }), null);
  assert.equal(walkerPosture(man, { ...identity, role: 'police' }), null);
  assert.equal(walkerPosture(man, { ...identity, prop: 'pram' }).freedom, 0);
});

test('the posture never moves the legs, skips a phase at the seam or survives into a sprint', () => {
  for (const av of [man, woman]) {
    const c = makeHuman(av, look(av, 12), { near: true });
    const st = c.state, profile = st.posture, skin = c.parts.cluster.skeleton.boneMatrices;
    c.walk(0, 1, 0, .35);
    assert.equal(st.gait.stride, av.gaits[0].stride);
    for (const speed of [1.32, 1.64, 4.4]) {
      c.walk(0, 1, 0, speed);
      let first;
      for (const phase of [0, .17, .36, .51, .84, 1 - 1e-8]) {
        st.phase = phase;
        c.pose();
        const styled = skin.slice();
        first ??= styled;
        if (phase > .99) assert.ok(styled.every((v, i) => Math.abs(v - first[i]) < 1e-5));
        st.posture = null;
        c.pose();
        st.posture = profile;
        if (speed > 4) assert.deepEqual(styled, skin);
        for (const s of ['hips', 'upperLegL', 'upperLegR', 'footL', 'footR', 'toesL', 'toesR']) {
          const off = av.rig.slotBone[SLOT[s]] * 16;
          assert.deepEqual(styled.subarray(off, off + 16), skin.subarray(off, off + 16));
        }
      }
    }
    c.dispose();
  }
});

test('WebGPU sends identical joints on both sides of each LOD swap, then fades to the baked rows', () => {
  const color = new T.InstancedBufferAttribute(new Float32Array(6), 3);
  const mesh = { instanceColor: color, userData: {} };
  const dest = { bones: new Float32Array(16), boneCount: 16 };
  for (const av of [man, woman]) {
    bakeFar(av);
    const c = makeHuman(av, look(av, -324), { near: true });
    c.walk(1, 1, 0, 1.52);
    const pose = detail => {
      writeWalkRows(av, c.state, color, 1, detail);
      dest.boneCount = 16;
      SceneDraws.prototype.pose.call(dest, mesh, 1, av.farTex);
      return dest.bones.slice(16, dest.boneCount);
    };
    for (const phase of [0, .14, .43, .69, .99999]) {
      c.state.phase = phase;
      c.pose();
      const near = c.parts.cluster.skeleton.boneMatrices;
      for (const boundary of [25, 62]) {
        assert.deepEqual(pose(walkDetail(boundary ** 2, boundary)), near);
        const middle = pose(walkDetail((boundary + 11) ** 2, boundary));
        const far = pose(walkDetail((boundary + 22) ** 2, boundary));
        assert.ok(middle.every((v, i) => Math.abs(v - .5 * (near[i] + far[i])) < 1e-6));
        assert.equal(color.walkers[1], null);
      }
    }
    // A queued batch still represents the old pose after the next gait update.
    const queued = pose(.72);
    c.walk(1.2, 1, 0, 3.8);
    dest.boneCount = 16;
    SceneDraws.prototype.pose.call(dest, mesh, 1, av.farTex);
    assert.deepEqual(dest.bones.slice(16, dest.boneCount), queued);
    c.dispose();
  }
});
