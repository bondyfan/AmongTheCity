import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { welcomeState } from '../js/savegame.js';
import { createWelcome } from '../js/welcome/flow.js';
import { trip } from '../js/welcome/kuba/trip.js';
import { PALAC, PAVEMENT } from '../js/welcome/kuba/route.js';
import { WorldMap } from '../js/worldmap.js';
import { Minimap } from '../js/minimap.js';

register(new URL('./three-alias.mjs',import.meta.url));
const { Group, Scene } = await import('three');
const { toWorld } = await import('../js/traindeck.js');
const { installDummies } = await import('../js/characters/dummy.js');
const { passenger } = await import('../js/welcome/kuba/passenger.js');
const second = await import('../js/welcome/story/m2/index.js');
const { pair } = await import('../js/welcome/story/m2/train/kuba.js');
installDummies();

function fixture(t,state,at,modules) {
  const host = {
    scene:new Scene(), phone:{close(){}}, game:{}, trains:{}, hint(){},
    world:{walkY:()=>0, supportY:()=>0, collide:()=>false},
    worldMap:{setWaypoint(x,z) { this.waypoint = x == null ? null : {x,z}; }},
    player:{pos:{x:at.x,z:at.z},y:0}, vitals:{down:()=>false,hp:()=>100},
  };
  const flow = createWelcome(host,{state:welcomeState(state), modules,
    ready:()=>true, active:()=>true, save:()=>true});
  t.after(()=>flow.dispose());
  flow.update(.05);
  return {host,flow};
}

test('M1 tracks the waiting person separately from the pickup GPS and clears on cancellation',t=>{
  let actor;
  const {flow,host} = fixture(t,{phase:'kuba'},{x:PALAC.x+152,z:PALAC.z},{
    kuba:ctx=>trip(ctx,{
      passenger:(ctx,spot)=>actor=passenger(ctx,spot),
      display:()=>({update(){},dispose(){}}), notify(){},
    }),
  });
  assert.equal(flow.marker.z,PALAC.z);
  assert.deepEqual(flow.kubaPosition,PAVEMENT);
  host.player.pos.x -= 5;
  flow.update(.05);
  assert.equal(flow.kubaPosition,actor.body.pos);
  const pin = host.worldMap.waypoint = {x:-500,z:9};
  actor.body.pos.x += .2;
  assert.equal(flow.kubaPosition.x,actor.body.pos.x);
  assert.equal(flow.marker.x,PALAC.x);
  flow.campaign().cancel();
  assert.equal(flow.kubaPosition,null);
  assert.equal(host.worldMap.waypoint,pin);
});

test('M1 follows the passenger through the door and stays with the car when the driver walks away',t=>{
  const {flow,host} = fixture(t,{phase:'kuba'},PALAC,{
    kuba:ctx=>trip(ctx,{passenger,display:()=>({update(){},dispose(){}}),notify(){}}),
  });
  const car = {...PALAC,y:0,heading:1.93,speed:0,kind:'octavia',mesh:new Group(),
    wid:1.81,len:4.7,seats:[host.player]};
  host.scene.add(car.mesh);
  host.player.inCar = host.game.car = car;
  host.player.seat = 0;
  let walking = false;
  for (let i=0;i<220 && !host.state.kuba.picked;i++) {
    flow.update(.05);
    if (car.seats[1]?.boarding) {
      walking = true;
      assert.equal(flow.kubaPosition,car.seats[1].pos);
    }
  }
  assert.ok(walking && host.state.kuba.picked);
  assert.equal(flow.kubaPosition,car);
  assert.notEqual(flow.marker.z,car.z);
  host.player.inCar = host.game.car = null;
  host.player.pos.z += 6;
  flow.update(.05);
  assert.equal(flow.kubaPosition,car);
  assert.equal(flow.campaign().waitingInCar,true);
});

test('M2 follows the walker, the actual coach seat, the lead car and the walk after exit',async t=>{
  let friend;
  const story = {'./m2/index.js':async()=>({
    start:second.start,
    mount:(ctx,api)=>second.mount(ctx,api,{
      train(_,mission,kuba) { friend=kuba; return {update(){},dispose(){}}; },
    }),
  })};
  const {host,flow} = fixture(t,{phase:'station',kuba:{outcome:'delivered'},next:{transfer:'train'}},
    second.start,{story});
  assert.equal(flow.kubaPosition,null);
  assert.ok(await host.startTrain());
  assert.equal(flow.kubaPosition,null,'no pin for loading or a prepared scene');
  flow.update(.05);
  const body = friend.passenger.body;
  const old = body.pos.x;
  friend.move(.05,{x:old+2,z:body.pos.z});
  assert.ok(flow.kubaPosition.x>old);
  assert.equal(flow.marker,null,'no navigation target is needed');
  const pin = host.worldMap.waypoint = {x:-500,z:9};
  const f = {x:body.pos.x-4,z:body.pos.z-3.4,y:0,c:1,s:0,side:1,spec:{seats:[2],doors:[4]}};
  const train = host.trains.riding = {frames:[f]};
  const seat = pair(train,{i:0,u:4});
  for (let i=0;i<140;i++) friend.ride(.05,seat);
  Object.assign(f,{x:-5000,z:100,c:0,s:1});
  friend.ride(.05,seat);
  assert.deepEqual(flow.kubaPosition,toWorld(f,seat.u,seat.v));
  host.trains.riding = null;
  const nissan = {x:-5012,z:98,y:0,heading:1,kind:'silvia',mesh:new Group()};
  host.scene.add(nissan.mesh);
  body.setInCar(nissan);
  nissan.x += 8;
  assert.notEqual(body.pos.x,nissan.x);
  assert.equal(flow.kubaPosition.x,nissan.x,'no frame of lag behind the convoy');
  body.setInCar(null);
  assert.equal(flow.kubaPosition,body.pos);
  flow.campaign().continuation.cancel();
  assert.equal(flow.kubaPosition,null);
  assert.equal(host.worldMap.waypoint,pin);
});

for (const end of ['complete','fail','dispose']) test('no stale marker on '+end,async t=>{
  let mission;
  const start = {x:2,z:4};
  const pos = {x:0,z:0};
  const story = {'./m4/index.js':async()=>({
    start, mount(_,api) { mission=api; return {kubaPosition:()=>pos}; },
  })};
  const {flow} = fixture(t,{phase:'life',kuba:{outcome:'delivered'}},start,{story});
  assert.ok(await flow.campaign().continuation.select(4));
  flow.update(.05);
  assert.equal(flow.kubaPosition,pos);
  pos.x = NaN;
  assert.equal(flow.kubaPosition,null);
  pos.x = 5;
  if (end==='dispose') flow.dispose();
  else mission[end]();
  assert.equal(flow.kubaPosition,null);
  flow.update(.05);
  assert.equal(flow.kubaPosition,null);
});

function recording() {
  const labels=[], dots=[];
  const g=new Proxy({
    fillText:(label,x,y)=>labels.push({label,x,y}),
    arc:(x,y,r)=>dots.push({x,y,r}),
    measureText:text=>({width:text.length*6}),
    createRadialGradient:()=>({addColorStop(){}}),
  },{get:(o,k)=>o[k] ?? (()=>{})});
  return {g,labels,dots};
}

test('both overlays sample every draw, keep K readable at zero and beyond range, and never steer',async()=>{
  await import('./car-canvas.mjs');
  let p={x:55,z:0};
  const pin={x:1000,z:1000};
  const mini=recording(), big=recording();
  const disc=new Minimap({width:220,getContext:()=>mini.g},{roads:[],chunkIndex:new Map()});
  const map=Object.assign(Object.create(WorldMap.prototype),{
    _dpr:1,_px:0,_pz:0,cx:0,cz:0,_ps:{},_peerLabels:[],poi:{draw(){}},
    waypoint:pin,followUid:'someone',setWaypoint:assert.fail,
  });
  map.kubaPosition = disc.kubaPosition = () => p;
  disc.setWaypoint(pin);
  function draw() {
    mini.labels.length=big.labels.length=big.dots.length=0;
    disc.update(0,0,Math.PI/2,[]);
    map._drawMarkers(big.g,600,300,2);
    assert.equal(map.waypoint,pin);
    assert.equal(disc.waypoint,pin);
    assert.equal(map.followUid,'someone');
    assert.equal(map._labelCount,0,'no clickable co-op peer');
    for (const {labels} of [mini,big])
      assert.equal(labels.filter(x=>x.label.startsWith('Kuba')).length,p ? 1 : 0);
    return mini.labels.find(x=>x.label==='K');
  }
  const k=draw();
  assert.ok(Math.abs(k.x)<.001 && Math.abs(k.y-p.x*disc._T.k)<.001);
  assert.ok(big.dots.some(d=>d.x===410 && d.y===150));
  p.x=0;
  const near=draw();
  assert.ok(Math.hypot(near.x,near.y)>disc._arrow*1.5);
  assert.ok(big.labels.some(s=>s.label==='Kuba · 0 m' && Math.abs(s.y-150)>20));
  p.z=4000;
  const edge=draw();
  assert.ok(edge.x<-.8*disc._R && Math.hypot(edge.x,edge.y)<disc._R);
  assert.ok(big.dots.some(d=>d.x===300 && d.y===286));
  assert.ok(big.labels.some(s=>s.label==='Kuba · 4,0 km'));
  p=null;
  assert.equal(draw(),undefined);
  assert.ok(!big.labels.some(s=>s.label==='K'));
});

test('M9 uses the auction actor in world space and drops the pin when the room closes',async()=>{
  await import('./car-canvas.mjs');
  const { auction } = await import('../js/welcome/story/m9/set.js');
  const scene=new Scene(), room=auction({scene},{y:10});
  const root=scene.getObjectByName('Černý Most · P2');
  try {
    assert.equal(room.kubaPosition().x,root.position.x+1.79);
    root.position.z += 2;
    assert.equal(room.kubaPosition().z,root.position.z-.26);
  } finally { room.close(); }
  assert.equal(room.kubaPosition(),null);
});
