import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import './car-canvas.mjs';

register(new URL('./three-alias.mjs',import.meta.url));
const T = await import('three');
const { installDummies } = await import('../js/characters/dummy.js');
const { Player } = await import('../js/player.js');
const { makeCarMesh, seatAnchor, kindOf } = await import('../js/vehicles.js');
const { doorSpec, DOOR_MAX } = await import('../js/cardoor.js');
const { gripFrame } = await import('../js/driver-pose/wheel.js');
const { seatX, SIT_DROP } = await import('../js/seating.js');
installDummies();

function setup(kind, seat) {
  const scene=new T.Scene(), mesh=makeCarMesh(0x2061aa,kind).group;
  const car={kind,mesh,wid:kindOf(kind).wid,x:12,y:3,z:-7,heading:.87,seats:[],color:0x2061aa};
  scene.add(mesh);
  mesh.position.set(car.x,car.y,car.z);
  mesh.rotation.y=car.heading;
  const d=doorSpec(kind,seat);
  const pos=mesh.localToWorld(new T.Vector3(d.stand.x,.02,d.stand.z));
  const p=new Player(scene,pos.x,pos.z,car.heading,'door:1');
  p.y=pos.y;
  const world={collide:()=>false, supportY:()=>pos.y, carHulls:()=>[]};
  const input={moveX:0,moveZ:0,keys:new Set()};
  const events=[];
  const onShut=()=>events.push('shut');
  const board=options=>p.boardVehicle(car,seat,{onDoor:()=>events.push('door'),
    onSeated:()=>events.push('seated'),onCancel:()=>events.push('cancel'),onShut,...options});
  const exit=options=>p.beginExit({onOut:()=>events.push('out'),onShut,...options});
  function step(dt=1/60) {
    p.update(dt,{world,input,camYaw:0});
    assert.ok(p._cit.pose().every(Number.isFinite));
    assert.ok(p.mesh.position.toArray().every(Number.isFinite));
    assert.ok(!car._door || (car._door.k>0 && car._door.k<=1));
  }
  function until(fn) {
    for(let i=0;i<240;i++) { if(fn())return; step(); }
    assert.fail('transition did not finish');
  }
  return {p,car,scene,events,d,board,exit,step,until,input};
}

function stepOutside(seat=0,kind='octavia',moving=false) {
  const ride=setup(kind,seat);
  const {p,car,board,exit,until,input,events}=ride;
  assert.ok(board());
  until(()=>p.inCar && !p.doorAnim);
  events.length=0;
  assert.ok(exit({voluntary:true}));
  if(moving) input.moveZ=-1;
  until(()=>!p.exiting);
  assert.equal(car._door.k,1);
  assert.deepEqual(events,['out']);
  return ride;
}

for (const seat of [0,1]) for (const hz of [20,60,120]) {
  test('stationary exit, seat '+seat+' at '+hz+' Hz waits 300 ms from landing and slams once',t=>{
    // The animation resolver cross-fades on the presentation clock.
    let ms=0;
    t.mock.method(performance,'now',()=>ms);
    const {p,car,d,step,events}=stepOutside(seat);
    const {x,z}=p.pos, leaf=car._door;
    for(let i=0;i<.3*hz;i++) {
      ms+=1000/hz;
      step(1/hz);
      assert.equal(leaf.k,1);
      assert.equal(p.doorCar,car);
      assert.deepEqual(events,['out']);
    }
    const wrist=p._cit.joints()[d.side<0?'handL':'handR'];
    const edge=leaf.pivot.children[0].localToWorld(new T.Vector3(d.handle.x,d.yBelt+.026,d.zB+.015));
    assert.ok(wrist.distanceTo(edge)<.19,'hand to door edge '+wrist.distanceTo(edge));
    for(let i=0;i<hz;i++) {
      const before=leaf.k;
      step(1/hz);
      if(car._door) {
        assert.ok(leaf.k<before && leaf.k>0);
        assert.deepEqual(events,['out']);
      }
    }
    assert.deepEqual(p.pos,{x,z});
    assert.equal(p.doorCar,null);
    assert.equal(car._door,null);
    assert.deepEqual(events,['out','shut']);
  });
}

test('walking out and later stopping leaves the same door and cabin open until re-entry',()=>{
  const {p,car,step,until,input,board,events}=stepOutside(0,'octavia',true);
  const leaf=car._door, cabin=car.mesh.userData.cabin;
  const z=p.pos.z;
  step();
  assert.equal(p.doorAnim,null);
  assert.equal(p.doorCar,null);
  for(let i=0;i<135;i++) step();
  input.moveZ=0;
  for(let i=0;i<120;i++) step();
  assert.ok(p.pos.z<z-3 && p.speed===0);
  assert.equal(car._door,leaf);
  assert.equal(leaf.k,1);
  assert.equal(car.mesh.userData.cabin,cabin);
  assert.deepEqual(events,['out']);
  assert.ok(board());
  until(()=>p.inCar && !p.doorAnim);
  assert.equal(car._door,null);
  assert.deepEqual(events,['out','seated','shut']);
});

test('one small stick movement just before the deadline cancels permanently, despawn frees the door',()=>{
  const {p,car,step,input,events}=stepOutside(1,'roadster');
  for(let i=0;i<17;i++) step();
  input.moveX=.12;
  step();
  input.moveX=0;
  for(let i=0;i<60;i++) step();
  assert.equal(p.doorAnim,null);
  assert.equal(car._door.k,1);
  assert.deepEqual(events,['out']);
  car.mesh.removeFromParent();
  assert.equal(car._door,null);
  assert.equal(car.mesh.userData.cabin,null);
});

test('boarding again during the pause takes over the open door without a second sound',()=>{
  const {p,car,step,board,until,events}=stepOutside();
  for(let i=0;i<12;i++) step();
  assert.ok(board());
  until(()=>p.inCar && !p.doorAnim);
  assert.equal(car._door,null);
  assert.deepEqual(events,['out','seated','shut']);
});

test('a passenger cannot slam a door from a distance when the driver pulls away',()=>{
  const {p,car,step,events}=stepOutside(1);
  car.x+=1;
  for(let i=0;i<60;i++) step();
  assert.equal(p.doorAnim,null);
  assert.equal(car._door.k,1);
  assert.deepEqual(events,['out']);
});

test('a car that stops during the exit still gives the player a choice on landing',()=>{
  const {p,car,step,board,exit,until,input,events}=setup('octavia',0);
  assert.ok(board());
  until(()=>p.inCar && !p.doorAnim);
  car.speed=1.2;
  assert.ok(exit({voluntary:true}));
  until(()=>p.exiting.phase==='out');
  car.speed=0;
  until(()=>!p.exiting);
  input.moveX=-1;
  for(let i=0;i<60;i++) step();
  assert.equal(car._door?.k,1);
  assert.deepEqual(events,['door','seated','shut','out']);
});

test('the procedural exit also lets the player leave the door open',()=>{
  const {p,car,step,board,exit,until,input,events}=setup('fabia',0);
  assert.ok(board());
  until(()=>p.inCar && !p.doorAnim);
  assert.ok(exit({voluntary:true}));
  p.exiting.motion=false;
  until(()=>!p.exiting);
  input.moveX=-1;
  step();
  input.moveX=0;
  for(let i=0;i<60;i++) step();
  assert.equal(car._door.k,1);
  assert.deepEqual(events,['door','seated','shut','out']);
});

test('after the push, walking away does not interrupt the slam',()=>{
  const {p,car,step,input,events}=stepOutside();
  for(let i=0;i<19;i++) step();
  assert.ok(car._door.k<1);
  input.moveX=1;
  for(let i=0;i<60;i++) step();
  assert.ok(p.speed>0);
  assert.equal(car._door,null);
  assert.deepEqual(events,['out','shut']);
});

for(const kind of ['octavia','roadster','picasso','silvia']) for(const seat of [0,1]) {
  test(kind+' front seat '+seat+' transfers once through the moving door',()=>{
    const {p,car,scene,events,d,board,exit,until}=setup(kind,seat);
    assert.ok(board());
    until(()=>p.boarding?.phase==='open');
    assert.ok(p.boarding.motion);
    const wrist=p._cit.joints()[d.side<0?'handL':'handR'];
    const gap=car.mesh.worldToLocal(wrist).distanceTo(new T.Vector3().copy(d.handle));
    assert.ok(gap<.16,'wrist-to-handle distance '+gap);
    until(()=>p.boarding?.phase==='enter');
    assert.equal(car._door.k,1);
    const seal=car.mesh.userData.cabin.userData.seals.geometry;
    const count=seal.userData.windowStrips[d.side];
    assert.ok(count>0);
    assert.equal(seal.drawRange.count,seal.index.count-count);
    assert.equal(seal.drawRange.start,d.side<0 ? count : 0);
    const strip=car._door.pivot.children[0].children.find(m=>m.geometry.drawRange.count===count);
    let disposed=0;
    strip.geometry.addEventListener('dispose',()=>disposed++);
    until(()=>p.inCar);
    assert.ok(car._door.k>0 && car._door.k<.75);
    const a=seatAnchor(car,seat);
    assert.deepEqual(p.mesh.position.toArray(),[seatX(a.x),a.y-SIT_DROP,a.z]);
    assert.equal(p.mesh.parent,car.mesh.userData.body);
    if(kind==='octavia') {
      const joints=p._cit.joints();
      const pivot=new T.Vector3(d.side*d.hingeX,0,d.zF);
      const pull=new T.Vector3(d.side*(d.cardX-.03),d.yBelt-.1,(d.zB+d.zF)/2+.025)
        .sub(pivot).applyAxisAngle(new T.Vector3(0,1,0),d.side*DOOR_MAX*car._door.k).add(pivot);
      const hand=car.mesh.worldToLocal(joints[d.side<0?'handL':'handR']);
      assert.ok(hand.distanceTo(pull)<.13,'inside handle '+hand.distanceTo(pull));
      if(seat===0) {
        const rim=new T.Vector3();
        gripFrame(car.mesh.userData.cabin.userData.steering,-d.side,rim,new T.Quaternion());
        const other=car.mesh.worldToLocal(joints[d.side<0?'handR':'handL']);
        assert.ok(other.distanceTo(rim)<.13,'wheel '+other.distanceTo(rim));
      }
    }
    until(()=>!p.doorAnim);
    assert.equal(car._door,null);
    assert.deepEqual(seal.drawRange,{start:0,count:Infinity});
    assert.equal(disposed,1);
    assert.ok(exit());
    const {tx,ty,tz}=p.exiting;
    until(()=>p.exiting?.phase==='out');
    assert.equal(car._door.k,1);
    until(()=>!p.exiting);
    assert.equal(p.mesh.parent,scene);
    assert.deepEqual([p.pos.x,p.y,p.pos.z],[tx,ty,tz]);
    assert.ok(car._door.k<1);
    until(()=>!p.doorAnim);
    assert.equal(car._door,null);
    assert.deepEqual(events,['door','seated','shut','out','shut']);
  });
}

test('cancel restores the approach point and a partial door never snaps open',()=>{
  for(const phase of ['open','enter']) {
    const {p,car,events,board,step,until}=setup('octavia',0);
    board();
    until(()=>p.boarding?.phase===phase && p.boarding.t>(phase==='open'?.18:.85));
    const k=car._door.k, {sx,sy,sz}=p.boarding;
    p.cancelBoarding();
    if(phase==='enter') assert.ok(car.mesh.worldToLocal(p.mesh.position.clone()).distanceTo(new T.Vector3(sx,sy,sz))<1e-6);
    step();
    assert.ok(car._door.k<=k);
    until(()=>!p.doorAnim);
    assert.equal(car.seats[0],null);
    assert.deepEqual(events,['door','cancel','shut']);
  }
});

test('immediate exit reverses a partly closing door and cancels the first slam',()=>{
  const {p,car,events,board,exit,step,until}=setup('fabia',1);
  board();
  until(()=>p.inCar && p.doorAnim.t>.2);
  const angle=car._door.k;
  exit(); step();
  assert.equal(car._door.k,angle);
  until(()=>!p.exiting && !p.doorAnim);
  assert.deepEqual(events,['door','seated','out','shut']);
});

test('a locked car stays shut and gives the seat back',()=>{
  const {p,car,events,board,until}=setup('octavia',0);
  board({locked:true,onLocked:()=>events.push('locked')});
  until(()=>!p.boarding);
  assert.equal(car.seats[0],null);
  assert.ok(!car._door);
  assert.deepEqual(events,['locked','cancel']);
});

test('driver removal keeps its original action and callback order',()=>{
  const {p,events,board,until}=setup('octavia',0);
  board({jack:true,onJack:()=>events.push('jack')});
  until(()=>p.inCar && !p.doorAnim);
  assert.deepEqual(events,['door','jack','seated','shut']);
});
