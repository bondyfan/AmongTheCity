import assert from 'node:assert/strict';
import { register } from 'node:module';
import test from 'node:test';
import { flipAtlasPixels } from '../js/loading/mobile-atlas.js';
import { releaseWallScratch, stampPartyWallsSteps } from '../js/partywalls.js';

register(new URL('./three-alias.mjs', import.meta.url));
const { Navigation } = await import('../js/navigation.js');
const { locations } = await import('../js/welcome/film/locations.js');

test('mobile atlas keeps every channel of the original upload and reuses the pixel buffer', () => {
  for (const height of [1, 2, 5, 16]) for (const masked of [false, true]) {
    const width = 17, n = width * height * 4;
    const backing = new Uint8ClampedArray(n + 11).fill(250);
    const src = backing.subarray(5, 5 + n);
    const mask = masked ? new Uint8ClampedArray(n) : null;
    for (let i = 0; i < n; i++) {
      src[i] = (i * 13 + 19) % 256;
      if (mask) mask[i] = (i * 31) % 256;
    }
    const expected = new Uint8Array(n);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const i = 4 * (y * width + x), j = 4 * ((height - 1 - y) * width + x);
      expected.set(src.subarray(i, i + 4), j);
      if (mask) expected[j + 3] = mask[i];
    }
    const out = flipAtlasPixels(src, width, height, mask);
    assert.equal(out.buffer, backing.buffer);
    assert.deepEqual(out, expected);
    assert.equal(backing[4], 250);
    assert.equal(backing[n + 5], 250);
  }
});

test('wall scratch survives an in-flight slice and the next tile gets identical results after release', () => {
  function stamp() {
    const blocks = [0, 1, 2].map(i => ({
      _id:i + 1, h:15, o:[[i*10,0],[i*10+10,0],[i*10+10,10],[i*10,10]],
    }));
    for (const _ of stampPartyWallsSteps(blocks)) assert.equal(releaseWallScratch(), false);
    assert.ok(blocks[0]._pw.some(x => x === 15));
    assert.equal(releaseWallScratch(), true);
    return blocks;
  }
  assert.deepEqual(stamp(), stamp());
});

function network(deferGraph) {
  let load, release;
  const road = p => ({ d:1, t:'residential', v:40, p });
  const city = { roads:[road([[0,0],[70,0],[140,0]])],
    onTileLoaded:cb=>{ load = cb; }, onTileReleased:cb=>{ release = cb; } };
  const nav = new Navigation(city, {deferGraph});
  const side = road([[70,0],[70,60]]);
  return {
    nav,
    add() { city.roads.push(side); load({ roads:[side] }); },
    remove() { for (const _ of release({ roads:[side] })); },
    route(x, z) {
      nav.setDestination(x, z);
      nav.update(.05, 2, 0, null);
      assert.ok(nav.route?.length > 1);
      return [nav.route, nav.remainingM, nav.etaS, nav.nodes.length];
    },
  };
}

test('mobile navigation retains tile order and computes the same first route on demand', () => {
  for (const tileFirst of [true, false]) {
    const normal = network(false), mobile = network(true);
    mobile.nav.update(.05, 2, 0, null);
    assert.equal(mobile.nav.nodes.length, 0);
    if (!tileFirst) assert.deepEqual(mobile.route(130, 0), normal.route(130, 0));
    mobile.add();
    normal.add();
    assert.deepEqual(mobile.route(70, 55), normal.route(70, 55));
    mobile.remove();
    normal.remove();
    assert.deepEqual(mobile.route(130, 0), normal.route(130, 0));
  }
});

test('mobile road indexing resumes after the film and a pin can interrupt a slice', () => {
  const create = deferGraph => new Navigation({roads:Array.from({length:140}, (_,i) =>
    ({d:1, t:'residential', v:40, p:[[i*10,0],[i*10+10,0]]}))}, {deferGraph});
  const normal = create(false);
  normal.setDestination(1380,0);
  normal.update(.05, 2, 0, null);
  assert.ok(normal.route?.length > 1);
  for (const count of [1, 6, 100]) {
    const nav = create(true);
    for (let i = 0; i < count; i++) nav.warmGraph(0);
    if (count < 100) assert.ok(nav.nodes.length < normal.nodes.length);
    else assert.equal(nav.nodes.length, normal.nodes.length);
    nav.setDestination(1380,0);
    nav.update(.05, 2, 0, null);
    nav.warmGraph();
    assert.deepEqual(nav.route, normal.route);
    assert.deepEqual(nav.remainingM, normal.remainingM);
    assert.equal(nav.nodes.length, normal.nodes.length);
  }
});

test('a mobile opening reserves the complete camera route once and a skip cannot restart it', () => {
  const create = mobile => {
    const world = { built:new Map(), interiors:{} };
    const ctx = { scene:{children:[]}, world, camera:{} };
    return { world, sites:locations(ctx, true, mobile) };
  };
  const normal = create(false), phone = create(true);
  assert.equal(phone.world._streamHold, undefined);
  phone.sites.prepareCentre();
  const ticket = phone.world._streamHold;
  assert.deepEqual(ticket.cells, normal.world._streamHold.cells);
  assert.ok([...ticket.cells.values()].every(c => c.lod === 'full'));
  phone.sites.prepareCentre();
  assert.equal(phone.world._streamHold, ticket);
  phone.sites.releaseCentre();
  normal.sites.releaseCentre();
  assert.deepEqual(phone.world._streamHold, normal.world._streamHold);
  for (const {world,sites} of [normal, phone, create(true)]) {
    sites.dispose();
    sites.prepareCentre();
    assert.equal(world._streamHold, undefined);
  }
});
