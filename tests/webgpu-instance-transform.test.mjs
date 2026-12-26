import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import * as T from '../libs/three.module.js';
import { writeTransform } from '../js/webgpu/instance-transform.js';

register(new URL('./three-alias.mjs',import.meta.url));
const { SceneDraws,STRIDE }=await import('../js/webgpu/scene.js');

function reference(matrix,eye) {
  const out=matrix.toArray(new Float32Array(16));
  out[12]=matrix.elements[12]-eye.x;
  out[13]=matrix.elements[13]-eye.y;
  out[14]=matrix.elements[14]-eye.z;
  return out;
}

test('instance matrix keeps sub-millimetre offsets at a remote origin and writes only its 16 slots',()=>{
  const eye=new T.Vector3(145678.12345,432.00003,-189456.654321);
  const matrix=new T.Matrix4().fromArray(Array.from({length:16},(_,i)=>Math.sin(i)));
  matrix.setPosition(eye.x+.00015,eye.y-.00001,eye.z-.00073);
  const packed=new Float32Array(3*STRIDE).fill(91);
  const expected=packed.slice();
  expected.set(reference(matrix,eye),STRIDE);
  const source=matrix.clone();
  writeTransform(packed,STRIDE,matrix,eye);
  assert.deepEqual(packed,expected);
  assert.ok(source.equals(matrix));
});

test('ordinary meshes, grouped instances and the first retained slot share the same world transform',()=>{
  const d=new SceneDraws(), g=new T.BoxGeometry(), m=new T.MeshStandardMaterial();
  const group=new T.InstancedMesh(g,m,30),single=new T.Mesh(g,m);
  const eye=new T.Vector3(107562.306,216.915,-162452.832);
  group.position.copy(eye);
  group.rotation.set(.3,.4,.5);
  group.scale.set(-1.2,2,.8);
  group.updateMatrixWorld();
  for(let i=0;i<group.count;i++){
    group.setMatrixAt(i,new T.Matrix4().makeRotationY(.27*i).setPosition(3*i,.02*i,-4));
  }
  d.count=0;
  d.batchInstances(group,g,m,group.count,eye);
  const local=new T.Matrix4();
  for(let i=0;i<group.count;i++){
    group.getMatrixAt(i,local);
    single.matrixWorld.multiplyMatrices(group.matrixWorld,local);
    const expected=reference(single.matrixWorld,eye);
    const at=i*STRIDE;
    assert.deepEqual(d.instances.slice(at,at+16),expected);
    const next=d.count*STRIDE;
    d.instance(single,g,m,0,eye);
    assert.deepEqual(d.instances.slice(next,next+16),expected);
  }
  const origin=eye.clone().round(), at=d.count*STRIDE;
  d.instance(group,g,m,0,origin);
  group.getMatrixAt(0,local);
  assert.deepEqual(d.instances.slice(at,at+16),reference(group.matrixWorld.clone().multiply(local),origin));
});
