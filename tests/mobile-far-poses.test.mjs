import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register(new URL('./three-alias.mjs', import.meta.url));
Object.defineProperty(globalThis,'navigator',{value:{maxTouchPoints:5,userAgent:'iPhone'},configurable:true});
const { InstancedBufferAttribute } = await import('three');
const { installDummies } = await import('../js/characters/dummy.js');
const { bakeFar } = await import('../js/characters/farbody.js');
const { SceneDraws } = await import('../js/webgpu/scene.js');
const [standing, walking] = installDummies();

function sample(av, requests) {
  const mesh = {userData:{},instanceColor:new InstancedBufferAttribute(new Float32Array(3),3)};
  const dest = {bones:new Float32Array(av.rig.n*16)};
  return requests.map(([a,b=0,w=0]) => {
    mesh.instanceColor.setXYZ(0,a,b,w);
    dest.boneCount = 0;
    SceneDraws.prototype.pose.call(dest,mesh,0,av.farTex);
    assert.equal(dest.boneCount,dest.bones.length);
    return dest.bones.slice();
  });
}

function compare(av,requests) {
  const tex = av.farTex;
  const cache = tex.poseRows;
  assert.ok(cache.data.length < tex.image.height * tex.image.width * 4);
  const result = sample(av,requests);
  assert.equal(tex.poseRows,cache);
  assert.equal(av.farData.length,tex.image.height * tex.image.width * 4);
  assert.equal(av.farData,tex.image.data);
  assert.equal(tex.poseRows,null);
  assert.deepEqual(result,sample(av,requests));
}

test('mobile bind, idle and seat poses match every dense row after eviction',()=>{
  bakeFar(standing);
  const all = Array.from({length:standing.farTex.image.height},(_,i)=>[i]);
  compare(standing,[...all,...all.reverse(),[0]]);
});

test('a hit followed by three misses keeps all four exact samples through gait wrap',()=>{
  const table = bakeFar(walking);
  const [a,b] = walking.gaits.map(g=>table.get(g.clip));
  const requests = [];
  for (let i=0;i<walking.farTex.image.height;i++) requests.push([i]);
  for (let i=0;i<100;i++) {
    const phase = ((i*37)%100)/100;
    requests.push([a.row + a.frames*phase,b.row + b.frames*phase,(i%7)/6]);
  }
  requests.push([a.row+a.frames-.25,b.row+b.frames-.5,.63]);
  compare(walking,requests);
});
