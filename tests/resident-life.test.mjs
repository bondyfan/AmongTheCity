import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { buildingPlan,planToWorld } from '../js/interiors.js';
import { residentRoster } from '../js/resident-life.js';
import { overrideTod } from '../js/worldclock.js';
import { CrimeLaw,CALL_T } from '../js/crimelaw.js';
import * as wanted from '../js/wanted.js';
import { PLAYER_SCALE } from '../js/config.js';

register(new URL('./three-alias.mjs',import.meta.url));
const {Scene,Vector3}=await import('three');
const {BuildingModel}=await import('../js/destructible.js');
const {Interiors}=await import('../js/interiorsim.js');
const {PanelHouse}=await import('../js/panel-house.js');
const {InteriorVisit}=await import('../js/interior-visit.js');
const {finishRooms}=await import('../js/residential-detail.js');
const {residentAccess,ResidentWatch}=await import('../js/resident-watch.js');

function building(t,type,id=2851,w=23,d=14,lv=3) {
  const f={_id:id,t:type,h:lv*3.1+.5,lv,r:'gabled',o:[[0,0],[w,0],[w,d],[0,d]],
    _ent:{x:w/2,z:0,i:0,t:.5,nx:0,nz:-1,w:2,len:w}};
  const p=buildingPlan(f,[],[],217);
  p.facades=false;
  const scene=new Scene(),m=new BuildingModel(scene,f,p,{}, {shellOnly:true});
  m.bb={minX:0,maxX:w,minZ:0,maxZ:d};
  m.addShell();
  m.ensureInterior();
  const visit=new InteriorVisit(scene);
  const sim=Object.assign(Object.create(Interiors.prototype),{
    scene,visit,occupants:[],models:new Map([[id,m]]),enabled:true
  });
  const point=(u,v)=>planToWorld(p.fr,u,v,{});
  t.after(()=>{
    while (sim.occupants.length) sim._despawn(0);
    visit.dispose();m.dispose();overrideTod(null);
  });
  return {m,p,sim,visit,point};
}

test('desks pair with their own chair and monitor before entry, night shift is smaller',t=>{
  const {m,sim,p}=building(t,'office');
  const day=residentRoster(m,11), night=residentRoster(m,2);
  assert.ok(day.length>2 && night.length<day.length);
  overrideTod(11/24);
  sim._populate(m,true);
  assert.equal(sim.occupants.length,day.length);
  assert.equal(new Set(day.map(a=>a.b)).size,day.length);
  for(const o of sim.occupants) {
    const {seat,cit}=o;
    assert.equal(o.activity,'work');
    assert.equal(seat.b.office,seat.monitor.office);
    assert.ok(seat.monitor.working);
    assert.equal(seat.b.office,seat.target.office);
    assert.equal(seat.b.propType,'chair');
    assert.ok(seat.height>.24 && seat.height<.68);
    assert.ok(Math.abs(seat.height+o.y-seat.b.top-.036)<.001);
    assert.ok(Math.abs(o.mesh.position.y+cit.parts.pelvis.position.y*PLAYER_SCALE-o.y-seat.height-.083)<.001);
    assert.ok((o.x-seat.target.x)*Math.sin(o.heading)+(o.z-seat.target.z)*Math.cos(o.heading)>.54);
    assert.equal(o.y,p.floors[o.fi].y);
  }
  const o=sim.occupants[0];
  sim.visit.rooms={model:m,fi:o.fi};
  const angles=new Set();
  for(let i=0;i<100;i++) {
    sim._occupantStep(.05);
    angles.add(o.cit.parts.armL.rotation.x);
  }
  assert.ok(angles.size>25,'typing interspersed with pauses');
  o.attention={x:o.x-Math.cos(o.heading),z:o.z+Math.sin(o.heading)};
  for(let i=0;i<10;i++) sim._occupantStep(.05);
  assert.equal(o.activity,'alert');
  assert.ok(Math.abs(o.cit.parts.head.rotation.y)>.35);
  o.calling=true;
  o.attention=null;
  for(let i=0;i<15;i++) sim._occupantStep(.05);
  assert.equal(o.activity,'call');
  assert.equal(o.phone.parent,o.cit.parts.handR);
  assert.equal(o.cit.parts.elbowR.rotation.x,2.7);
  o.calling=false;
  for(let i=0;i<50;i++) sim._occupantStep(.05);
  assert.equal(o.phone,null);
  assert.equal(o.activity,'work');
  assert.ok(o.focusK<.002);
  sim.visit.rooms=null;
});

test('home routines use fitted furniture, actual tubs and working screens, one resident per flat',t=>{
  const seen=new Set();
  for (const id of [43,317,299,719,221,521,785,835,962,1091]) {
    const {p,m,sim}=building(t,'apartments',id,32,17,5);
    assert.equal(p.use,'flats');
    for (const h of [9,20]) {
      overrideTod(h/24);
      sim._populate(m,true);
      const seats=m.residentSeats;
      assert.ok(seats?.length);
      assert.equal(sim.occupants.length,seats.length);
      assert.equal(new Set(seats.map(s=>s.fi+'/'+s.flat)).size,seats.length);
      for(const {seat:s,propRoot} of sim.occupants) {
        seen.add(s.activity);
        assert.ok(s.height>.1 && s.height<.7);
        assert.equal(s.b.flat,s.flat);
        assert.ok(s.flat);
        if (s.activity==='bath') {
          assert.equal(s.b.household.variant,'tub');
          const water=propRoot.getWorldPosition(new Vector3());
          assert.ok(Math.hypot(water.x-s.b.x,water.z-s.b.z)<.001);
          assert.ok(Math.abs(water.y-s.b.top-.069)<.001);
        }
        if (s.activity==='reading') assert.ok(propRoot.visible && propRoot.children.length);
        if (s.activity==='television') assert.ok(s.target.propType==='tv' && s.target.playing);
        if (s.activity==='work') {
          assert.ok(s.b.propType==='chair' && Math.abs(s.target.laptop)===1);
          const {items,lights}=finishRooms(m,s.fi,s);
          assert.ok(items.some(a=>a.style==='officeChart' && Math.hypot(a.x-s.x,a.z-s.z)<1));
          assert.ok(lights.some(a=>a.room===s.room && Math.abs(a.y-s.target.top-.476)<.001));
        }
      }
      while (sim.occupants.length) sim._despawn(0);
      m.populated=false;
    }
    if (seen.size===5) break;
  }
  assert.deepEqual([...seen].sort(),['bath','lounge','reading','television','work']);
});

test('the first streaming slice places the nearest worker and reserves the equipment of later arrivals',t=>{
  const {m,sim}=building(t,'office');
  overrideTod(11/24);
  sim._doorTarget=m.f;
  sim._populate(m,false);
  const seats=m.residentSeats;
  assert.ok(seats.length>1 && seats.every(s=>s.monitor.working));
  assert.equal(sim.occupants.length,0);
  sim._stepPopQ(-1);
  assert.equal(sim.occupants.length,1);
  const first=sim.occupants[0];
  assert.equal(first.seat,seats[0]);
  assert.equal(first.activity,'work');
  sim._stepPopQ(Infinity);
  assert.equal(sim.occupants.length,seats.length);
  assert.equal(sim.occupants[0],first);
});

function scenario() {
  const room={u0:-6,u1:6,v0:-5,v1:5,kind:'living'};
  const plan={id:88,use:'house',fr:{ux:1,uz:0,vx:0,vz:1,cx:0,cz:0},floors:[{y:0,rooms:[room]}]};
  let wall=false;
  const m={plan,f:{},interiorBuilt:true,bb:{minX:-6,maxX:6,minZ:-5,maxZ:5},
    tracePieces(a,b,d,test) {if(wall) test({x:0,z:0,y:1,hx:5,hy:1.5,hz:.05,yaw:0});}};
  const people=[0,1].map(x=>({model:m,fi:0,x,z:2,hp:100,state:'walk',heading:0,mesh:{visible:true,position:{y:0}}}));
  const sim={visit:{rooms:{model:m,fi:0}},occupants:people,modelAt:(x,z)=>Math.abs(z)<5?m:null};
  const player={pos:{x:0,z:-2},y:0,speed:0};
  const speech=[];
  const watch=new ResidentWatch(()=>.9,(actor,text)=>speech.push(text));
  const law=new CrimeLaw({wanted,witnesses:()=>assert.fail('street witnesses'),policeAt:()=>assert.fail('outside patrol')});
  const run=seconds=>{for(let i=0;i<seconds*20;i++){watch.step(sim,.05,player,law);law.update(.05);}};
  return {room,plan,sim,people,player,watch,speech,law,run,wall:value=>{wall=value;}};
}

test('no wall, street, upstairs, ownership, reception, neighbour or corridor false positives',()=>{
  const {wall,run,player,people,plan,room,speech,law}=scenario();
  wall(true); run(15);
  wall(false); player.pos.z=-5.2; run(2);
  player.pos.z=-2; player.y=3; run(2);
  player.y=0; player.home={buildingId:88}; run(2);
  plan.use='office'; room.kind='office'; room.reception=true; run(2);
  room.kind='corridor'; run(2);
  plan.use='flats'; room.kind='living'; room.flat=2;
  for(const o of people) o.flat=1;
  run(2); room.flat=1; player.home={buildingId:88,fi:0,flat:1}; run(2);
  assert.equal(speech.length,0);
  assert.equal(law.calls.length,0);
  player.home.flat=2; run(2);
  assert.equal(speech.length,1);
});

test('interruption, early exit, sustained trespass, one delayed witness and one real wanted star',()=>{
  wanted.reset();
  const {people,player,run,speech,watch,law,wall}=scenario();
  player.pos.z=4.5;
  run(2); assert.equal(speech.length,0);
  player.speed=1; run(1); player.speed=0;
  assert.ok(people[0].attention);
  player.pos.z=-6; run(3);
  assert.ok(!people[0].attention && !law.calls.length);
  player.pos.z=-2; run(6.5);
  assert.match(speech.at(-1),/policii/);
  assert.equal(law.calls.length,0);
  wall(true); run(6);
  assert.equal(law.calls.length,0);
  wall(false); run(10.2);
  assert.equal(watch.stage,3);
  assert.equal(law.calls.length,1);
  assert.equal(law.calls[0].callers.length,1);
  assert.ok(people[0].calling);
  assert.equal(wanted.stars(),0);
  player.pos.z=-6; run(1);
  player.pos.z=-2; run(CALL_T);
  assert.equal(people[0].calling,false);
  assert.equal(wanted.stars(),1);
  assert.equal(wanted.lastCrime(),'neoprávněné vniknutí');
  run(15);
  assert.equal(law.calls.length,0);
  assert.equal(wanted.heat(),20);
  wanted.reset();
});

test('one decision per visit, including hesitant witnesses and moving between doors during a call',()=>{
  wanted.reset();
  for (const [draw,seconds,count] of [[.85,6.2,1],[.86,6.2,0],[.979,10.2,1],[.98,15,0]]) {
    const {watch,law,run}=scenario();
    let rolls=0;
    watch.random=()=>{rolls++;return draw;};
    run(seconds);
    assert.equal(law.calls.length,count);
    assert.equal(rolls,1);
  }
  const {watch,law,run,plan}=scenario();
  watch.random=()=>0;
  run(6.3);
  plan.id++;
  run(6.3);
  assert.equal(law.calls.length,1);
  assert.equal(wanted.stars(),0);
});

test('a witness killed before connection cannot complete the call, relaxed play stays peaceful',()=>{
  wanted.reset();
  const {run,law,sim,player}=scenario();
  run(10.2);
  law.calls[0].callers[0].dead=true;
  run(CALL_T);
  assert.equal(wanted.stars(),0);
  const speech=[];
  const watch=new ResidentWatch(()=>0,(_,text)=>speech.push(text));
  for(let i=0;i<120;i++) watch.step(sim,.1,player,null);
  assert.ok(speech.length>0 && !speech.join(' ').includes('policii'));
});

test('local panel knock and invitation apply to one flat and end on leaving, an open door alone is private',t=>{
  const {sim,m,p,point,visit}=building(t,'panel',18,49,12,7);
  const h=m.house=visit.house=new PanelHouse(m,visit.ledger);
  h.show(1,true);
  const unit=h.floor.units.find(r=>(r.door.num+p.block.seed)%4!==3 && r.span>5);
  assert.ok(unit);
  const d=unit.door;
  const player={pos:point(d.u,d.v-d.side*.75),y:h.floor.y};
  visit.pos=player.pos;
  visit.populate(h,sim);
  const o=sim.occupants.find(a=>a.unit===unit);
  assert.ok(o);
  const speech=[];
  const watch=new ResidentWatch(()=>.4,(_,text)=>speech.push(text));
  const law=new CrimeLaw();
  const wait=seconds=>{
    visit.pos=player.pos;
    for (let i=0;i<60*seconds;i++) {
      visit.resident(o,1/60);
      h.step(1/60,player,sim.occupants);
      watch.step(sim,1/60,player,law);
      law.update(1/60);
    }
  };
  assert.equal(residentAccess(sim,player,.1),undefined);
  assert.ok(h.use(player,'knock'));
  wait(6);
  assert.ok(h.read(d).open);
  player.pos=point(d.u,d.v+d.side*.95);
  assert.equal(residentAccess(sim,player,.1).access,'guest');
  wait(10);
  assert.equal(speech.length,0);
  assert.equal(law.calls.length,0);
  assert.equal(residentAccess(sim,player,29).access,'guest');
  player.pos=point(d.u,d.v-d.side*.75);
  wait(1);
  assert.equal(watch.access,undefined);
  assert.ok(h.read(d).open);
  player.pos=point(d.u,d.v+d.side*.95);
  wait(6.5);
  assert.equal(watch.access,'intrusion');
  assert.equal(speech.length,2);
  assert.equal(law.calls.length,1);
  assert.equal(law.calls[0].callers[0],o);
});
