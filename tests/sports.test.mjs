import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { register } from 'node:module';
import { sportTags, pitchStamp, tagCode, restoreSports } from '../js/sports/tags.js';
import { planArea, planSports, worldPoint } from '../js/sports/plan.js';
import { trimTrees, sportSurface, sportsInto, fieldGround } from '../js/sports/render.js';
import { sportCollision } from '../js/sports/solid.js';
import { decodeMap } from '../js/mapcodec.js';
import { chunkKey, pointInPolygon } from '../js/geo.js';
import { sportAreas } from '../scripts/lib/osm-features.mjs';

const rect = (x, z, L, W) => [
  [x, z],
  [x + L, z],
  [x + L, z + W],
  [x, z + W],
];
const area = (game, o = rect(5, 5, 105, 68)) => ({ game, o, t: 'pitch', _home: chunkKey(...o[0]), _id: 123 });
const file = (name) => readFileSync(new URL('../public/data/regions/' + name, import.meta.url));
const json = (name) => JSON.parse(file(name));

test('legacy sport cannot override a stadium, a play area or a missing classification', () => {
  const geometry = rect(15.756, 50.032, 0.001, 0.0005).map(([lon, lat]) => ({ lon, lat }));
  geometry.push(geometry[0]);
  const tags = { leisure: 'stadium', sport: 'soccer' };
  const [stadium, play] = sportAreas([
    { id: 1, type: 'way', geometry, tags },
    {
      id: 2,
      type: 'relation',
      tags: { ...tags, leisure: 'playground', surface: 'rubbercrumb' },
      members: [{ type: 'way', role: 'outer', geometry }],
    },
  ]);
  assert.equal(stadium.game, 'stadium');
  assert.equal(play.game, 'playground');
  assert.equal(play.finish, 'rubber');
  assert.equal(sportTags({ leisure: 'pitch', sport: 'football' }).game, 'pitch');
  assert.equal(sportTags({ leisure: 'pitch', sport: 'soccer;tennis' }).game, 'multi');
  for (const f of [stadium, { ...stadium, game: undefined }, { ...stadium, game: 'unknown' }]) {
    assert.equal(planArea(f, new Map()), null);
    assert.equal(sportSurface(f), null);
  }
  const tile = { green: [area(undefined)] };
  const data = [pitchStamp(tile.green), tagCode(sportTags({ leisure: 'pitch', sport: 'soccer' })), [[25, 72]]];
  tile.green[0].o.reverse();
  restoreSports(tile, data);
  assert.equal(tile.green[0].game, undefined);
  assert.equal(tile.playPoints, undefined);
});

test('each shipped survey matches its own pack and the Pardubice fixture', () => {
  for (const id of ['cz', 'mahe', 'be-liege', 'us-cape']) {
    const { tiles } = json(id + '/sports.json');
    const key = id === 'cz' ? '0_-1' : Object.keys(tiles).find((k) => tiles[k][1].includes('5'));
    const path = id + '/tiles/' + key;
    const t = id === 'mahe' ? json(path + '.json') : decodeMap(gunzipSync(file(path + '.atc')));
    const pitches = t.green.filter((f) => f.t === 'pitch');
    restoreSports(t, tiles[key]);
    assert.ok(pitches.length && pitches.every((f) => f.game));
    if (id === 'cz') {
      assert.equal(pitches.length, 227);
      assert.equal(pitches.filter((f) => f.sp === 'soccer').length, 20);
      const b = planArea(pitches[0], new Map());
      assert.ok(b.L > 104 && b.L < 106 && b.W > 67 && b.W < 69 && Math.abs(b.dz) > 0.99);
      assert.ok(pitches.some((f) => f.game === 'playground' && f.finish === 'rubber'));
      assert.ok(pitches.some((f) => f.game === 'tennis' && f.finish === 'clay'));
    }
  }
});

test('a late road, a courtyard hole or a wall through the field vetoes the layout', () => {
  for (const obstacle of [
    {
      roads: [
        {
          p: [
            [50, -2],
            [50, 125],
          ],
          w: 7,
        },
      ],
    },
    {
      barriers: [
        {
          p: [
            [30, 22],
            [74, 68],
          ],
        },
      ],
    },
    { buildings: [{ o: rect(50, 36, 3, 3) }] },
    { water: [{ o: rect(45, 28, 12, 16) }] },
  ]) {
    const f = area('soccer'),
      cell = { green: [f] },
      index = new Map([['0,0', cell]]);
    [...planSports([f], index, index)];
    assert.ok(f._sport);
    const touched = new Set();
    Object.assign(cell, obstacle);
    [...planSports([], index, new Map([['0,0', obstacle]]), touched)];
    assert.equal(f._sport, null);
    assert.ok(touched.has('0,0'));
  }
  const f = area('tennis', rect(5, 5, 25, 11));
  f.i = [rect(8, 9, 3, 2)];
  assert.equal(planArea(f, new Map()), null);
  const clipped = area('basketball', rect(5, 5, 28, 15));
  const b = planArea(
    clipped,
    new Map([
      [
        '0,0',
        {
          roads: [
            {
              p: [
                [6, 0],
                [6, 25],
              ],
              w: 2,
            },
          ],
        },
      ],
    ]),
  );
  assert.ok(b && b.x - b.a > 7 && b.x + b.a < 33);
});

test('playground placement respects paths, point trees and concave rings', () => {
  const f = area('playground', [
    [0, 0],
    [22, 0],
    [22, 15],
    [9, 15],
    [9, 9],
    [0, 9],
  ]);
  const index = new Map([
    [
      '0,0',
      {
        roads: [
          {
            p: [
              [0, 6],
              [24, 6],
            ],
            w: 2,
          },
        ],
        trees: [{ p: [[14, 10]] }],
      },
    ],
  ]);
  const b = planArea(f, index);
  assert.ok(b.pieces.length);
  for (const { u, v, a, d } of b.pieces)
    for (const x of [-a, a])
      for (const z of [-d, d]) {
        const [i, j] = worldPoint(b, u + x, v + z);
        assert.ok(pointInPolygon(i, j, f.o));
        assert.ok(Math.abs(j - 6) > 1);
      }
  const trees = [
    { x: 12, z: 50 },
    { x: 112, z: 65 },
  ];
  const pitch = area('soccer');
  pitch._sport = planArea(pitch, new Map());
  trimTrees(trees, [pitch]);
  assert.deepEqual(trees, [{ x: 112, z: 65 }]);
});

test('post collisions load and unload with the owning chunk and leave the goal open', () => {
  const f = area('soccer');
  f._sport = planArea(f, new Map());
  const sink = {
    n: 0,
    mark() {
      return this.n;
    },
    quad(...p) {
      assert.ok(p.every(Number.isFinite));
      this.n++;
    },
    at() {},
    fixFrom(start) {
      assert.equal(start, 0);
    },
  };
  const ud = {};
  const ground = { heightAt: () => 197, raw: { heightAt: (x, z) => 200 + z * 0.01 } };
  assert.equal(fieldGround(ground).heightAt(0, 0), 200);
  assert.equal(fieldGround({ ...ground, heightAt: () => 201 }).heightAt(0, 0), 201);
  for (const home of ['0,1', '0,0'])
    [...sportsInto(sink, [f], home, ground, () => [1, 1, 1], 11, ud)];
  assert.ok(sink.n > 500 && sink.n < 1400);
  const spots = ud.sports[123],
    built = new Map([['0,0', { userData: ud }]]);
  assert.equal(spots.length, 20);
  const [x, z, r, y] = spots,
    p = { x, z };
  assert.ok(y > 200 && y < 201);
  assert.ok(sportCollision(built, [f], p, 0.38, y));
  assert.ok(p.x - x > r);
  assert.equal(sportCollision(built, [f], { x, z: (z + spots[6]) / 2 }, 0.38, y), false);
  assert.equal(sportCollision(built, [f], { x, z }, 0.38, y + 4), false);
  built.clear();
  assert.equal(sportCollision(built, [f], { x, z }, 0.38, y), false);
});

test('worker and main thread share exact static props with trees and lamps off', async () => {
  register(new URL('./three-alias.mjs', import.meta.url));
  const { buildChunkMeshes, makeMaterials } = await import('../js/meshes.js');
  const { chunkSpec } = await import('../js/chunkspec.js');
  const { makeWorkerState, buildChunkPayload } = await import('../js/meshworker.js');
  const { decode } = await import('../js/geomcodec.js');
  const green = [area('soccer'), { ...area('playground', rect(20, 84, 20, 16)), _id: 124 }];
  const cell = {
    green,
    roads: [],
    buildings: [],
    trees: [],
    paved: [],
    water: [],
    rails: [],
    signs: [],
    barriers: [],
    calming: [],
    furniture: [],
    crossings: [],
    power: [],
    venues: [],
  };
  const index = new Map([['0,0', cell]]);
  [...planSports(green, index, index)];
  const city = { tile: 4800, chunkIndex: index, pois: [], waterways: [] };
  const mats = { ...makeMaterials(), trees: false, lamps: false, hidden: new Set() };
  const main = buildChunkMeshes(city, 0, 0, mats, 'full');
  const got = chunkSpec({ city, mats }, 0, 0, 'full', { terrain: new Map(), canopy: new Map() });
  const { payload } = buildChunkPayload(makeWorkerState(), structuredClone(got.spec, { transfer: got.transfer }));
  const back = decode(payload, mats);
  assert.deepEqual(main.userData.sports, back.userData.sports);
  assert.equal(Object.keys(back.userData.sports).length, 2);
  assert.equal(main.children.length, back.children.length);
  assert.ok(main.children.length <= 3);
  // Distance culling for little street props must not hide a distant goal
  // while a player can still collide with it in a full chunk.
  for (const group of [main, back]) {
    const mesh = group.children.find((m) => m.userData.streetEnd != null);
    assert.ok(mesh.userData.streetEnd > 3000);
    assert.equal(mesh.userData.streetEnd, mesh.geometry.attributes.position.count);
  }
  assert.equal(buildChunkMeshes(city, 0, 0, mats, 'shell').userData.sports, undefined);
});
