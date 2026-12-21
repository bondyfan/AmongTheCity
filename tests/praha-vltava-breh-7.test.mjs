import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeMap } from '../js/mapcodec.js';

register(new URL('./three-alias.mjs',import.meta.url));
const THREE = await import('three');
const { OLD_TOWN_BANK: rim, VLTAVA_BANK: bank } = await import('../js/landmarks-vltava.js');
const { chunkKey } = await import('../js/geo.js');
const { landmarkExtras, LandmarkBatch } = await import('../js/landmarks.js');
const { mappedTree, treeSpec } = await import('../js/treeshapes.js');
const { Terrain } = await import('../js/terrain.js');
const { heightsFromBytes } = await import('../js/mapgrid.js');
const { riverbedInto } = await import('../js/riverbed.js');
const { waterLevelAt } = await import('../js/meshes.js');
const { WaterHistory } = await import('../js/water/reflections.js');
const { makeWaterMaterial } = await import('../js/water/inland.js');

const cz = name => gunzipSync(readFileSync(new URL('../public/data/regions/cz/'+name,import.meta.url)));
const terrain = new Terrain();
for (const tx of [-21,-20]) {
  const grid = heightsFromBytes(cz('terrain/'+tx+'_-2.atg'),terrain.n);
  riverbedInto(grid,tx,-2,terrain.n,terrain.res,terrain.tile);
  terrain.grids.set(tx+',-2',grid);
}
const river = decodeMap(cz('tiles/-20_-2.atc')).water.find(f => f.o.some(([x,z]) => x===-96249.7 && z===-6060.1));
const whole = new LandmarkBatch();
whole.extra(bank,{key:'all',chunkOf:()=>'all',terrain});

test('Old Town stonework follows the actual CZ river, including the two mill returns',()=>{
  const start = river.o.findIndex(([x,z]) => x===rim[0][0] && z===rim[0][1]);
  assert.deepEqual(river.o.slice(start,start+rim.length),rim.map(([x,z])=>[x,z]));
});

test('every bank triangle belongs to one streaming cell, including the cut across the lawn',t=>{
  const parts = new LandmarkBatch();
  for(let cx=-804;cx<=-802;cx++) for(let cz=-52;cz<=-50;cz++) {
    if (landmarkExtras(cx,cz,120).includes(bank))
      parts.extra(bank,{key:cx+','+cz,chunkOf:chunkKey,terrain});
  }
  const triangles = batch => {
    const points = batch.sink.pos, keys=[];
    assert.ok(points.every(Number.isFinite));
    for(let i=0;i<points.length;i+=9) keys.push(points.slice(i,i+9).join(','));
    return keys.sort();
  };
  t.diagnostic('Old Town bank triangles: '+whole.sink.tris);
  assert.ok(whole.sink.tris>0 && whole.sink.tris<16000);
  assert.deepEqual(triangles(parts),triangles(whole));
});

test('rays from the water meet stone above and below the waterline and under the raised bridge approach',()=>{
  const mesh = new THREE.Mesh(whole.geo(),new THREE.MeshBasicMaterial());
  const ray = new THREE.Raycaster();
  ray.far=1.5;
  function check(i,t,y) {
    const [x,z] = rim[i], [x1,z1] = rim[i+1], dx=x1-x,dz=z1-z;
    const inward = new THREE.Vector3(dz,0,-dx).normalize();
    const at = new THREE.Vector3(x+t*dx,y,z+t*dz);
    ray.set(at.clone().addScaledVector(inward,-1),inward);
    const hit = ray.intersectObject(mesh)[0];
    assert.ok(hit && hit.distance>.56 && hit.distance<1.02,'open or protruding wall at '+at.toArray());
  }
  for(let i=0;i<rim.length-1;i++) {
    const [x,z]=rim[i], [X,Z]=rim[i+1];
    for (const t of [.1,.45,.9]) {
      const water = waterLevelAt(river,x+(X-x)*t,z+(Z-z)*t,terrain);
      check(i,t,water-.21);
      check(i,t,water+.045);
    }
  }
  check(10,.5,192.1);
  check(12,.5,189.88);
  check(13,.5,191.3);
});

test('the lawn crown retains its position and accepts explicit survey sizes',()=>{
  const tree = p => mappedTree({_id:17,p:[p]});
  const pos = [-96245.7,-6043.2,1];
  const lime = tree(pos);
  assert.deepEqual([lime.x,lime.z],pos.slice(0,2));
  assert.equal(treeSpec(lime,0,{}).rx,3.95);
  assert.equal(tree([...pos,8,5]).tc,5);
  assert.equal(tree([-96240,-6043.2,1]).tc,0);
});

test('after moving the boat, history still projects the quay into the previous camera',()=>{
  const history = new WaterHistory(), water = makeWaterMaterial();
  const camera = new THREE.PerspectiveCamera(57,16/9,.5,2500);
  camera.position.set(-96258,188.4,-6056);
  camera.lookAt(-96232,188.8,-6024);
  camera.updateMatrixWorld();
  const block = new THREE.Vector3(-96245,187.6,-6030);
  const expected = block.clone().project(camera);
  let copies = 0;
  water.userData.drawn = true;
  history.capture({rtScene:{width:1920,height:1080},_pass:()=>copies++},camera,water);
  camera.position.x += 2;
  camera.rotateY(.1);
  camera.updateMatrixWorld();
  const {uHistory,uLastClip,uLastEye} = water.uniforms;
  const actual = block.clone().sub(uLastEye.value).applyMatrix4(uLastClip.value);
  assert.ok(actual.distanceTo(expected)<1e-8);
  assert.ok(actual.distanceTo(block.project(camera))>.01);
  assert.equal(copies,1);
  assert.equal(uHistory.value.magFilter,THREE.LinearFilter);
  history.dispose();
  water.dispose();
});
