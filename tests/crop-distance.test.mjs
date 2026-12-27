import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { TYPES, plantType, phenology, seasonTable } from '../js/webgpu/crops/calendar.js';
import { model, tuft } from '../js/webgpu/crops/plants.js';
import { GRID, nearSlot } from '../js/webgpu/crops/survey.js';
register(new URL('./three-alias.mjs',import.meta.url));
const { roots,Stands }=await import('../js/webgpu/crops/stands.js');
const { Matrix4,Frustum,PerspectiveCamera }=await import('three');

const terrain={ready:()=>true,heightAt:(x,z)=>.035*x-.01*z};
function sites(patches){
  const set=new Set();
  for(const [name,part] of patches){
    if(name.startsWith('wild'))continue;
    for(let i=0;i<part.length;i+=8)set.add(part.slice(i,i+7).join(','));
  }
  return set;
}

test('all crops reuse planted sites across patch seams, including heading, vigour and clipped edges',()=>{
  for(let kind=1;kind<TYPES;kind++){
    const tag=(163<<16)|((kind*49%256)<<8)|(kind<<3)|4;
    const atlas={table:seasonTable(151),read:(x,z)=>x< -12 && Math.abs(z-4)>1?tag:0};
    const near=sites([-4,-3].flatMap(x=>[0,1].flatMap(z=>roots(x,z,1,atlas,terrain))));
    const far=sites(roots(-2,0,2,atlas,terrain));
    assert(far.size>30 && far.size<near.size*.6,'density '+kind);
    for(const point of far){
      assert(near.has(point),'unmatched distant root '+kind);
      const [x,,z]=point.split(',').map(Number);
      assert.equal(atlas.read(x,z),tag);
    }
    const shape=plantType(kind),mesh=tuft(shape);
    assert(mesh.triangles.length<model(shape,false).triangles.length);
    assert(mesh.triangles.length<=20*3);
    assert(mesh.vertices.every(Number.isFinite));
    assert(mesh.triangles.every(i=>i>=0 && i<mesh.vertices.length/10));
  }
});

test('peak sunflower canopy is green, stubble and bare plots have no distant heads',()=>{
  const bloom=phenology(10,205);
  assert(bloom.head>.99 && bloom.cover>.9);
  assert(bloom.crown[1]>bloom.crown[0]);
  const atlas={read:()=>84,table:seasonTable(280)};
  assert(roots(0,0,1,atlas,terrain).some(([shape])=>shape==='straw1'));
  assert.deepEqual(roots(0,0,2,atlas,terrain),[]);
  atlas.table=seasonTable(15);
  assert.deepEqual(roots(0,0,2,atlas,terrain),[]);
});

test('local mask slots wrap without a collision across the origin and distant negative map coordinates',()=>{
  for(const start of [-10321,-4,3004]){
    const slots=new Set();
    for(let i=start;i<start+GRID;i++)for(let j=-2;j<GRID-2;j++){
      const slot=nearSlot(i,j);
      assert(slot>=0 && slot<GRID*GRID);
      assert.equal(slot,nearSlot(i+GRID,j-GRID));
      slots.add(slot);
    }
    assert.equal(slots.size,GRID*GRID);
  }
});

test('a moving Ultra camera keeps roots outside the original cutoff and never uploads beyond the buffer',t=>{
  const atlas={version:1,day:205,table:seasonTable(205),near:[],prepare:()=>true,read:()=>3902547};
  for(let i=-3;i<3;i++)for(let j=-3;j<3;j++)
    atlas.near[nearSlot(i,j)]={i,j,live:true,version:1};
  const device={
    createBuffer:({size})=>({size,getMappedRange:()=>new ArrayBuffer(size),unmap(){}}),
    createPipelineLayout(){},createRenderPipeline:()=>({}),
    queue:{writeBuffer(buffer,offset,data,start,length){assert(length*4<=buffer.size);}}
  };
  const old=globalThis.GPUBufferUsage;
  globalThis.GPUBufferUsage={VERTEX:1,INDEX:2,COPY_DST:4};
  t.after(()=>{if(old)globalThis.GPUBufferUsage=old;else delete globalThis.GPUBufferUsage;});
  const camera=new PerspectiveCamera(51,16/9,.05,700);
  const draws={projection:new Matrix4(),cameraView:new Frustum()};
  const stands=new Stands(),frame={camera,settings:{preset:'custom',customBase:'ultra'},world:{terrain}};
  function move(z){
    camera.position.set(0,6,z);
    camera.lookAt(0,4,z-10);
    camera.updateMatrixWorld();
    draws.projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    draws.cameraView.setFromProjectionMatrix(draws.projection);
    for(let i=0;i<100;i++){
      stands.update({draws,device},frame,atlas,'rgba16float');
      if(stands.version===atlas.version)break;
    }
    assert.equal(stands.version,atlas.version);
    assert(stands.count*8<stands.buffer.length);
    const fixed=new Set();
    let beyond=0;
    for(let k=0;k<stands.count*8;k+=8){
      const [x,,pz]=stands.buffer.subarray(k,k+3);
      if(Math.abs(x)<4 && pz< -40 && pz> -53)fixed.add(x+','+pz);
      if(Math.abs(x)<10 && pz< -90)beyond++;
    }
    assert(beyond>30 && fixed.size>100);
    return fixed;
  }
  assert.deepEqual(move(0),move(-14));
});
