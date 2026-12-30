import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register(new URL('./three-alias.mjs', import.meta.url));
const { Group, Texture, Mesh, BufferGeometry, BufferAttribute } = await import('three');
const { ResourceCache } = await import('../js/webgpu/geometry.js');
const { MobileDrive } = await import('../js/webgpu/mobile-drive.js');
const { fleets } = await import('../js/driver-pose/wheel.js');

function fixture() {
  const cache = new ResourceCache(), drive = new MobileDrive(), writes = [];
  const root = new Group(), shell = new Group(), cell = new Group();
  new Group().add(root);
  root.position.set(788,0,-484);
  shell.name = 'Plášť';
  root.add(shell);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position',new BufferAttribute(new Float32Array(300003),3));
  shell.add(new Mesh(geometry));
  const atlas = new Texture(), a = new Texture(), b = new Texture(), spare = new Texture();
  for (const map of [a,a,b,spare]) {
    const sign = new Mesh();
    sign.material.name = 'wordmarks';
    sign.material.map = map;
    cell.add(sign);
  }
  const car = {x:22,z:-113,speed:0,heading:-Math.PI/4,ignition:'cranking'};
  const frame = {player:{inCar:car},world:{
    interiors:{palac:{k:{root,atlas:{texture:atlas}}}}, built:new Map([['0,-1',null],['2,-3',cell]]),
  }};
  const gpu = {cache, textures:{ map(cache,source) {
    writes.push([cache.frame,source]);
    cache.get(source).texture = {destroy(){}};
  }}, device:{ createBuffer({size}) {
    writes.push([cache.frame,geometry]);
    return {size,mapState:'mapped',getMappedRange:()=>new ArrayBuffer(size),unmap(){},destroy(){}};
  }}};
  const draw = n => {
    for (let i=0;i<n;i++) {
      cache.advance();
      drive.advance(gpu,frame);
    }
  };
  return {draw,frame,cache,writes,car,root,atlas,geometry,a,b,spare};
}

test('departure spreads uploads over starter frames and normal eviction resumes',t=>{
  const prev = globalThis.GPUBufferUsage;
  globalThis.GPUBufferUsage = {VERTEX:1,COPY_DST:2};
  t.after(()=>{globalThis.GPUBufferUsage=prev;});
  const {draw,cache,writes,car,atlas,geometry,a,b,spare}=fixture();
  draw(18);
  assert.deepEqual(writes,[[2,atlas],[7,geometry],[12,a],[17,b]]);
  assert.ok(!cache.items.has(spare));
  car.ignition='running';
  draw(180);
  assert.equal(writes.length,4);
  assert.equal(cache.items.size,0);
});

test('a live upload, a disposed mesh, an exit and a film never trigger duplicate uploads',()=>{
  const {draw,frame,cache,writes,geometry,atlas,a,b}=fixture();
  frame.opening=true;
  draw(20);
  assert.equal(cache.items.size,0);
  frame.opening=false;
  draw(1);
  cache.get(atlas).texture={destroy(){}};
  geometry.dispose();
  draw(3);
  assert.deepEqual(writes,[[24,a]]);
  frame.player.inCar=null;
  draw(12);
  assert.ok(!cache.items.has(geometry));
  assert.ok(!cache.items.get(b).texture);
});

test('no preparation outside the station, during motion or on an idle engine',()=>{
  for (const changes of [{x:600},{speed:4},{heading:Math.PI/2},{ignition:'off'}]) {
    const {draw,cache,car}=fixture();
    Object.assign(car,changes);
    draw(30);
    assert.equal(cache.items.size,0);
  }
});

test('a turn into the lane prepares only resident prints in the forward field of view',()=>{
  const {draw,frame,cache,writes,car,geometry,atlas,a,b}=fixture();
  for (const map of [atlas,a,b]) cache.get(map).texture={destroy(){}};
  cache.get(geometry).vertices={destroy(){}};
  const scene=frame.scene=new Group();
  frame.camera={projectionMatrix:{elements:[1]}};
  const vehicle=(name,x,z)=>{
    const mesh=new Group(), panel=new Mesh();
    panel.name=name;
    panel.material.map=new Texture();
    if (name==='Transit print') mesh.userData.fleetIndex=0;
    mesh.add(panel);
    scene.add(mesh);
    return {mesh,x,z,_cop:name==='patrol-markings',map:panel.material.map};
  };
  const behind=vehicle('Transit print',car.x-55,car.z+55);
  const hidden=vehicle('patrol-markings',car.x+8,car.z-9);
  hidden.mesh.visible=false;
  const bus=vehicle('Transit print',car.x+12,car.z-10);
  const patrol=vehicle('patrol-markings',car.x+11,car.z-15);
  fleets.set(scene,[behind,hidden,bus,patrol]);
  const brand=new Texture(), sign=new Texture(), front=new Group();
  frame.world.interiors.palac.k.materials={brand:{map:brand}};
  sign.isCanvasTexture=true;
  Object.defineProperty(sign,'image',{get(){assert.fail('premature paint');}});
  const board=new Mesh();
  board.material.map=sign;
  front.add(board);
  front.position.set(car.x+12,0,car.z-7);
  scene.add(front);
  frame.world.clubs={sites:[{front}]};
  draw(1);
  assert.equal(writes.length,0);
  assert.ok(!cache.items.has(behind.map) && !cache.items.has(hidden.map));
  patrol.map.dispose();
  draw(20);
  assert.deepEqual(writes.map(r=>r[1]),[brand,bus.map,sign]);
  assert.equal(new Set(writes.map(r=>r[0])).size,writes.length);
});
