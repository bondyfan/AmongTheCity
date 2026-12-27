import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import './car-canvas.mjs';
import { Room } from '../server-city/room.js';
import { seatLook, poseSeatLook } from '../js/seat-look.js';
import { Armory } from '../js/armory.js';
register(new URL('./three-alias.mjs',import.meta.url));
const T=await import('three');
const { installDummies }=await import('../js/characters/dummy.js');
const people=installDummies();
const { seatedBody }=await import('../js/characters/seated.js');
const { passengerActions, passengerPose, passengerRide, showPassengerWeapon }=await import('../js/driver-pose/passenger.js');
const { validPassengerShot }=await import('../js/room-pvp.js');
const { Vehicles, seatAnchor, eyeAnchor, cabinSpec, attachCabin, detachCabin }=await import('../js/vehicles.js');
const { StreetCrew }=await import('../js/driver-pose/crew.js');
const { setDriver }=await import('../js/cardoor.js');
const { Helicopter, seatAnchor:heliSeat }=await import('../js/helicopter.js');
const { PlayerBikes }=await import('../js/playerbike.js');
const { sitBehind }=await import('../js/motocross/passenger.js');
const { trackBikes }=await import('../js/bike-spawn.js');
const { Hands }=await import('../js/handguns.js');
const { FootCombat }=await import('../js/foot-combat.js');
const { FirstPerson }=await import('../js/first-person/view.js');
const dt=1/60;

test('first-person head turns travel through real room states, including yaw wrap and return to neutral',async t=>{
  const a=await import('../js/netcity.js?eyesA'), b=await import('../js/netcity.js?eyesB');
  a.CityNetWS._connect=b.CityNetWS._connect=async()=>{};
  const admission={ticket:'local',character:{look:'1-m01-m01'}};
  const sender=await a.connectCity('A',admission), receiver=await b.connectCity('B',admission);
  t.after(()=>{sender.dispose();receiver.dispose()});
  receiver._scene=new T.Scene();
  const room=new Room('look','realistic',0);
  const player={baseUid:'a',pos:{x:1,z:2},y:1,walkT:0,heading:3.1,seat:0,
    inCar:{kind:'octavia',x:1,z:2,heading:3.1}};
  let state;
  room.restore('a:tab',{player:{ap:'1-m01-m01',nm:'A'}},null,1,true);
  room.restore('b:tab',{readyState:1,send:raw=>{state=JSON.parse(raw).state}},null,2,false);
  sender.net.sendState=s=>room.onState('a:tab',s);
  const send=look=>{
    sender._sendState({player,seatLook:look});
    receiver._peerState('a:tab',state);
    receiver._updateRemotes(dt,{});
    return receiver.remotes.get('a:tab');
  };
  const r=send(), j=r.cit.parts;
  const base=j.head.quaternion.clone(), arm=j.armL.quaternion.clone(), yaw=r.h;
  const look=seatLook(player,true,-2.2,-.33);
  assert.deepEqual(look,[98,-33]);
  send(look);
  assert.deepEqual(state.veh.look,look);
  assert.ok(r.seatLook.yaw>0 && r.seatLook.yaw<.98);
  for(let i=0;i<28;i++) receiver._updateRemotes(dt,{});
  assert.ok(j.head.quaternion.angleTo(base)>.9 && r.seatLook.pitch<-.32);
  assert.ok(j.armL.quaternion.angleTo(arm)<.00001);
  assert.equal(r.h,yaw);
  player.seat=1;
  send(seatLook(player,true,1.8,.4));
  assert.ok(r.seatLook.yaw<0 && r.seatLook.pitch>0);
  send(seatLook(player,false,1,.4));
  for(let i=0;i<40;i++) receiver._updateRemotes(dt,{});
  assert.ok(!r.seatLook && j.head.quaternion.angleTo(base)<.00001);
  send([999,99]);
  assert.ok(!r.seatLook);
  send([81,22]);
  poseSeatLook(r,state.veh,1,700);
  assert.ok(!r.seatLook);
  send([81,22]);
  player.inCar=null;
  send();
  assert.ok(!r.seated && !r.seatLook);
});

test('a remote driver turns their head without moving off the wheel or being reparented',t=>{
  const scene=new T.Scene(), fleet=new Vehicles(scene), crew=new StreetCrew();
  const car=fleet.add('octavia',-2200,1650,0);
  const c=seatedBody(people[0],null,true);
  t.after(()=>{crew.dispose();detachCabin(car);fleet.remove(car);c.dispose()});
  const proxy={mesh:car.mesh,kind:car.kind,proxy:true,steer:.09};
  scene.add(c.group);
  c.group.position.set(-2200,225,1650);
  setDriver(proxy,{cit:c});attachCabin(proxy);
  const p={seat:1,inCar:proxy};
  const tick=frame=>crew.prepare(scene,new T.PerspectiveCamera(),new T.Frustum(),p,{preset:'medium'},frame);
  tick(1);
  const arms=crew.peerRig.arms.map(a=>a.wrist.clone());
  const head=c.parts.head;
  poseSeatLook({cit:c},{k:'car',st:0,look:[-105,12]},.25,10);
  tick(2);
  assert.equal(c.group.parent,scene);
  assert.ok(Math.abs(head.rotation.y)>.9);
  assert.equal(crew.peerRig.wheel.rotation.z,-.09*11);
  for (const [i,a] of crew.peerRig.arms.entries()) {
    assert.ok(a.wrist.length()<3);
    assert.ok(a.wrist.distanceTo(arms[i])<.001);
  }
  p.inCar=null;tick(3);
  assert.equal(crew.peerRig,null);
});

function bikes(t,uid) {
  const scene=new T.Scene(),cit=seatedBody(people[0],null,false);
  t.after(()=>cit.dispose());
  const {x,z}=trackBikes[0];
  const p={pos:{x:x+.9,z},y:0,mesh:cit.group,_cit:cit,heading:0,canReskin:()=>!p.bike};
  const world={city:{chunkIndex:new Map()},supportY:()=>0,heightAt:()=>0,collide:()=>false,surfaceY:()=>({road:true})};
  const sys=new PlayerBikes(scene,world,p,null,null,null,()=>{},()=>{});
  const net={uid,remotes:new Map()};
  sys.scan();
  const sync=()=>sys.sync(net);
  const receive=other=>{
    const id=other.net.uid;
    const c=other.p;
    let r=net.remotes.get(id);
    if (!r) {
      r={uid:id,near:true,cit:seatedBody(people[0],null,false)};
      net.remotes.set(id,r);
      t.after(()=>r.cit.dispose());
    }
    Object.assign(r,c.pos,{lastSeen:performance.now(),y:c.y,h:c.heading,state:{...other.sys.room.packet(c.bike),s:c.speed}});
    sync();
    sys.room.pose(r,dt);
    sys.room.passengers(net.remotes);
    return r;
  };
  return {sys,p,net,sync,receive};
}

test('one motorcycle, competing requests, host movement, passenger dismount and lost driver',t=>{
  const host=bikes(t,'host'), a=bikes(t,'a'), b=bikes(t,'b');
  assert.ok(host.sys.use());
  const bike=host.p.bike;
  b.receive(host);
  const first=a.receive(host);
  first.lastSeen=performance.now()-2000;
  assert.ok(!a.sys.room.rear.nearby(a.p,a.sys.env.world));
  first.lastSeen=performance.now();
  for (const guest of [a,b]) {
    assert.match(guest.sys.hint(),/za řidiče/);
    assert.ok(guest.sys.use());
    assert.ok(!guest.p.bike);
  }
  host.receive(a);host.receive(b);
  assert.equal(host.sys.room.rear.guest,'a');
  const leader=a.receive(host); b.receive(host);
  assert.ok(a.sys.passenger && !b.p.bike);
  assert.equal(b.sys.room.packet(b.p.bike).askBack,undefined);
  host.receive(b); // The losing passenger withdraws the request on its next snapshot.
  const sent=a.sys.room.packet(a.p.bike);
  assert.deepEqual(sent.back,['host',bike.id,bike.rev]);
  assert.equal(sent.bike,undefined);
  const guest=host.receive(a);
  assert.ok(guest.backSeat && guest.seated);
  assert.ok(guest.cit.parts.body.position.z>host.p._cit.parts.body.position.z+.2);
  const keys=new Set(['KeyW','Space']);
  leader.cycle.x+=3;leader.cycle.roll=.25;
  leader.state.s=10;
  a.sys.move(dt,{keys,moveZ:-1,moveX:1});
  assert.equal(a.p.pos.x,leader.cycle.x);
  assert.equal(a.p.bike.roll,.25);
  leader.cycle.x+=.6;
  a.sys.follow(true);
  assert.equal(a.p.mesh.position.x,leader.cycle.x);
  a.sys.draw(dt,0);
  assert.equal(a.sys.motos.count,1);
  a.sys.use();
  assert.ok(a.p.bike);
  leader.state.s=0;
  a.sys.move(dt,{keys});a.sys.use();
  assert.ok(!a.p.bike && !a.sys.room.parked.has(bike.id));
  host.receive(a);
  assert.ok(!guest.backSeat && !host.sys.room.rear.guest);
  b.receive(host); b.sys.use(); host.receive(b); b.receive(host);
  assert.ok(b.sys.passenger);
  b.net.remotes.clear();b.sync();b.sys.move(dt,{keys});
  assert.ok(!b.p.bike && !b.sys.room.parked.has(bike.id));
  assert.equal(host.p.bike,bike);
});

for (const kind of ['car','rear','heli','bike']) test('side shooting and remote grip, '+kind,t=>{
  const scene=new T.Scene(), camera=new T.PerspectiveCamera(), fleet=new Vehicles(scene);
  const bike=kind==='bike',heli=kind==='heli',seat=kind==='rear'?2:1,side=seat===2?-1:1;
  const car=bike?{pillion:'driver',crank:0,x:0,y:0,z:0,pitch:0,roll:0,heading:0}:
    heli?new Helicopter(scene,0,0):fleet.add('octavia',0,0,0);
  fleet.update(dt);
  const cit=seatedBody(people[0],null,false), other=seatedBody(people[0],null,false);
  const player={seat,mesh:cit.group,_cit:cit,pos:{x:0,z:0},heading:0,y:0};
  if (bike) { player.bike=car;scene.add(cit.group);sitBehind(cit,car); }
  else {
    const point=heli?heliSeat(car,seat):seatAnchor(car,seat);
    cit.group.position.x=point.x;cit.group.position.y+=point.y;cit.group.position.z=point.z;
    (heli?car._body:car.mesh.userData.body).add(cit.group);
    player.inCar=car;
  }
  assert.equal(passengerRide(player),car);
  const driver=player.driverAction=passengerActions(player,car,bike?null:heli?heliSeat(car,seat):eyeAnchor(car,seat),
    heli||bike?null:cabinSpec(car.kind));
  const input={mouse:{right:true},attackHeld:false,cancelCombat(){}};
  const foot=Object.assign(Object.create(FootCombat.prototype),{
    arms:new Armory(),hands:new Hands(),world:{},stats:{shots:0},combat:{targets:[],now:1},
    cars:()=>[],fx:{update(){},impact(){},fire(){}},sounds:{fire(){}},hud:{feedback(){},update(){}},report(){},alertAt:0,
  });
  const r={cit:other,h:0,seated:true,backSeat:bike,state:{gun:[1],...(bike?{back:['driver','mx',1]}:
    {veh:{k:heli?'heli':'car',st:seat,h:0,ho:'driver'}})}};
  t.after(()=>{driver.detach();cit.dispose();other.dispose();foot.hands.dispose();r.hands?.dispose()});
  foot.arms.equip(1);
  const step=(frames,press=false)=>{
    for(let i=0;i<frames;i++) {
      foot.hands.restore();
      foot.update(dt,player,camera,input,false,press && !i,true);
    }
  };
  camera.position.copy(driver.eye);
  driver.body.localToWorld(camera.position);
  camera.rotation.y=bike?0:side*Math.PI/2;
  step(40,true);
  assert.equal(foot.stats.shots,0);
  car._hbPrev=true;
  camera.rotation.y=-side*Math.PI/2;
  step(36,true);
  assert.equal(foot.stats.shots,1);
  assert.equal(foot.arms.ammo.rounds,foot.arms.gun.mag-1);
  assert.ok(!driver.parking && driver.raise===1);
  const grip=r.state.grip=passengerPose(player);
  assert.ok(grip.every(Number.isFinite));
  assert.ok(validPassengerShot(r,1,[0,1,0],[side*10,1,0]));
  assert.equal(validPassengerShot({...r,seated:false},1,[0,1,0],[side*10,1,0]),false);
  assert.equal(validPassengerShot(r,1,[0,1,0],[-side*10,1,0]),false);
  assert.equal(validPassengerShot(r,1,[0,1,0],[0,1,-10]),false);
  assert.equal(validPassengerShot(r,1,[0,1,0],[0,1,10]),bike);
  assert.equal(validPassengerShot(r,2,[0,1,0],[side*10,1,0]),false);
  showPassengerWeapon(r,5);
  assert.ok(r.hands?.current?.root.visible);
  assert.equal(r.hands.current.root.parent,other.group);
  if (heli) {
    const arms=new FirstPerson();
    camera.fov=74;
    camera.aspect=16/9;
    camera.near=.15;
    camera.updateProjectionMatrix();
    arms.step(dt,scene,camera,player,car,driver.eye,false,null,null,foot);
    const hand=arms.root.getObjectByName('Right hand');
    assert.equal(arms.root.parent,car._body);
    assert.ok(hand.position.distanceTo(driver.position)<.001);
    camera.updateMatrixWorld();
    const grip=driver.model.root.getWorldPosition(new T.Vector3()).project(camera);
    assert.ok(grip.toArray().every(n=>Number.isFinite(n) && Math.abs(n)<1));
    arms.step(dt,scene,camera,player,null,null,false,null,null,foot);
    assert.equal(arms.root.parent,null);
  }
  player.exiting={};
  assert.equal(passengerRide(player),undefined);
  assert.equal(passengerPose(player),undefined);
  driver.detach();
  assert.ok(!foot.hands.models[1].root.parent);
});
