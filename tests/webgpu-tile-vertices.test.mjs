import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import * as T from '../libs/three.module.js';
import { packVertices } from '../js/webgpu/geometry.js';
import { packTile, tilePositions } from '../js/webgpu/tile-vertices.js';

register(new URL('./three-alias.mjs',import.meta.url));
const { meshBlocks }=await import('../js/webgpu/visible-ranges.js');

function tile(encoded) {
  const count=3459, g=new T.BufferGeometry();
  function add(name,size,type,normalized=false) {
    const data=new type(count*size);
    for(let i=0;i<data.length;i++) data[i]=type===Float32Array ? Math.sin(i*17) : i*5179+13;
    g.setAttribute(name,new T.BufferAttribute(data,size,normalized));
  }
  add('position',3,encoded ? Int16Array : Float32Array,encoded);
  add('normal',3,encoded ? Int8Array : Float32Array,encoded);
  add('color',3,encoded ? Uint8Array : Float32Array,encoded);
  add('uv',2,encoded ? Uint16Array : Float32Array,encoded);
  add('surf',1,encoded ? Uint8Array : Float32Array);
  if(encoded) {
    g.attributes.position.array.set([-32768,-32767,32767],39);
    g.attributes.normal.array.set([-128,-127,127]);
  }
  return g;
}

// An interleaved position forces the general attribute reader with identical coordinates.
function reference(a) {
  const p=a.position, data=new T.InterleavedBuffer(p.array,3);
  const position=new T.InterleavedBufferAttribute(data,3,0,p.normalized);
  return new Uint8Array(packVertices({...a,position}).buffer);
}

for(const encoded of [true,false]) {
  const kind=encoded ? 'quantized' : 'float';
  test(kind+' tile packs the same bytes across material and UV variants',()=>{
    const a=tile(encoded).attributes;
    const output=new Float32Array(a.position.count*12);
    const fast=()=>packTile(a,output,new Uint8ClampedArray(output.buffer),new Int8Array(output.buffer));
    const verify=()=>assert.deepEqual(new Uint8Array(packVertices(a).buffer),reference(a));
    assert.equal(fast(),true);
    verify();
    a.atcFurniture=new T.Uint8BufferAttribute(new Uint8Array(a.position.count),1);
    assert.equal(fast(),true);
    verify();
    a.uv1=a.uv;
    verify();
    delete a.uv1;
    a.up01=a.surf;
    delete a.surf;
    assert.equal(fast(),false);
    verify();
    delete a.up01;
    verify();
    delete a.uv;
    verify();
    a.normal.getX=()=>.375;
    assert.equal(fast(),false);
    verify();
    delete a.normal.getX;
    a.color=new T.Uint8BufferAttribute(new Uint8Array(a.position.count*4).fill(71),4,true);
    assert.equal(fast(),false);
    verify();
  });

  test(kind+' tile retains every block bound for indexed and partial draws',()=>{
    const g=tile(encoded), mesh=new T.Mesh(g);
    mesh.scale.set(-10,1.3,112);
    mesh.rotation.y=.79;
    mesh.position.set(711,2,-1830);
    mesh.updateMatrixWorld();
    const p=g.attributes.position;
    function verify() {
      const draw={start:9,size:3339,count:1,buffers:{}};
      const {boxes,step}=meshBlocks(mesh,g,draw,3);
      const expected=[], point=new T.Vector3();
      for(let i=draw.start;i<draw.start+draw.size;i+=step) {
        const box=new T.Box3();
        for(let j=i;j<Math.min(i+step,draw.start+draw.size);j++)
          box.expandByPoint(point.fromBufferAttribute(p,g.index ? g.index.getX(j) : j));
        expected.push(box.applyMatrix4(mesh.matrixWorld).expandByScalar(.1));
      }
      assert.deepEqual(boxes,expected);
    }
    verify();
    g.setIndex(Array.from({length:p.count},(_,i)=>(i*31)%p.count));
    assert.equal(tilePositions(p,g.index),true);
    verify();
    g.index.getX=i=>i;
    assert.equal(tilePositions(p,g.index),false);
    verify();
    delete g.index.getX;
    p.getY=i=>i-1900;
    assert.equal(tilePositions(p,g.index),false);
    verify();
  });
}

test('packing a partial update leaves the rest of the stream untouched',()=>{
  const a=tile(true).attributes;
  const floats=new Float32Array(a.position.count*12);
  const bytes=new Uint8ClampedArray(floats.buffer), signed=new Int8Array(floats.buffer);
  packVertices(a,{floats,bytes,signed},35,278);
  const expected=reference(a);
  expected.fill(0,0,35*48);
  expected.fill(0,278*48);
  assert.deepEqual(new Uint8Array(floats.buffer),expected);
});

test('moving landmarks reuse local boxes until a vertex, index or draw range changes',()=>{
  const g=tile(false), mesh=new T.Mesh(g), p=g.attributes.position;
  g.setIndex(Array.from({length:p.count},(_,i)=>i));
  const draw={start:0,size:3300,count:1,buffers:{}};
  let reads=0;
  p.getX=i=>{ reads++; return p.array[i*3]; };
  const step=()=>{
    mesh.rotation.y+=.031;
    mesh.position.x+=1;
    mesh.updateMatrixWorld();
    return meshBlocks(mesh,g,draw,14);
  };
  step();
  const old=step(), saved=old.boxes[0].clone();
  reads=0;
  const current=step();
  assert.equal(reads,0);
  assert.deepEqual(old.boxes[0],saved);
  assert.notDeepEqual(current.boxes[0],saved);
  assert.deepEqual(current.boxes,meshBlocks(mesh,g,{...draw,buffers:{}},14).boxes);
  for(const change of [
    ()=>{p.setX(440,-40);p.needsUpdate=true;},
    ()=>{g.index.setX(8,440);g.index.needsUpdate=true;},
    ()=>{draw.start=27;},
    ()=>{draw.size-=21;},
    ()=>{g.setIndex(g.index.clone());},
  ]) {
    step();step();
    change();
    const updated=step();
    assert.deepEqual(updated.boxes,meshBlocks(mesh,g,{...draw,buffers:{}},14).boxes);
  }
});
