import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
import { gunzipSync } from 'node:zlib';
import { streetGrid, streetSurvey } from '../js/street-survey.js';
import { heightsFromBytes } from '../js/mapgrid.js';

register(new URL('./three-alias.mjs', import.meta.url));
const { Raycaster, Vector3 } = await import('three');
const { Terrain } = await import('../js/terrain.js');
const { loadCity, roadGradeY } = await import('../js/geo.js');
const { CityWorld, conformTerrainTile } = await import('../js/city.js');
const { buildChunkMeshes, makeMaterials } = await import('../js/meshes.js');
const { SURF } = await import('../js/surfaces.js');
const read = path => readFileSync(new URL('../public/' + path, import.meta.url));
const root = 'data/regions/cz/';
const grid = (tx,tz) => heightsFromBytes(gunzipSync(read(root + 'terrain/' + tx + '_' + tz + '.atg')),241);

test('street sampling continues a sloping rim and leaves the bare survey intact', () => {
  const t = new Terrain(240,20);
  const ground = Int16Array.from({ length: t.n ** 2 }, (_,i) => 2000 + i % t.n + Math.floor(i / t.n));
  const g = ground.slice();
  for (let x = 5; x <= 7; x++) for (let z = 5; z <= 7; z++) g[x + z*t.n] -= 60;
  const original = g.slice();
  t.grids.set('0,0',g);
  assert.deepEqual(streetGrid(g,t.n),ground);
  assert.deepEqual(g,original);
  const r = { t:'secondary', d:1, w:8, p:[[40,120],[200,120]] };
  assert.ok(Math.abs(roadGradeY(r,80,t) - 201.2) < .1);
  assert.equal(t.heightAt(120,120),195.2);
  for (const flags of [{br:1},{l:-1},{tunnel:true},{_dipChain:{}},{_portal:{}},{_abut:[0]},
    {_pins:[{node:{_xing:{}}}]},{t:'steps'},{t:'rail'}]) {
    assert.equal(streetSurvey({...r,...flags},t),t);
  }
  // Eviction and fresh loading must invalidate the view, even for the same tile key.
  const view = streetSurvey(r,t);
  t.grids.set('0,0',ground.map(h => h+100));
  assert.equal(view.heightAt(120,120),211.2);
});

test('open cuts, long trenches, incomplete rims, cliffs and broad valleys stay surveyed', () => {
  const n = 25;
  for (const low of [
    (x,z) => x === z || Math.hypot(x-12,z-12) < 3,
    (x,z) => x === 12 && z > 7 && z < 17,
    (x,z) => x < 3 && z > 5 && z < 10,
    x => x >= 10,
    (x,z) => Math.hypot(x-12,z-12) < 5,
  ]) {
    const g = Int16Array.from({length:n*n}, (_,i) => low(i%n,Math.floor(i/n)) ? 1940 : 2000);
    assert.equal(streetGrid(g,n),g);
  }
  // Letná and an Ostrava railway cutting both have low samples enclosed
  // on the grid, but form a narrow channel rather than an excavation.
  for (const [tx,tz,x,z] of [[-20,-2,-95560,-7420],[38,5,184080,26180]]) {
    const g = grid(tx,tz), i = (z-tz*4800)/20*241 + (x-tx*4800)/20;
    assert.equal(streetGrid(g,241)[i],g[i]);
  }
});

test('Dornych and Mlýnská share a continuous road surface with wheels, feet and tram', async t => {
  const path = root+'manifest.json', manifest = JSON.parse(read(path));
  manifest.tiles = manifest.tiles.filter(row => row.tx === 12 && row.tz === 19);
  t.mock.method(globalThis,'fetch',async name =>
    new Response(name === path ? JSON.stringify(manifest) : read(name)));
  const city = await loadCity(path);
  await city.ensureTiles(61513.9,93552.2);
  const terrain = new Terrain();
  for (let i=11;i<=13;i++) for (let j=18;j<=20;j++) terrain.grids.set(i+','+j,grid(i,j));
  const world = Object.assign(Object.create(CityWorld.prototype),{city,terrain,ground:{classAt:()=>0}});
  assert.equal(terrain.heightAt(61540,93540),194.6);
  conformTerrainTile(terrain,city,12,19);
  const mats = Object.assign(makeMaterials(),{terrain,trees:false,lamps:false,facades:false});
  const group = buildChunkMeshes(city,512,779,mats,'roads');
  group.updateMatrixWorld(true);
  const road = group.children.find(o => o.material === mats.flat);
  const { position, surf } = road.geometry.attributes;
  let triangles = 0, worst = 0;
  for (let i=0;i<position.count;i+=3) {
    if (surf.getX(i) !== SURF.asphalt) continue;
    const points = [i,i+1,i+2].map(j=>new Vector3().fromBufferAttribute(position,j).applyMatrix4(road.matrixWorld));
    if (!points.every(p=>p.x>61506 && p.x<61520 && p.z>93522 && p.z<93538)) continue;
    const ys = points.map(p=>p.y);
    worst = Math.max(worst,Math.max(...ys)-Math.min(...ys));
    triangles++;
  }
  assert.ok(triangles>60 && worst<.2, triangles+' triangles, max height range '+worst);
  const ray = new Raycaster(new Vector3(),new Vector3(0,-1,0),0,15);
  for (const [x,z,material] of [
    [61513.683,93530.655,SURF.asphalt], [61515.583,93530.283,SURF.asphalt],
    [61509.9,93540.43,SURF.asphalt], [61505.6,93539,SURF.concrete],
    [61513.9,93552.2,SURF.asphalt], [61513,93524,SURF.asphalt],
  ]) {
    ray.ray.origin.set(x,210,z);
    const hit = ray.intersectObject(road,false)[0];
    assert.equal(surf.getX(hit.face.a),material,x+','+z);
    for (const y of [world.heightAt(x,z),world.surfaceY(x,z).y])
      assert.ok(Math.abs(hit.point.y-y)<.08,x+','+z+' mesh '+hit.point.y+' support '+y);
  }
  let y = world.surfaceY(61513.7,93555).y;
  for (let z=93555;z>=93515;z-=.25) {
    const s = world.surfaceY(61513.7,z,y);
    assert.ok(s.road && Math.abs(s.y-y)<.17 && Math.abs(world.heightAt(61513.7,z,y)-s.y)<.06, 'z '+z);
    y = s.y;
  }
  // Two halves share a real node here. A third, overlapping service
  // road must not pin the two end caps at different heights.
  const halves = city.chunkIndex.get('512,779').roads.filter(r =>
    r.n === 'Dornych' && r.p.some(([x,z]) => x === 61512.4 && z === 93558.6));
  assert.equal(halves.length,2);
  const [a,b] = halves.map(r => roadGradeY(r, r.p[0][1] === 93558.6 ? 0 : r._len, terrain));
  assert.ok(Math.abs(a-b) < .01);
  let prev;
  for (let z=93569;z>=93549;z-=.25) {
    const x = 61513.495 + (z-93563.644)*.16;
    const support = world.surfaceY(x,z).y;
    ray.ray.origin.set(x,210,z);
    const hit = ray.intersectObject(road,false)[0];
    assert.ok(Math.abs(support-hit.point.y) < .05, 'approach at '+z);
    if (prev != null) assert.ok(Math.abs(support-prev) < .05, 'step at '+z);
    prev = support;
  }
});
