import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFile } from 'node:fs/promises';

register(new URL('./three-alias.mjs', import.meta.url));
const THREE = await import('three');
const { loadHG, hgManifest } = await import('../js/characters/hg.js');
const { addClipSource, avatar, clearPeople, setRoles, partGeometry, roleClip, retainHi, releaseHi } = await import('../js/characters/avatars.js');
const { readClipFile } = await import('../js/characters/rawclips.js');
const { makeHuman } = await import('../js/characters/human.js');
const { makeFist } = await import('../js/characters/fist.js');
const { bakeFar } = await import('../js/characters/farbody.js');
const { setCatalog, catalog, entry, avatarForRole } = await import('../js/characters/cast.js');
const { validLook } = await import('../js/characters/appearance.js');
const { solesFor } = await import('../js/characters/sole.js');
const root = new URL('../public/assets/people/', import.meta.url);
const read = file => readFile(new URL(file, root));

test('HG game surfaces use one live rig and the existing motion bank at every LOD', async t => {
  t.mock.method(globalThis, 'fetch', async file => new Response(await read(file)));
  t.after(() => { clearPeople(); setCatalog([]); });
  const legacy = JSON.parse(await read('manifest.json'));
  const bank = await hgManifest('');
  assert.equal(bank.avatars.length, 120);
  const streamed = bank.avatars.filter(e => e.street);
  assert.equal(streamed.length, 100);
  assert.equal(streamed.filter(e => e.sex === 'f').length, 50);
  assert.equal(new Set(streamed.map(e => e.build)).size, 4);
  assert.ok(new Set(streamed.map(e => e.hairstyle)).size >= 25);
  assert.ok(new Set(streamed.map(e => e.outfit)).size >= 20);
  assert.ok(streamed.some(e => e.ageYears >= 70) && streamed.some(e => e.ageYears <= 22));
  setCatalog([...legacy.avatars, ...bank.avatars], legacy.named);
  assert.equal(validLook('1-m06-m06'), '1-m06-m06');
  assert.equal(entry(avatarForRole('police', 11)).kind, 'police');
  assert.equal(entry(avatarForRole('medic', 21)).kind, 'medic');
  for (const file of [legacy.clipFile, legacy.fightFile]) {
    const data = await read(file);
    addClipSource(readClipFile(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength)));
  }
  setRoles(legacy.roles, legacy.clips);
  for (const e of bank.avatars) {
    assert.ok(e.creator && e.headSwap === false);
    const code = '1-' + e.id + '-' + e.id;
    assert.equal(validLook(code), code);
    assert.equal(validLook('1-m06-' + e.id), code);
    const av = await loadHG('', e, new THREE.Texture(), false);
    assert.ok(avatar(e.id) === av && av.meta === entry(e.id));
    assert.ok(av.rig.slotBone.every(i => i >= 0), e.id);
    assert.equal(makeFist(av.rig).bones.length, 30);
    assert.ok(av.jaw >= 0 && solesFor(av).every(s => s.length > 1));
    assert.equal(partGeometry(av, 'head'), null);
    const person = makeHuman(av, { indoors: true }, { near: true, seed: .5 });
    try {
      assert.ok(av.gaits.length >= 4 && av.idles.length >= 1);
      assert.ok(roleClip(av,'sit') && roleClip(av,'fightJab'));
      const mesh = person.parts.cluster;
      person.standPose(); person.pose();
      const before = mesh.skeleton.boneMatrices.slice();
      person.walk(.34, 1, 0, 1.4);
      person.fist(.8); person.mouth(1); person.pose();
      assert.ok(before.some((v,i) => v !== mesh.skeleton.boneMatrices[i]));
      assert.ok(mesh.skeleton.boneMatrices.every(Number.isFinite));
      bakeFar(av);
      assert.ok(av.farData.every(Number.isFinite) && av.farWidth === av.rig.n * 3);
      assert.ok(av.selectDetail(1, av.geometry) === av.geometry);
      const request = av.detailWait;
      av.selectDetail(2, av.geometry);
      assert.equal(av.detailWait, request);
      await Promise.all([av.detailWait,av.streetWait]);
      const street = av.streetGeometry ?? av.geometry;
      const detail = av.selectDetail(1, av.geometry);
      assert.equal(detail.userData.hgLevel, 0);
      assert.equal(street.userData.hgLevel, 1);
      assert.equal(av.farGeometry.userData.hgLevel, 2);
      assert.ok(detail.index.count > street.index.count && street.index.count > av.farGeometry.index.count);
      assert.ok(av.selectDetail(200, detail) === street);
      assert.ok(av.selectDetail(100, detail) === detail);
      assert.ok(av.selectDetail(100, av.geometry) === street);
      assert.ok(detail.attributes.skinIndex.array.includes(av.jaw));
      for (const g of [detail, street, av.farGeometry]) {
        assert.ok(Math.abs(g.boundingBox.min.y) < .02 && g.boundingBox.max.y > 1.5, e.id);
        assert.ok(g.attributes.skinIndex.array.some(j => j > 37));
      }
    } finally { person.dispose(); }
  }
});

test('mobile loads only the shared street mesh on approach and keeps a visible fallback on failure', async t => {
  const [a,b] = JSON.parse(await read('hg/manifest.json')).avatars.filter(e => e.street);
  const requests = [];
  t.after(() => clearPeople());
  t.mock.method(console, 'warn', () => {});
  t.mock.method(globalThis, 'fetch', async file => {
    requests.push(file);
    if (file === b.street) return new Response(null, {status:404});
    return new Response(await read(file));
  });
  for (const e of [a,b]) {
    const av = await loadHG('',e,new THREE.Texture(),true);
    assert.ok(!av.hiUrl && !av.selectDetail);
    assert.equal(av.selectStreet(40*40),av.farGeometry);
    assert.ok(!av.streetWait);
    assert.equal(av.selectStreet(4),av.farGeometry);
    const request = av.streetWait;
    av.selectStreet(9);
    assert.equal(av.streetWait,request);
    await request;
    assert.equal(av.selectStreet(1).userData.hgLevel,e === a ? 1 : 2);
  }
  assert.deepEqual(requests,[a.file,a.street,b.file,b.street]);
});

test('a malformed supplement cannot overwrite old IDs or supply an invalid atlas tile', async t => {
  const bank = JSON.parse(await read('hg/manifest.json'));
  const [a,b,c] = bank.avatars;
  bank.avatars = [{ ...a, id: 'm06' }, a, { ...a, height: 1.8 }, { ...b, tile: [0,0,5000,50] },
    { ...b, file: a.file }, { ...b, age: 'unknown' }, c];
  t.mock.method(globalThis, 'fetch', async () => Response.json(bank));
  assert.deepEqual((await hgManifest('')).avatars, [a,c]);
});

test('missing files and corrupt meshes leave existing identities and the street mesh usable', async t => {
  t.after(() => clearPeople());
  const [e, other] = JSON.parse(await read('hg/manifest.json')).avatars;
  const calls = t.mock.method(globalThis, 'fetch', async file => {
    if (file === e.file) return new Response(await read(file));
    if (file === other.file) return new Response(await read(e.detail));
    return new Response(null, {status:404});
  });
  const warn = t.mock.method(console, 'warn', () => {});
  assert.equal(await hgManifest(''), null);
  const av = await loadHG('', e, new THREE.Texture(), false);
  await assert.rejects(loadHG('', other, new THREE.Texture(), false), /Unexpected HG version/);
  assert.equal(avatar(other.id), null);
  assert.ok(avatar(e.id) === av);
  retainHi(av);
  av.selectDetail(1, av.geometry);
  await av.detailWait;
  assert.ok(av.selectDetail(1, av.geometry) === av.geometry);
  assert.equal(calls.mock.calls.filter(c => c.arguments[0] === e.detail).length, 1);
  assert.equal(warn.mock.callCount(), 1);
  releaseHi(av);
});

test('phones use the shared atlas and two meshes without streaming the expensive level', async t => {
  t.after(() => clearPeople());
  const calls = t.mock.method(globalThis, 'fetch', async file => new Response(await read(file)));
  const e = JSON.parse(await read('hg/manifest.json')).avatars[0];
  const tile = new THREE.Texture();
  const av = await loadHG('', e, tile, true);
  retainHi(av);
  assert.ok(av.material.map === tile && av.farMaterial.map === tile);
  assert.equal(av.geometry.userData.hgLevel, 1);
  assert.equal(av.farGeometry.userData.hgLevel, 2);
  assert.equal(av.hiUrl, null);
  assert.equal(av.selectDetail, undefined);
  assert.equal(calls.mock.callCount(), 1);
  releaseHi(av);
});

test('loadPeople publishes only decoded models, preserving old saves, uniforms and order', async t => {
  const { GLTFLoader } = await import('../libs/GLTFLoader.js');
  const { loadPeople, peopleStats } = await import('../js/characters/peopleload.js');
  const legacy = JSON.parse(await read('manifest.json'));
  const bank = JSON.parse(await read('hg/manifest.json'));
  legacy.avatars = legacy.avatars.filter(e => ['m06','pm03'].includes(e.id));
  bank.avatars = bank.avatars.slice(0, 3);
  const [first, lost, last] = bank.avatars;
  t.after(() => { clearPeople(); setCatalog([]); });
  t.mock.method(THREE.TextureLoader.prototype, 'load', (file, ok) => ok(new THREE.Texture()));
  t.mock.method(GLTFLoader.prototype, 'load', function (file, ok, progress, fail) {
    read(file).then(data => this.parse(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength),
      '', ok, fail)).catch(fail);
  });
  const warn = t.mock.method(console, 'warn', () => {});
  t.mock.method(globalThis, 'fetch', async file => {
    if (file === 'manifest.json') return Response.json(legacy);
    if (file === 'hg/manifest.json') return Response.json(bank);
    if (file === lost.file) return new Response(null, {status:404});
    return new Response(await read(file));
  });
  assert.ok(await loadPeople(''));
  assert.deepEqual(peopleStats().failed, [lost.id]);
  assert.deepEqual(catalog().map(a => a.id), [...legacy.avatars.map(a => a.id), first.id, last.id]);
  assert.equal(avatar(lost.id), null);
  assert.equal(validLook('1-m06-m06'), '1-m06-m06');
  assert.equal(avatarForRole('police', 5), 'pm03');
  assert.equal(warn.mock.callCount(), 1);
  const a = avatar(first.id), b = avatar(last.id);
  assert.ok(a.tile.sharedAtlas && a.tile.sharedAtlas === b.tile.sharedAtlas);
  assert.notDeepEqual(a.tile.offset, b.tile.offset);
});

test('a late or failed shared atlas can recover without replacing saved bodies or loading clips twice', async t => {
  const { GLTFLoader } = await import('../libs/GLTFLoader.js');
  const { loadPeople, peopleStats } = await import('../js/characters/peopleload.js?atlas-retry');
  const legacy = JSON.parse(await read('manifest.json'));
  const bank = JSON.parse(await read('hg/manifest.json'));
  legacy.avatars = legacy.avatars.filter(e => e.id === 'm06');
  bank.avatars = bank.avatars.slice(0,2);
  t.after(() => { clearPeople(); setCatalog([]); });
  let outage = true, attempts = 0, release;
  const waiting = new Promise(resolve => { release = resolve; });
  t.mock.method(THREE.TextureLoader.prototype, 'load', (file, ok, progress, fail) => {
    if (file !== bank.far.file) return ok(new THREE.Texture());
    attempts++;
    if (outage) return fail();
    waiting.then(() => ok(new THREE.Texture()));
  });
  const models = t.mock.method(GLTFLoader.prototype, 'load', function (file, ok, progress, fail) {
    read(file).then(data => this.parse(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength),
      '',ok,fail)).catch(fail);
  });
  t.mock.method(globalThis, 'fetch', async file => {
    if (file === 'manifest.json') return Response.json(legacy);
    if (file === 'hg/manifest.json') return Response.json(bank);
    return new Response(await read(file));
  });
  assert.ok(await loadPeople(''));
  assert.equal(peopleStats().humansMissing,true);
  assert.equal(attempts,2);
  const body = avatar('m06'), count = models.mock.callCount(), clips = peopleStats().clips;
  assert.ok(body);
  outage = false;
  const retry = loadPeople('',true);
  assert.equal(loadPeople('',true),retry);
  release();
  assert.ok(await retry);
  assert.equal(attempts,3);
  assert.equal(peopleStats().humansMissing,false);
  assert.equal(avatar('m06'),body);
  assert.equal(models.mock.callCount(),count);
  assert.equal(peopleStats().clips,clips);
  assert.deepEqual(catalog().map(a=>a.id),['m06',...bank.avatars.map(a=>a.id)]);
});
