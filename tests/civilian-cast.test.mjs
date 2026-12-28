import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { register } from 'node:module';
import { _setRegionForTest } from '../js/regions.js';
import { avatarForDriver, avatarForSeed, castFor, catalog, entry, pool, seatedCivilians, setCatalog } from '../js/characters/cast.js';
import { bodySpec } from '../js/characters/civilian-body.js';
import { driverArch } from '../js/driver-voice.js';
import { audience } from '../js/clubs/guests.js';

register(new URL('./three-alias.mjs', import.meta.url));
const { voiceOf } = await import('../js/chatter.js');
const { Scene, Texture } = await import('three');
const { installDummies } = await import('../js/characters/dummy.js');
const { clearPeople } = await import('../js/characters/avatars.js');
const { makeCitizen } = await import('../js/citizen.js');
const { compactWalker, WalkerBatches } = await import('../js/pedestrian-batches.js');
const { whoIs, seatedBody } = await import('../js/characters/seated.js');
const { CIVS } = await import('../js/characters/seatrows.js');
const { roleCrew, bornCrew } = await import('../js/carcrew.js');
const { liegePedestrian } = await import('../js/liege/crowd.js');

const assets = new URL('../public/assets/people/', import.meta.url);
const original = JSON.parse(readFileSync(new URL('manifest.json', assets)));
const manifest = new URL('hg/manifest.json', assets);
const adult = (id, sex, age, tone, build = 'regular') =>
  ({ id, sex, kind: 'adult', age, tone, build, hg: true, style: 'casual' });

afterEach(() => {
  _setRegionForTest(null);
  setCatalog([]);
  clearPeople();
});

test('civilian casting tolerates missing models without changing uniforms, named actors or player choices', () => {
  const { avatars, named } = original;
  const one = adult('hg_test', 'f', 'young', 0, 'full');
  setCatalog([...avatars, one], named);
  assert.equal(avatarForSeed(4, 'f30'), one.id);
  assert.equal(entry(avatarForSeed(4, 'f60')).age, 'old');
  assert.equal(entry(avatarForSeed(4, 'm30')).sex, 'm');
  assert.equal(castFor({ uid: 'vlak-2', archetype: 'woman' }, 4).body, one.id);
  assert.equal(castFor({ uid: 'vasek' }).body, named.vasek);
  assert.equal(castFor({ uid: 'kolin-dcera' }).body, named['kolin-dcera']);
  assert.equal(castFor({ avatar: 'f04' }).body, 'f04');
  assert.deepEqual(castFor({ uid: 'u' }, 0, { body: 'f04', head: 'f01' }), { body: 'f04', head: 'f01' });
  for (const role of ['police', 'medic', 'doctor', 'nurse', 'conductor']) {
    assert.equal(entry(castFor({ role }, 4).body).kind, role);
  }
  setCatalog([one]);
  assert.equal(avatarForSeed(4, 'm30'), null);
  setCatalog(avatars.filter(a => a.kind !== 'adult'));
  assert.equal(castFor({ archetype: 'm30' }, 8), null);
  assert.equal(avatarForDriver(1), null);
  setCatalog([]);
  assert.equal(castFor(), null);
});

test('a complete palette is independent of archetype, props, catalogue order and non-Czech casting', () => {
  const models = [];
  for (const sex of ['m', 'f']) for (const age of ['adult', 'old']) for (const tone of [0, 1, 2, 3]) {
    models.push(adult('hg_' + sex + age + tone, sex, age, tone));
  }
  setCatalog(models);
  const tones = [0, 0, 0, 0];
  const run = [];
  for (let seed = 0; seed < 100000; ++seed) {
    const id = avatarForSeed(seed, 'm30');
    const tone = entry(id).tone;
    tones[tone]++;
    assert.equal(entry(avatarForSeed(seed, 'f60')).tone, tone);
    if (seed < 100) {
      run.push(id);
      assert.equal(castFor({ archetype: 'm30', prop: 'phone' }, seed).body, id);
    }
  }
  for (const [i, expected] of [80000, 15000, 4500, 500].entries()) {
    assert.ok(Math.abs(tones[i] - expected) < Math.min(600, expected * .2), String(tones));
  }
  setCatalog([...models].reverse());
  assert.deepEqual(run.map((_, seed) => avatarForSeed(seed)), run);
  _setRegionForTest('mahe');
  const abroad = run.filter((_, seed) => entry(avatarForSeed(seed)).tone === 3).length;
  assert.ok(abroad > 12 && abroad < 40);
  _setRegionForTest('be-liege');
  const local = liegePedestrian(23, 'm30');
  assert.equal(castFor(local, 23).body, local.avatar);
});

test('street weights survive a missing swatch and the addition of that swatch for just one age group', t => {
  const models = [];
  for (const sex of ['m', 'f']) {
    models.push(adult('hg_old_' + sex, sex, 'old', 0));
    for (const tone of [0, 1, 3]) models.push(adult('hg_' + sex + tone, sex, 'adult', tone));
  }
  const n = 500000;
  for (const expected of [[.845, .15, 0, .005], [.80, .15, .045, .005]]) {
    setCatalog(models);
    const tones = [0, 0, 0, 0];
    for (let seed = 0; seed < n; ++seed) {
      tones[entry(avatarForSeed(seed, voiceOf(seed).arch)).tone]++;
    }
    t.diagnostic(JSON.stringify({ fixture: true, n, tones }));
    for (const [i, weight] of expected.entries()) {
      if (!weight) assert.equal(tones[i], 0);
      else assert.ok(Math.abs(tones[i] / n - weight) < Math.min(.002, weight * .1), String(tones));
    }
    if (!expected[2]) for (const sex of ['m', 'f']) models.push(adult('hg_' + sex + '2', sex, 'adult', 2));
  }
});

test('the installed HG catalogue preserves age and the Czech street palette across the real archetype draw',
  { skip: !existsSync(manifest) && 'local HG catalogue unavailable' }, t => {
    const models = JSON.parse(readFileSync(manifest)).avatars;
    setCatalog([...original.avatars, ...models], original.named);
    const tones = [0, 0, 0, 0], seen = new Set(), n = 500000;
    for (let seed = 0; seed < n; ++seed) {
      // voiceOf and Pedestrians._attach share ARCH_SALT and the same hash.
      const { arch } = voiceOf(seed);
      const a = entry(avatarForSeed(seed, arch));
      assert.equal(a.hg, true);
      assert.equal(a.sex, arch[0]);
      assert.equal(a.age === 'old', !arch.endsWith('30'));
      tones[a.tone]++;
      seen.add(a.id);
    }
    t.diagnostic(JSON.stringify({ n, tones, distinct: seen.size }));
    const weights = models.some(a => a.tone === 2) ? [.80, .15, .045, .005] : [.845, .15, 0, .005];
    for (const [i, expected] of weights.entries()) {
      if (!expected) assert.equal(tones[i], 0);
      else assert.ok(Math.abs(tones[i] / n - expected) < Math.min(.002, expected * .1), String(tones));
    }
    assert.deepEqual(seen, new Set(models.map(a => a.id)));
    assert.equal(new Set(models.map(a => a.build)).size, 4);
    const drivers = Array.from({ length: CIVS }, (_, i) => entry(avatarForDriver(i)));
    assert.ok(drivers.every(a => a.hg && a.kind === 'adult'));
    assert.equal(new Set(drivers).size, CIVS);
    assert.ok(new Set(drivers.map(a => a.style)).size >= 3);
    for (const sex of ['m', 'f']) {
      assert.ok(pool(sex).every(id => entry(id).hg));
      const passengers = seatedCivilians(sex, null).slice(0, 5);
      assert.equal(new Set(passengers).size, 5);
      assert.ok(passengers.some(id => entry(id).age === 'old'));
    }
  });

test('friends avoid duplicate identities without changing a saved look or an age band', () => {
  const models = JSON.parse(readFileSync(manifest)).avatars;
  setCatalog([...original.avatars, ...models], original.named);
  for (const arch of ['m30','f30','m60','f60']) {
    for (let seed=0;seed<500;seed++) {
      const avoid=[];
      for (let i=0;i<3;i++) {
        const id=castFor({ archetype:arch, avoid }, seed).body;
        assert.ok(!avoid.includes(id));
        assert.equal(entry(id).sex,arch[0]);
        assert.equal(entry(id).age==='old',arch.endsWith('60'));
        assert.equal(avatarForSeed(seed,arch,undefined,avoid),id);
        avoid.push(id);
      }
      assert.equal(castFor({avatar:avoid[0],avoid},seed).body,avoid[0]);
    }
  }
});

test('height varies per citizen and holds for fitted, pinned and explicitly sized characters', () => {
  const meta = adult('hg_test', 'm', 'adult', 0, 'broad');
  const av = { id: meta.id, meta, height: 1.86 };
  const heights = new Set();
  for (let seed = 0; seed < 100; ++seed) {
    const spec = bodySpec({ seed }, av);
    assert.equal(spec.build, 'broad');
    assert.ok(Math.abs(spec.height / av.height - 1) <= .035);
    assert.deepEqual(bodySpec(spec, av), spec);
    heights.add(spec.height);
  }
  assert.ok(heights.size > 90);
  assert.equal(bodySpec({ seed: 1, height: 1.77 }, av).height, 1.77);
  assert.equal(bodySpec({ seed: 1, avatar: av.id }, av).height, av.height);
  assert.equal(bodySpec({ seed: 1 }, av, true).height, 1.84);
});

test('a venue can space out HG outfits while keeping explicit hosts and choreography', () => {
  const place = (_, add) => {
    add('guard', 0, 0, 0).avatar = 'bm01';
    for (let i = 0; i < 24; ++i) add('dance', i, 1, 0);
  };
  const before = audience(19, place);
  setCatalog([...original.avatars, adult('hg_pat', 'f', 'adult', 0), adult('hg_fred', 'm', 'adult', 0)]);
  const after = audience(19, place);
  assert.equal(after[0].avatar, 'bm01');
  for (const [i, a] of after.entries()) {
    if (i) assert.ok(entry(a.avatar).hg);
    assert.equal(a.archetype, entry(a.avatar).sex + '30');
    assert.equal(a.phase, before[i].phase);
    assert.equal(a.height, before[i].height);
  }
});

test('ordinary and batched bodies keep their model, build, scale and phase through repeated detail changes', t => {
  const [man, woman] = installDummies();
  const meta = catalog().map(a => ({ ...a, hg: true, build: a.sex === 'm' ? 'full' : 'slim' }));
  setCatalog(meta);
  const look = Object.freeze({ seed: 17, archetype: 'm30' });
  const scene = new Scene(), batches = new WalkerBatches(scene);
  const normal = makeCitizen(look), compact = compactWalker(look);
  const p = { x: 0, z: 0, heading: 0, walkT: 0, cit: compact, mesh: compact.group, sch: {} };
  t.after(() => { p.cit.dispose(); normal.dispose(); batches.dispose(); });
  assert.equal(normal.avatar, man);
  assert.equal(compact.spec.avatar, man.id);
  assert.equal(compact.spec.build, 'full');
  assert.equal(normal.state.build, 'full');
  // An extra becomes available after spawning. The same seed alone would
  // now cast a different model, but the live walker must not be recast.
  setCatalog([...meta.map(a => a.id === man.id ? { ...a, build: 'regular' } : a), adult('hg_extra', 'm', 'adult', 0)]);
  assert.notEqual(avatarForSeed(look.seed, look.archetype), man.id);
  const phase = compact.phase;
  for (const distance of [30, 12, 32, 8, 36]) {
    batches.begin();
    batches.draw(p, distance, 0);
    batches.end();
    const st = p.cit.state ?? p.cit;
    assert.equal(!!p.cit.compact, distance > 25);
    assert.equal(p.cit.avatar, normal.avatar);
    assert.equal(p.cit.headTop, normal.headTop);
    assert.equal(st.build, normal.build);
    assert.equal(st.phase, phase);
  }
  const passenger = makeCitizen({ uid: 'vlak-test', archetype: 'woman' });
  t.after(() => passenger.dispose());
  assert.equal(passenger.avatar, woman);
  assert.equal(passenger.build, 'slim');
});

test('scheduled civilians keep the same driver across different car spawn orders', () => {
  const trips = Array.from({ length: 128 }, (_, i) => i - 64);
  const seats = trips.map(seed => roleCrew('civilian', seed).dKey);
  assert.equal(new Set(seats).size, CIVS);
  for (const [i, seed] of trips.entries()) {
    bornCrew();
    assert.equal(roleCrew('civilian', seed).dKey, seats[i]);
    assert.equal(roleCrew('police', seed).dKey, '@police');
    assert.equal(roleCrew('medic', seed).dKey, '@medic');
  }
});

test('the same seat key supplies the portrait, seated rig and voice archetype', t => {
  const models = installDummies();
  setCatalog(catalog().map(a => ({ ...a, hg: true, build: 'regular' })));
  for (let i = 0; i < CIVS; ++i) {
    const dKey = '@civ' + i;
    const av = models[i % 2];
    assert.equal(whoIs(dKey).body, av.id);
    const car = { mesh: { userData: { carState: { born: { dKey } } } } };
    const arch = driverArch(car, i);
    assert.equal(arch, av.sex + '30');
    const seated = seatedBody(av, null, true);
    const outside = makeCitizen({ seed: i, archetype: arch, avatar: whoIs(dKey).body }, { faceDetail: true });
    t.after(() => { seated.dispose(); outside.dispose(); });
    assert.equal(outside.avatar, seated.avatar);
    assert.equal(outside.headTop, seated.headTop);
    assert.equal(outside.build, seated.build);
  }
});

test('installed game rigs work in both civilian paths and all shared driver seats without a renderer',
  { skip: !existsSync(manifest) && 'local HG catalogue unavailable' }, async t => {
    const { hgManifest, loadHG } = await import('../js/characters/hg.js');
    const { addClipSource, avatar, setPeopleReady, setRoles } = await import('../js/characters/avatars.js');
    const { readClipFile } = await import('../js/characters/rawclips.js');
    t.mock.method(globalThis, 'fetch', async file => new Response(readFileSync(new URL(file, assets))));
    const hg = await hgManifest('');
    assert.equal(hg?.avatars.length, JSON.parse(readFileSync(manifest)).avatars.length);
    const clips = new Uint8Array(readFileSync(new URL(original.clipFile, assets)));
    addClipSource(readClipFile(clips.buffer));
    setRoles(original.roles, original.clips);
    for (const meta of hg.avatars) await loadHG('', meta, new Texture(), true);
    setCatalog(hg.avatars);
    setPeopleReady(true);

    const seen = new Set();
    for (let seed = 0; seed < 20000 && seen.size < hg.avatars.length; seed++) {
      const { arch: archetype } = voiceOf(seed);
      const id = avatarForSeed(seed, archetype);
      if (seen.has(id)) continue;
      seen.add(id);
      const look = { seed, archetype };
      const normal = makeCitizen(look), batch = compactWalker(look);
      try {
        assert.equal(normal.avatar?.id, id);
        assert.equal(batch?.avatar.id, id);
        assert.equal(normal.state.build, entry(id).build);
        assert.equal(batch.build, normal.state.build);
        assert.equal(batch.headTop, normal.headTop);
        assert.equal(batch.posture.width, normal.state.posture.width);
        normal.walk(0, 1, 0, 1.35);
        assert.ok(normal.pose().every(Number.isFinite));
      } finally { normal.dispose(); batch?.dispose(); }
    }
    assert.equal(seen.size, hg.avatars.length);
    for (let i = 0; i < CIVS; ++i) {
      const av = avatar(whoIs('@civ' + i).body);
      const seated = seatedBody(av, null, true);
      try {
        assert.equal(seated.build, av.meta.build);
        assert.ok(seated.pose().every(Number.isFinite));
      } finally { seated.dispose(); }
    }
    t.diagnostic(JSON.stringify({ rigs: seen.size, seats: CIVS }));
  });
