// ---- the grass mask: rasterise once, look up for ever ----------------------
// The first grass asked, per candidate tuft, "is there a road within half its
// width, a car park, a building, water, a green polygon?" — hundreds of tests
// each, thousands of candidates, inside one frame. That is the stutter the user
// felt when walking. It is also the wrong shape of question: a road is a long
// thin thing and a candidate is a point, so asking every point about every road
// costs O(points × roads) when the answer only varies over the ground the road
// actually covers.
//
// So it is rasterised instead, once per chunk, into a byte of grass height per
// square metre. These tests are about that raster being RIGHT — a wrong mask is
// grass growing through the tarmac, which is worse than no grass at all.

import test from 'node:test';
import assert from 'node:assert';

const { GrassMask, _test } = await import('../js/grassmask.js');
const { UNMAPPED, MOWN, MEADOW } = _test;
const CHUNK = 120;

/** A city with one chunk's worth of features, indexed the way geo.js does it. */
function cityOf(cell) {
  const full = { buildings: [], roads: [], rails: [], water: [], green: [], paved: [], trees: [], ...cell };
  return { chunkIndex: new Map([['0,0', full]]) };
}

test('a budgeted mask publishes atomically, restarts on a tile change and cancels on teleport', t=>{
  const city=cityOf({green:[{o:[[0,0],[90,0],[90,90],[0,90]],t:'grass'}]});
  const m=new GrassMask(city);
  let time=0;
  t.mock.method(performance,'now',()=>++time);
  m.request('0,0');
  assert.equal(m.step(2),0);
  assert.equal(m.heightAt(20,20),-1);
  assert.deepEqual(m.queue,['0,0']);
  const first=m._pending;
  m.clearTile(0,0,120);
  assert.equal(m.step(2),0);
  assert.notEqual(m._pending,first);
  m.resetQueue();
  assert.equal(m.step(Infinity),0);
  assert.equal(m.masks.size,0);
  m.request('0,0');
  assert.equal(m.step(Infinity),1);
  const sync=new GrassMask(city);
  sync._build('0,0');
  assert.deepEqual(m.masks.get('0,0'),sync.masks.get('0,0'));
});

test('row buckets respect cell centres, holes and edges outside the chunk',()=>{
  const image=new Uint8Array(CHUNK*CHUNK);
  const outer=[[-100,.5],[130,.5],[130,119.5],[-100,119.5]];
  const inner=[[10.5,2.5],[21.5,2.5],[21.5,8.5],[10.5,8.5]];
  _test.fillPolygon(image,0,0,outer,[inner],7);
  for(let z=0;z<CHUNK;z++)for(let x=0;x<CHUNK;x++){
    const hole=x>10 && x<21 && z>=2 && z<8;
    assert.equal(image[z*CHUNK+x],z===119 || hole ? 0 : 7);
  }
});

test('ground nobody mapped is a field, because that is what it renders as', () => {
  const m = new GrassMask(cityOf({}));
  assert.equal(m.heightAt(60, 60), -1, 'an unbuilt chunk must answer "unknown", not "bare"');
  // …and asking is what queued it
  m.step(50);
  assert.equal(m.heightAt(60, 60), UNMAPPED);
});

test('a road clears a corridor as wide as the road', () => {
  const m = new GrassMask(cityOf({
    roads: [{ t: 'primary', w: 8, p: [[0, 60], [120, 60]] }],
  }));
  m.request('0,0'); m.step(50);
  assert.equal(m.heightAt(60, 60), 0, 'grass grew down the middle of a carriageway');
  assert.equal(m.heightAt(60, 63), 0, 'grass grew in the near lane');
  // …and stops. 8 m wide is 4 m of half-width plus 0.6 of kerb: at 6 m out the
  // verge is verge again.
  assert.ok(m.heightAt(60, 67) > 0, 'the road ate the verge six metres away');
});

test('a car park, a building and a river are all bare', () => {
  const sq = (x0, z0, s) => [[x0, z0], [x0 + s, z0], [x0 + s, z0 + s], [x0, z0 + s]];
  const m = new GrassMask(cityOf({
    paved: [{ t: 'parking', o: sq(10, 10, 20) }],
    buildings: [{ o: sq(50, 10, 20) }],
    water: [{ o: sq(90, 10, 20) }],
  }));
  m.request('0,0'); m.step(50);
  for (const [x, what] of [[20, 'a car park'], [60, 'a building'], [100, 'a river']])
    assert.equal(m.heightAt(x, 20), 0, `grass grew on ${what}`);
  assert.ok(m.heightAt(35, 20) > 0, 'the gap between them lost its grass too');
});

test('no beats yes — a park drawn over its own path keeps the path bare', () => {
  // This is the case that decided the order: OSM routinely draws a park polygon
  // straight over the footway running through it, and a tuft standing in the
  // paving is worse than a bare verge.
  const m = new GrassMask(cityOf({
    green: [{ t: 'park', o: [[0, 0], [120, 0], [120, 120], [0, 120]] }],
    roads: [{ t: 'footway', w: 3, p: [[0, 60], [120, 60]] }],
  }));
  m.request('0,0'); m.step(50);
  assert.equal(m.heightAt(60, 60), 0, 'the park grew grass over its own footpath');
  assert.equal(m.heightAt(60, 20), MOWN, 'the park itself lost its grass');
});

test('a meadow is taller than a lawn, and a pitch has none', () => {
  const ring = (z0) => [[0, z0], [120, z0], [120, z0 + 30], [0, z0 + 30]];
  const m = new GrassMask(cityOf({
    green: [
      { t: 'meadow', o: ring(0) },
      { t: 'grass', o: ring(40) },
      { t: 'pitch', o: ring(80) },
    ],
  }));
  m.request('0,0'); m.step(50);
  assert.equal(m.heightAt(60, 15), MEADOW);
  assert.equal(m.heightAt(60, 55), MOWN);
  assert.equal(m.heightAt(60, 95), 0, 'a football pitch is mown to the ground');
});

test('a hole in a green polygon is a hole', () => {
  const m = new GrassMask(cityOf({
    green: [{
      t: 'park',
      o: [[0, 0], [120, 0], [120, 120], [0, 120]],
      i: [[[40, 40], [80, 40], [80, 80], [40, 80]]],
    }],
  }));
  m.request('0,0'); m.step(50);
  assert.equal(m.heightAt(60, 60), UNMAPPED, 'the courtyard inside the park was planted');
  assert.equal(m.heightAt(20, 60), MOWN);
});

test('a feature straddling the border stamps only its own side', () => {
  // Chunks are built independently and a polygon is drawn WHOLE from its home
  // chunk, so a rasteriser that ran off the end of its own grid would corrupt
  // whichever chunk's array happened to follow it in memory.
  const m = new GrassMask(cityOf({
    paved: [{ t: 'parking', o: [[-50, -50], [30, -50], [30, 30], [-50, 30]] }],
  }));
  m.request('0,0'); m.step(50);
  assert.equal(m.heightAt(10, 10), 0, 'the part inside this chunk was not stamped');
  assert.equal(m.heightAt(60, 60), UNMAPPED, 'the stamp leaked past the polygon');
});

test('a chunk outside the mapped world grows nothing', () => {
  const m = new GrassMask({ chunkIndex: new Map() });
  m.request('0,0'); m.step(50);
  assert.equal(m.heightAt(60, 60), 0);
});

// ---- and the square nobody drew -------------------------------------------
// The mask's rule for ground no polygon covers is "a field", which is right in
// open country and wrong in the middle of a town square. Náměstí Jana Pernera
// is thirteen ways and no area, so 7 % of that chunk grew 13 cm of grass in the
// gaps between its paths. sealed.js closes the hard-surfaced network; this is
// the mask agreeing to it — and refusing to let it overrule a mapped lawn.
const webOf = (surface) => {
  const roads = [];
  for (let x = 20; x <= 100; x += 10)
    roads.push({ t: 'footway', w: 1.8, s: surface, p: [[x, 20], [x, 100]] });
  for (let z = 20; z <= 100; z += 10)
    roads.push({ t: 'footway', w: 1.8, s: surface, p: [[20, z], [100, z]] });
  return roads;
};

test('no grass grows between the paths of a paved square', () => {
  const m = new GrassMask(cityOf({ roads: webOf('paving') }));
  m.request('0,0'); m.step(60000);
  assert.equal(m.heightAt(65, 65), 0,
    'the middle of a paved square is still growing a field');
});

test('…but a park with gravel paths is still a park', () => {
  const m = new GrassMask(cityOf({ roads: webOf('gravel') }));
  m.request('0,0'); m.step(60000);
  assert.ok(m.heightAt(65, 65) > 0,
    'gravel paths through a park mowed the whole park to bare ground');
});

test('a mapped lawn inside a square keeps its grass', () => {
  const m = new GrassMask(cityOf({
    roads: webOf('paving'),
    green: [{ t: 'grass', o: [[50, 50], [80, 50], [80, 80], [50, 80]] }],
  }));
  m.request('0,0'); m.step(60000);
  assert.ok(m.heightAt(65, 65) > 0, 'the derived paving overruled a mapped lawn');
  assert.equal(m.heightAt(30, 30), 0, 'the rest of the square kept its grass');
});

// ---- the shear zone --------------------------------------------------------
// The chunk ground inside a road corridor is benched to the deck (flat over
// w/2 + 4.5 m, rising back at 55 % over a 5 m flare), but a blade takes its
// height from the raw field — so uphill of a road cut into a hillside the
// blades stood on ground that is not there any more, floating by the depth of
// the cut. Jinonice measured 1 356 floating cells in one chunk, worst 2.36 m.
test('blades that would float over a road cut are cleared', () => {
  // a plateau at 228 falling to lowland at 222, the street in the lowland:
  // cells on the plateau lip sit inside the corridor, 4 m above the bench
  const cut = { heightAt: (x, z) => (z < 55 ? 228 : 222), ready: () => true };
  const road = { t: 'residential', w: 9, d: 1, v: 30, p: [[5, 64], [115, 64]] };
  const m = new GrassMask(cityOf({ roads: [road] }), null, cut);
  m.request('0,0'); m.step(60000);
  assert.equal(m.heightAt(60, 52), 0,
    'a blade on the plateau lip floats 4 m over the corridor bench');
  assert.ok(m.heightAt(60, 20) > 0, 'grass far from the road was cleared too');
});

test('…but a road on flat ground keeps every blade of its verge', () => {
  const flat = { heightAt: () => 222, ready: () => true };
  const road = { t: 'residential', w: 9, d: 1, v: 30, p: [[5, 64], [115, 64]] };
  const m = new GrassMask(cityOf({ roads: [road] }), null, flat);
  m.request('0,0'); m.step(60000);
  assert.ok(m.heightAt(60, 52) > 0, 'the bench never bites on flat ground — '
    + 'yet the verge lost its grass');
});
