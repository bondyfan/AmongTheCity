import assert from 'node:assert/strict';
import { register } from 'node:module';
import test from 'node:test';
import { Matrix4, PerspectiveCamera, Scene, Vector3 } from '../libs/three.module.js';
import { createPlayerHitFeedback } from '../js/player-hit/feedback.js';

register(new URL('./three-alias.mjs',import.meta.url));
const { FightFx } = await import('../js/fightfx.js');
const { Pedestrians } = await import('../js/pedestrians.js');
const { SceneDraws } = await import('../js/webgpu/scene.js');

function lit(mesh) {
  const {geometry, material} = mesh;
  assert.ok(mesh.isMesh && material.isMeshStandardMaterial && mesh.receiveShadow);
  assert.equal(geometry.attributes.normal.count, geometry.attributes.position.count);
  assert.ok(material.depthTest && !material.depthWrite);
  assert.ok(material.color.r < .18 && material.color.b > material.color.g);
  const draws = new SceneDraws();
  draws.count = 0;
  draws.instance(mesh,geometry,material,0,new Vector3());
  assert.equal(draws.instances[27],0,'regular WebGPU lighting');
  assert.deepEqual([...draws.instances.slice(20,24)],[0,0,0,0],'zero emission');
  assert.equal(draws.instances[39],1,'receives shadows');
}

test('both hit paths use small, shaded instances and release their pool', () => {
  const scene = new Scene(), camera = new PerspectiveCamera();
  camera.position.set(0,1,3);
  const point = new Vector3(0,1,0), source = camera.position;
  const player = createPlayerHitFeedback({scene,audio:()=>null,random:()=>.75});
  const npc = new FightFx(scene);
  player.hit({point,source,damage:40});
  npc.blood(0,1,0,0,1,1,{seat:true});
  for (const fx of [player,npc]) fx.update(.08,camera);
  const a = scene.getObjectByName('Player hit drops'), b = scene.getObjectByName('Fight hit drops');
  for (const mesh of [a,b]) {
    lit(mesh);
    assert.ok(mesh.visible && mesh.isInstancedMesh && mesh.count > 0 && mesh.count <= 12);
    const matrix = new Matrix4();
    for (let i=0; i<mesh.count; i++) {
      mesh.getMatrixAt(i,matrix);
      const {x,y,z} = new Vector3().setFromMatrixScale(matrix);
      assert.ok(x > 0 && x <= .0106 && y <= .019 && Math.abs(z-x) < 1e-6);
    }
  }
  for (let i=0; i<12; i++) npc.blood(0,1,0,1,0);
  npc.update(.01,camera);
  assert.equal(b.count,64);
  assert.equal(npc.live,b.count);
  for (const fx of [player,npc]) fx.update(1,camera);
  assert.equal(a.count+b.count,0);
  assert.ok(!a.visible && !b.visible && !npc.live);
  for (const fx of [player,npc]) fx.dispose();
  assert.equal(scene.children.length,0);
});

test('a close hit cannot cover the lens, even on a punch', () => {
  const scene = new Scene(), camera = new PerspectiveCamera(), fx = new FightFx(scene);
  fx.blood(0,0,0,0,1);
  fx.update(.005,camera);
  const mesh = scene.getObjectByName('Fight hit drops');
  assert.ok(!mesh.visible && !mesh.count && fx.live);
  camera.position.z = .4;
  fx.update(.005,camera);
  assert.ok(mesh.visible && mesh.count === fx.live);
  assert.ok(new Vector3().setFromMatrixScale(new Matrix4().fromArray(mesh.instanceMatrix.array)).x < .004);
  fx.dispose();
});

test('ground marks stay small, share a lit surface, cap at 40 and expire', () => {
  const peds = new Pedestrians(new Scene(),{});
  for (let i=0; i<50; i++) peds.bloodAt(i,0,.25);
  peds._bloodStep(2);
  assert.equal(peds._blood.length,40);
  const [first] = peds._blood[0].discs;
  lit(first);
  assert.ok(first.material.transparent);
  for (const d of peds._blood) for (const m of d.discs) {
    assert.equal(m.material,first.material);
    assert.ok(m.scale.x <= .067);
  }
  peds._bloodStep(71);
  assert.ok(peds._blood.every(d=>!d.on && !d.g.visible));
});

test('marks clear the crossing paint without lifting off the pavement', () => {
  const peds = new Pedestrians(new Scene(),{});
  peds.drive.add({w:6,p:[[-12,0],[12,0]]});
  peds.sites.addCell({crossings:[{_id:1,p:[[0,0]]}]});
  peds.bloodAt(0,0,.25);
  peds.bloodAt(9,0,.25);
  peds.bloodAt(0,4,.25);
  const [crossing,road,pavement] = peds._blood.map(d=>d.g.position.y);
  assert.ok(crossing > .07 && road > .035 && road < crossing);
  assert.ok(pavement > 0 && pavement < .015);
});
