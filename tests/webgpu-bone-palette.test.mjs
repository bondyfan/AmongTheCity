import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import * as T from '../libs/three.module.js';

register(new URL('./three-alias.mjs',import.meta.url));
const { SceneDraws }=await import('../js/webgpu/scene.js');

test('consecutive model-space and imported rigs produce the complete original bone palettes',()=>{
  const draws=new SceneDraws(), reference=[], bone=new T.Matrix4();
  draws.boneCount=0;
  const mesh=new T.SkinnedMesh(), inverse=mesh.bindMatrixInverse;
  const bones=Array.from({ length: 60 },()=>new T.Bone());
  mesh.bind(new T.Skeleton(bones),new T.Matrix4());
  for (let i=0;i<5;i++) {
    // Includes a moved character, shared skeleton with different bind transforms,
    // a general non-identity bind and the transition back to a model-space rig.
    mesh.bindMatrix.identity();
    if (i===2) mesh.bindMatrix.makeRotationZ(.5).setPosition(1,2,3);
    if (i===3) mesh.bindMatrix.elements[13]=.00001;
    inverse.makeRotationY(i*.6).setPosition(-49856.2*i,191.5*i,-9963*i);
    for (let j=0;j<bones.length;j++) {
      const o=bones[j];
      o.position.set(.9*j-i,1.3*j+i,.1*i-j);
      o.rotation.set(.03*j,.07*i,.032*j*i);
      o.scale.set(1+.003*j,1,.95);
      o.updateMatrixWorld();
    }
    mesh.skeleton.update();
    assert.equal(draws.pose(mesh,0),1+reference.length/16);
    for (let j=0;j<bones.length;j++) {
      bone.fromArray(mesh.skeleton.boneMatrices,j*16).premultiply(inverse)
        .multiply(mesh.bindMatrix).toArray(reference,reference.length);
    }
  }
  assert.equal(draws.boneCount,reference.length);
  assert.deepEqual(draws.bones.slice(0,draws.boneCount),new Float32Array(reference));
});
