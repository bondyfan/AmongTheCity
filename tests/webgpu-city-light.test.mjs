import { test } from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import * as T from '../libs/three.module.js';
import { LampGrid,cells,lampsMax,metres,radius } from '../js/webgpu/lamp-grid.js';
import { packDistrict,citySize,beacon,carShade } from '../js/webgpu/city-light.js';
import { drawPanorama } from '../js/webgpu/panorama.js';
import { ResourceCache } from '../js/webgpu/geometry.js';

register(new URL('./three-alias.mjs',import.meta.url));
const { nearby,frameSize,surfaceOffset }=await import('../js/webgpu/lighting.js');
const { SceneDraws }=await import('../js/webgpu/scene.js');
const { farMaterial,farNearMaterial }=await import('../js/landmarksfar.js');
const { landmarkMaterial }=await import('../js/landmarksmat.js');
const eye=new T.Vector3(-95620,298,-6180);
const night={sunDir:{y:-.45}};
const weather={fog:0,rain:0,flakes:0,cloud:0};

function gpu(t) {
  const prior=globalThis.GPUBufferUsage;
  t.after(()=>{if(prior) globalThis.GPUBufferUsage=prior; else delete globalThis.GPUBufferUsage;});
  globalThis.GPUBufferUsage={STORAGE:1,VERTEX:2,COPY_DST:4};
  const uploads=[];
  return {
    createBuffer:({size})=>({size,destroy(){this.freed=true;}}),
    queue:{writeBuffer(buffer,offset,data) {
      assert.ok(offset+data.byteLength<=buffer.size);
      uploads.push(data.slice());
    }},
    createPipelineLayout:x=>x,createRenderPipeline:x=>x,uploads,
  };
}
function sources(n) {
  const pools=new T.InstancedMesh(new T.PlaneGeometry(),new T.MeshBasicMaterial(),n);
  const heads=new T.InstancedBufferAttribute(new Float32Array(3*n),3);
  const glows=new T.InstancedMesh(pools.geometry,pools.material,n);
  for(let i=0;i<n;i++) {
    pools.setMatrixAt(i,new T.Matrix4().makeTranslation(eye.x,193,eye.z));
    heads.setXYZ(i,eye.x,197,eye.z);
    pools.setColorAt(i,new T.Color(.086,.039,.01032));
    glows.setColorAt(i,new T.Color(6,2.73,.72));
  }
  return {_on:1,_bx:eye.x,_bz:eye.z,count:n,pools,heads,glows,beams:{visible:false}};
}
function ids(data,x,z) {
  const starts=new Uint32Array(data.buffer,8*lampsMax*4,cells*cells+1);
  const indices=new Uint32Array(data.buffer,(8*lampsMax+starts.length)*4);
  const k=(Math.floor(z/metres)+cells/2)*cells+Math.floor(x/metres)+cells/2;
  return [...indices.subarray(starts[k],starts[k+1])];
}

test('aerial lamp grid preserves a dense square beyond the near mask and across cell boundaries',t=>{
  const device=gpu(t),grid=new LampGrid(device),p=sources(38);
  p.heads.setXYZ(37,eye.x-203,195,eye.z+110);
  grid.update(device,p);
  const data=device.uploads[0];
  assert.equal(ids(data,0,0).length,37);
  assert.deepEqual(ids(data,-203,110),[37]);
  for(const [x,z] of [[radius-.1,0],[0,.1-radius],[-.01,-.01]])
    assert.ok(ids(data,x,z).includes(0));
  assert.deepEqual(ids(data,100,100),[]);
  assert.equal(data[7],1);
  assert.ok(data[4]>data[5] && data[5]>data[6]);
  const frame=new Float32Array(citySize);
  const high=eye.clone().add(new T.Vector3(-160,90,8));
  assert.equal(nearby(new Float32Array(frameSize),p,high),0);
  packDistrict(frame,0,{},high,p,night,weather);
  assert.deepEqual([...frame.slice(0,4)],[160,-8,1,0]);
  grid.update(device,p);
  assert.equal(device.uploads.length,1);
});

test('poles moving, losing power, or unloading cannot leave stale light in a cell',t=>{
  const device=gpu(t),grid=new LampGrid(device),p=sources(2);
  grid.update(device,p);
  p.heads.setX(0,eye.x+107);
  p.heads.needsUpdate=true;
  grid.update(device,p);
  assert.deepEqual(ids(device.uploads[1],0,0),[1]);
  assert.deepEqual(ids(device.uploads[1],107,0),[0]);
  p.pools.instanceColor.setXYZ(0,.01,.01,.01);
  p.pools.instanceColor.needsUpdate=true;
  grid.update(device,p);
  assert.ok(device.uploads[2][4]<device.uploads[1][4]);
  const frame=new Float32Array(citySize);
  for (const disabled of [{...p,_on:0},{...p,count:0},null]) {
    frame.fill(7);
    packDistrict(frame,0,{},eye,disabled,night,weather);
    grid.update(device,disabled);
    assert.ok(frame.every(x=>x===0));
  }
  assert.equal(device.uploads.length,3);
});

test('the full lamp registry reserves enough space for every cell of each bounding square',t=>{
  const device=gpu(t),grid=new LampGrid(device),p=sources(lampsMax);
  grid.update(device,p);
  const data=device.uploads[0];
  assert.equal(ids(data,0,0).length,lampsMax);
  assert.equal(ids(data,0,0).at(-1),lampsMax-1);
  const span=Math.ceil(2*radius/metres)+1;
  assert.equal(grid.buffer.size,4*(8*lampsMax+cells*cells+1+lampsMax*span*span));
  assert.ok(data.byteLength<=grid.buffer.size);
});

test('lamp cells keep the full range of both poles and shops without lighting distant corners',t=>{
  const device=gpu(t),grid=new LampGrid(device),p=sources(8);
  assert.equal(cells*metres,1040);
  p.glows.count=4;
  const points=[[0,0],[17.375,-32.25],[489.9,0],[-489.9,0]];
  for(let i=0;i<8;i++) {
    const [x,z]=points[i%4];
    p.heads.setXYZ(i,eye.x+x,197,eye.z+z);
  }
  grid.update(device,p);
  const data=device.uploads[0];
  for(let i=0;i<8;i++) {
    const x=data[8*i],z=data[8*i+2],reach=i<4?30:10;
    assert.equal(data[8*i+3],reach*reach);
    for(let a=0;a<360;a++) {
      const angle=Math.PI*a/180;
      const list=ids(data,x+(reach-.001)*Math.cos(angle),z+(reach-.001)*Math.sin(angle));
      assert.ok(list.includes(i));
      assert.deepEqual(list,[...new Set(list)].sort((a,b)=>a-b));
    }
  }
  assert.ok(!ids(data,30.5,30.5).includes(0));
  assert.ok(!ids(data,24,0).includes(4));
  assert.ok(ids(data,24,0).includes(0));
  p.glows.count=5;
  grid.update(device,p);
  assert.ok(ids(device.uploads[1],24,0).includes(4));
});

test('airborne drops keep all light slots while the surface mask matches the original fragment test',()=>{
  const frame=new Float32Array(frameSize),p=sources(32),ground=eye.clone().setY(196);
  const beam={x:0,y:1,z:0,dx:1,dz:0,trainBeam:true};
  const flash={x:0,y:1,z:0,beacon:new T.Color(0x397dff)};
  const fire={x:eye.x,y:196,z:eye.z,range:20,power:1,amber:1,nx:1,nz:0,offset:0};
  for (const tails of [[],[beam,flash],Array(23).fill(beam)]) {
    assert.equal(nearby(frame,p,ground,tails,[fire]),24);
    assert.equal(frame[400+8*16+8],0xffffff);
    let expected=0;
    for (let k=0;k<24;k++) {
      if (frame[91+12*k]===0 && frame[87+12*k]<2.5) continue;
      expected|=1<<k;
    }
    assert.equal(frame[surfaceOffset],expected);
    assert.equal(expected,(1<<(tails.length+1))-1);
  }
  assert.equal(nearby(frame,p,ground),24);
  assert.equal(frame[surfaceOffset],0);
  assert.equal(frame[400+8*16+8],0xffffff);
  nearby(frame,p,ground,[flash]);
  assert.equal(nearby(frame,null,ground),0);
  assert.equal(frame[surfaceOffset],0);
});

test('flashing patrol banks change the local light and the next empty frame has no pulse',()=>{
  const lamp=new T.Sprite(new T.SpriteMaterial());
  const frame=new Float32Array(frameSize),p=sources(1);
  p.pools.visible=false;
  lamp.position.copy(eye).add(new T.Vector3(-.2,.2,-4));
  lamp.updateMatrixWorld();
  for(const [color,red] of [[0xff3034,true],[0x397dff,false]]) {
    lamp.material.color.setHex(color);
    const lights=[];
    beacon(lights,lamp,eye);
    assert.equal(nearby(frame,p,eye,lights),1);
    assert.equal(frame[87],3);
    assert.equal(frame[84]>frame[86],red);
    assert.ok(frame[400+8*16+8]);
  }
  assert.equal(nearby(frame,p,eye,[]),0);
  assert.equal(frame[400+8*16+8],0);
});

test('a live patrol keeps a slot beside more than 24 closer decorative lights',()=>{
  const frame=new Float32Array(frameSize),p=sources(34);
  const flash={x:5,y:-1,z:-6,beacon:new T.Color(0x397dff)};
  const ground=eye.clone().setY(196);
  assert.equal(nearby(frame,p,ground,[flash]),24);
  assert.equal(frame[87],3);
  assert.ok(frame[84]<frame[86]);
  assert.equal(nearby(frame,p,ground,[]),24);
  assert.equal(frame[87],1);
});

test('road shadow follows vehicle heading and is removed when the shell leaves',()=>{
  const geometry=new T.BoxGeometry(2,1.6,4).translate(0,.8,0);
  const data=new Float32Array(citySize),cars=[];
  const transform=new T.Matrix4().makeRotationY(Math.PI/2).setPosition(0,0,4);
  carShade(cars,geometry,transform.elements,0);
  packDistrict(data,0,{carShades:cars},eye,null,night,weather);
  assert.ok(data[11]>1.5 && data[12]>.99 && data[14]<data[15]);
  packDistrict(data,0,{},eye,null,night,weather);
  assert.ok(data.slice(8).every(x=>x===0));
});

test('named skyline landmarks keep their own near model and distant silhouette over the parcels',()=>{
  const draws=new SceneDraws(),g=new T.BoxGeometry();
  g.setAttribute('uv1',g.attributes.uv);
  g.setAttribute('color',g.attributes.normal);
  for (const [m,mode] of [[landmarkMaterial(),0],[farMaterial(),-2],[farNearMaterial(),-1]]) {
    draws.count=0;
    draws.instance(new T.Mesh(g,m),g,m,0,eye);
    assert.equal(draws.instances[27],14);
    assert.equal(draws.instances[38],mode);
  }
});

test('the resident panorama uses its own relative origin, one cached upload and the scene lifetime',t=>{
  const device=gpu(t),cache=new ResourceCache(),draws=new SceneDraws();
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute([1,193,1,1,215,2,2,215,1],3));
  g.setAttribute('seed',new T.Float32BufferAttribute([.25,.25,.25],1));
  g.setAttribute('bankNormal',new T.Int8BufferAttribute([-70,100,35,0,0,0,0,0,0],3,true));
  const mesh=new T.Mesh(g,new T.ShaderMaterial({uniforms:{edge:{value:429},blend:{value:.75}}}));
  mesh.position.set(eye.x,0,eye.z);
  const scene=new T.Scene(),camera=new T.PerspectiveCamera();
  scene.add(mesh);
  const params={scene,camera,renderer:{info:{render:{frame:0}}},settings:{},sky:{},climate:{}};
  draws.prepare(params,cache,device);
  assert.equal(draws.panorama,mesh);
  const data=new Float32Array(citySize);
  packDistrict(data,0,draws,eye,null,night,weather);
  assert.deepEqual([...data.slice(4,8)],[0,0,429,.75]);
  const pass={setBindGroup(){},setPipeline(){},setVertexBuffer(){},draw(n){assert.equal(n,3);}};
  const world={cache,device};
  drawPanorama(pass,world,mesh);
  drawPanorama(pass,world,mesh);
  assert.deepEqual([...device.uploads[0].slice(0,4)],[1,193,1,.25]);
  assert.deepEqual([...new Int8Array(device.uploads[0].buffer,16,4)],[-70,100,35,0]);
  assert.equal(device.uploads[0].byteLength,3*20);
  assert.equal(device.uploads.length,1);
  mesh.visible=false;
  draws.prepare(params,cache,device);
  assert.equal(draws.panorama,null);
  g.dispose();
  assert.equal(cache.items.size,0);
});
