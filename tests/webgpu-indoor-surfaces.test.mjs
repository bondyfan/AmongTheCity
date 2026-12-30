import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import './car-canvas.mjs';
import { BAR,DOG,layout,createClub,approachLength } from '../js/clubs/plan.js';
import { Solids } from '../js/palac/physics.js';
import { hall } from '../js/palac/gallery.js';

register(new URL('./three-alias.mjs',import.meta.url));
const T=await import('three');
const { SceneDraws,STRIDE }=await import('../js/webgpu/scene.js');
const { VENUE,venueOf }=await import('../js/webgpu/venue-data.js');
const { indoorProfiles }=await import('../js/indoor-light/profiles.js');
const { interior }=await import('../js/clubs/decor.js');
const { crowd }=await import('../js/clubs/crowd.js');
const { queuePlan }=await import('../js/clubs/guests.js');
const { Batch }=await import('../js/palac/batch.js');
const { stationKit }=await import('../js/stationkit.js');
const { personLight }=await import('../js/webgpu/indoor-people.js');

const profile=o=>venueOf(o,o.material);
const meshFor=(group,name)=>group.children.find(o=>o.isMesh && profile(o)?.profile===name);
function frame() {
  const d=new SceneDraws();
  d.camera=new T.PerspectiveCamera();
  d.camera.position.set(123,215,-30);
  d.boneCount=16;
  d.upload=(o,first=0)=>{
    const draw={first,count:1};
    d.venues.pack(d,draw,o,profile(o),STRIDE,a=>a);
    assert.equal(draw.kind,VENUE);
    return draw;
  };
  return d;
}

function sample(texture,[u0,v0,sx,sz],u,v,channel) {
  const {width,height,data}=texture.image;
  return data[4*(Math.floor((v-v0)*sz*height)*width+Math.floor((u-u0)*sx*width))+channel];
}

test('stage and people reuse six moving beams, a local origin and one atlas, gated at the door',()=>{
  const other=createClub({label:'Test',x:404,z:257,angle:.5});
  for(const p of [BAR,DOG,other]) {
    const root=new T.Group(),clock={value:new T.Vector2()},plan=layout(p);
    new T.Scene().add(root);
    root.position.set(p.x,217,p.z);
    root.rotation.y=p.angle;
    const run=interior(root,p,plan,clock),stage=meshFor(root,'club-stage');
    const {uniforms:u}=profile(stage);
    const guests=crowd(root,p,plan),line=crowd(root,p,queuePlan(p,plan,.45,approachLength(p)));
    const q={u:0,v:p.gate+2};
    guests.step(0,0,.5,q);
    line.step(0,0,.5,{u:0,v:-1});
    const guest=guests.people[0];
    assert.equal(profile(guest.c.parts.cluster),indoorProfiles.get(root));
    assert.equal(profile(guest.c.parts.cluster).uniforms,u);
    assert.equal(venueOf(null,guest.source),null);
    assert.equal(profile(line.people[0].c.parts.cluster).profile,'club-guest');
    let last;
    for(const t of [0,2.13]) {
      clock.value.set(t,.5);
      run(t,.5,q,guests,line);
      const d=frame();
      const person=d.upload(guest.c.parts.cluster),room=d.upload(stage,1);
      assert.equal(d.boneCount,16+96);
      assert.equal(d.instances[24],48);
      assert.equal(d.instances[STRIDE+24],36);
      assert.equal(d.instances[25],d.instances[STRIDE+25]);
      assert.equal(room.layer,u.indoorAtlas.value);
      assert.equal(person.layer,room.layer);
      assert.equal(person.poster,undefined);
      assert.equal(room.poster,u.dxPeople.value);
      assert.ok(room.poster.image.data.some(Boolean));
      for(const [key,offset] of [['dxSource',32],['dxHit',56]]) {
        assert.deepEqual([...d.bones.slice(offset,offset+24)],u[key].value.flatMap(v=>v.toArray().map(Math.fround)));
      }
      assert.deepEqual([...d.bones.slice(100,103)],[p.x-123,2,p.z+30].map(Math.fround));
      assert.deepEqual([...d.bones.slice(104,106)],[p.c,p.s].map(Math.fround));
      const hits=d.bones.slice(56,80);
      if(last)assert.notDeepEqual(hits,last);
      last=hits;
      d.upload(meshFor(root,'club-shadow'),2);
      assert.equal(d.instances[2*STRIDE+24],37);
    }
    run.hide();
    assert.ok(!u.dxPeople.value.image.data.some(Boolean));
    guests.dispose();
    line.dispose();
    stage.material.dispose();
    assert.equal(indoorProfiles.get(root),undefined);
  }
});

test('the parking deck shares live tube power and retains column contacts across a repair',()=>{
  const k=new Batch(new T.Scene(),new Solids(),{});
  hall(k,-1);
  const group=k.flush('Garage',-1),d=frame();
  const resin=meshFor(group,'parking-resin'),draw=d.upload(resin);
  const {parkingBounds}=profile(resin).uniforms;
  assert.ok(sample(draw.poster,parkingBounds,125.5,93.6,0)>160);
  assert.ok(sample(draw.poster,parkingBounds,129,93.6,0)<40);
  for(const key of ['parking-lights','parking-concrete','parking-sign']) {
    assert.equal(d.upload(meshFor(group,key)).layer,draw.layer);
  }
  const {fixtures}=k.lighting;
  const lamp=[...fixtures.items.values()].find(x=>x.id.startsWith('garage:13200:9200:'));
  const address=4*(64*(196+11)+16);
  assert.equal(lamp.address,address);
  for(const off of [true,false]){
    assert.ok(fixtures.switch(lamp,off));
    assert.equal(draw.layer.image.data[address],off?0:255);
    assert.equal(draw.layer.image.data[address+4],255);
  }
  let disposed=false;
  draw.poster.addEventListener('dispose',()=>disposed=true);
  k.dispose();
  assert.ok(disposed);
});

test('passage lamps, wall contact and tile scale stay in the rotated station frame',()=>{
  const root=new T.Group();
  root.position.set(15,217,-30);
  root.rotation.y=.3;
  const kit=stationKit(root,[{u0:-4,u1:4,v0:0,v1:24}]);
  kit.box(0,-.1,12,8,.2,24,'floor');
  kit.box(-4,1.3,12,.2,2.6,24,'tile');
  kit.box(-3.7,2.63,12,.2,.05,12,'led');
  kit.finish();
  root.updateMatrixWorld(true);
  const d=frame(),floor=meshFor(root,'station-passage'),draw=d.upload(floor);
  assert.deepEqual([...d.bones.slice(16,19)],[-108,2,0]);
  assert.equal(d.bones[21],Math.fround(-Math.sin(.3)));
  assert.deepEqual([...d.instances.slice(20,22)],[.3,.3].map(Math.fround));
  const field=(x,z,c)=>sample(draw.layer,d.bones.slice(24,28),x,z,c);
  assert.ok(field(-4,12,0)>180 && field(0,12,0)<10);
  assert.ok(field(-3.7,12,1)>200 && field(-3.7,12,2)>200);
  assert.ok(field(-3.7,2,2)<10 && field(0,12,2)<10);
  let disposed=false;
  draw.layer.addEventListener('dispose',()=>disposed=true);
  kit.dispose();
  assert.ok(disposed);
  const platform=stationKit(root);
  platform.box(0,0,0,8,.2,24,'floor');
  platform.finish();
  assert.equal(meshFor(root,'station-passage'),undefined);
  platform.dispose();
});

test('the ticket hall and story warehouse stop at the entrance and roof',async()=>{
  const {HALL}=await import('../js/anti-strike/hall-site.js');
  const {at,warehouseFloor}=await import('../js/welcome/story/m5/layout.js');
  const world={antiStrike:{building:{}},storyCoach:warehouseFloor(200,()=>true)};
  const light=({x,z},y)=>personLight(world,x,y,z)?.profile;
  assert.equal(light({x:HALL.x,z:HALL.z+140},HALL.y),'hall-person');
  assert.equal(light(HALL.door,HALL.y),undefined);
  assert.equal(light({x:HALL.x,z:HALL.z+140},HALL.y+8),undefined);
  assert.equal(light(at(0,-6),200),'hall-person');
  assert.equal(light(at(0,-6),205),undefined);
  assert.equal(light(at(0,1),200),undefined);
});

test('Kolín, Pardubice and Brno build the passage atlas from their real lamp rows',async()=>{
  const {definitions,prepare}=await import('../js/station-layout.js');
  const {kolinPassage}=await import('../js/station-kolin.js');
  const {buildUnderpass}=await import('../js/pardubice-underpass.js');
  const {brnoPlan}=await import('../js/brno-nadrazi/plan.js');
  const {passages}=await import('../js/brno-nadrazi/passages.js');
  for(const plan of [...definitions,brnoPlan()]) {
    const site=prepare(plan);
    site.bottom=201;
    site.tops=new Map(site.flights.map(f=>[f.c,f.top=205]));
    let group;
    if(site.name==='Kolín')group=kolinPassage(site,new T.Scene());
    else {
      group=new T.Group();
      const kit=stationKit(group,site.rooms);
      (site.name.startsWith('Brno')?passages:buildUnderpass)(site,kit);
      kit.finish();
    }
    const surfaces=group.children.filter(o=>profile(o)?.profile==='station-passage');
    assert.ok(surfaces.length>=3,site.name);
    const {indoorAtlas}=profile(surfaces[0]).uniforms;
    assert.ok(surfaces.every(o=>profile(o).uniforms.indoorAtlas===indoorAtlas));
    const {data}=indoorAtlas.value.image;
    for(const channel of [0,1,2])assert.ok(data.some((x,i)=>i%4===channel && x>100),site.name);
  }
});

test('cabin light follows the train and aircraft without lighting people beneath them',async()=>{
  const {trainDeck}=await import('../js/prologue-deck.js');
  const {installRide}=await import('../js/trainride.js');
  const {cabinPassenger}=await import('../js/flight-cabin.js');
  const {AIRLINER}=await import('../js/airliner-layout.js');
  const pose={x:100,z:200,y:210,c:1,s:0,heading:0};
  const deck=trainDeck({pose,base:pose.y});
  class Trains {}
  installRide(Trains);
  const trains=new Trains();
  trains.riding={...pose,length:26,frames:[pose]};
  const cabin=cabinPassenger({});
  cabin.setPose(pose,false,false,null,false);
  for(const [world,y] of [[{storyCoach:deck},210.165],[{rideDeck:trains.deck},210.165],
    [{airport:{flight:{hooks:cabin}}},210+AIRLINER.floorY]]) {
    assert.equal(personLight(world,100,y,200)?.profile,'hall-person');
    assert.equal(personLight(world,100,y-.42,200)?.profile,'hall-person');
    assert.equal(personLight(world,104,y,204),null);
    assert.equal(personLight(world,100,y-4,200),null);
  }
  pose.x+=80;
  cabin.setPose(pose,false,false,null,false);
  assert.equal(cabin.inside(100,200,210+AIRLINER.floorY),false);
  assert.equal(cabin.inside(180,200,210+AIRLINER.floorY),true);
});

test('a seated passenger seen from the platform retains the cabin light on their own rig',async()=>{
  const {trainPassengers}=await import('../js/trainpeople.js');
  const model=new T.Group();
  const host={id:1,cars:[{mesh:model,coach:{model},frame:{x:0,z:0}}]};
  const seats=trainPassengers({trains:new Set([host])});
  seats.update(.1,{x:2,z:5});
  const cache=frame().indoorPeople;
  cache.begin({});
  const body=model.children[0].children.find(o=>o.isMesh);
  assert.equal(cache.forMesh(body,body.material)?.profile,'hall-person');
  assert.equal(venueOf(null,body.material),null);
  seats.dispose();
  assert.equal(model.children.length,0);
});
