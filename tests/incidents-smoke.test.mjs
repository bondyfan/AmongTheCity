import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register(new URL('./three-alias.mjs',import.meta.url));
const T = await import('three');
const {createLayer} = await import('../js/incidents/smoke.js');
const {plumeTexture} = await import('../js/blast-fx.js');

const incident = (id=1,x=0) => ({
  id, buildingId: id, x, y: 3, z: 0, groundY: 0, radius: 6, phase: 'ignite',
  intensity: 1, wetness: 0, age: 0, suppress() { assert.fail('Smoke changed the incident'); },
});
function fixture(wind=1) {
  const scene = new T.Scene(), camera = new T.PerspectiveCamera();
  camera.position.set(0,4,23);
  const ctx = { scene, camera, climate: { wind }, player: null };
  const layer = createLayer(ctx);
  function run(seconds, fires) {
    for (let i=0; i<Math.round(seconds*30); i++) {
      for (const f of fires) f.age += 1/30;
      layer.update(1/30,fires);
    }
  }
  const smoke = () => scene.getObjectByName('Fire smoke and steam');
  const sparks = () => scene.getObjectByName('Fire embers');
  return { ctx, scene, layer, run, smoke, sparks };
}
function rows(mesh) {
  const { instanceCount, attributes: {iPos: p,iCol: c} } = mesh.geometry;
  return Array.from({length:instanceCount},(_,i) => ({
    x:p.getX(i), y:p.getY(i), z:p.getZ(i), size:p.getW(i),
    r:c.getX(i), b:c.getZ(i), alpha:c.getW(i),
  }));
}

test('one burst remains with Weapons, followed by embers and a rising column', () => {
  const {layer, run, smoke, sparks, scene} = fixture();
  const f = incident();
  run(.4,[f]);
  assert.ok(scene.children.every(o=>!o.visible));
  run(.6,[f]);
  assert.ok(rows(sparks()).length >= 10);
  assert.ok(rows(smoke()).length < 4);
  f.phase='burn';
  run(7,[f]);
  const smokeRows = rows(smoke());
  assert.ok(smokeRows.length > 35);
  assert.ok(smokeRows.some(p=>p.y>18 && p.x>5 && p.size>7));
  assert.ok(smokeRows.some(p=>p.y<8 && p.alpha>.6));
  assert.equal(smoke().material.uniforms.map.value,plumeTexture());
  assert.ok(!smoke().material.depthWrite && smoke().material.depthTest);
  layer.update(0,[f]);
  assert.deepEqual(rows(smoke()),smokeRows);
  layer.dispose();
});

test('water turns hot soot to pale steam, then all particles retire', () => {
  const {layer, run, smoke, sparks} = fixture();
  const f = incident();
  f.phase='burn';
  run(6,[f]);
  Object.assign(f,{phase:'smoulder',intensity:0,wetness:1});
  run(2,[f]);
  assert.equal(rows(sparks()).length,0);
  assert.ok(rows(smoke()).filter(p=>p.b>p.r && p.y<11).length >= 8);
  assert.ok(rows(smoke()).some(p=>p.b<p.r && p.y>9));
  run(6,[f]);
  assert.ok(rows(smoke()).every(p=>p.b>p.r));
  f.phase='out';
  run(3.2,[f]);
  assert.ok(!smoke().visible && !sparks().visible);
  layer.dispose();
});

test('wind advects existing smoke and steam starts by the wet floor at each level', t => {
  let seed;
  t.mock.method(Math,'random',()=>((seed=Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const mean = (rows,key)=>rows.reduce((sum,r)=>sum+r[key],0)/rows.length;
  function cloud(wind) {
    seed=17;
    const {ctx,layer,run,smoke} = fixture(0);
    const f = incident();
    run(3,[f]);
    ctx.climate.wind=wind;
    run(2,[]); // Only particles already airborne when the wind changed.
    const rowsNow = rows(smoke());
    layer.dispose();
    return rowsNow;
  }
  const calm=cloud(0), windy=cloud(1.3);
  assert.ok(mean(windy,'x')>mean(calm,'x')+2);
  assert.ok(mean(windy,'z')>mean(calm,'z')+.65);
  assert.ok(Math.abs(mean(windy,'y')-mean(calm,'y'))<.01);
  for (const [y,floor] of [[2,0],[12,11]]) {
    const {ctx,layer,run,smoke} = fixture();
    ctx.world={interiors:{models:new Map([[1,{supportY:()=>floor}]])}};
    const f={...incident(),y,phase:'smoulder',wetness:1,intensity:0};
    run(.14,[f]);
    const [p]=rows(smoke());
    assert.ok(p.y>=floor && p.y<floor+.65);
    ctx.camera=null;
    run(1,[]);
    assert.equal(ctx.scene.children.length,0);
    layer.dispose();
  }
});

test('two capped WebGPU batches handle concurrent fires, distance, reset and reuse', () => {
  const {ctx, layer, run, scene, smoke, sparks} = fixture();
  const fires = Array.from({length:10},(_,i)=>incident(i,10*i));
  run(1,[]);
  run(1,[incident(99,1500)]);
  assert.equal(scene.children.length,0);
  for (let i=0;i<30;i++) {
    run(.5,fires);
    assert.equal(scene.children.length,2);
    assert.ok(smoke().geometry.instanceCount <= 144 && sparks().geometry.instanceCount <= 56);
    for (const o of scene.children) {
      const { iPos, iCol, iRot } = o.geometry.attributes;
      for (const a of [iPos,iCol,iRot]) assert.ok(a.array.every(Number.isFinite));
    }
  }
  run(8,[]);
  assert.ok(scene.children.every(o=>!o.visible));
  layer.reset();
  assert.equal(scene.children.length,0);
  ctx.camera=null;
  ctx.player={pos:{x:0,z:0},y:1};
  run(2,[incident()]);
  assert.ok(rows(smoke()).every(p=>Number.isFinite(p.alpha)));
  const next = ctx.scene = new T.Scene();
  run(1,[incident()]);
  assert.equal(scene.children.length,0);
  assert.equal(next.children.length,2);
  let releases = 0;
  for (const o of next.children) for (const res of [o.geometry,o.material,o.material.uniforms.map.value])
    res.addEventListener('dispose',()=>releases++);
  layer.dispose();
  layer.dispose();
  run(3,[incident()]);
  assert.equal(next.children.length,0);
  assert.equal(releases,5,'shared blast texture survives');
});
