import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { chunkKey, loadCity, polygonArea } from '../js/geo.js';
import { readPools } from '../js/pools/catalog.js';
import { poolLevel } from '../js/pools/level.js';
import { Terrain } from '../js/terrain.js';
import { heightsFromBytes } from '../js/mapgrid.js';
import { gatherTile } from '../js/maptiles.js';
import { GrassMask } from '../js/grassmask.js';
import { vicinity } from '../js/plot-site.js';

register(new URL('./three-alias.mjs',import.meta.url));
const { Waters } = await import('../js/boating/waters.js');
const { Scene, ShapeUtils, Vector2 } = await import('three');
const { Player } = await import('../js/player.js');
const { WaterPlay } = await import('../js/boating/play.js');
const { landing } = await import('../js/boating/swimmer.js');
const { CityWorld } = await import('../js/city.js');
const { buildChunkMeshes, makeMaterials } = await import('../js/meshes.js');
const { chunkSpec, applySpec } = await import('../js/chunkspec.js');
const { encode, decode } = await import('../js/geomcodec.js');

const root = 'data/regions/cz/';
const file = name => readFileSync(new URL('../public/'+name,import.meta.url));
const catalog = JSON.parse(file(root+'pools.json'));
const manifest = JSON.parse(file(root+'manifest.json'));
const centroid = ring => ring.reduce(([x,z],[a,b])=>[x+a/ring.length,z+b/ring.length],[0,0]);

test('survey records belong to installed Czech tiles, with distinct source IDs and closed areas', () => {
  const keys = new Set(manifest.tiles.map(t=>t.tx+'_'+t.tz));
  const sources = new Set();
  const renderable = [];
  for (const [k,rows] of Object.entries(catalog.tiles)) {
    assert.ok(keys.has(k));
    for (const f of readPools(rows)) {
      assert.ok(!sources.has(f.source), f.source);
      sources.add(f.source);
      assert.ok(['raised','flush','covered','indoor','roof'].includes(f.kind));
      for (const ring of [f.o,...(f.i??[])]) {
        assert.ok(ring.length>=3 && Math.abs(polygonArea(ring))>.001, f.source);
        assert.notDeepEqual(ring[0],ring.at(-1));
      }
      if (f.outdoor || f.roof) {
        const path = ring => ring.map(([x,z])=>new Vector2(x,-z));
        const triangles = ShapeUtils.triangulateShape(path(f.o), (f.i??[]).map(path));
        assert.ok(triangles.length, f.source);
        renderable.push(f.source);
      }
      if (f.source.startsWith('a')) {
        const [x,z] = centroid(f.o);
        assert.ok(x>=1250 && x<=4250 && z>=-5050 && z<=-3050 && f.outdoor);
      }
    }
  }
  for (const prefix of 'nrwza') assert.ok([...sources].some(s=>s.startsWith(prefix)));
  assert.ok(keys.size>3000 && Object.keys(catalog.tiles).length>1600);
  assert.ok(renderable.length>13000 && sources.size>13400);
  for (const name of ['z13659385389645824','z13753062132809728','z37798818808332288']) assert.ok(sources.has(name));
  for (const name of ['w51012312','w981543359','w1083949083','n4027591590']) assert.ok(!sources.has(name));
  assert.equal([...sources].filter(s=>s.startsWith('a')).length,74);
});

async function localCity() {
  // Exercise the real load path and restrict the test to one streamed tile.
  const prev = globalThis.fetch;
  globalThis.fetch = async path => new Response(path===root+'manifest.json'
    ? JSON.stringify({...manifest,tiles:manifest.tiles.filter(t=>t.tx===0 && t.tz===-1)})
    : file(path));
  try {
    const city = await loadCity(root+'manifest.json');
    await city.ensureTiles(3000,-3800);
    return city;
  } finally { globalThis.fetch = prev; }
}

const city = await localCity();
const pools = () => [...new Set([...city.chunkIndex.values()].flatMap(c=>c.pools))];
const terrain = new Terrain();
terrain.grids.set('0,-1',heightsFromBytes(gunzipSync(file(root+'terrain/0_-1.atg')),terrain.n));

test('Cihelna keeps three basins and its island, local pools reach map and garden clearance', () => {
  const bodies = pools().filter(p=>['r14029819','w51979093','w1051133663'].includes(p.source));
  assert.equal(bodies.length,3);
  const waters = new Waters({city,terrain});
  const large = bodies.find(f=>f.i);
  assert.notEqual(waters.at(...centroid(large.i[0])),large);
  for (const f of pools().filter(p=>p.source.startsWith('a'))) {
    const [x,z] = centroid(f.o);
    assert.equal(waters.at(x,z), f);
    assert.ok(vicinity(city,x,z).water.has(f));
    const map = gatherTile(city,...chunkKey(x,z).split(',').map(Number));
    assert.deepEqual(map.water.filter(p=>p===f),[f]);
  }
});

test('same water surface in full and shell geometry, worker codec and swimming', () => {
  const mats = makeMaterials();
  mats.terrain = terrain;
  for (const source of ['a0','r14029819']) {
    const f = pools().find(p=>p.source===source);
    const [cx,cz] = f._home.split(',').map(Number);
    for (const lod of ['full','shell']) {
      const { spec } = chunkSpec({city,terrain,mats},cx,cz,lod);
      const worker = applySpec(structuredClone(spec),{});
      const built = buildChunkMeshes(worker.city,cx,cz,worker.mats,lod);
      const group = decode(encode(built,worker.mats),mats);
      group.updateMatrixWorld(true);
      const water = group.children.find(m=>m.material===mats.water);
      assert.ok(water);
      const { position, color, uv1 } = water.geometry.attributes;
      assert.equal(position.count,uv1.count);
      let count=0;
      for (let j=0; j<position.count; j++) {
        if (color.getX(j)<.98 || color.getY(j)<.98) continue;
        const pos = water.position.clone().fromBufferAttribute(position,j).applyMatrix4(water.matrixWorld);
        if (Math.abs(pos.y-poolLevel(f,terrain))<.01) count++;
      }
      assert.ok(count>=3,source+' '+lod);
    }
  }
});

test('paved yard, raised pool, dry islands and interiors, no current or vehicle sinking', () => {
  const f = readPools([['a', 'raised',0,[80,80,40,0,0,40,-40,0]]])[0];
  const cell = { pools:[f],water:[],roads:[],buildings:[],green:[],rails:[],trees:[],paved:[] };
  const city = {chunkIndex:new Map([['0,0',cell]])};
  const world = Object.assign(Object.create(CityWorld.prototype),{
    city, terrain:{ready:()=>true,heightAt:()=>10}, supportY:()=>10, heightAt:()=>10,
    interiors:{pushOut:()=>false}
  });
  const waters = new Waters(world);
  const mask = new GrassMask(city);
  mask.heightAt(10,10);
  mask.step(Infinity);
  assert.equal(mask.heightAt(10,10),0);
  cell.paved.push({o:f.o});
  assert.equal(waters.entry(10,10,10),f);
  assert.equal(waters.entry(10,10,14),null);
  const level = waters.level(f,10,10);
  assert.equal(level,10.86);
  assert.deepEqual(waters.flow(f,10,10),{fx:0,fz:0});
  assert.equal(waters.bank(10,10),null);
  const car = {x:10,z:10,y:10};
  assert.equal(WaterPlay.prototype.driveIn.call({waters},car),false);
  assert.equal(world.collide(car,.5,{y:10.3,waterEntry:true}),true);
  assert.equal(world.collide({x:10,z:10},.5,{aboveY:18}),false);
  assert.equal(world.collide({x:10,z:10},.38,{interior:true,waterEntry:true,yLo:10}),false);
  assert.ok(landing(waters,12.01,10,-Math.PI/2,level,1.1,true));
  const scene = new Scene(), player = new Player(scene,10,10,0,'pool-test');
  world.mats = makeMaterials();
  player.y = 10;
  const game = new WaterPlay(scene,world,null,player,{changed(){},hint(){}});
  const input = {keys:new Set(), moveX:1, moveZ:0};
  assert.ok(game.walkIn());
  for (let frame=0; frame<190; frame++) game.step(1/60,input,0,frame/60,0,false);
  assert.ok(!game.active && player.grounded && player.pos.x>12);
  assert.equal(player.y,10);
  assert.equal(game.boats.length,0);
  world.terrain.heightAt = x => 10 + Math.max(0,x-10)*1.5;
  assert.equal(waters.entry(8.1,10,10),null);
  assert.equal(world.collide({x:8.1,z:10},.38,{interior:true,waterEntry:true,yLo:10}),true);
  assert.equal(waters.entry(11.9,10,12.85),f);
  f.outdoor=false;
  assert.equal(waters.entry(10,10,10),null);
});

test('deep eviction releases all pool references and reloads a single copy at stable IDs', async () => {
  const before = pools();
  const ids = list => list.map(p=>[p.source,p._id]).sort();
  for (let pass=0; pass<2; pass++) {
    await city.ensureTiles(1e7,1e7);
    while (city.releasing) await new Promise(resolve=>setTimeout(resolve,5));
  }
  assert.equal(pools().length,0);
  const prev=globalThis.fetch;
  globalThis.fetch = async path=>new Response(file(path));
  try { await city.ensureTiles(3000,-3800); } finally { globalThis.fetch=prev; }
  assert.deepEqual(ids(pools()),ids(before));
  assert.notEqual(pools()[0],before[0]);
});
