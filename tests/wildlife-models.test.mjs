import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
register(new URL('./three-alias.mjs',import.meta.url));
const { Vector3 } = await import('three');
const { ANIMALS, makeAnimal, poseAnimal, animalHead, disposeAnimal } =
  await import('../js/wildlife/models.js');

function rig(t,key) {
  const root=makeAnimal(key);
  t.after(()=>disposeAnimal(root));
  const parts=[];
  root.traverse(n=>{ if(n.isMesh) parts.push(n); });
  assert.equal(parts.length,1);
  assert.ok(parts[0].isSkinnedMesh);
  return {root,mesh:parts[0]};
}

// Measure the actual deformed surface, not the bind pose's cached bounds.
function bounds({root,mesh},state) {
  poseAnimal(root,state);
  root.updateMatrixWorld(true);
  const p=new Vector3(), minY=Array(4).fill(Infinity);
  let min=Infinity, max=-Infinity;
  for(let i=0;i<mesh.geometry.attributes.position.count;i++) {
    mesh.getVertexPosition(i,p);
    min=Math.min(min,p.y);
    max=Math.max(max,p.y);
    const bone=mesh.geometry.attributes.skinIndex.getX(i);
    if(bone>=6) {
      const leg=Math.floor((bone-6)/3);
      minY[leg]=Math.min(minY[leg],p.y);
    }
  }
  return {min,max,minY};
}

test('seven distinct species, one coloured skin per actor and valid joint influences',t=>{
  const shapes=new Set();
  for (const key of Object.keys(ANIMALS)) {
    const {mesh}=rig(t,key);
    const g=mesh.geometry, a=g.attributes;
    shapes.add(g);
    assert.ok(g.index.count/3 < 6500);
    for(const attr of Object.values(a)) assert.ok(attr.array.every(Number.isFinite));
    assert.ok(g.index.array.every(i=>i<a.position.count));
    assert.ok(a.skinIndex.array.every(i=>i<mesh.skeleton.bones.length));
    for(let i=0;i<a.position.count;i++) {
      const w=a.skinWeight;
      assert.ok(Math.abs(w.getX(i)+w.getY(i)+w.getZ(i)+w.getW(i)-1)<1e-6);
    }
  }
  assert.equal(shapes.size,7);
  assert.throws(()=>makeAnimal('constructor'),RangeError);
});

test('herd mates share geometry but pose and release the bone texture independently',t=>{
  const a=rig(t,'roe'), b=rig(t,'roe');
  assert.equal(a.mesh.geometry,b.mesh.geometry);
  assert.equal(a.mesh.material,b.mesh.material);
  assert.notEqual(a.mesh.skeleton,b.mesh.skeleton);
  const before=animalHead(b.root);
  poseAnimal(a.root,{fall:1});
  assert.deepEqual(animalHead(b.root),before);
  a.mesh.skeleton.computeBoneTexture();
  let disposed=0;
  a.mesh.skeleton.boneTexture.addEventListener('dispose',()=>disposed++);
  disposeAnimal(a.root);
  disposeAnimal(a.root);
  assert.equal(disposed,1);
  assert.ok(bounds(b,{}).max>1);
});

test('animated skull tracks the world position, orientation and size used by the hit test',t=>{
  for(const [key,{head}] of Object.entries(ANIMALS)) {
    const {root}=rig(t,key);
    root.position.set(13,2.1,-44);
    root.rotation.y=Math.PI*.5;
    root.scale.setScalar(.81);
    const expected=new Vector3(13+.81*head.z,2.1+.81*head.y,-44);
    const out=new Vector3();
    assert.equal(animalHead(root,out),out);
    assert.ok(out.distanceTo(expected)<1e-6);
    poseAnimal(root,{phase:.5,time:1.6,speed:5});
    assert.ok(animalHead(root,out).distanceTo(expected)>.001);
    assert.deepEqual(root.position,new Vector3(13,2.1,-44));
    assert.equal(root.rotation.y,Math.PI*.5);
  }
});

test('feet plant at rest, stride lifts all four legs and hares and rabbits hop',t=>{
  for(const [key,{shoulder:h,height}] of Object.entries(ANIMALS)) {
    const a=rig(t,key), rest=bounds(a,{});
    assert.ok(rest.minY.every(y=>Math.abs(y)<.02*h),key);
    assert.ok(Math.abs(rest.max-height)<.08*h,key);
    const steps=Array.from({length:18},(_,i)=>
      bounds(a,{phase:i*Math.PI/9,time:.4*i,speed:1.9}));
    assert.ok(steps.every(s=>s.min>-.04*h),key);
    for(let j=0;j<4;j++) assert.ok(steps.some(s=>s.minY[j]>.1*h),key);
    if(key==='hare'||key==='rabbit') assert.ok(steps.some(s=>s.min>.25*h));
    else assert.ok(steps.every(s=>s.min<.03*h),key);
    const apex=bounds(a,{jump:1,speed:7,phase:Math.PI*.5});
    assert.ok(apex.min>0,key);
  }
});

test('the body rolls to ground and stays still after falling',t=>{
  for(const [key,{shoulder:h}] of Object.entries(ANIMALS)) {
    const a=rig(t,key);
    const rest=bounds(a,{});
    const frames=Array.from({length:13},(_,i)=>bounds(a,{fall:i/12,time:i*.047}));
    assert.ok(frames.every(f=>Number.isFinite(f.max)&&f.min>-.1*h),key);
    const dead=frames.at(-1);
    assert.ok(Math.abs(dead.min)<.045*h,key);
    assert.ok(dead.max<.75*rest.max,key);
    assert.deepEqual(bounds(a,{time:80,fall:1,phase:3.7,speed:8,jump:1}),dead);
  }
});
