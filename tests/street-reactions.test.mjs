import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFile } from 'node:fs/promises';
import { hullContains } from '../js/carhull.js';
import { WORLD_EPOCH_MS } from '../js/config.js';

register(new URL('./three-alias.mjs',import.meta.url));
const T=await import('three');
const {StreetReactions}=await import('../js/street-reactions.js');
const {VehicleDodge}=await import('../js/vehicle-dodge.js');
const {PedestrianContact}=await import('../js/pedestrian-contact.js');
const {Chatter}=await import('../js/chatter.js');
const {makeCitizen}=await import('../js/citizen.js');
const {Pedestrians}=await import('../js/pedestrians.js');
const {buildTimeline}=await import('../js/dwell.js');
const {makeHuman}=await import('../js/characters/human.js');
const {loadHG,hgManifest}=await import('../js/characters/hg.js');
const {setCatalog}=await import('../js/characters/cast.js');
const {addClipSource,setRoles,clearPeople}=await import('../js/characters/avatars.js');
const {readClipFile}=await import('../js/characters/rawclips.js');

const car=(extra={})=>({x:0,z:10,y:0,heading:0,speed:11,len:4.5,wid:1.8,...extra});
const flat=()=>({collide:()=>false,supportY:()=>0});
const origin={x:0,z:0};
const walker=cit=>({state:'walk',cit,mesh:cit.group,pid:6,heading:0,x:0,z:0,pose:1});
function street(t) {
  const sys=new Pedestrians(new T.Scene(),{roads:[]},{heightAt:()=>0});
  let wt=1000;
  sys.clock=()=>wt;
  sys.world=flat();
  const r={p:[[-40,0],[100,0]],w:2,t:'footway',d:0};
  const s={key:'0,0/1',seed:4,gen:5,steps:[{r,base:0,len:140,off:0,dir:1}],span:140,speed:1.25,lat:0,cross:[],
    tl:buildTimeline({span:140,speed:1.25,t0:wt-32,tEnd:wt+100,seed:4,stops:[],cross:[]})};
  sys._pool.set(s.key,s);
  const p=sys._attach(s,wt);
  p.arch='f30'; p.prop=0;
  t.after(()=>{while(sys.peds.length) sys._drop(0); sys.batches.dispose();});
  return {sys,p,tick(dt) {
    sys.reactions.edit.restore();
    wt+=dt; sys._sweepT=1;
    sys.update(dt,origin);
    sys.reactions.update(dt,sys.peds,origin,null,false);
  }};
}

for (const hz of [20,60,120]) test('scheduled pedestrian evades before contact and rejoins at '+hz+' Hz',t=>{
  const {sys,p,tick}=street(t);
  const c=car();
  sys.playerCar=c;
  let max=0,leg=0,prev=p.x;
  for (let i=0;i<hz*3;i++) {
    c.z-=c.speed/hz;
    tick(1/hz);
    max=Math.max(max,Math.abs(p.x));
    if (p.dodge && !p.dodge.back) leg=Math.max(leg,Math.abs(p.cit.parts.kneeL.rotation.x));
    assert.ok(Math.abs(p.x-prev)<7/hz);
    prev=p.x;
    assert.equal(hullContains(c,p.x,p.z,.35),false);
    assert.equal(p.state,'walk');
    assert.equal(p.hp,100);
    assert.equal(p.mesh.position.x,p.x);
    if (i===Math.floor(hz*.75)) assert.ok(Math.abs(p.x)>1.38);
  }
  assert.ok(max>=1.55 && leg>.32);
  assert.equal(p.dodge,null);
  assert.ok(p.speed>0 && p.rArc>40);
});

function playerScene(extra={}) {
  const sys={world:flat(),peds:[],cars:[car(extra)],reactions:new StreetReactions()};
  const d=new VehicleDodge(sys);
  const player={pos:{x:0,z:0},y:0,heading:0,speed:0,grounded:true,mesh:new T.Group()};
  return {d,sys,player,step(allowed=true) {
    d.begin(player.pos,player);
    d.stepPlayer(player,.05,12,allowed);
  }};
}

test('a stopped car still blocks the route back after the reaction is over',t=>{
  const {sys,p,tick}=street(t);
  const c=car();
  sys.cars=[c];
  for (let i=0;i<110;i++) {
    if (i<18) c.z-=c.speed*.05;
    else c.speed=0;
    tick(.05);
    assert.ok(!hullContains(c,p.x,p.z,.35));
    assert.equal(p.hp,100);
  }
  sys.cars=[];
  for (let i=0;i<50;i++) tick(.05);
  assert.ok(!p.dodge && p.speed>0);
});

test('both sides checked, steering cancels immediately, no forced heading or throttle',()=>{
  const {sys,player,step}=playerScene();
  sys.world.collide=p=>p.x>.4;
  step();
  assert.ok(player.dodge.tx<0 && player.pos.x<0);
  const x=player.pos.x;
  step(false);
  assert.equal(player.dodge,null);
  assert.equal(player.pos.x,x);
  assert.equal(player.heading,0);
  assert.equal(player.speed,0);
});

test('no dodge through walls, unstable floors, occupied landing or crossing traffic',()=>{
  for (const block of [
    sys=>sys.world.collide=p=>Math.abs(p.x)>.31 && Math.abs(p.x)<.64,
    sys=>sys.world.supportY=x=>Math.abs(x)>.5 ? -1 : 0,
    sys=>sys.world.supportY=()=>NaN,
    sys=>sys.peds=[{x:1.5,z:0,gy:0},{x:-1.5,z:0,gy:0}],
    sys=>sys.busPassengers={people:[{x:1.5,z:0,gy:0},{x:-1.5,z:0,gy:0}]},
    sys=>sys.cars.push(car({x:2.4,z:11}),car({x:-2.4,z:11})),
    sys=>sys.hulls=[car({x:2.4,z:0,speed:0}),car({x:-2.4,z:0,speed:0})],
  ]) {
    const {sys,player,step}=playerScene();
    block(sys); step();
    assert.equal(player.dodge,undefined);
    assert.deepEqual(player.pos,origin);
    assert.equal(sys.reactions.state(player).current.kind,'cover');
  }
});

test('an obstacle appearing during a leap stops the next footfall',()=>{
  const {sys,player,step}=playerScene();
  step(); step();
  const x=player.pos.x;
  sys.world.collide=()=>true;
  step();
  assert.ok(x>0 && x<.6);
  assert.equal(player.pos.x,x);
  assert.equal(player.dodge,null);
});

test('shelter, jumps and scripted movement cannot acquire an automatic step',()=>{
  const {sys,player,step}=playerScene();
  player.grounded=false;
  step();
  player.grounded=true;
  player.speed=2;
  step();
  player.speed=0;
  step(false);
  assert.deepEqual(player.pos,origin);
  assert.equal(sys.reactions.state(player).current,undefined);
});

test('approaching in reverse or across the street, but no reaction to a bridge, miss or receding car',()=>{
  for (const extra of [{speed:-11,z:-10},{heading:Math.PI/2,x:10,z:0}]) {
    const {player,step}=playerScene(extra);
    for (let i=0;i<12;i++) step();
    assert.ok(Math.hypot(player.pos.x,player.pos.z)>1.5);
    assert.equal(player.mesh.position.z,player.pos.z);
  }
  for (const extra of [{y:4},{x:1.6},{speed:-11},{speed:0},{z:4}]) {
    const {player,step}=playerScene(extra);
    step();
    assert.deepEqual(player.pos,origin);
  }
});

test('actual Chatter greeting, reply, horn, crash and blast yield to danger and player actions',t=>{
  const r=new StreetReactions(), p=walker(makeCitizen()), contact=new PedestrianContact();
  const player={_cit:makeCitizen(),pos:{x:0,z:2},y:0,speed:0,heading:0};
  t.after(()=>{p.cit.dispose();player._cit.dispose();});
  contact.player=player;
  const tick=(allow=true)=>{r.edit.restore();r.update(.05,[p],origin,contact,allow);};
  tick();
  const chat=new Chatter(null,{peds:{reactions:r,peds:[p]}});
  chat.voiceOn=false;
  chat._utter(p,null,'player_near_nazdar','Nazdar, jak je?','friendly',null,2);
  const current=a=>r.state(a).current?.kind;
  for (let i=0;i<15;i++) tick();
  assert.equal(current(player),'wave');
  assert.equal(current(p),'wave');
  assert.ok(Math.max(player._cit.parts.armL.rotation.x,player._cit.parts.armR.rotation.x)>1);
  r.event('horn',7,0,17); tick();
  assert.equal(current(player),'look');
  r.event('crash',0,-4,24,0); tick();
  assert.equal(current(p),'startle');
  for (let i=0;i<16;i++) tick();
  assert.equal(current(player),'point');
  r.event('blast',0,-4,35,0); tick();
  assert.equal(current(player),'cover');
  r.event('horn',1,0,17); tick();
  assert.equal(current(player),'cover');
  tick(false);
  assert.equal(current(player),undefined);
  for (let i=0;i<30;i++) tick();
  assert.equal(current(p),'scan');
});

test('real gunfire path validates the shot before broadcasting, duplicates do not restart a flinch',t=>{
  const {p,sys,tick}=street(t);
  const shot={x:5,y:1.2,z:0,end:{x:5,y:1.2,z:20},at:WORLD_EPOCH_MS+1e6,id:'one'};
  sys.onGunfire({...shot,at:0});
  assert.equal(sys.reactions.events.length,0);
  sys.onGunfire(shot);
  tick(.05);
  assert.equal(sys.reactions.state(p).current.kind,'cover');
  sys.onGunfire(shot);
  assert.equal(sys.reactions.events.length,0);
  assert.ok(p.fright);
});

test('idle cycles, held props and complete restoration of the procedural gait',t=>{
  const p=walker(makeCitizen({archetype:'m30',prop:'phone'}));
  t.after(()=>p.cit.dispose());
  p.cit.walk(1,.8,0,1.3);
  const j=p.cit.parts, r=new StreetReactions();
  const sample=()=>['chest','torso','head','armR','armL','elbowR','elbowL','legR','legL'].map(k=>j[k].rotation.toArray());
  const before=sample(), kinds=new Set();
  for (let i=0;i<410;i++) {
    r.update(.05,[p],origin,null,false);
    kinds.add(r.state(p).current?.kind);
    assert.deepEqual(sample()[3],before[3]);
    assert.deepEqual(sample().slice(-2),before.slice(-2));
    r.edit.restore();
    assert.deepEqual(sample(),before);
  }
  assert.ok(kinds.has('wait') && kinds.has('rest'));
  p.conversing=true;
  r.states.delete(p);
  r.update(.05,[p],origin,null,false);
  assert.equal(r.state(p).current.kind,'talk');
});

test('loaded HG skeleton and ordinary body: raised wrist, shielding and pointing, unchanged gait',async t=>{
  const read=file=>readFile(new URL('../public/assets/people/'+file,import.meta.url));
  t.mock.method(globalThis,'fetch',async file=>new Response(await read(file)));
  const regular=makeCitizen({archetype:'m30'});
  t.after(()=>{regular.dispose(); clearPeople(); setCatalog([]);});
  const bank=await hgManifest(''), legacy=JSON.parse(await read('manifest.json'));
  setCatalog([...legacy.avatars,...bank.avatars],legacy.named);
  const data=await read(legacy.clipFile);
  addClipSource(readClipFile(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength)));
  setRoles(legacy.roles,legacy.clips);
  const entry=bank.avatars.find(a=>!a.street && a.sex==='f');
  const av=await loadHG('',entry,new T.Texture(),true);
  const human=makeHuman(av,{indoors:true},{near:true,calm:true,seed:.5});
  t.after(()=>human.dispose());
  for (const body of [regular,human]) {
    const p=walker(body);
    p.pose=0;
    body.walk(.55,1,0,1.4);
    const j=body.parts;
    const hand=()=>{
      body.pose?.();
      body.group.updateMatrixWorld(true);
      return j.handR.getWorldPosition(new T.Vector3());
    };
    const rest=hand(), leg=j.legR.rotation.toArray();
    for (const kind of ['wave','point','angry','startle','cover','talk']) {
      const r=new StreetReactions();
      r.cue(p,kind,0,-4,1);
      r.update(.32,[p],origin,null,false);
      const raised=hand();
      assert.ok(raised.distanceTo(rest)>.18,kind);
      if (kind==='point') assert.ok(raised.z<-.4,JSON.stringify(raised));
      if (kind==='wave' || kind==='cover') assert.ok(raised.y>body.headTop*.79,kind+JSON.stringify(raised));
      assert.deepEqual(j.legR.rotation.toArray(),leg);
      r.edit.restore();
      assert.ok(hand().distanceTo(rest)<.001,kind);
    }
  }
});
