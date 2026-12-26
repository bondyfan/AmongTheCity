import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
import { gunzipSync } from 'node:zlib';
import { LAYER_Y } from '../js/config.js';
import { heightsFromBytes } from '../js/mapgrid.js';
import { joinStreetEnds, throughSegment } from '../js/street-joins.js';
import { pointOn } from '../js/corridorgeom.js';
import { nearestSeg } from '../js/roadsegments.js';

register(new URL('./three-alias.mjs', import.meta.url));
const { Raycaster, Vector3, MeshBasicMaterial } = await import('three');
const { Terrain } = await import('../js/terrain.js');
const { loadCity, roadGradeY, chunkKey, indexJunctions } = await import('../js/geo.js');
const { CityWorld, conformTerrainTile } = await import('../js/city.js');
const { buildChunkMeshes, makeMaterials } = await import('../js/meshes.js');
const { orthoQuad } = await import('../js/ortho.js');
const { SURF } = await import('../js/surfaces.js');

test('only transverse ground-level arms recover a missing through station', () => {
  const way = p => ({ d:1, t:'residential', w:6, p });
  const a = way([[20,12],[20,20.3]]), b = way([[20,20.3],[20,31]]);
  const r = way([[5,20],[35,20]]);
  const grid = new Map([['0,0',[{r, ax:5, az:20, bx:35, bz:20, i:0, L:30}]]]);
  function arms(flags) {
    const node = {x:20,z:20.3,arms:[{r:a,i:1,end:true},{r:{...b,...flags},i:0,end:true}]};
    throughSegment(node,grid,50);
    return node.arms;
  }
  assert.equal(arms()[2].offset,15);
  for (const flags of [{br:1},{l:-1},{tunnel:true},{rb:1},{p:[[20,20.3],[40,20]]}])
    assert.equal(arms(flags).length,2);
  assert.deepEqual(r.p,[[5,20],[35,20]]);
});

test('a late tile joins both profiles once, regardless of load order', () => {
  for (const reverse of [true,false]) {
    const way = (x,home) => ({t:'residential',d:1,w:6,p:[[x,40],[x+150,40]],_len:150,_home:home});
    const roads = [way(10,'0,0'),way(160,'2,0')];
    if (reverse) roads.reverse();
    const city = {chunkIndex:new Map([['1,0',{roads}]])};
    const terrain = {ready:()=>true,heightAt:x=>200+.06*x};
    for (const r of roads) {
      indexJunctions([r]);
      roadGradeY(r,0,terrain);
      assert.ok(r._prof);
    }
    const join = () => {
      const steps = joinStreetEnds(city, [roads[1]]);
      let result;
      do result = steps.next(); while (!result.done);
      return result.value;
    };
    assert.deepEqual(join(),new Set(['0,0','2,0']));
    assert.equal(join().size,0);
    for (const r of roads) {
      assert.equal(r._pins.length,1);
      assert.equal(r._prof,undefined);
    }
    const [a,b] = roads[0]._pins[0].node.arms;
    assert.equal(roadGradeY(a.r,a.s,terrain),roadGradeY(b.r,b.s,terrain));
  }
});

test('Hradská has continuous driving and walking surfaces on all four slopes', async t => {
  const read = path => readFileSync(new URL('../public/'+path,import.meta.url));
  const root = 'data/regions/cz/', path = root+'manifest.json';
  const manifest = JSON.parse(read(path));
  manifest.tiles = manifest.tiles.filter(row=>row.tx===28 && [18,19].includes(row.tz));
  t.mock.method(globalThis,'fetch',async name=>new Response(name===path ? JSON.stringify(manifest) : read(name)));
  const city = await loadCity(path);
  await city.ensureTiles(137182,90087);
  const terrain = new Terrain();
  for (let x=27;x<=29;x++) for (let z=17;z<=20;z++) {
    const data = gunzipSync(read(root+'terrain/'+x+'_'+z+'.atg'));
    terrain.grids.set(x+','+z,heightsFromBytes(data,241));
  }
  for (const z of [18,19]) conformTerrainTile(terrain,city,28,z);
  const world = Object.assign(Object.create(CityWorld.prototype),{city,terrain,ground:{classAt:()=>0}});
  const sites = [[137190.6,90091],[137420.9,90535.1],[137542.4,90805.2],[137937.3,91190.3]];
  const keys = new Set();
  for (const [x,z] of sites) {
    const key = chunkKey(x,z);
    keys.add(key);
    const roads = city.chunkIndex.get(key).roads;
    const near = {};
    const road = roads.find(r => {
      if (r.n !== 'Hradská') return false;
      nearestSeg(r,x,z,1,near);
      return near.d < 1;
    });
    const s = nearestSeg(road,x,z,1,near);
    const pin = road._pins.find(p=>Math.abs(p.s-s)<.01 && !p.node._ovl);
    assert.ok(pin, 'shared grade at '+key);
    if (x === sites[0][0]) {
      // The service road and Růmy meet 33 cm off Hradská's centreline.
      // At both mouths the arc must meet the real, straight kerb.
      const legs = pin.node._legs.filter(lg=>lg.r===road);
      assert.equal(legs.length,2);
      for (const lg of legs) {
        const p = pointOn(road, lg.s + lg.dir * lg.m);
        assert.ok(Math.hypot(lg.nx + lg.ux * lg.m - p.x, lg.nz + lg.uz * lg.m - p.z) < .01);
      }
    }
    for (const a of pin.node.arms) keys.add(a.r._home);
    const next = pin.node.arms.find(a=>a.r.n==='Václavská')?.r;
    for (const offset of [-3.6,0,3.6]) {
      let last;
      for (let k=-15;k<=15;k+=.25) {
        const r = s+k<0 ? next : road;
        const at = s+k<0 ? r._len+s+k : s+k;
        const p = pointOn(r,at), X=p.x-offset*p.tz, Z=p.z+offset*p.tx;
        const y = world.surfaceY(X,Z).y;
        assert.ok(Math.abs(y-roadGradeY(r,at,terrain)-LAYER_Y.road)<.09, 'lane at '+[X,Z]);
        assert.ok(Math.abs(world.heightAt(X,Z)-y)<.04, 'feet at '+[X,Z]);
        if (last!=null) assert.ok(Math.abs(last-y)<.09, 'wheel step at '+[X,Z]);
        last=y;
      }
    }
  }
  // The track leaves the third street at a shallow angle, then bends
  // uphill. Neither its kerb blend nor its knots should form steps.
  const track = city.chunkIndex.get('1146,756').roads.find(r =>
    r.t==='track' && r.p.at(-1)[0]===137542.4 && r.p.at(-1)[1]===90805.2);
  let prev;
  for (let k=12;k<=45;k+=.25) {
    const {x,z} = pointOn(track,track._len-k);
    const y = world.surfaceY(x,z).y;
    assert.ok(Math.abs(world.heightAt(x,z)-y)<.04, 'track contact at '+k);
    if (prev!=null) assert.ok(Math.abs(y-prev)<.125, 'track step at '+k);
    prev=y;
  }
  // A fork that reaches a second T, and two unconnected driveway
  // ends protruding into a bend. Sample both lanes through each one.
  for (const [x,z,name] of [[138005.3,90299.5,'Lazy VII'],[136255.9,88206.2,'Klabalská I'],
      [135201.1,90553.6,'A. Randýskové']]) {
    const road = city.chunkIndex.get(chunkKey(x,z)).roads.find(r =>
      r.n===name && r.p.slice(1,-1).some(([u,v])=>x===u && z===v));
    const s = nearestSeg(road,x,z,1,{});
    for (const side of [-.28,0,.28]) {
      let last;
      for (let k=-7;k<=7;k+=.25) {
        const p = pointOn(road,s+k);
        const y = world.surfaceY(p.x+side*road.w*p.tz,p.z-side*road.w*p.tx).y;
        if (last!=null) assert.ok(Math.abs(last-y)<.2, name+' at '+k);
        last=y;
      }
    }
  }
  // Sample the actual triangles, including dry ground subdivided near a
  // brook, a parallel footway and a diagonal track homed in other chunks.
  const photo = new MeshBasicMaterial();
  const mats = Object.assign(makeMaterials(),{terrain,trees:false,lamps:false,facades:false,
    hidden:{has:()=>true},ortho:{orthoGroundMesh:(i,j)=>orthoQuad(i,j,{lx:0,lz:0,S:1},terrain,photo)}});
  const meshes = [];
  keys.add('1141,751');
  keys.add('1142,749');
  keys.add('1147,757');
  keys.add('1155,754'); // the large forest's first vertex, far from the track
  for (const key of keys) {
    const inputs = ['1141,751','1146,756','1155,754'].includes(key) ? {...mats,ortho:null} : mats;
    const group = buildChunkMeshes(city,...key.split(',').map(Number),inputs,'full');
    group.updateMatrixWorld(true);
    meshes.push(...group.children.filter(o=>o.material===mats.flat || o.material===photo));
  }
  const ray = new Raycaster(new Vector3(),new Vector3(0,-1,0),0,12);
  // The mapped footway lives in a different chunk. It used to leave a
  // slab across the rounded mouth and a second level under the walker.
  for (const [x,z] of [[137195.35,90088.45],[137196.15,90087.95]]) {
    const y = world.surfaceY(x,z).y;
    ray.ray.origin.set(x,y+5,z);
    const hit = ray.intersectObjects(meshes,false)[0];
    assert.equal(hit.object.geometry.attributes.surf.getX(hit.face.a),SURF.asphalt);
    assert.ok(Math.abs(hit.point.y-y)<.05 && Math.abs(world.heightAt(x,z)-y)<.03);
  }
  // On the other side of the kerb, follow the walk all the way down
  // its sloping back, including the join to the straight pavement.
  for (const [x,z] of [[137196.75,90088.25],[137198.25,90088.15],[137199.85,90088.95]]) {
    const y = world.heightAt(x,z);
    ray.ray.origin.set(x,y+5,z);
    const hit = ray.intersectObjects(meshes,false)[0];
    assert.equal(hit.object.geometry.attributes.surf.getX(hit.face.a),SURF.pavers);
    assert.ok(Math.abs(hit.point.y-y)<.03 && Math.abs(world.surfaceY(x,z).y-y)<.03);
  }
  // A cycleway at K Pasekám and a path south of Zlín also meet a
  // driveway. Neither strip should provide a hidden second floor.
  for (const [x,z] of [[136050.699,88724.482],[137709.371,92338.207]]) {
    assert.ok(Math.abs(world.heightAt(x,z)-world.surfaceY(x,z).y)<.03);
  }
  for (let k=12;k<=40;k+=.5) {
    const {x,z} = pointOn(track,track._len-k);
    const y = world.surfaceY(x,z).y;
    ray.ray.origin.set(x,y+5,z);
    const hit = ray.intersectObjects(meshes,false)[0];
    assert.equal(hit.object.geometry.attributes.surf.getX(hit.face.a),SURF.dirt,'exposed track at '+k);
    assert.ok(Math.abs(hit.point.y-y)<.06,'visible track at '+k);
  }
  for (const [x,z] of [[137182.577,90093.46],[137184.2,90092.43],[137205.17,90093.95],[137425.99,90546.28],
    [137424.33,90530.23],[137549.52,90808],[137543.68,90803.91],[137542.52,90799.44],
    [137935.42,91187.06],[137940.4,91192.73]]) {
    const y = world.surfaceY(x,z).y;
    ray.ray.origin.set(x,y+5,z);
    const hit = ray.intersectObjects(meshes,false)[0];
    const surf = hit?.object.geometry.attributes.surf?.getX(hit.face.a);
    assert.ok(surf===SURF.asphalt || surf===SURF.paint,'exposed road at '+[x,z]);
    assert.ok(Math.abs(hit.point.y-y)<.08,'visible surface at '+[x,z]);
  }
  for (const [x,z] of [[137427.121,90535.305],[137426.842,90527.31]]) {
    const y = world.heightAt(x,z);
    ray.ray.origin.set(x,y+5,z);
    const top = ray.intersectObjects(meshes,false)[0].point.y;
    assert.ok(Math.abs(top-y)<.04 && Math.abs(top-world.surfaceY(x,z).y)<.04);
  }
});
