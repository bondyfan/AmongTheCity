import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register(new URL('./three-alias.mjs',import.meta.url));
const T=await import('three');
const { Wetlands }=await import('../js/water/wetlands.js');
const { makeWaterMaterial }=await import('../js/water/inland.js');
const { paintSurface }=await import('../js/water/field.js');

function inlet() {
  const pond={o:[[4,20],[116,20],[115,90],[52,104],[4,88]]};
  const pavement={o:[[4,11],[30,11],[30,25],[4,25]]};
  const shape=new T.Shape(pond.o.map(([x,z])=>new T.Vector2(x,-z)));
  const geo=new T.ShapeGeometry(shape).rotateX(-Math.PI/2).toNonIndexed();
  paintSurface(geo,pond,[],[],0,0,120);
  const mats={water:makeWaterMaterial()},group=new T.Group();
  group.add(new T.Mesh(geo,mats.water));
  const cell={water:[pond],paved:[pavement]};
  const world={city:{chunkIndex:new Map([['0,0',cell]])},terrain:{ready:()=>true,heightAt:()=>.39},
    built:new Map([['0,0',group]]),mats};
  const layer=new Wetlands(new T.Scene(),world,'cz');
  const eye=new T.Vector3(65,1.8,20);
  let t=0;
  function refresh(boats=[],climate={}) {
    t+=500;
    const deadline=t+12000;
    do layer.update(eye,{preset:'custom',customBase:'ultra'},climate,t+=16,boats);
    while (layer.job && t<deadline);
    assert.ok(!layer.job);
  }
  refresh();
  return {layer,world,eye,refresh};
}

function tufts(layer) {
  return [layer.grass.sedge.mesh,layer.grass.grass.mesh];
}

test('shore tufts are anchored to the walked soil and stable when crossing a survey boundary',()=>{
  const {layer,world,eye,refresh}=inlet();
  function near() {
    const roots=[];
    for (const mesh of tufts(layer)) {
      const a=mesh.instanceMatrix.array;
      assert.ok(mesh.count>15 && mesh.count<=mesh.instanceMatrix.count);
      assert.equal(mesh.material.userData.wetlandMap,layer.light.map);
      assert.ok(mesh.geometry.attributes.up01 && mesh.geometry.attributes.uv);
      assert.equal(mesh.geometry.attributes.uv1,mesh.geometry.attributes.uv);
      for (let i=0;i<mesh.count*16;i+=16) {
        const x=a[i+12],y=a[i+13],z=a[i+14];
        if (Math.abs(x-65)>10) continue;
        const soil=world.wetlandBank.heightAt(x,z);
        assert.ok(Math.abs((z>20?soil:Math.max(.39,soil))-y)<.001);
        roots.push([mesh.name,...a.slice(i,i+16)].join(','));
      }
    }
    return roots.sort();
  }
  const before=near();
  assert.ok(before.length>45 && layer.debris.visible);
  assert.ok(layer.debris.geometry.index.count<43000);
  eye.x+=7;
  refresh();
  assert.deepEqual(near(),before);
  layer.dispose();
});

test('pavement and a newly moored boat remain clear even at blade tips, moss and driftwood',()=>{
  const {layer,refresh}=inlet();
  const boat={x:57,z:22,heading:Math.PI*.43,type:{len:7,beam:2}};
  refresh([boat]);
  const c=Math.cos(boat.heading),s=Math.sin(boat.heading);
  const v=new T.Vector3(),m=new T.Matrix4();
  function check(x,z) {
    assert.ok(x>30 || z>25);
    const dx=x-boat.x,dz=z-boat.z;
    assert.ok(Math.abs(dx*c-dz*s)>1 || Math.abs(dx*s+dz*c)>3.5);
  }
  for (const mesh of [...tufts(layer),layer.debris,layer.bank]) {
    const p=mesh.geometry.attributes.position;
    for (let i=0;i<(mesh.count??1);i++) {
      if (mesh.isInstancedMesh) mesh.getMatrixAt(i,m);
      else m.identity();
      for (let j=0;j<p.count;j++) {
        v.fromBufferAttribute(p,j).applyMatrix4(m);
        check(v.x,v.z);
      }
    }
  }
  layer.dispose();
});

test('winter thins the wet meadow and a settings change removes the bank and both grass layers',()=>{
  const {layer,world,eye,refresh}=inlet();
  const meshes=tufts(layer),summer=meshes.map(m=>m.count);
  refresh([],{bare:true,snow:1});
  meshes.forEach((m,i)=>assert.ok(m.count<summer[i]*.7));
  const winter=layer.debris.geometry.index.count;
  refresh([],{autumn:1});
  assert.ok(layer.debris.geometry.index.count>winter);
  const disposed=[];
  for (const m of [...meshes,layer.debris]) m.geometry.addEventListener('dispose',()=>disposed.push(m.name));
  layer.update(eye,{preset:'high'},{},100000);
  assert.equal(world.wetlandBank,null);
  assert.equal(layer.grass,null);
  assert.equal(layer.debris,null);
  assert.equal(disposed.length,3);
  assert.equal(layer.scene.children.length,0);
});
