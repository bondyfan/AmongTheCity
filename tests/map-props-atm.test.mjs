import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';

register(new URL('./three-alias.mjs', import.meta.url));
const { Color, Vector3 } = await import('three');
const { draw } = await import('../js/map-props/atm.js');
const { atmSite } = await import('../js/map-props/atm/site.js');
const { mapDraw, prepareMapProps } = await import('../js/map-props/registry.js');
const { chunkSpec } = await import('../js/chunkspec.js');
const { buildChunkPayload, makeWorkerState } = await import('../js/meshworker.js');
const { buildChunkMeshes, makeMaterials, standingOn } = await import('../js/meshes.js');
const { decode } = await import('../js/geomcodec.js');
const { propFacing } = await import('../js/furniture.js');
const { loadCity } = await import('../js/geo.js');
const { Terrain } = await import('../js/terrain.js');
const { heightsFromBytes } = await import('../js/mapgrid.js');
const { SURF } = await import('../js/surfaces.js');
const { PANELS, ATLAS_PX } = await import('../js/signfaces.js');
const { vergeHeights } = await import('../js/vergegrass.js');
const { edgeNear } = await import('../js/batter.js');
const { drawnGround } = await import('../js/drawnground.js');
await prepareMapProps();

const level = { heightAt: () => 223 };
const node = (x, z, meta) => ({ k: 'atm', p: [[x,z]], meta });
const site = (f, cell, terrain = level, h = 0) =>
  atmSite(f.p[0][0], 223, f.p[0][1], h, f, cell, terrain);
const outline = [[0,0],[12,0],[12,9],[0,9]];
const way = { d: 1, t: 'residential', w: 6, p: [[0,15],[15,15]] };

test('both windings face out of the building, clear the doorway and sit on the actual sloping pavement', () => {
  for (const o of [outline, outline.toReversed()]) {
    const b = Object.freeze({ o, h: 8 });
    const f = node(6, 8.74);
    const cell = { buildings: [b], roads: [way], furniture: [f] };
    const terrain = { heightAt: (x, z) => z < 9 ? 226 : 220 + x * .085 };
    const p = site(f, cell, terrain, Math.PI);
    assert.equal(p.host, b);
    assert.ok(Math.abs(p.x - 6) >= 1.7);
    assert.equal(p.z, 9);
    assert.equal(p.nz, 1);
    assert.ok(Math.abs(p.y - terrain.heightAt(p.x + .38, 9)) < 1e-6);
    assert.ok(p.bottom < terrain.heightAt(p.x - .38, 9));
    assert.deepEqual(f.p, [[6,8.74]]);
  }
});

test('adjacent terminals keep separate footprints, including after a worker copy', () => {
  const first = { ...node(3, 9.1), _id: 20 }, next = { ...node(3.2, 8.9), _id: 21 };
  const cell = { buildings: [{ o: outline }], furniture: [first, next], roads: [way] };
  const a = site(first, cell), b = site(next, cell);
  assert.ok(Math.abs(b.x - a.x) > .95);
  const copy = structuredClone(cell);
  assert.deepEqual(site(copy.furniture[1], copy), b);
});

test('courtyards face inwards, a party wall and an isolated wall tag cannot become kiosks', () => {
  const yard = [[2,2],[9,2],[9,7],[2,7]];
  const p = site(node(5, 2.1), { buildings: [{ o: outline, i: [yard] }] });
  assert.equal(p.nz, 1);
  assert.equal(p.z, 2);
  assert.equal(site(node(4, 9), { buildings: [{ o: outline, _pw: [0,0,9,0] }] }), null);
  assert.equal(site(node(4, 5), { buildings: [{ o: outline }] }), null);
  assert.equal(site(node(4, 5, { location: 'wall' }), {}), null);
  assert.equal(site(node(4, 5, { indoor: 'yes' }), {}), null);
});

test('set back a kiosk from a footway, reject a lane, railway, fence, tree, bench, water or abrupt drop', () => {
  const f = node(5, 15);
  const p = site(f, { roads: [{ ...way, d: 0, t: 'footway', w: 1.8 }] });
  assert.ok(p.z < 13.6 && !p.host && !p.pad);
  for (const cell of [
    { roads: [way] }, { rails: [way] }, { barriers: [way] }, { trees: [{ p: [[5,15]] }] },
    { furniture: [{ p: [[5,15.7]], k: 'bench' }] },
    { water: [{ o: [[4,14],[6,14],[6,16],[4,16]] }] },
  ]) assert.equal(site(f, cell), null);
  assert.equal(site(f, {}, { heightAt: x => x < 5 ? 221 : 222 }), null);
});

function vertices(group, hex = null) {
  const ink = hex == null ? null : new Color(hex), out = [];
  const [u,v,w,t] = PANELS.timetable;
  group.updateMatrixWorld(true);
  for (const m of group.children) {
    if (ink ? m.userData.streetEnd == null : m.name !== 'streetDeco') continue;
    const { position, color, normal, uv } = m.geometry.attributes;
    for (let i = m.userData.streetEnd ?? 0; i < position.count; i++) {
      if (ink) {
        if (Math.abs(color.getX(i) - ink.r) > .003 || Math.abs(color.getY(i) - ink.g) > .003 ||
            Math.abs(color.getZ(i) - ink.b) > .003) continue;
      } else if (Math.abs(uv.getX(i) * ATLAS_PX - (u+w/2)) > .1 ||
          Math.abs((1-uv.getY(i)) * ATLAS_PX - (v+t-4)) > .1) continue;
      out.push({ p: new Vector3().fromBufferAttribute(position, i).applyMatrix4(m.matrixWorld),
        n: new Vector3().fromBufferAttribute(normal, i) });
    }
  }
  return out;
}

test('real TriSink batches one ATM at absolute height with legible outward strokes and sixteen sloping keys', () => {
  assert.equal(draw.length, 12);
  assert.equal(mapDraw.atm, draw);
  const f = { ...node(50, 50), a: 90, _home: '0,0', _id: 88 };
  const cell = { buildings: [], roads: [], water: [], green: [], paved: [], rails: [], trees: [],
    signs: [], crossings: [], power: [], barriers: [], furniture: [f], venues: [], calming: [] };
  const city = { chunkIndex: new Map([['0,0', cell]]), pois: [], waterways: [] };
  const mats = Object.assign(makeMaterials(), { terrain: { ...level, res: 20, tile: 4800, ready: () => true },
    lamps: false, trees: false, facades: false, ortho: null });
  const group = buildChunkMeshes(city, 0, 0, mats, 'full');
  group.updateMatrixWorld(true);
  const street = group.children.filter(m => m.userData.streetEnd != null);
  assert.equal(street.length, 1);
  const { position, normal, surf } = street[0].geometry.attributes;
  const start = street[0].userData.streetEnd;
  const triangles = (position.count - start) / 3;
  assert.ok(triangles > 100 && triangles <= 500, triangles);
  let low = Infinity, high = -Infinity;
  for (let i = start; i < position.count; i++) {
    assert.ok(Math.abs(new Vector3().fromBufferAttribute(normal,i).length() - 1) < .001);
    if (surf.getX(i) === SURF.pavers) continue;
    assert.equal(surf.getX(i), SURF.paint);
    low = Math.min(low, position.getY(i));
    high = Math.max(high, position.getY(i));
    const p = new Vector3().fromBufferAttribute(position,i).applyMatrix4(street[0].matrixWorld);
    assert.ok(Math.abs(p.z-50) <= .451 && Math.abs(p.x-50) < .45);
  }
  assert.ok(low < 223 && low > 222.95 && high > 224.95 && high < 224.97);
  for (const ink of [0x0b3454, 0xf3ffff, 0x76ffc1]) {
    const face = vertices(group, ink);
    assert.ok(face.length > 0 && face.every(v => v.n.x > .999 && v.p.x > 50.24), ink.toString(16));
  }
  const caps = [0xe7eeed, 0xff524b, 0xfacd47, 0x8493a3, 0x38d888].flatMap(c => vertices(group,c));
  assert.equal(caps.length, 16 * 6);
  assert.ok(caps.every(v => v.n.y > .85 && v.n.x > .4));
  const lit = vertices(group);
  assert.equal(lit.length, 60);
  assert.ok(lit.every(v => v.n.x > .999 && v.p.x > 50.24));
  assert.equal(group.getObjectByName('streetDeco').material, mats.streetDeco);
  mats.streetNight(1, 2.5);
  assert.ok(mats.streetDeco.emissiveIntensity > 0);
  mats.streetNight(0, 1);
  assert.equal(mats.streetDeco.emissiveIntensity, 0);
});

test('eastern CZ precision preserves every stroke, also without a street atlas or metadata', () => {
  const x = 136546.08, z = 89928.38;
  const collect = (h, roll) => {
    const data = [];
    const sink = {
      layer: SURF.concrete,
      at(layer) { this.layer = layer; },
      quad(...args) {
        const [a,b,c,d] = [0,3,6,9].map(i => new Vector3(...args.slice(i,i+3).map(Math.fround)));
        for (const [u,v] of [[b,c],[c,d]]) {
          const n = new Vector3().crossVectors(u.clone().sub(a), v.clone().sub(a));
          assert.ok(n.lengthSq() > 1e-16, 'collapsed triangle at yaw ' + h);
          if (args[12] === 0x0b3454) assert.ok(n.x*Math.sin(h) + n.z*Math.cos(h) > 0);
        }
        data.push(args);
      },
    };
    draw(sink, x, 232, z, h, hex => [hex,0,0], null, () => roll, false);
    assert.equal(sink.layer, SURF.concrete);
    assert.ok(data.some(q => q[12] === 0xb8effa));
    assert.equal(data.filter(q => q[12] === 0x0b3454).length, 16);
    return data;
  };
  for (let i = 0; i < 32; i++) collect(i * Math.PI / 16, .21);
  assert.deepEqual(collect(.53, .24), collect(.53, .24));
  assert.notDeepEqual(collect(.53, .1), collect(.53, .9));
});

test('Pardubice, Jana Zajíce, třída Míru and Forum: real OSM IDs, heights, street mesh and worker payload', async () => {
  const root = 'data/regions/cz/';
  const file = path => readFileSync(new URL('../public/' + path, import.meta.url));
  const manifest = JSON.parse(file(root + 'manifest.json'));
  manifest.tiles = manifest.tiles.filter(t => (t.tx === 0 || t.tx === -1) && t.tz === -1);
  const orig = globalThis.fetch;
  let city;
  try {
    globalThis.fetch = async path => new Response(path === root + 'manifest.json' ? JSON.stringify(manifest) : file(path));
    city = await loadCity(root + 'manifest.json');
    await city.mapPropsReady;
    await city.ensureTiles(0, -2400);
  } finally { globalThis.fetch = orig; }
  const terrain = new Terrain();
  for (const x of [0,-1]) {
    terrain.grids.set(x + ',-1', heightsFromBytes(gunzipSync(file(root + 'terrain/' + x + '_-1.atg')), terrain.n));
  }
  const mats = Object.assign(makeMaterials(), { terrain, facades: false, lamps: false, trees: false, ortho: null });
  // Neighbouring shop signs normally get canvases on the main thread.
  mats.brandMat = () => mats.doorSign;
  mats.codecMats = {};
  for (const [cx, cz, ids] of [[30,-13,['n5126379483','n568005051']], [8,-5,['n12544289073','n1710265883']],
    [-2,-3,['n13115033025']]]) {
    const key = cx + ',' + cz, cell = city.chunkIndex.get(key);
    const sites = ids.map(id => {
      const f = cell.furniture.find(row => row.source === id);
      assert.equal(f.k, 'atm');
      // Include the street and rail corridors, as the real chunk builder does.
      const stand = standingOn(cell, key, terrain, drawnGround(terrain, edgeNear(city,f)));
      const p = site(f, cell, stand, propFacing(cell,f));
      assert.ok(p && !!p.host === (id !== 'n12544289073'), id);
      return p;
    });
    const { spec, transfer } = chunkSpec({ city, terrain, mats }, cx, cz, 'full');
    const worker = buildChunkPayload(makeWorkerState(), structuredClone(spec, { transfer }));
    for (const key of Object.keys(worker.brands)) mats.codecMats[key] = mats.doorSign;
    for (const group of [decode(worker.payload, mats), buildChunkMeshes(city, cx, cz, mats, 'full')]) {
      const screens = vertices(group);
      for (const s of sites) {
        if (cx === -2) {
          // At Forum no path was surveyed between the shop and the verge.
          const [x,z] = s.user, i = Math.floor(x), j = Math.floor(z);
          const patch = { i0:i, i1:i, j0:j, j1:j, cx:x, cz:z };
          const hard = new Uint8Array(1);
          vergeHeights(new Map([[key,group]]), patch, 1, new Float32Array(1),
            (_,__,axis) => axis === 1 ? x-i : z-j, hard);
          assert.ok(s.pad && hard[0] === 1, 'turf would still grow at the card reader');
        }
        const panel = screens.filter(({p}) => Math.hypot(p.x - s.x, p.z - s.z) < .52 && p.y < s.y + 1.6);
        assert.equal(panel.length, 6);
        for (const { p, n } of panel) {
          assert.ok(p.y - s.y > 1.22 && p.y - s.y < 1.52, key + ' screen height ' + (p.y - s.y));
          assert.ok(n.x * s.nx + n.z * s.nz > .985);
          const v = (p.x - s.x) * s.nx + (p.z - s.z) * s.nz;
          assert.ok(Math.abs(v - (s.host ? .213 : .258)) < .01);
        }
      }
    }
  }
});
