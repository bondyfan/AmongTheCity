import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { GraphicsApi } from '../js/graphics-api.js';
import { ResourceCache, packVertices } from '../js/webgpu/geometry.js';
import { carBodyData } from '../js/carbody-data.js';
import * as T from '../libs/three.module.js';
register(new URL('./three-alias.mjs',import.meta.url));
const { SceneDraws, relativeProjection, STRIDE } = await import('../js/webgpu/scene.js');

test('water keeps its bank and current data even when it has a surf attribute like a road',async()=>{
  const {makeWaterMaterial}=await import('../js/water/inland.js');
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute([1,0,1],3));
  g.setAttribute('surf',new T.Uint8BufferAttribute([83],1));
  g.setAttribute('color',new T.Float32BufferAttribute([.75,.25,.5],3));
  g.setAttribute('uv1',new T.Float32BufferAttribute([.25,.875],2));
  const m=makeWaterMaterial(), road=new T.MeshStandardMaterial();
  m.uniforms.uContact.value.set(114,83,.75,-.25);
  m.uniforms.uPassing.value.set(96,89,.25,.5);
  m.uniforms.uTime.value=620;
  const d=new SceneDraws();
  d.count=0;
  for(const mat of [m,road]) d.instance(new T.Mesh(g,mat),g,mat,0,new T.Vector3(100,220,80));
  assert.equal(d.instances[27],4);
  assert.equal(d.instances[25],620);
  assert.deepEqual([...d.instances.slice(20,24)],[14,3,.75,-.25]);
  assert.deepEqual([...d.instances.slice(28,32)],[-4,9,.25,.5]);
  assert.equal(d.instances[32],1);
  assert.equal(d.instances[27+STRIDE],3);
  const packed=packVertices(g.attributes);
  assert.equal(packed[3],83);
  assert.deepEqual([...packed.slice(8,10)],[.25,.875]);
  assert.deepEqual([...new Uint8Array(packed.buffer,20,3)],[191,64,128]);
});

test('street signs only light their emissive regions, rebinding a changed atlas once',async()=>{
  const {Textures}=await import('../js/webgpu/textures.js');
  const cache=new ResourceCache(), map=new T.Texture(),glow=new T.Texture();
  const textures=Object.create(Textures.prototype);
  textures.plain={};
  textures.group=(base,repeat,emission)=>({base,repeat,emission});
  textures.map=(cache,source)=>source ? cache.get(source).group : textures.plain;
  for(const t of [map,glow]) Object.assign(cache.get(t),{texture:{},group:{}});
  const first=textures.surface(cache,map,glow);
  assert.equal(first.base,cache.get(map).texture);
  assert.equal(first.emission,cache.get(glow).texture);
  assert.equal(textures.surface(cache,map,glow),first);
  assert.equal(textures.surface(cache,map,null),cache.get(map).group);
  Object.assign(cache.get(glow),{texture:{},group:{}});
  const next=textures.surface(cache,map,glow);
  assert.notEqual(next,first);
  assert.equal(next.emission,cache.get(glow).texture);
  textures.white={};
  const ground=textures.surface(cache,null,glow);
  assert.equal(ground.base,textures.white);
  assert.equal(ground.emission,cache.get(glow).texture);
  assert.equal(textures.surface(cache,null,glow),ground);
  assert.equal(textures.surface(cache,null,null),textures.plain);
});

test('grass retains its layer fade and root height in a shared instance batch',()=>{
  const d=new SceneDraws();
  const mat=new T.MeshLambertMaterial({side:T.DoubleSide});
  mat.userData.grassFade=[88,132];
  const g=new T.PlaneGeometry();
  g.setAttribute('up01',new T.Float32BufferAttribute([1,1,0,0],1));
  const mesh=new T.InstancedMesh(g,mat,2);
  d.count=0;
  d.batchInstances(mesh,g,mat,2,new T.Vector3(1700,220,-500));
  assert.equal(packVertices(g.attributes)[3],1);
  assert.equal(packVertices(g.attributes)[27],0);
  for (const i of [0,STRIDE]) {
    assert.deepEqual([...d.instances.slice(i+24,i+26)],[88,132]);
    assert.equal(d.instances[i+27],9);
  }
});

test('driver windscreen uses the actual pane geometry and the current crank phase',async()=>{
  const {windscreen}=await import('../js/driver-rain.js');
  const {mesh}=windscreen({iwF:.6,pillarX:.6,cowlZ:-1,hdrZ:-.5,roofY:1.55,
    scrY:.91,beltY:.85,dashZ:-.85,seatX:.3,kind:'octavia'});
  const d=new SceneDraws(), u=mesh.material.uniforms;
  d.count=0;
  u.amount.value=.8;
  for (const phase of [.25,.5]) {
    u.phase.value=phase;
    d.instance(mesh,mesh.geometry,mesh.material,0,new T.Vector3());
  }
  assert.equal(d.instances[27],16);
  assert.equal(d.instances[20],.25);
  assert.equal(d.instances[20+STRIDE],.5);
  assert.equal(d.instances[21],Math.fround(.8));
  assert.deepEqual([...d.instances.slice(16,20)],u.dash.value.toArray().map(Math.fround));
  assert.deepEqual([...d.instances.slice(36,40)],
    [...u.pane.value.toArray(),u.normalIn.value.y].map(Math.fround));
  assert.deepEqual([...d.instances.slice(28,32)],
    [u.reach.value,u.halfWidth.value,u.normalIn.value.z,u.base.value].map(Math.fround));
});

test('cabin lamp positions stay vehicle-local when the eye is far from the origin',async()=>{
  const {packCabin,frameSize,nearby}=await import('../js/webgpu/lighting.js');
  const {cabinLights}=await import('../js/cabin-light.js');
  const data=new Float32Array(frameSize);
  const eye=new T.Vector3(130215.123,213.456,-219134.104);
  const offset=new T.Vector3(.18,.38,-.57);
  const world=new T.Matrix4().makeRotationY(.5).setPosition(eye.clone().add(offset)).invert();
  const lights={...cabinLights,uCabinLocal:{value:world},
    uCabinBounds:{value:new T.Vector4(1,.75,1.1,1)},
    uCabLights:{value:[new T.Vector4(5,6,-3,.51),new T.Vector4(1,8,2,0)]},
    uCabTint:{value:[new T.Color(1,.5,.25),new T.Color(.75,.5,.125)]}};
  packCabin(data,eye,lights);
  nearby(data,null,eye);
  const cab=400+16*16;
  const p=new T.Vector3().applyMatrix4(new T.Matrix4().fromArray(data,cab));
  assert.ok(p.distanceTo(eye.clone().applyMatrix4(world))<.00001);
  assert.equal(data[cab+19],1);
  assert.equal(data[cab+35],Math.fround(.51));
  assert.equal(data[cab+39],0);
  assert.deepEqual([...data.slice(cab+40,cab+43)],[1,.5,.25]);
  lights.uCabinBounds.value.w=0;
  packCabin(data,eye,lights);
  assert.equal(data[cab+19],0);
});

test('only registered interior materials receive the cabin mask, preserving illuminated ink',async()=>{
  const {cabinMaterial}=await import('../js/cabin-light.js');
  const {dashboardMaterial,BACKLIT}=await import('../js/dashboard-finish.js');
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute([1,0,1],3));
  g.setAttribute('uv',new T.Float32BufferAttribute([BACKLIT,0],2));
  g.setAttribute('pbr',new T.Float32BufferAttribute([.75,.125],2));
  assert.deepEqual([...packVertices(g.attributes).slice(6,10)],[-2,0,.75,.125]);
  const d=new SceneDraws();
  d.count=0;
  const plain=new T.MeshStandardMaterial();
  for (const mat of [plain,cabinMaterial(plain.clone()),dashboardMaterial,cabinMaterial(plain.clone(),false,true)]) {
    d.instance(new T.Mesh(g,mat),g,mat,0,new T.Vector3());
  }
  assert.deepEqual([0,1,2,3].map(i=>d.instances[i*STRIDE+27]),[0,18,19,20]);
});

test('canopy reuses a stationary patch and uploads only live footprints after streaming',async t=>{
  const {Canopy}=await import('../js/webgpu/canopy.js');
  const patch=Object.create(Canopy.prototype);
  const old=globalThis.GPUBufferUsage;
  t.after(()=>{if(old===undefined)delete globalThis.GPUBufferUsage;else globalThis.GPUBufferUsage=old;});
  globalThis.GPUBufferUsage={VERTEX:1,COPY_DST:2,STORAGE:4};
  const writes=[],draws=[];
  patch.device={createBuffer:({size})=>({size,destroy(){}}),
    queue:{writeBuffer:(buffer,offset,data)=>writes.push([...data])}};
  const encoder={beginRenderPass:()=>({setPipeline(){},setBindGroup(){},setVertexBuffer(){},
    draw:(vertices,count)=>draws.push([vertices,count]),end(){}})};
  const attr=()=>new T.InstancedBufferAttribute(new Float32Array(20),4);
  const source={disc:attr(),shape:attr(),cx:120,cz:-12,size:384,count:2};
  patch.render(encoder,null);
  patch.render(encoder,source);
  patch.render(encoder,{...source});
  assert.deepEqual(draws,[[4,2]]);
  assert.deepEqual(writes.map(r=>r.length),[4,8,8]);
  assert.deepEqual(writes[0],[120,-12,Math.fround(2/384),0]);
  source.shape.needsUpdate=true;
  patch.render(encoder,source);
  patch.render(encoder,{...source,count:0});
  patch.render(encoder,{...source,disc:attr(),count:1});
  assert.deepEqual(draws,[[4,2],[4,2],[4,1]]);
});

test('light grid retains all 24 bits, the headlight axis and no lights from the previous frame',async()=>{
  const {nearby,frameSize}=await import('../js/webgpu/lighting.js');
  const data=new Float32Array(frameSize);
  const lamp=new T.InstancedMesh(new T.PlaneGeometry(),new T.MeshBasicMaterial(),24);
  const beams=new T.InstancedMesh(lamp.geometry,lamp.material,1);
  beams.setMatrixAt(0,new T.Matrix4().makeScale(7.5,1,18).setPosition(0,0,-18));
  const pools={_on:1,pools:lamp,beams,count:24,glows:{count:23},
    heads:new T.InstancedBufferAttribute(new Float32Array(24*3),3)};
  for(let i=0;i<24;i++) {
    pools.heads.setXYZ(i,0,7,i*.1);
    lamp.setColorAt(i,new T.Color(1,.75,.49));
  }
  assert.equal(nearby(data,pools,new T.Vector3()),24);
  assert.equal(data[400+8*16+8],2**24-1);
  assert.equal(data[400],0);
  assert.equal(data[90],-1);
  assert.equal(data[91],7.5);
  assert.equal(data[87],0);
  assert.equal(data[99],1);
  pools._on=0;
  assert.equal(nearby(data,pools,new T.Vector3()),0);
  assert.ok(data.slice(400).every(v=>v===0));
});

function setup(supported = true) {
  const calls = [], queue = [];
  const display = {setApi: value=>calls.push(value)};
  const graphics = new GraphicsApi(display,()=>{},fail=>new Promise(resolve=>queue.push({resolve,fail})),supported);
  graphics.onStatus = (message, failed) => { if (failed) calls.push('recovered'); };
  const frame = {renderer:{domElement:{after(canvas){canvas.isConnected = true;}}}};
  const backend = () => ({
    canvas:{isConnected:false,remove(){ this.isConnected = false; }},
    dispose(){this.canvas.remove(); calls.push('disposed');},
    render(){calls.push('draw');},
  });
  return {graphics,frame,backend,calls,queue};
}

test('a saturated GPU defers the next tick without dropping it, including on device loss', async t=>{
  const {graphics}=setup();
  const prior=globalThis.requestAnimationFrame;
  t.after(()=>{if(prior) globalThis.requestAnimationFrame=prior; else delete globalThis.requestAnimationFrame;});
  const work=[];
  globalThis.requestAnimationFrame=callback=>work.push(callback);
  const next=()=>{};
  graphics.schedule(next);
  assert.deepEqual(work,[next]);
  graphics.world(true);
  for (const fail of [false,true]) {
    let finish;
    const first=new Promise((resolve,reject)=>{finish=fail ? reject : resolve;});
    graphics.backend={pending:[first]};
    graphics.schedule(next);
    work.length=0;
    graphics.backend.pending.push(Promise.resolve());
    graphics.schedule(next);
    assert.equal(work.length,0);
    finish();
    await Promise.resolve();
    assert.deepEqual(work,[next]);
  }
});

test('city and Anti Strike report only real WebGPU adapter transitions', async()=>{
  const {graphics,frame,backend,calls,queue}=setup();
  const live={...backend(),label:'city'};
  const arena={frames:1,device:{},context:{},label:'arena'};
  const shown=[];
  graphics.display.setApi=(api,label)=>shown.push([api,label]);
  graphics.select('webgpu');
  assert.deepEqual(shown,[]);
  queue[0].resolve(live);
  await Promise.resolve();
  graphics.world(true);
  assert.equal(graphics.render(frame),true);
  graphics.world(false,arena);
  graphics.world(false,arena);
  assert.equal(graphics.render(frame),false);
  assert.ok(live.canvas.isConnected);
  graphics.world(true);
  assert.equal(graphics.render(frame),true);
  assert.deepEqual(calls,['draw','draw']);
  assert.deepEqual(shown,[['webgpu','city'],['webgpu','arena'],['webgpu','city']]);
});

test('default WebGPU startup cannot override a later explicit menu choice', async()=>{
  const {graphics,frame,backend,calls,queue} = setup();
  graphics.world(true);
  assert.equal(graphics.render(frame),false);
  graphics.select();
  assert.equal(queue.length,1);
  assert.equal(graphics.render(frame),false);
  graphics.select('webgl');
  queue[0].resolve(backend());
  await Promise.resolve();
  queue[0].fail(Error('stale device'));
  assert.equal(graphics.active,'webgl');
  assert.deepEqual(calls,['disposed']);
});

test('WebGPU draws only in the world and detaches on a separate scene or device loss',async()=>{
  const {graphics,frame,backend,calls,queue}=setup();
  const live = backend();
  graphics.select('webgpu');
  queue[0].resolve(live);
  await Promise.resolve();
  assert.equal(graphics.render(frame),false);
  graphics.world(true);
  assert.equal(graphics.render(frame),true);
  assert.ok(live.canvas.isConnected);
  graphics.world(false);
  assert.ok(!live.canvas.isConnected);
  graphics.world(true);
  graphics.render(frame);
  queue[0].fail('test device loss');
  assert.equal(graphics.render(frame),false);
  assert.equal(graphics.active,'webgl');
  assert.ok(!live.canvas.isConnected);
  assert.deepEqual(calls,['draw','webgpu','webgl','draw','webgpu','disposed','webgl','recovered']);
});

test('unavailable API and first-frame failure both leave a usable WebGL frame',async()=>{
  const unavailable = setup(false);
  unavailable.graphics.select('webgpu');
  assert.deepEqual(unavailable.calls,['recovered']);
  assert.equal(unavailable.queue.length,0);
  const {graphics,frame,backend,queue,calls}=setup();
  graphics.world(true);
  graphics.select('webgpu');
  queue[0].resolve({...backend(),render(){throw Error('test frame error');}});
  await Promise.resolve();
  assert.equal(graphics.render(frame),false);
  assert.deepEqual(calls,['disposed','recovered']);
});

test('quantized city vertices, normalized normals and the unnormalized surface index keep their meanings',()=>{
  const a={
    position:new T.Int16BufferAttribute([-32767,16384,32767],3,true),
    normal:new T.Int8BufferAttribute([-127,0,127],3,true),
    color:new T.Uint8BufferAttribute([255,37,44],3,true),
    surf:new T.Uint8BufferAttribute([11],1),
  };
  const v=packVertices(a);
  assert.equal(v[0],-1);
  assert.ok(Math.abs(v[1]-.5)<.0001);
  assert.equal(v[2],1);
  assert.equal(v[3],11);
  assert.deepEqual([...new Int8Array(v.buffer,16,3)],[-127,0,127]);
  assert.deepEqual([...new Uint8Array(v.buffer,20,4)],[255,37,44,255]);
});

test('batched transforms and tints match the individual path at Czech map coordinates',()=>{
  const g = new T.BoxGeometry(), m = new T.MeshStandardMaterial({color:0xdce9ca});
  const o = new T.InstancedMesh(g,m,20);
  o.position.set(-97001.56, 240.2, 4000);
  o.rotation.y=.5;
  o.updateMatrixWorld();
  const eye = new T.Vector3(-97001.55,240,4001);
  const a = new SceneDraws(), b = new SceneDraws();
  a.count=b.count=0;
  for (let i=0;i<20;i++) {
    o.setMatrixAt(i,new T.Matrix4().makeTranslation(i*.001,i*.01,.375));
    o.setColorAt(i,new T.Color(i/20,.3,.2));
    a.instance(o,g,m,i,eye);
  }
  b.batchInstances(o,g,m,20,eye);
  assert.equal(b.count,20);
  assert.deepEqual(a.instances.slice(0,20*STRIDE),b.instances.slice(0,20*STRIDE));
  const camera = new T.PerspectiveCamera(55,1,.1,450);
  camera.position.copy(eye);
  camera.updateMatrixWorld();
  const vp = new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
  const data = new Float32Array(16);
  relativeProjection(vp,eye,data,0);
  const relative = new T.Vector3(1,.5,-10);
  const expected = relative.clone().add(eye).applyMatrix4(vp);
  assert.ok(relative.applyMatrix4(new T.Matrix4().fromArray(data)).distanceTo(expected)<1e-6);
});

test('streamed GPU resources leave with their source or when evicted',()=>{
  const cache = new ResourceCache();
  let destroyed=0;
  const source = new T.BufferGeometry();
  const resource = {destroy:()=>destroyed++};
  cache.get(source).vertices = resource;
  source.dispose();
  assert.equal(destroyed,1);
  cache.get(source).texture = resource;
  for(let i=0;i<180;i++) cache.advance();
  assert.equal(cache.items.size,0);
  assert.equal(destroyed,2);
  cache.dispose();
  assert.equal(destroyed,2);
});

test('retained transforms survive camera movement but invalidate for tint, placement, atlas and origin changes', t=>{
  const previous = globalThis.GPUBufferUsage;
  globalThis.GPUBufferUsage={STORAGE:128,COPY_DST:8};
  t.after(()=>{if(previous)globalThis.GPUBufferUsage=previous;else delete globalThis.GPUBufferUsage;});
  const cache=new ResourceCache(), scene=new SceneDraws();
  const g=new T.BoxGeometry(), m=new T.MeshStandardMaterial();
  const mesh=new T.InstancedMesh(g,m,48);
  const rect=new T.InstancedBufferAttribute(new Float32Array(48*4),4);
  g.setAttribute('aUvRect',rect);
  const position=new T.Vector3(-95668.12,209,-6192.55);
  mesh.position.copy(position);
  mesh.updateMatrixWorld();
  mesh.setColorAt(0,new T.Color(.4,.6,.7));
  scene.origin.copy(position).round();
  const written=[];
  let destroyed=0;
  const device={
    limits:{maxStorageBufferBindingSize:1<<24,maxBufferSize:1<<24},
    createBuffer:({size})=>({size,destroy(){destroyed++;}}),
    queue:{writeBuffer:(_b,_offset,data)=>written.push(data.slice())},
  };
  const tick=()=>{
    cache.advance();
    const draw={first:3,count:mesh.count};
    scene.count=3;
    const result=scene.retain(device,cache,mesh,g,m,draw);
    assert.equal(scene.count,3);
    if(result)assert.equal(draw.first,0);
    return result;
  };
  assert.ok(tick());
  assert.equal(written[0][33],-1);
  const camera=position.clone().add(new T.Vector3(2,.3,-1));
  assert.ok(tick());
  assert.equal(written.length,1);
  assert.ok(Math.abs(written[0][12]-(camera.x-scene.origin.x)+2)<.00001);
  mesh.setColorAt(15,new T.Color(.1,.2,.3)); mesh.instanceColor.needsUpdate=true;
  tick();
  assert.equal(written[1][STRIDE*15+16],Math.fround(.1));
  rect.setXYZW(4,.3,.2,.7,.9); rect.needsUpdate=true;
  tick();
  assert.equal(written[2][4*STRIDE+30],Math.fround(.3));
  mesh.position.x++;
  mesh.updateMatrixWorld();
  tick();
  assert.equal(written[3][12],Math.fround(position.x+1-scene.origin.x));
  scene.origin.x+=1000;
  scene.epoch++;
  tick();
  assert.equal(written.length,5);
  mesh.instanceMatrix.needsUpdate=true;
  assert.equal(tick(),false);
  assert.equal(tick(),true);
  assert.equal(written.length,6);
  mesh.dispose();
  assert.equal(destroyed,1);
});

test('car decals and lamp flags do not replace the base metal or paint data',()=>{
  const material=new T.MeshStandardMaterial();
  carBodyData.set(material,{lit:1,brake:1,decal:{}});
  const g=new T.BoxGeometry();
  g.setAttribute('cfx',new T.Float32BufferAttribute([1,0,2,1],4));
  g.setAttribute('cpbr',new T.Float32BufferAttribute([.25,.4,2.4,3],4));
  g.setAttribute('duv',new T.Float32BufferAttribute([.125,.75,1],3));
  const data=packVertices({...g.attributes,position:new T.Float32BufferAttribute([3,5,7],3)});
  assert.deepEqual([...data.slice(6,10)],[.125,.25,1,.25]);
  assert.deepEqual([...new Uint8Array(data.buffer,40,6)],[102,154,3,0,255,255]);
  const draws=new SceneDraws();
  draws.count=0;
  draws.instance(new T.Mesh(g,material),g,material,0,new T.Vector3());
  assert.deepEqual([...draws.instances.slice(20,22)],[1,1]);
  assert.equal(draws.instances[27],2);
});

test('cabin dimensions and door state share the pose buffer without overwriting live skeletons',()=>{
  const m=new T.MeshStandardMaterial(), g=new T.BoxGeometry();
  g.setAttribute('cfx',new T.Float32BufferAttribute([1,0,0,0],4));
  const rows=['uCabA','uCabB','uCabC','uCabS','uDoorA','uDoorB','uDoorC','uCabD'];
  m.userData.glassU=Object.fromEntries(rows.map((key,i)=>[key,{value:new T.Vector4(i,0,i===6?2:0,1)}]));
  const draws=new SceneDraws();
  draws.count=0;
  draws.boneCount=16;
  draws.bones.fill(12,0,16);
  draws.instance(new T.Mesh(g,m),g,m,0,new T.Vector3());
  assert.equal(draws.boneCount,48);
  assert.equal(draws.instances[36],2);
  assert.equal(draws.instances[33],0);
  assert.ok(draws.bones.slice(0,16).every(x=>x===12));
  assert.equal(draws.bones[16+6*4+2],2);
  assert.equal(draws.bones[16+7*4],7);
});

test('only neighbouring tree levels co-exist and shoots keep their host crown',async t=>{
  const { treeInstance }=await import('../js/webgpu/trees.js');
  const { TREE_U }=await import('../js/treeshader.js');
  const near=TREE_U.uTreeNear.value, sprays=TREE_U.uTreeSpray.value;
  const n=near.clone(), s=sprays.clone();
  t.after(()=>{near.copy(n);sprays.copy(s);});
  const eye=new T.Vector3(-95668,200,-6192);
  near.set(eye.x,eye.z,40,60);
  sprays.set(18,30);
  const out=new Float32Array(STRIDE);
  out[0]=out[5]=out[10]=2;
  const visible=d=>{
    out[12]=d;
    return [10,12,13].filter(kind=>treeInstance(out,0,eye,kind));
  };
  assert.deepEqual(visible(18),[12,13]);
  assert.deepEqual(visible(24),[12,13]);
  assert.equal(out[23],-.5);
  assert.deepEqual(visible(30),[12]);
  assert.deepEqual(visible(40),[12]);
  assert.deepEqual(visible(50),[10,12]);
  assert.equal(out[23],-.5);
  assert.deepEqual(visible(60),[10]);
  sprays.set(0,0);
  assert.deepEqual(visible(4),[12]);
});

test('retained trees expire when motion or the detail radius can change membership',async t=>{
  const { packGrove,groveValid }=await import('../js/webgpu/trees.js');
  const { TREE_U }=await import('../js/treeshader.js');
  const near=TREE_U.uTreeNear.value, previous=near.clone();
  t.after(()=>near.copy(previous));
  const origin=new T.Vector3(12300,220,5000);
  const out=new Float32Array(2*STRIDE), record={};
  near.set(origin.x,origin.z,30,50);
  out[0]=out[STRIDE]=2;
  out[12]=25;
  out[STRIDE+12]=55;
  assert.equal(packGrove(out,STRIDE,2,origin,record),1);
  assert.equal(out[12],55);
  assert.ok(groveValid(record));
  near.x+=4;
  assert.ok(groveValid(record));
  near.w+=2;
  assert.ok(!groveValid(record));
  near.w-=2;
  near.x+=1;
  assert.ok(!groveValid(record));
  assert.equal(packGrove(out,STRIDE,1,origin,record),1);
  assert.ok(groveValid(record));
  near.x+=.1;
  assert.ok(!groveValid(record));
  assert.equal(packGrove(out,STRIDE,1,origin,record),1);
  assert.ok(out[23]<0);
  near.x+=20;
  assert.ok(!groveValid(record));
  assert.equal(packGrove(out,STRIDE,1,origin,record),0);
});

test('mirrors reference nearby cars relative to the camera and keep the pose table intact',async()=>{
  const {lens}=await import('../js/driver-mirror.js');
  const {mesh,u}=lens({vertices:new Float32Array(51),side:-1},{});
  const eye=new T.Vector3(-95620,201,15600), d=new SceneDraws();
  d.count=0;
  d.boneCount=16;
  u.eye.value.copy(eye).add(new T.Vector3(-.75,0,-.5));
  u.back.value.set(0,0,1);
  u.nearCar.value[0].set(eye.x+1,200,eye.z+7,.75);
  u.carTint.value[0].set(1,0,0,1.5);
  d.instance(mesh,mesh.geometry,mesh.material,0,eye);
  assert.equal(d.instances[27],17);
  assert.deepEqual([...d.instances.slice(16,19)],[-.75,0,-.5]);
  assert.deepEqual([...d.instances.slice(20,23)],[0,0,1]);
  assert.equal(d.instances[36],1);
  assert.equal(d.boneCount,48);
  assert.deepEqual([...d.bones.slice(16,20)],[1,-1,7,.75]);
  assert.deepEqual([...d.bones.slice(32,36)],[1,0,0,1.5]);
});

test('cloned crowd tiles keep separate UV transforms and a single WebGPU image',async()=>{
  const {Textures}=await import('../js/webgpu/textures.js');
  const textures=Object.create(Textures.prototype), atlas=new T.Texture();
  const tiles=[atlas.clone(),atlas.clone()];
  const seen=new Set();
  textures.map=(_,map)=>{seen.add(map);return map;};
  for (const [i,tile] of tiles.entries()) {
    tile.sharedAtlas=atlas;
    tile.offset.x=i*.5;
    tile.repeat.x=.5;
    tile.updateMatrix();
    assert.equal(textures.surface(null,tile,null),atlas);
  }
  assert.equal(seen.size,1);
  assert.notEqual(tiles[0].matrix.elements[6],tiles[1].matrix.elements[6]);
});

test('photo strips publish only once after the last row, including a partial final strip',async t=>{
  const {Textures}=await import('../js/webgpu/textures.js');
  const previous=globalThis.OffscreenCanvas;
  t.after(()=>{if(previous)globalThis.OffscreenCanvas=previous;else delete globalThis.OffscreenCanvas;});
  globalThis.OffscreenCanvas=class {
    constructor(width,height){Object.assign(this,{width,height});}
    getContext(){return {canvas:this,drawImage(){},getImageData(){return {data:[]};}};}
  };
  const writes=[], map=new T.Texture({width:2400,height:2400}), cache=new ResourceCache();
  let mips=0;
  const textures=Object.assign(Object.create(Textures.prototype),{
    create:()=>({destroy(){}}),group:()=>({}),mips:{generate(){mips++;}},
    device:{queue:{writeTexture({origin},data,layout,size){writes.push([origin[1],size[1]]);}}},
  });
  let end=0;
  while (!textures.stagePhoto(cache,map)) {
    assert.ok(writes.length<=12);
    assert.equal(cache.get(map).group,undefined);
    assert.equal(mips,0);
  }
  for(const [offset,height] of writes){
    assert.equal(offset,end);
    assert.ok(height*2400<=524288);
    end+=height;
  }
  assert.equal(end,2400);
  assert.ok(cache.get(map).group);
  assert.ok(textures.stagePhoto(cache,map));
  assert.equal(mips,1);
  cache.dispose();
});

test('spruce boughs retain the stem and do not modify the source mesh',async()=>{
  const {nearModel}=await import('../js/treemodels.js');
  const {spruceBoughs}=await import('../js/webgpu/spruce.js');
  const {SP}=await import('../js/treeshapes.js');
  for(const variant of [0,1]){
    const src=nearModel(SP.SPRUCE,variant);
    const tree=spruceBoughs(src);
    assert.equal(spruceBoughs(src),tree);
    const stem=src.attributes.position.array.slice(src.userData.spruce.stem*3);
    assert.deepEqual(tree.attributes.position.array.slice(0,stem.length),stem);
    assert.ok(tree.attributes.uv1.array.some(n=>n< -1.5));
    assert.ok(tree.index.array.every(i=>i<tree.attributes.position.count));
    assert.ok(tree.attributes.normal.array.every(Number.isFinite));
    assert.equal(src.attributes.uv1,undefined);
  }
});

test('woodland placement follows the forest mask and keeps anchors stable across weather changes',async t=>{
  const {woodlandUniforms:u}=await import('../js/forest-litter.js');
  const old=u.uWoodMask.value, before=u.uWoodCentre.value.clone();
  t.after(()=>{u.uWoodCentre.value.copy(before);u.uWoodMask.value=old;});
  u.uWoodCentre.value.set(0,0,1/64);
  const bytes=new Uint8Array(64*64).fill(255);
  const mask=u.uWoodMask.value=new T.DataTexture(bytes,64,64,T.RedFormat);
  const w=new SceneDraws().woodland;
  const world={terrain:{heightAt:()=>0},trunks:{visitTrees(x,z,r,visit){
    for(let i=-3;i<=3;i++)for(let j=-3;j<=3;j++)visit(i*3,j*3,.27,0,5,i*3+.4,j*3);
  }}};
  const go=(rain,x=0)=>w.update(world,new T.Vector3(x,1,0),{count:49,disc:{version:2}},{},{snow:0,rain},{nightK:0});
  go(0);
  assert.ok(w.meshes.every(m=>m.count>0 && m.count<=m.instanceMatrix.count));
  const [cap,,,bugs]=w.meshes;
  const placement=cap.instanceMatrix.array.slice();
  const version=cap.instanceMatrix.version;
  go(0,.15);
  assert.equal(cap.instanceMatrix.version,version);
  go(1);
  assert.equal(bugs.count,0);
  assert.deepEqual(cap.instanceMatrix.array,placement);
  bytes.fill(0);mask.needsUpdate=true;
  go(0);
  assert.equal(w.strength,0);
  assert.ok(w.meshes.every(m=>m.count===0));
});


test('winter changes cached distant trees even without camera motion and preserves conifers',async t=>{
  const {distantTree,packGrove,groveValid}=await import('../js/webgpu/trees.js');
  const {TREE_U}=await import('../js/treeshader.js');
  const near=TREE_U.uTreeNear.value, backup=near.clone();
  t.after(()=>near.copy(backup));
  near.set(0,0,15,25);
  const out=new Float32Array(2*STRIDE);
  out[12]=80;
  out[STRIDE+12]=81;
  out[STRIDE+16]=1/255;
  out[STRIDE+18]=2/255; // packed species 6, spruce
  const record={};
  assert.equal(packGrove(out,STRIDE,2,new T.Vector3(),record,true),2);
  assert.equal(out[29],2);
  assert.equal(out[STRIDE+29],1);
  assert.equal(groveValid(record,true),true);
  assert.equal(groveValid(record,false),false);
  assert.notEqual(distantTree(true),distantTree(false));
  assert.ok(distantTree(true).attributes.uv.array.some(v=>v===2));
});

test('a seated portrait becomes visible only after its current generation has arrived',async t=>{
  const {seatImages}=await import('../js/characters/seatrows.js');
  const {SeatImages}=await import('../js/webgpu/seats.js');
  const seats=new SeatImages();
  const old=seatImages.revisions[3];
  t.after(()=>seatImages.revisions[3]=old);
  seatImages.revisions[3]=2;
  assert.equal(seats.row(-1),-1);
  assert.equal(seats.row(3),-2);
  assert.equal(seats.requested,8);
  seats.seen[3]=2;
  assert.equal(seats.row(3),3);
  seatImages.revisions[3]++;
  assert.equal(seats.row(3),-2);
});

test('a local pose updates before the first skinned draw, after boarding and after a body swap',t=>{
  const old=globalThis.GPUBufferUsage;
  t.after(()=>{if(old===undefined)delete globalThis.GPUBufferUsage;else globalThis.GPUBufferUsage=old;});
  globalThis.GPUBufferUsage={VERTEX:1,COPY_DST:2,STORAGE:4,INDEX:8};
  const device={createBuffer:({size})=>({size,destroy(){}}),queue:{writeBuffer(){}}};
  const scene=new T.Scene(), camera=new T.PerspectiveCamera(), renderer={info:{render:{frame:5}}};
  const cache=new ResourceCache(), draws=new SceneDraws();
  const frame={scene,renderer,camera,settings:{},sky:{},climate:{}};
  let calls=0;
  function actor() {
    const mesh=new T.Group();
    scene.add(mesh);
    const geo=new T.BoxGeometry();
    geo.setAttribute('skinIndex',new T.Uint8BufferAttribute(new Uint8Array(geo.attributes.position.count*4),4));
    const sk=new T.Skeleton([new T.Bone()]);
    sk.update=()=>{};
    const cluster=new T.SkinnedMesh(geo,new T.MeshStandardMaterial());
    const sleeve=new T.SkinnedMesh(geo,cluster.material);
    for(const obj of [sleeve,cluster]){
      obj.bind(sk,new T.Matrix4());
      obj.bindMode='detached';
      obj.frustumCulled=false;
      mesh.add(obj);
    }
    cluster.onBeforeRender=r=>{
      calls++;
      new T.Matrix4().makeTranslation(0,r.info.render.frame,0).toArray(sk.boneMatrices);
    };
    return {mesh,_cit:{parts:{cluster}}};
  }
  frame.player=actor();
  for(let i=0;i<5;i++){
    if(i===3){scene.remove(frame.player.mesh);frame.player=actor();}
    frame.player.mesh.visible=i!==1;
    draws.prepare(frame,cache,device);
    if(i===1){assert.equal(draws.boneCount,0);continue;}
    assert.equal(draws.boneCount,32);
    assert.deepEqual([draws.bones[13],draws.bones[29]],[6+i,6+i]);
  }
  assert.equal(calls,4);
  cache.dispose();
});

test('midnight cloud opacity survives while its linear radiance falls below the zenith',async()=>{
  const {Clouds}=await import('../js/clouds.js');
  const clouds=new Clouds(new T.Scene(),'medium'), camera=new T.PerspectiveCamera(65,1,.1,12000);
  clouds.update(0,camera,new T.Vector3(.2,-.8,.4),1);
  const g=clouds.mesh.geometry;
  assert.ok(g.instanceCount>0);
  for(let i=0;i<g.instanceCount;i++) {
    const c=g.attributes.iCol;
    assert.ok(c.getW(i)>0);
    assert.ok(c.getX(i)<.0008 && c.getY(i)<.0013 && c.getZ(i)<.0026);
  }
  clouds.mesh.geometry.dispose();
  clouds.tex.dispose();
  clouds.mat.dispose();
});

test('night light grid follows the rear lenses, brake state and the next empty frame',async()=>{
  const {nearby,frameSize}=await import('../js/webgpu/lighting.js');
  const data=new Float32Array(frameSize), eye=new T.Vector3();
  const pools={_on:1,pools:{visible:false},beams:{visible:false}};
  const lamp={x:.64,y:.73,z:2.1,dx:0,dz:1,brake:0};
  assert.equal(nearby(data,pools,eye,[lamp]),1);
  const running=data[84];
  assert.ok(running>0 && data[91]<0);
  assert.equal(data[400+8*16+8],1);
  nearby(data,pools,eye,[{...lamp,brake:1}]);
  assert.ok(data[84]>running);
  assert.equal(nearby(data,pools,eye,[]),0);
  assert.equal(data[400+8*16+8],0);
});

test('snow tracks retain their own clock and birth time through vertex packing',()=>{
  const g=new T.PlaneGeometry(1,1);
  g.setAttribute('laid',new T.Float32BufferAttribute([1,1,2,2],1));
  const m=new T.MeshStandardMaterial(), mesh=new T.Mesh(g,m);
  const out=packVertices(g.attributes);
  assert.deepEqual([out[3],out[15],out[27],out[39]],[1,1,2,2]);
  const d=new SceneDraws();
  mesh.userData.rutClock={value:36};
  d.count=0;
  d.instance(mesh,g,m,0,new T.Vector3());
  assert.equal(d.instances[27],25);
  assert.equal(d.instances[36],36);
});


test('distant lights reuse the city plan, refresh on upload and disappear with the source',async t=>{
  const {cityPoints,packCityLights}=await import('../js/webgpu/distant-lights.js');
  const old=globalThis.GPUBufferUsage;
  t.after(()=>{if(old===undefined)delete globalThis.GPUBufferUsage;else globalThis.GPUBufferUsage=old;});
  globalThis.GPUBufferUsage={VERTEX:1,COPY_DST:2};
  let writes=0,freed=0;
  const device={createBuffer:({size})=>({size,destroy(){freed++;}}),queue:{writeBuffer(){writes++;}}};
  const scene=new T.Scene(),camera=new T.PerspectiveCamera();
  const lamp=new T.InstancedMesh(new T.PlaneGeometry(),new T.ShaderMaterial(),2);
  lamp.setMatrixAt(0,new T.Matrix4().makeTranslation(111,231,-320));
  lamp.setColorAt(0,new T.Color(1,.5,.25));
  lamp.count=1;
  lamp.material.uniforms={uNear:{value:430},uRange:{value:3600},uSize:{value:.5},uOn:{value:.5},uLevel:{value:.75}};
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute([230,244,3324, 0,0,0],3));
  geo.setAttribute('color',new T.Float32BufferAttribute([1,.75,.5, 0,0,0],3));
  geo.setDrawRange(0,1);
  const land=new T.Points(geo,new T.ShaderMaterial());
  land.name='far-land-lights';
  land.material.uniforms={uEdge:{value:new T.Vector4(120,240,600,720)},uWall:{value:new T.Vector2(3100,5000)},uNight:{value:.75}};
  scene.add(lamp,land);
  const cache=new ResourceCache(),draws=new SceneDraws();
  const frame={scene,camera,renderer:{info:{render:{frame:0}}},settings:{},sky:{},climate:{},lightPools:{far:{mesh:lamp}}};
  draws.prepare(frame,cache,device);
  assert.equal(draws.cityLights[1],lamp);
  assert.equal(draws.cityLights[2],land);
  assert.equal(draws.opaque.length,0);
  const u=new Float32Array(16);
  packCityLights(u,0,draws.cityLights);
  assert.deepEqual([...u.slice(4)],[430,3600,.5,.375,120,240,600,720,3100,5000,.75,0]);
  assert.deepEqual([...cityPoints(cache,device,lamp,1).data],[111,231,-320,1,1,.5,.25]);
  assert.deepEqual([...cityPoints(cache,device,land,2).data],[230,244,3324,2,1,.75,.5]);
  camera.position.set(1,2,3);
  cityPoints(cache,device,lamp,1);
  cityPoints(cache,device,land,2);
  assert.equal(writes,2);
  geo.attributes.position.setZ(0,5100);
  geo.attributes.position.needsUpdate=true;
  assert.equal(cityPoints(cache,device,land,2).data[2],5100);
  assert.equal(writes,3);
  land.visible=lamp.visible=false;
  draws.prepare(frame,cache,device);
  assert.equal(draws.cityLights.length,0);
  cache.dispose();
  assert.equal(freed,2);
});

test('both renderers project short dry-day shadows in camera space and clear stale sunlight',async()=>{
  const {contactSun}=await import('../js/day-contact.js');
  const camera=new T.PerspectiveCamera();
  camera.rotation.y=Math.PI/2;
  camera.updateMatrixWorld();
  const sky={sunDir:new T.Vector3(1,0,0),sunI:3.46,sun:{castShadow:true}};
  const u=new Float32Array(6).fill(-1);
  contactSun(u,1,camera,sky,true,{wet:0});
  assert.ok(Math.abs(u[1])<1e-6);
  assert.deepEqual([...u.slice(2)],[0,1,1,-1]);
  for (const [sunI,enabled,wet] of [[0,true,0],[3,false,0],[3,true,1]]) {
    u.fill(-1);
    contactSun(u,1,camera,{...sky,sunI},enabled,{wet});
    assert.deepEqual([...u],[-1,0,0,0,0,-1]);
  }
});

test('snow is the shared tyre contact field in the last terrain layer with filtered slopes',async()=>{
  const {bankTexture,weatherField}=await import('../js/weather-material.js');
  const {Textures}=await import('../js/webgpu/textures.js');
  const bank=bankTexture().image;
  const {surfaceTextures}=await import('../js/surfaces.js');
  const paving=surfaceTextures().albedo.image;
  assert.deepEqual([bank.width,bank.height],[paving.width,paving.height]);
  const writes=[];
  const tex=Object.create(Textures.prototype);
  tex.create=(w,h,srgb,layers)=>({w,h,srgb,layers});
  tex.device={queue:{writeTexture(...args){writes.push(args);}}};
  tex.mips={generate(texture){texture.filtered=true;}};
  const result=tex.layers(paving,bank);
  assert.equal(result.layers,paving.depth+1);
  assert.equal(result.filtered,true);
  assert.deepEqual(writes[1][0].origin,[0,0,paving.depth]);
  assert.equal(writes[1][1],bank.data);
  for (let i=0;i<4;i++) assert.equal(weatherField(7.5/bank.width,11.5/bank.height,i),
    bank.data[(11*bank.width+7)*4+i]/255);
});

test('the roof atlas belongs only to facade draws and keeps every style after packing',async t=>{
  const {ROOF_STYLES,roofPin,roofIndex,ATLAS_N,ATLAS_M,ROOF_ROWS}=await import('../js/typologycells.js');
  const {frameSize,roofOffset}=await import('../js/webgpu/lighting.js');
  assert.equal(roofOffset+32,frameSize);
  const old=globalThis.GPUBufferUsage;
  t.after(()=>{if(old===undefined)delete globalThis.GPUBufferUsage;else globalThis.GPUBufferUsage=old;});
  globalThis.GPUBufferUsage={VERTEX:1,COPY_DST:2,STORAGE:4,INDEX:8};
  const device={createBuffer:({size})=>({size,destroy(){}}),queue:{writeBuffer(){}}};
  const cache=new ResourceCache(), draws=new SceneDraws();
  const camera=new T.PerspectiveCamera();
  draws.count=0;
  for (const style of Object.keys(ROOF_STYLES)) {
    const [u,v]=roofPin(style);
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute([0,0,0,1,0,0,0,0,1],3));
    geo.setAttribute('uv',new T.Uint16BufferAttribute(Array(3).fill([u,v]).flat().map(x=>Math.round(x*65535)),2,true));
    geo.setAttribute('uv1',geo.attributes.uv);
    geo.setAttribute('color',new T.Uint8BufferAttribute(new Uint8Array(9),3,true));
    const mat=new T.MeshLambertMaterial({vertexColors:true});
    const mesh=new T.Mesh(geo,mat);
    const packed=packVertices(geo.attributes);
    const id=Math.floor(packed[6]*ATLAS_N)-1+5*Math.floor((1-packed[7])*ATLAS_M*ROOF_ROWS);
    assert.equal(id,roofIndex(style));
    assert.ok(id>=0 && id<16);
    for(const mode of ['atc-facade-homes-clay-v2','atc-landmark-test']){
      mat.customProgramCacheKey=()=>mode;
      draws.collect(device,cache,mesh,geo,mat,null,camera,true,false);
      assert.equal(draws.opaque.at(-1).facade,mode.startsWith('atc-facade-'));
    }
    geo.dispose();
    mat.dispose();
  }
  cache.dispose();
});
