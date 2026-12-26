import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import * as T from '../libs/three.module.js';
register(new URL('./three-alias.mjs',import.meta.url));
const {meshBlocks,instanceBlocks,visibleRanges}=await import('../js/webgpu/visible-ranges.js');
const {WindowViews}=await import('../js/webgpu/window-views.js');

const camera=new T.PerspectiveCamera(54,16/9,.05,1600);
const screen=new T.Frustum().setFromProjectionMatrix(camera.projectionMatrix);
const back={normal:new T.Vector3(0,0,1),offset:4};
function sheet(indexed=false){
  const pos=[], index=[];
  for(let block=0;block<9;block++) {
    const x=(block===0 || block===8) ? 0 : 100;
    for(let i=0;i<96;i++){
      const k=pos.length/3;
      pos.push(x,-1,-8,x+1,-1,-8,x,1,-8);
      index.push(k,k+1,k+2);
    }
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  if(indexed)g.setIndex(index);
  const mesh=new T.Mesh(g,new T.MeshStandardMaterial());
  const draw={size:pos.length/3,start:0,count:1,buffers:{}};
  return {mesh,g,draw};
}

test('cropped ranges preserve the original order, offsets and vertices of each visible triangle',()=>{
  for(const indexed of [true,false]){
    const {mesh,g,draw}=sheet(indexed), blocks=meshBlocks(mesh,g,draw,3), ranges=[];
    assert.equal(visibleRanges(blocks,screen,null,ranges),4);
    assert.deepEqual(ranges,[0,288,8*288,9*288]);
    assert.equal(visibleRanges(blocks,screen,back,ranges),0);
    mesh.position.z=4;
    mesh.updateMatrixWorld();
    const moved=meshBlocks(mesh,g,draw,3);
    assert.notEqual(moved,blocks);
    assert.equal(visibleRanges(moved,screen,back,ranges),4);
    assert.equal(meshBlocks(mesh,g,draw,3),moved);
    draw.start=12;draw.size-=21;
    const trimmed=meshBlocks(mesh,g,draw,3);
    assert.equal(visibleRanges(trimmed,screen,null,ranges),4);
    assert.equal(ranges[0],12);
    assert.equal(ranges[3],9*288-9);
  }
});

test('one visible corner retains a whole block, including after index or position edits',()=>{
  const {mesh,g,draw}=sheet(true);
  const first=meshBlocks(mesh,g,draw,3);
  g.index.setX(4*288,0);g.index.needsUpdate=true;
  const next=meshBlocks(mesh,g,draw,3);
  assert.notEqual(first,next);
  const ranges=[];
  visibleRanges(next,screen,null,ranges);
  assert.deepEqual(ranges,[0,288,4*288,5*288,8*288,9*288]);
  g.attributes.position.setXYZ(4*288+1,0,0,1);g.attributes.position.needsUpdate=true;
  const moved=meshBlocks(mesh,g,draw,3);
  assert.notEqual(moved,next);
  assert.equal(visibleRanges(moved,screen,back,ranges),2);
  assert.deepEqual(ranges.slice(0,2),[4*288,5*288]);
  assert.equal(meshBlocks(mesh,g,draw,10),undefined);
  g.setAttribute('skinIndex',new T.Uint8BufferAttribute([1,0,0,0],4));
  assert.equal(meshBlocks(mesh,g,draw,3),undefined);
});

test('retained instance bounds include rotated nonuniform and reflected parts at a remote origin',()=>{
  const g=new T.BoxGeometry(2,3,4),m=new T.Matrix4(),o=new T.Vector3(52000,210,-176800);
  const table=new Float32Array(40*80), draw={count:80,size:960};
  const transforms=[];
  for(let i=0;i<80;i++){
    m.makeRotationY(i*.17).scale(new T.Vector3((i%2 ? 1 : -1)*1.3,1,.71));
    m.setPosition(i===43?0:100,0,-12);
    transforms.push(m.clone());
    m.toArray(table,i*40);
    table[40*i+12]-=o.x;table[40*i+13]-=o.y;table[40*i+14]-=o.z;
  }
  const blocks=instanceBlocks(g,draw,table,o,40), ranges=[];
  assert.equal(visibleRanges(blocks,screen,null,ranges),2);
  assert.deepEqual(ranges,[43,44]);
  for(let i=0;i<80;i++) {
    const v=new T.Vector3();
    for(let j=0;j<g.attributes.position.count;j++){
      v.fromBufferAttribute(g.attributes.position,j).applyMatrix4(transforms[i]);
      assert.ok(blocks.boxes[Math.floor(i/blocks.step)].containsPoint(v));
    }
  }
});

test('sharing the main world bound leaves the mirror decision unchanged for off-camera objects',()=>{
  const views=new WindowViews();
  views.active=[{normal:new T.Vector3(0,0,-1),offset:0,frustum:screen}];
  const obj=new T.Mesh(new T.BoxGeometry(1,1,1),new T.MeshStandardMaterial());
  obj.geometry.computeBoundingSphere();
  for(let i=0;i<100;i++){
    obj.position.set(13*Math.sin(i),0,3-i);
    obj.updateMatrixWorld();
    const world=obj.geometry.boundingSphere.clone().applyMatrix4(obj.matrixWorld);
    assert.equal(views.intersects(obj),views.intersects(obj,world));
  }
});

test('a retained batch rebuilds visibility after a vertex edit and releases it on dynamic updates',async t=>{
  const {SceneDraws}=await import('../js/webgpu/scene.js');
  const {ResourceCache}=await import('../js/webgpu/geometry.js');
  const previous=globalThis.GPUBufferUsage;
  globalThis.GPUBufferUsage={STORAGE:128,COPY_DST:8};
  t.after(()=>{
    if(previous===undefined) delete globalThis.GPUBufferUsage;
    else globalThis.GPUBufferUsage=previous;
  });
  const scene=new SceneDraws(), cache=new ResourceCache();
  const g=new T.BoxGeometry(), m=new T.MeshStandardMaterial();
  const mesh=new T.InstancedMesh(g,m,140);
  mesh.position.set(45,0,-8);
  mesh.updateMatrixWorld();
  const device={
    limits:{maxStorageBufferBindingSize:1<<24,maxBufferSize:1<<24},
    createBuffer:({size})=>({size,destroy(){}}),queue:{writeBuffer(){}},
  };
  const tick=()=>{
    cache.advance();
    scene.count=0;
    const draw={first:0,count:mesh.count,size:g.index.count};
    return scene.retain(device,cache,mesh,g,m,draw) ? draw.blocks : null;
  };
  const first=tick(), ranges=[];
  assert.equal(visibleRanges(first,screen,null,ranges),0);
  assert.equal(tick(),first);
  g.attributes.position.setX(0,-45);
  g.attributes.position.needsUpdate=true;
  const changed=tick();
  assert.notEqual(changed,first);
  assert.equal(visibleRanges(changed,screen,null,ranges),2);
  assert.deepEqual(ranges,[0,140]);
  mesh.instanceMatrix.needsUpdate=true;
  assert.equal(tick(),null);
  assert.notEqual(tick(),changed);
});

test('moving vehicles, transparent meshes and swaying crowns keep their original draw ranges',()=>{
  const {mesh,g,draw}=sheet(true);
  for(const kind of [0,1,2,4,8,10,12,13,21,22,23])
    assert.equal(meshBlocks(mesh,g,draw,kind),undefined);
  mesh.material.transparent=true;
  assert.equal(meshBlocks(mesh,g,draw,14),undefined);
  const table=new Float32Array(40*80);
  table[27]=10;
  assert.equal(instanceBlocks(g,{count:80,size:960},table,new T.Vector3(),40),undefined);
});
