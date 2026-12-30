import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import './car-canvas.mjs';
import {RoomChanges} from '../js/room-changes.js';
import {parkMotion} from '../js/carcontrol.js';

register(new URL('./three-alias.mjs',import.meta.url));
const {Scene}=await import('three');
const {Vehicles,driveStep,carShape}=await import('../js/vehicles.js');
const {createHuntTrunk}=await import('../js/hunting/trunk.js');
const {DriverlessCars}=await import('../js/driverless.js');
const {RoomCars}=await import('../js/room-cars.js');

const flat={surfaceY:()=>({y:0,road:true}),collide:()=>false};
function garage(t,world=flat) {
  const vehicles=new Vehicles(new Scene()), parked=[], rolling=new DriverlessCars();
  t.after(()=>{for (const c of vehicles.cars) vehicles.remove(c);});
  function add(speed, x=0, kind='octavia') {
    const c=vehicles.add(kind,x,0,0,0x216060,0);
    Object.assign(c,{speed,ignition:'running',_brakeHold:true,driveLoad:1});
    parked.push(c);
    return c;
  }
  const step=(dt=1/60,room,driven)=>rolling.step(dt,world,vehicles.cars,parked,driven,()=>[...parked],room);
  function settle(hz=60,room) {
    for(let i=0;i<35*hz && rolling.active.size;i++) step(1/hz,room);
    assert.equal(rolling.active.size,0);
  }
  return {vehicles,parked,rolling,add,step,settle};
}

test('1 and 2 km/h stop smoothly in either direction, without rollback or launch on re-entry',t=>{
  for (const hz of [20,60,120]) for (const v of [0,1,2,-1,-2]) {
    const {add,rolling,step,settle}=garage(t);
    const c=add(v/3.6);
    rolling.release(c);
    step(1/hz);
    if(v) assert.ok(c.speed*v>0 && Math.abs(c.speed)<Math.abs(v/3.6) && c.z*v<0);
    settle(hz);
    assert.ok(Math.abs(c.z)<.16 && c.z*v<=0);
    assert.deepEqual([c.speed,c._lat,c.yaw,c.vGround,c.driveLoad,c._brakeHold],[0,0,0,0,0,false]);
    const at=c.z;
    for(let i=0;i<30;i++) driveStep(c,{},1/hz,flat);
    assert.equal(c.z,at);
    assert.equal(c.speed,0);
  }
});

test('grade acts in both directions, a long descent ends under braking, only one integrator per car',t=>{
  function distance(grade,sign,hz=60) {
    const world={...flat,surfaceY:(x,z)=>({y:-grade*z,road:true})};
    const {add,rolling,step,settle}=garage(t,world);
    const c=add(14*sign);
    rolling.release(c);
    for(let i=0;i<hz*3;i++) step(1/hz);
    assert.ok(c.z*sign < -20 && c.speed*sign>0);
    settle(hz);
    assert.equal(c.speed,0);
    assert.ok(Math.abs(c.y+grade*c.z)<.01);
    return -c.z*sign;
  }
  for(const sign of [-1,1]) {
    const flat=distance(0,sign);
    assert.ok(distance(.08*sign,sign)<flat);
    assert.ok(distance(-.08*sign,sign)>flat);
    assert.ok(Math.abs(distance(0,sign,20)-distance(0,sign,120))<.5);
  }
});

test('a roll uses the tyre solver, survives lateral or angular release, and hands off immediately',t=>{
  const {add,rolling,step,parked,vehicles}=garage(t);
  const a=add(20), b=add(0,30), d=add(8,50);
  b._lat=12; b.yaw=.24; b._parkKick={speed:0};
  for(const c of parked) rolling.release(c);
  step();
  assert.ok(a.z<0 && b.x>30 && b.heading>0 && d.z<0);
  assert.equal(b._parkKick,null);
  const before=[a.z,b.x,d.z];
  b.ai={}; vehicles.remove(d);
  step(1/60,null,a);
  assert.deepEqual([a.z,b.x,d.z],before);
  assert.equal(rolling.active.size,0);
  for(const flag of ['ai','proxy','sinking','pursuit','tram','rocketWreck']) {
    const c=Object.assign(add(5),{[flag]:true});
    rolling.release(c);
    assert.equal(rolling.active.has(c),false);
  }
});

test('a wall absorbs the rolling car, airborne release at zero horizontal speed still lands',t=>{
  const world={...flat,collide(p,r){if(p.z-r>=-12)return false;p.z=-12+r;return true;}};
  const {add,rolling,settle}=garage(t,world);
  const c=add(15), air=add(0,20);
  air.y=6; air.air=.3;
  rolling.release(c); rolling.release(air);
  settle();
  assert.ok(c.z>-12 && c.damage>0);
  assert.equal(air.air,0);
  assert.equal(air.y,0);
  assert.equal(c.speed,0);
});

test('the legacy trunk exception cannot open a moving Octavia or Ranger after release',t=>{
  for (const kind of ['octavia','ranger']) {
    const {add,rolling,step,settle,parked}=garage(t);
    const c=add(9,0,kind), trunk=createHuntTrunk();
    c.unlocked=true;
    const player={exiting:{veh:c},pos:{},y:0,grounded:true};
    const ctx={player,game:{},cars:parked,dt:1/60,ready:()=>!player.exiting,manifest:()=>[]};
    function atRear() {
      player.pos={x:c.x,z:c.z+carShape(kind).S.z1+.65};
      trunk.update(ctx);
      return trunk.offer(ctx);
    }
    rolling.release(c);
    trunk.update(ctx);
    step();
    player.exiting=null;
    assert.equal(atRear(),null);
    settle();
    assert.equal(atRear()?.label,kind==='ranger'?'Otevřít čelo korby':'Otevřít kufr');
  }
});

test('parked impulse and stale slide state are cleared on a stationary takeover',()=>{
  const c={speed:11,_lat:2,yaw:3,vGround:13,_parkKick:{speed:11},_brakeHold:true,ignition:'off'};
  parkMotion(c);
  assert.equal(c.ignition,'off');
  assert.equal(c._parkKick,null);
  assert.equal(c._brakeHold,false);
  assert.equal(c.speed+c._lat+c.yaw+c.vGround,0);
});

test('only the releasing peer moves the car, final park supersedes delayed samples and old park rows',t=>{
  function client(uid) {
    const g=garage(t);
    const c=g.add(0); c.parkIdx=1;
    const remotes=new Map(), changes=new RoomChanges({uid,remotes,net:{sendEvent(){}}});
    const room=new RoomCars(changes,{game:{},player:{pos:{x:0,z:0}},parked:g.parked,vehicles:g.vehicles,
      traffic:{cars:[]},ghosts:{proxies:()=>[]},driverless:g.rolling});
    return {...g,c,changes,room,remotes};
  }
  const host=client('a'),peer=client('b'),id='park|p:1';
  const c=host.c;
  c.speed=14;
  host.rolling.release(c);
  host.room.park(c);
  assert.ok(peer.changes.accept(structuredClone(host.changes.rows.get(id))));
  peer.room.tick(.05);
  for(let i=0;i<35;i++) {
    host.step(.05,host.room);
    host.room.tick(.05);
  }
  assert.ok(c.z<-18 && c.speed>0);
  const packet={state:{coast:host.room.coastPose()},lastSeen:performance.now()};
  peer.remotes.set('wrong',packet);
  peer.room.tick(.05);
  assert.equal(peer.c.z,0);
  peer.remotes.set('a',packet);
  peer.room.tick(.05);
  assert.ok(peer.c.z<-10 && peer.c.remoteCoast!=null);
  host.settle(60,host.room);
  assert.ok(peer.changes.accept(structuredClone(host.changes.rows.get(id))));
  peer.room.tick(.05);
  peer.room.tick(.05);
  assert.equal(peer.c.remoteCoast,null);
  assert.ok(Math.abs(peer.c.z-c.z)<.006);
  assert.deepEqual([peer.c.speed,peer.c.yaw,peer.c._lat],[0,0,0]);
  assert.equal(host.room.coastPose(),undefined);
});
