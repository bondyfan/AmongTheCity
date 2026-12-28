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

function field(t,read,day=205){
  const atlas={version:1,day,table:seasonTable(day),near:[],prepare:()=>true,read};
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
  const tick=()=>stands.update({draws,device},frame,atlas,'rgba16float');
  return {atlas,camera,frame,draws,stands,tick};
}

test('a moving Ultra camera keeps roots outside the original cutoff and never uploads beyond the buffer',t=>{
  const {atlas,camera,draws,stands,tick}=field(t,()=>3902547);
  function move(z){
    camera.position.set(0,6,z);
    camera.lookAt(0,4,z-10);
    camera.updateMatrixWorld();
    draws.projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    draws.cameraView.setFromProjectionMatrix(draws.projection);
    for(let i=0;i<100;i++){
      tick();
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

test('a saturated panorama keeps all three crops in front and behind, independent of batch order',t=>{
  // Deliberately admit the entire circle to exercise overflow even on a
  // narrow screen. Each sector has a different season ID and row heading.
  const {atlas,camera,draws,stands,tick}=field(t,(x,z)=>x<0?0x34240c:z<0?0x556a1d:0x708030,170);
  camera.position.set(0,3,0);
  draws.cameraView={intersectsSphere:()=>true,planes:[]};
  function examine(){
    for(let i=0;i<180;i++){tick();if(stands.version===atlas.version)break;}
    assert.equal(stands.version,atlas.version);
    assert(stands.count>17000 && stands.count<=18000);
    assert(stands.bins.reduce((a,b)=>a+b)>18000);
    const fixed=new Set();
    for(const shape of ['grain','barley','maize']){
      const {first,count}=stands.batches.get(shape+'2');
      let inner=0,outer=0;
      for(let k=first*8;k<(first+count)*8;k+=8){
        const [x,y,z,,,,id,lod]=stands.buffer.subarray(k,k+8);
        assert.equal(Math.floor(id),atlas.read(x,z)&255);
        const range=138*(lod-2)*(1-(id%1));
        assert(Math.hypot(x,y-3,z)<range+.01);
        if(Math.hypot(x,z)<29)inner++;
        if(Math.hypot(x,z)>90)outer++;
        fixed.add(x+','+z);
      }
      assert(inner>150 && outer>50,shape+' '+inner+'/'+outer);
    }
    return fixed;
  }
  const original=examine();
  const groups=[...stands.batches];
  // Keep the near/middle prefix, but reverse all tuft draws.
  const start=groups.findIndex(([,b])=>b.tier===2);
  stands.batches=new Map([...groups.slice(0,start),...groups.slice(start).reverse()]);
  draws.projection.elements[12]=1;
  assert.deepEqual(examine(),original);
});

test('a turn across a cell seam has its middle rows and distant ears on the first frame',t=>{
  const {camera,draws,frame,stands,tick}=field(t,()=>0x34240c,186);
  frame.settings={preset:'medium'};
  function aim(z,sign){
    camera.position.set(0,2,z);
    camera.lookAt(0,1.6,z+sign*10);
    camera.updateMatrixWorld();
    draws.projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    draws.cameraView.setFromProjectionMatrix(draws.projection);
  }
  aim(-.2,-1);
  for(let i=0;i<180 && !stands.warm;i++)tick();
  assert(stands.warm);
  aim(.2,1);
  function front(){
    tick();
    const visible=new Set();
    for(let k=0;k<stands.count*8;k+=8){
      const [x,,z,,,,,lod]=stands.buffer.subarray(k,k+8);
      if(Math.abs(x)<4 && z>6 && z<48)visible.add([x,z,lod].join(','));
    }
    return visible;
  }
  const first=front();
  assert(first.size>450);
  for(let i=0;i<45;i++)tick();
  assert.deepEqual(first,front());
});

test('profile changes blend the three distances and converge without extending Low into detailed ears',()=>{
  const stands=new Stands();
  stands.distances=stands.ranges({preset:'low'},0);
  assert.equal(stands.distances[0],0);
  stands.count=10;
  for(const [preset,from,to] of [['ultra',52,138],['low',138,52]]){
    let ms=stands.last;
    for(let i=1;i<=100;i++){
      const next=stands.ranges({preset},ms+=17);
      assert(Math.abs(next[2]-stands.distances[2])<1.1);
      if(i===1)assert(next[2]!==from && next[2]!==to);
      stands.distances=next;
    }
    assert.equal(stands.distances[2],to);
  }
});
