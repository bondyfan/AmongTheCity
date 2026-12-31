import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import {HOSPITALS} from '../js/config.js';
import {REGIONS, _setRegionForTest} from '../js/regions.js';
import {hospitalReturn, underHospitalCanopy} from '../js/hospital-pardubice/exit.js';
import {HOSPITAL_EXIT} from '../js/hospital-pardubice/site.js';
import {nx,nz} from '../js/hospital-pardubice/plan.js';
register(new URL('./three-alias.mjs',import.meta.url));
const {Player} = await import('../js/player.js');
const {Scene,PerspectiveCamera,Vector3} = await import('three');

function setup(hospital=HOSPITALS[0],fp=false) {
  const p = new Player(new Scene(),0,0,0,'patient');
  const input = {keys:new Set(), moveX:0, moveZ:0, touch:{}};
  const shot = hospitalReturn(hospital,p,input,fp);
  if (!shot) return {};
  p.heading = shot.heading;
  p.pos = {...shot.outside};
  const floor = ()=>205;
  const world = {viewChunks:3,shellChunks:0,readyFull:()=>true,
    bootProgress:()=>({built:49,total:49}), terrain:{ready:()=>true},
    city:{chunkIndex:{has:()=>true}}, supportY:floor, walkY:floor, collide:()=>false};
  shot.load.picture.host = {document:{hidden:false}};
  return {p,world,shot,input};
}

for (const dt of [.05,1/60,1/144]) test('continuous descent, clear lens, half orbit and exact gameplay handoff at '+dt,()=>{
  const {p,world,shot} = setup();
  const camera = new PerspectiveCamera(55,16/9,.5,1800);
  let prev, rotation, count=0, high=false, top=false, front=false, side=false;
  while (shot.step(dt,world)) {
    assert.ok(++count*dt<10);
    if (shot.waiting) continue;
    const eye = camera.position;
    eye.set(p.pos.x-7.5*nx,p.y+5,p.pos.z-7.5*nz);
    underHospitalCanopy(eye,p);
    camera.lookAt(p.pos.x,p.y+1.5,p.pos.z);
    const boom=eye.clone(), normal=camera.quaternion.clone();
    shot.frame(camera);
    shot.load.present({},false);
    const {door} = HOSPITAL_EXIT;
    const depth=(eye.x-door.x)*nx+(eye.z-door.z)*nz;
    const ahead=(eye.x-p.pos.x)*nx+(eye.z-p.pos.z)*nz;
    const height=eye.y-p.y;
    assert.ok(depth > .5 && (depth > 5.2 || height < 2.7),'canopy clearance');
    if (prev) {
      assert.ok(prev.distanceTo(eye) < dt*105,'position continuity');
      assert.ok(rotation.angleTo(camera.quaternion) < dt*3.4,'heading continuity');
    }
    prev=eye.clone(); rotation=camera.quaternion.clone();
    if (height>112) high=true;
    if (camera.getWorldDirection(new Vector3()).y < -.999999 && Math.abs(ahead)<.001) {
      assert.ok(high && p.speed===0 && p.grounded);
      top=true;
    }
    if (ahead>5 && height<1.7) {assert.ok(top);front=true;}
    if (height<2 && Math.abs(ahead)<.22) {assert.ok(front);side=true;}
    if (eye.distanceTo(boom)<.00001 && normal.angleTo(camera.quaternion)<.00001) {
      assert.ok(side);
      assert.equal(shot.step(dt,world),false);
      assert.equal(shot.step(dt,world),false);
      assert.ok(p.walkT>8);
      p.dispose();
      return;
    }
  }
  assert.fail('follow camera not reached');
});

test('a late tile, ground rebuild or unfinished GPU submission keeps the whole descent covered',async()=>{
  const {p,world,shot}=setup();
  const {load} = shot;
  const tile={tx:0,tz:0,state:1};
  world.city={tile:4800,manifestTiles:[tile]};
  for(let i=0;i<240;i++) assert.ok(shot.step(.05,world));
  assert.ok(shot.waiting && p.walkT===0);
  tile.state=2;
  tile.loading=Promise.resolve();
  world.city.tilesNear=()=>[tile];
  assert.ok(shot.step(.05,world) && shot.waiting);
  tile.loading=null;
  world.ground={_pending:new Set(['0,0'])};
  assert.ok(shot.step(.05,world) && shot.waiting);
  world.ground._pending.clear();
  world.readyFull=()=>false;
  assert.ok(shot.step(.05,world) && shot.waiting);
  world.readyFull=()=>true;
  for(let i=0;i<250;i++) assert.ok(shot.step(.05,world,false));
  assert.ok(shot.waiting && p.walkT===0);
  assert.ok(shot.step(.05,world) && !shot.waiting);
  const gpu={active:'webgpu',backend:{canvas:{isConnected:true},pending:[Promise.resolve()]}};
  load.present(gpu,true);
  world.bootProgress=()=>({built:48,total:49});
  assert.ok(shot.step(.05,world) && shot.waiting);
  await Promise.resolve();
  world.bootProgress=()=>({built:49,total:49});
  const next=Promise.withResolvers();
  gpu.backend.pending=[next.promise];
  for(let i=0;i<30;i++) {
    assert.ok(shot.step(.05,world));
    load.present(gpu,true);
    assert.ok(!load.revealed && load.percent===99 && p.walkT===0);
    assert.deepEqual(p.pos,HOSPITAL_EXIT.door);
  }
  next.resolve();
  await next.promise;
  load.present(gpu,true);
  assert.ok(load.revealed && load.percent===100);
  const position={...p.pos};
  for(let i=0;i<200;i++) assert.ok(shot.step(.05,world,false));
  assert.deepEqual(p.pos,position);
  const camera = new PerspectiveCamera();
  let peak=0,steps=0;
  while(shot.step(.05,world)) {
    assert.ok(++steps<260);
    if (shot.waiting) continue;
    camera.position.set(p.pos.x-4*nx,p.y+2,p.pos.z-4*nz);
    shot.frame(camera);
    peak=Math.max(peak,camera.position.y-p.y);
  }
  assert.ok(peak>125 && p.walkT>8);
  p.dispose();
});

test('a skip during GPU submission needs its own view and a new injury cancels the return',async()=>{
  const {p,world,shot}=setup(HOSPITALS[0],true);
  const gpu={active:'webgpu',backend:{canvas:{isConnected:true},pending:[Promise.resolve()]}};
  assert.ok(shot.step(.05,world));
  shot.load.present(gpu,true);
  await Promise.resolve();
  shot.skip();
  assert.ok(shot.step(.05,world));
  assert.deepEqual(p.pos,HOSPITAL_EXIT.outside);
  shot.load.present(gpu,true);
  assert.ok(!shot.load.revealed && shot.firstPerson===1);
  p.lieDown();
  assert.equal(shot.step(.05,world),false);
  p.dispose();
});

test('skip while loading or in orbit uses a safe point and cancels jump',()=>{
  for(const time of [0,2,7.5,9.5]) {
    const {p,world,shot,input}=setup(HOSPITALS[0],true);
    for(let i=0;i<time*20;i++) {
      assert.ok(shot.step(.05,world));
      shot.load.present({},false);
    }
    if (!time) {
      world.terrain.ready=()=>false;
      shot.skip();
      for (let i=0;i<240;i++) assert.ok(shot.step(.05,world) && shot.waiting);
      world.terrain.ready=()=>true;
      assert.ok(shot.step(.05,world) && !shot.load.revealed);
      assert.deepEqual(p.pos,HOSPITAL_EXIT.outside);
      shot.load.present({},false);
    } else input.keys.add('Space');
    assert.equal(shot.step(.05,world),false);
    assert.deepEqual(p.pos,HOSPITAL_EXIT.outside);
    assert.ok(!input.keys.has('Space') && p.grounded && p.speed===0);
    p.dispose();
  }
});

test('other hospitals stay at the local point, services and unrelated transfers have no shot',()=>{
  try {
    assert.equal(setup({name:'Odpočívka',x:10,z:52}).shot,undefined);
    for(const id of ['cz','mahe','be-liege','us-cape']) {
      _setRegionForTest(id);
      for(const h of REGIONS[id].hospitals??[HOSPITALS[1]]) {
        const {p,world,shot}=setup(h,true);
        if(id==='us-cape') {assert.equal(shot,undefined); continue;}
        assert.ok(!shot.parking);
        let frames=0;
        while(shot.step(.05,world)) {
          shot.load.present({},false);
          assert.ok(++frames<210);
          assert.equal(p.pos.x,h.x);
          assert.equal(p.pos.z,h.z);
        }
        assert.ok(frames>185 && shot.firstPerson>.999);
        p.dispose();
      }
    }
  } finally { _setRegionForTest(null); }
});
