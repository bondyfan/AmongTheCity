import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import './car-canvas.mjs';
import { Room } from '../server-city/room.js';
import { LIMITS } from '../server-city/protocol.js';
import { boardHeli, heliUnavailable, nearbyHeli, pilotFlight, skidsDown, updateGrant } from '../js/heli-crew.js';
register(new URL('./three-alias.mjs', import.meta.url));
globalThis.localStorage ??= { getItem:()=>null, setItem(){} };
globalThis.sessionStorage ??= { getItem:()=>null, setItem(){} };

const pilot = 'local:pilot', first = 'local:anna', rival = 'local:boris';
const dt = 1/60;
const out = [];
globalThis.WebSocket = class {
  constructor() {
    this.readyState=1;
    setTimeout(()=>{
      this.onopen();
      this.onmessage({data:JSON.stringify({t:'welcome',code:'relaxed',world:'relaxed',realistic:false,
        uid:first,role:'guest',peers:[pilot],now:Date.now()})});
    },0);
  }
  send(data) { out.push(JSON.parse(data)); }
  close() {}
};
const T = await import('three');
const { Helicopter, seatAnchor } = await import('../js/helicopter.js');
const { Player } = await import('../js/player.js');
const { connectCity } = await import('../js/netcity.js');
const { makeGhostCars } = await import('../js/netvehicles.js');
const { makeRides } = await import('../js/netride.js');
const { SIT_DROP } = await import('../js/seating.js');
const net = await connectCity('Anna',{ticket:'fixture',world:'relaxed',uid:first,character:{look:'1-m01-m01'}});
test.after(()=>net.dispose());
const roof = {heightAt:()=>210, supportY:()=>249, roofY:()=>249, collide:()=>false, carHulls:()=>[]};
const input={keys:new Set(), moveX:0, moveZ:0};
const step=(p,world=roof)=>p.update(dt,{world,input,camYaw:0});
function packet(p) {
  net._sendState({player:p});
  const m=out.at(-1);
  assert.equal(m.t,'state');
  assert.ok(JSON.stringify(m).length < LIMITS.state);
  return m.state;
}
function start() {
  const scene=new T.Scene(), h=new Helicopter(scene,0,0);
  h.y=h.mesh.position.y=249;
  const captain=new Player(scene,3,0,0,pilot);
  captain.y=249;
  const host={uid:pilot,remotes:new Map()};
  let left=false;
  assert.ok(boardHeli(captain,h,pilot,{onDoor:()=>{ left=captain.pos.x<0; },onSeated:()=>pilotFlight(h,0,true)}));
  for(let i=0;i<300 && captain.boarding;i++) step(captain);
  assert.ok(left && captain.inCar===h && h.seats[0]===captain, 'pilot walked to left door');
  const ghosts=makeGhostCars(new T.Scene());
  ghosts.selfUid=first;
  const refresh=()=>{
    updateGrant(h,host);
    ghosts.sync(pilot,packet(captain).veh);
    ghosts.update(dt);
  };
  refresh();
  const proxy=ghosts.heliOf(pilot);
  const guest=new Player(new T.Scene(),-3,0,0,first);
  guest.y=249;
  const request=()=>{
    assert.ok(boardHeli(guest,proxy,first,{}));
    host.remotes.set(first,{state:packet(guest),lastSeen:performance.now()});
  };
  return {scene,h,host,captain,proxy,ghosts,guest,refresh,request};
}
function seated() {
  const a=start();
  a.request(); a.refresh();
  for(let i=0;i<300 && a.guest.boarding;i++) step(a.guest);
  assert.ok(a.guest.inCar===a.proxy && a.guest.seat===1);
  a.host.remotes.get(first).state=packet(a.guest);
  a.refresh();
  assert.ok(a.h.rightSeat.seated);
  return a;
}
test('real guest waits for confirmation, walks round the nose and sits on the right, without a road-car claim',()=>{
  const {h,proxy,host,guest,ghosts,refresh,request}=start();
  assert.equal(net.net.role,'guest');
  assert.equal(nearbyHeli(guest,[],ghosts),proxy);
  assert.equal(ghosts.proxies().length,0);
  assert.equal(guest.boardVehicle(proxy,0),false);
  request();
  for(let i=0;i<15;i++) step(guest);
  assert.equal(guest.pos.x,-3);
  const req=host.remotes.get(first).state;
  host.remotes=new Map([[rival,{state:{...req,hseat:[pilot,h.flightId,1]},lastSeen:performance.now()}],...host.remotes]);
  refresh();
  assert.equal(h.rightSeat.uid,first);
  let crossed=false, right=false;
  for(let i=0;i<300 && guest.boarding;i++) {
    if(Math.abs(guest.pos.x)<.6) crossed ||= guest.pos.z < -1.7;
    if(guest.boarding.phase==='slide') right ||= guest.pos.x>1;
    step(guest);
  }
  assert.ok(crossed && right && guest.inCar===proxy);
  assert.equal(guest.mesh.parent,proxy._body);
  const a=seatAnchor(proxy,1);
  assert.deepEqual(guest.mesh.position.toArray(),[a.x,a.y-SIT_DROP,a.z]);
  const v=packet(guest).veh;
  assert.deepEqual([v.k,v.st,v.ho,v.ticket,v.hi],['heli',1,pilot,req.hseat[2],undefined]);
  assert.match(heliUnavailable(proxy),/obsazené/);
  const rides=makeRides({player:guest,self:()=>first,send:assert.fail,leave:assert.fail});
  rides.observe(first,v); rides.update(dt);
  assert.equal(rides.book.size,0);
});

test('one ticket survives contention, cancellation and re-entry use distinct tickets, and silence clears the walk',()=>{
  const {h,guest,proxy,host,request,refresh}=start();
  request();
  const req=host.remotes.get(first);
  host.remotes.delete(first);
  host.remotes.set(rival,{state:{...req.state,hseat:[pilot,h.flightId,12]},lastSeen:performance.now()});
  refresh();
  host.remotes.set(first,req); refresh();
  assert.equal(h.rightSeat.uid,rival);
  step(guest);
  assert.equal(guest.boarding,null);
  assert.equal(proxy.seats[1],null);
  host.remotes.clear(); refresh();
  request(); refresh();
  assert.notEqual(h.rightSeat.ticket,req.state.hseat[2]);
  guest.cancelBoarding();
  host.remotes.get(first).state=packet(guest); refresh();
  assert.equal(h.rightSeat,null);
  request(); refresh();
  host.remotes.get(first).lastSeen-=4000;
  refresh(); assert.equal(h.rightSeat,null);
  for(let i=0;i<260;i++) step(guest);
  assert.equal(guest.boarding,null);
});

test('late observer gets one banked machine from Room even when the passenger state arrives first',()=>{
  const {h,captain,guest,proxy,refresh}=seated();
  const room=new Room('relaxed','coop',1);
  const frames=[];
  const join=(uid)=>room.add(uid,{readyState:1,bufferedAmount:0,player:{world:'relaxed',nm:uid,ap:'1-m01-m01'},
    send:msg=>{ if(uid===rival) frames.push(JSON.parse(msg)); }});
  join('local:authority');join(first);join(pilot);
  h.y=330; h.airborne=true; h.pitch=-.19; h.roll=.28; h.heading=.36; h.vx=19; h.vy=2;
  h.update(dt,{},roof); step(captain); refresh();
  assert.equal(proxy.airborne,true);
  assert.equal(skidsDown(proxy),false);
  room.onState(first,packet(guest));room.onState(pilot,packet(captain));
  join(rival);
  assert.equal(frames[0].role,'guest');
  const scene=new T.Scene(), g=makeGhostCars(scene);
  for(const f of frames.filter(f=>f.t==='state')) {
    g.sync(f.from,f.state.veh);
    if(f.from===first) {assert.equal(scene.children.length,0); assert.equal(g.seatAnchor(first,1),null);}
  }
  for(let i=0;i<30;i++) g.update(dt);
  assert.equal(scene.children.length,1);
  const m=g.heliOf(pilot);
  assert.ok(m.roll>.24 && m.pitch<-.15 && m.x>0);
  assert.ok(g.pose(first).riding && g.pose(first).y === m.y);
  assert.equal(guest.beginExit(),false);
  assert.equal(nearbyHeli(guest,[],g),null);
  for(const [id,index] of [[pilot,0],[first,1]]) {
    const a=seatAnchor(m,index), p=g.seatAnchor(id,index);
    const expected=m._body.localToWorld(new T.Vector3(a.x,a.y-SIT_DROP,a.z));
    assert.ok(p.feet.distanceTo(expected)<1e-8);
    assert.ok(p.attitude.angleTo(m._body.getWorldQuaternion(new T.Quaternion()))<1e-6);
  }
  g.sync('other',packet(guest).veh);
  assert.equal(g.seatAnchor('other',1),null);
  g.drop(pilot);
  assert.equal(scene.children.length,0);
  assert.equal(g.seatAnchor(first,1),null);
  assert.equal(g.pose(first),null);
});
test('pilot sees only the granted passenger, exit at a roof edge finds the supported flank, same rider can reboard',()=>{
  const {h,captain,guest,proxy,refresh,host,request}=seated();
  const g=makeGhostCars(h.scene); g.localVehicles=[h]; g.selfUid=pilot;
  g.sync(first,packet(guest).veh);
  assert.equal(g.seatAnchor(first,1).x,seatAnchor(h,1).x);
  const world={...roof,supportY:(x)=>x>1?210:249};
  step(guest,world);
  assert.ok(guest.beginExit());
  for(let i=0;i<30 && guest.exiting;i++) step(guest,world);
  assert.equal(guest.y,249); assert.ok(guest.pos.x<0);
  host.remotes.get(first).state=packet(guest); refresh();
  assert.equal(h.rightSeat,null);assert.equal(proxy.seats[1],null);
  assert.equal(captain.inCar,h);
  request();refresh();
  for(let i=0;i<300 && guest.boarding;i++) step(guest);
  assert.equal(guest.seat,1);assert.ok(guest.inCar===proxy);
  host.remotes.clear();refresh();assert.equal(h.rightSeat,null);
});

test('takeoff or destruction mid-slide cancels boarding at the door, and the wreck cannot be boarded',()=>{
  for(const wreck of [false,true]) {
    const {guest,proxy,h,request,refresh}=start();
    request(); refresh();
    for(let i=0;i<300 && guest.boarding?.phase==='walk';i++) step(guest);
    assert.equal(guest.boarding.phase,'slide');
    for(let i=0;i<18;i++) step(guest);
    if(wreck) h.damage=1; else h.airborne=true;
    refresh();step(guest);
    assert.equal(guest.boarding,null); assert.equal(proxy.seats[1],null);
    assert.ok(guest.pos.x>1 && guest.y===249);
    assert.equal(boardHeli(guest,proxy,first,{}),false);
    if(wreck) {assert.equal(h.rightSeat,null); assert.equal(proxy.damage,1); assert.equal(guest.boardVehicle(h),false);}
  }
});
test('damaged airframe retains seated crew through descent, disconnect detaches the rider at supported height',()=>{
  const {h,guest,ghosts,proxy,refresh}=seated();
  h.damage=1; h.y=412; h.airborne=true; h.rotorSpeed=28;
  refresh();
  assert.ok(h.rightSeat?.seated && proxy.airborne && proxy.damage===1 && proxy.rotorSpeed===28);
  assert.ok(guest.inCar===proxy);
  ghosts.drop(pilot);
  assert.ok(proxy.gone);
  guest.beginExit();
  assert.ok(guest.exiting.fy<250);
  for(let i=0;i<32 && guest.exiting;i++) step(guest);
  assert.ok(guest.grounded && guest.y===249 && guest.mesh.parent===guest._scene && !guest.inCar);
});

test('resumed feet settle on the apron but a walk across a roof edge is refused',()=>{
  const {guest,proxy,request,refresh}=start();
  guest.y+=1.1; guest.grounded=false;
  request(); refresh(); step(guest);
  assert.ok(guest.grounded && guest.y===249 && guest.boarding);
  const world={...roof,supportY:x=>x>-.5?210:249};
  for(let i=0;i<180 && guest.boarding;i++) step(guest,world);
  assert.ok(!guest.boarding && !guest.inCar && !proxy.seats[1]);
  assert.ok(guest.y===249 && guest.pos.x<=-.5);
});

test('old tickets cannot follow a new pilot flight or create a machine on their own',()=>{
  const {h,captain,guest,ghosts,proxy,refresh}=seated();
  const old=packet(guest).veh;
  pilotFlight(h,0,false); pilotFlight(h,0,true);
  refresh();
  assert.ok(proxy.gone && ghosts.heliOf(pilot)!==proxy);
  assert.equal(h.rightSeat,null);
  ghosts.sync(first,old);
  assert.equal(ghosts.seatAnchor(first,1),null);
  const bad={...packet(captain).veh,flight:{},right:[first,old.ticket]};
  ghosts.sync(pilot,bad);
  const once=ghosts.heliOf(pilot);
  assert.equal(once.rightSeat,null);
  assert.match(heliUnavailable(once),/neodpovídá/);
  ghosts.sync(pilot,{...bad,flight:{}});
  assert.ok(ghosts.heliOf(pilot)===once);
});
