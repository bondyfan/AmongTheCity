// Look through the model with the same front-face culling as the game.
// Regression: wallGrid treated the old storey heights as offsets from 18 m.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
register(new URL('./three-alias.mjs', import.meta.url));

const { Mesh, Raycaster, Vector3 } = await import('three');
const { Frame } = await import('../js/landmarksframe.js');
const { LandmarkBatch, LANDMARKS, matches } = await import('../js/landmarks.js');
const { K } = await import('../js/landmarkskit.js');

const church = LANDMARKS.find(l => l.id === 'tyn');
const tile = JSON.parse(readFileSync(new URL('../public/data/tiles/-20_-2.json', import.meta.url)));
const batch = new LandmarkBatch();
batch.add(church, tile.buildings.find(f => matches(church, f)), 0);
const mesh = new Mesh(batch.geo());
const F = new Frame(null, -95531.99, -6227.90, -.954, .301);

function surface(wall, u, y) {
  const pos = new Vector3(...wall.P(u, 3, y));
  const ray = new Raycaster(pos, new Vector3(-wall.nx, 0, -wall.nz), 0, 5);
  const [hit] = ray.intersectObject(mesh);
  assert.ok(hit, `hole at ${u}, ${y}`);
  const { uv1, color } = mesh.geometry.attributes;
  return { kind: Math.round(hit.uv.x * 16), glow: hit.uv.y, v: 3 - hit.distance,
    flood: uv1.getX(hit.face.a), light: hit.uv1.x, red: color.getX(hit.face.a), normal: hit.face.normal };
}

test('Týn has recessed dark louvers on both belfries and the exposed side walls', () => {
  for (const [u, edge, sign] of [[-12.95, -17.6, -1], [7.35, 12.3, 1]]) {
    for (const wall of [F.sub(u, 30.3), F.sub(edge, 24.85, 0, sign * Math.PI / 2)]) {
      const pier = surface(wall, 0, 40);
      assert.equal(pier.kind, K.stone);
      for (const x of [-1.24, 1.24]) {
        const slat = surface(wall, x, 39.33);
        assert.equal(slat.kind, K.wood);
        assert.ok(slat.v < -.6 && slat.normal.y > .3);
        assert.ok(slat.red < pier.red * .2);
        assert.equal(slat.glow, 0);
        const tracery = surface(wall, x, 43.02);
        assert.equal(tracery.kind, K.stone);
        assert.ok(tracery.v > slat.v && tracery.v < pier.v);
        assert.equal(surface(wall, x, 44.65).kind, K.wood);
        assert.equal(surface(wall, x + .87, 44.65).kind, K.stone);
      }
      for (const y of [23, 32.4]) assert.ok(surface(wall, .2, y).v < -.25);
    }
  }
});

test('Týn west front has a sculpted, floodlit Madonna inside the masonry surround', () => {
  const west = F.sub(-2.95, 29.75);
  const niche = surface(west, -1.5, 28);
  const hood = surface(west, 0, 35.6);
  assert.equal(hood.kind, K.stone);
  assert.ok(niche.v < -1 && hood.v > .3);
  const robe = Array.from({ length: 11 }, (_, i) => surface(west, (i - 5) / 10, 26.6));
  for (const facet of robe) {
    assert.equal(facet.kind, K.metal);
    assert.ok(facet.v - niche.v > 1.2 && facet.flood > .5);
    assert.equal(facet.glow, 0);
  }
  // An actual fold changes normal sharply between neighbouring samples.
  assert.ok(robe.some((p, i) => i > 0 && p.normal.dot(robe[i - 1].normal) < .7));
  for (const [x, y] of [[-.12, 30.5], [.8, 30.12]])
    assert.equal(surface(west, x, y).kind, K.metal);
});

test('Týn spotlights leave the louvers, side returns and masonry above a projecting ledge in shadow', () => {
  for (const [u, edge, sign] of [[-12.95, -17.6, -1], [7.35, 12.3, 1]]) {
    const front = F.sub(u, 30.3);
    const flank = F.sub(edge, 24.85, 0, sign * Math.PI / 2);
    // Sample the broad pier beside the lancets, away from the narrow central
    // mullion whose end stones project in front of it. Interpolate at the hit.
    const pier = surface(front, 3.2, 40).light;
    const side = surface(flank, 3.2, 40).light;
    assert.ok(pier > side, `tower ${u}: front ${pier}, side ${side}`);
    assert.ok(pier > 2 * surface(front, 1.24, 39.33).light);
  }
  const { position, uv, uv1 } = mesh.geometry.attributes;
  const above = [], clear = [];
  for (let i=0; i<position.count; i++) {
    if (uv.getX(i)*16 !== K.stone) continue;
    const [u,v] = F.local(position.getX(i), position.getZ(i));
    if (Math.abs(u+12.95)>3.3 || Math.abs(v-30.3)>.02) continue;
    const y = position.getY(i);
    if (y>29.5 && y<29.7) above.push(uv1.getX(i));
    if (y>30.1 && y<31.6) clear.push(uv1.getX(i));
  }
  const mean = values => values.reduce((a,b)=>a+b,0)/values.length;
  assert.ok(mean(above) < .75*mean(clear), `behind ledge ${mean(above)}, clear ${mean(clear)}`);
});

test('Týn front buttress pinnacles project clear of the tower wall', () => {
  const shaft = F.sub(0, 30.3);
  for (const x of [-17.36, -8.54, 2.64, 12.06]) {
    const cap = surface(shaft, x, 32.93);
    assert.equal(cap.kind, K.stone);
    assert.ok(cap.v > .2);
  }
});
