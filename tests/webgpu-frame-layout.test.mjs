import assert from 'node:assert/strict';
import { register } from 'node:module';
import test from 'node:test';

register(new URL('./three-alias.mjs',import.meta.url));
const T=await import('three');
const { makeSky,updateSky }=await import('../js/sky.js');
const { SceneDraws }=await import('../js/webgpu/scene.js');
const { fillFrame,frameSize,roofOffset,surfaceOffset }=await import('../js/webgpu/lighting.js');
const { shader }=await import('../js/webgpu/shaders.js');
const { grassBedUniforms:roots,publishRoots }=await import('../js/grass-bed.js');

// Read the actual shader fields. The frame uses whole vec4 rows so a new
// light, room or aerial field must shift every subsequent writer with it.
function layout(name) {
  const block=shader.split('struct '+name+' {')[1].split('}')[0].replace(/\/\/[^\n]*/g,'');
  const offsets={};
  let size=0;
  for (const match of block.matchAll(/(\w+)\s*:\s*(?:array<\s*)?(\w+)(?:\s*,\s*(\d+)\s*>)?\s*,/g)) {
    const [,key,type,count]=match;
    offsets[key]=size;
    const width=type==='mat4x4f' ? 16 : type==='vec4f' ? 4 : layout(type).size;
    size+=width*Number(count || 1);
  }
  return {offsets,size};
}

test('Ultra shares the same seasonal, exposure, flight and city data between CPU and shader',t=>{
  const {offsets,size}=layout('Frame');
  assert.equal(size,frameSize);
  assert.equal(offsets.surfaceLights,surfaceOffset);
  assert.equal(offsets.roofMetres,roofOffset);
  const scene=new T.Scene(),sky=makeSky(scene),camera=new T.PerspectiveCamera(54,16/9,.04,9100);
  camera.position.set(12345,310,67890);
  updateSky(sky,.5,camera,scene);
  const draws=new SceneDraws(),data=new Float32Array(frameSize);
  data.fill(-1,roofOffset);
  const climate={wind:.75,autumn:.875,snow:0,wet:.25,rain:0};
  const renderer={toneMappingExposure:2*sky.exposure};
  const canvas={width:1920,height:1080};
  const row=key=>[...data.slice(offsets[key],offsets[key]+4)];
  draws.ocean=1;
  t.after(()=>publishRoots(null));
  roots.uRootCentre.value.set(12341,67899,1);
  roots.uTuftCentre.value.set(12350,67884,1);
  draws.carShades.push({d:4,x:2,y:-1,z:5,height:1.5,dx:0,dz:1,width:1,length:2});
  fillFrame(data,draws,{scene,camera,sky,renderer,climate},canvas);
  assert.deepEqual(row('weather'),[0,.25,1920,1080]);
  assert.equal(row('season')[2],.875);
  assert.equal(row('wind')[1],.75);
  assert.deepEqual(row('turf'),[-4,9,1,0]);
  assert.deepEqual(row('tuft'),[5,-6,1,0]);
  assert.equal(row('iris')[1],.5);
  assert.equal(row('aerial')[3],1);
  assert.deepEqual(row('carShades'),[2,-1,5,1.5]);
  draws.carShades.length=0;
  publishRoots(null);
  draws.ocean=0;
  renderer.toneMappingExposure=sky.exposure;
  fillFrame(data,draws,{scene,camera,sky,renderer,climate},canvas);
  assert.equal(row('iris')[1],1);
  assert.equal(row('aerial')[3],0);
  assert.deepEqual(row('tuft'),[0,0,0,0]);
  assert.deepEqual(row('carShades'),[0,0,0,0]);
  assert.ok(data.subarray(roofOffset).every(v=>v===-1));
});
