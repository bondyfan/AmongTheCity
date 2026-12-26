import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import './car-canvas.mjs';
import { Combat } from '../js/combat.js';
import { CrimeLaw, CALL_T } from '../js/crimelaw.js';
import { ARMS } from '../js/armory.js';
import { setPlayRules } from '../js/playrules.js';
import * as wanted from '../js/wanted.js';
import { reportMedicAttack, clearMedicAlerts } from '../js/incidents/medic-alert.js';
register(new URL('./three-alias.mjs',import.meta.url));
const { Group, Scene }=await import('three');
const { createLayer }=await import('../js/incidents/police-scene.js');
const { Police }=await import('../js/police.js');
const { FootCombat }=await import('../js/foot-combat.js');
const { RescueCrew }=await import('../js/rescue-crew.js');

const dt=1/30;
const fire={id:1,buildingId:'house',x:0,y:8,z:12,groundY:0,radius:6,age:3,phase:'burn'};
function rig(t) {
  wanted.reset();
  clearMedicAlerts();
  const scene=new Scene(), cars=new Set(), calls=[], warnings=[];
  const world={scene, walkY:()=>0, buildingAt:(x,z)=>z>=12 && Math.abs(x)<9};
  const vehicles={cars,remove(c){cars.delete(c);}};
  const traffic={world,edges:[],cars:new Set(),blockers:[],
    spawnPatrol(x,z,heading) {
      const car={x,z,heading,y:0,speed:0,len:4.6,wid:1.8,kind:'octavia',mesh:new Group(),police:true};
      cars.add(car);
      return car;
    },
    steal(car) { this.cars.delete(car); car.ai=null; },
    setSiren(car,on) { car.siren=on; },
  };
  let a={x:-400,z:0,out:[],inn:[]};
  for (let x=-350;x<=400;x+=50) {
    const b={x,z:0,out:[],inn:[]};
    const e={a,b,road:{w:7},pts:[[a.x,0],[x,0]],cum:[0,50],len:50,offSign:1,off0:a.x,
      speed:14,fdx:1,fdz:0,ldx:1,ldz:0,mx:x-25,mz:0,vertAng:[0,0]};
    traffic.edges.push(e); a.out.push(e); b.inn.push(e); a=b;
  }
  const player={pos:{x:1,z:9},heading:0,y:0};
  const peds={peds:[{x:2,z:5,state:'walk',calm:0}],groundAt:world.walkY,
    panic(...args) { calls.push(args); this.peds[0].calm=8; }};
  let now=100;
  const police=new Police({scene,city:world,traffic,vehicles,wanted,rnd:()=>.43,
    vitals:{down:()=>false,damage(){}},say:(_,cue)=>warnings.push(cue)});
  police.clock=()=>now;
  const ctx={police,traffic,vehicles,scene,world,peds,player,wanted};
  const law=new CrimeLaw({wanted,witnesses:()=>[{}]});
  const layer=createLayer(ctx);
  const tick=(seconds,fires=[],shoot=false)=>{
    for (let i=0;i<Math.round(seconds/dt);i++) {
      now+=dt;
      if (shoot && i%10===0) police.orders.fired();
      layer.update(dt,fires);
      const pos={...player.pos,y:0,onFoot:true,car:null,police};
      law.update(dt);
      wanted.update(dt,pos);
      police.update(dt,pos);
    }
  };
  t.after(()=>{ layer.dispose(); police.dispose(); setPlayRules({}); wanted.reset(); });
  return {ctx,layer,law,police,calls,warnings,tick};
}

test('ordinary ambulance, from a shoulder ray through two injuries and death to a single pursuit',t=>{
  const {ctx,law,tick,police}=rig(t);
  const crew=new RescueCrew(ctx,{car:{x:0,y:0,z:0,heading:0,mesh:new Group()},job:{p:{}}});
  t.after(()=>crew.dispose());
  crew.time=2;
  crew.cab(dt,false);
  const actor=crew.actors[0].body.casualty;
  const combat=new Combat();
  const report=(...args)=>law.report(...args);
  combat.onCrime(report);
  const gun=Object.assign(Object.create(FootCombat.prototype),{
    combat,report,world:ctx.world,cars:()=>[],arms:{gun:ARMS[1]},stats:{shots:0},
    alertAt:0,hands:{},sounds:{fire(){}},hud:{feedback(){}},fx:{fire(){}},
    onShot:()=>police.orders.fired(),
  });
  for (const [hp,heat,stars] of [[66,46,2],[32,46,2],[0,80,3]]) {
    const x=actor.x,z=actor.z+6;
    ctx.player.pos={x,z};
    gun.fire(ctx.player,{position:{x,y:1.408,z},getWorldDirection:d=>d.set(0,-.3,-6).normalize()},0);
    tick(.6);
    assert.equal(gun.stats.last.kind,'body');
    assert.deepEqual([actor.hp,wanted.heat(),wanted.stars(),wanted.victims()],[hp,heat,stars,1]);
    assert.equal(law.calls.length,0);
    assert.ok(police.units.length);
  }
  tick(CALL_T+2);
  assert.equal(wanted.heat(),80);
  assert.equal(wanted.lastCrime(),'zabití záchranáře');
  assert.equal(new Set(police.units.map(u=>u.slot)).size,police.units.length);
});

test('four-field radio reports upgrade an injury once and keep other victims distinct',t=>{
  const {tick}=rig(t);
  for (const fatal of [false,false,true,true]) {
    reportMedicAttack({x:0,z:5,byPlayer:true,fatal});
    tick(.6);
    assert.deepEqual([wanted.heat(),wanted.victims()],[fatal ? 80 : 46,1]);
  }
  reportMedicAttack({x:1,z:5,byPlayer:true,fatal:false});
  tick(.6);
  assert.equal(wanted.victims(),2);
});

test('no charge for another attacker, a reset, invalid data or peaceful play',t=>{
  const {ctx,layer,tick,police}=rig(t);
  const shot={x:4,z:6,byPlayer:true,fatal:true};
  reportMedicAttack(shot); layer.reset();
  for (const byPlayer of [false,null,undefined,1,'true']) reportMedicAttack({...shot,byPlayer});
  reportMedicAttack({...shot,z:NaN});
  tick(.5);
  assert.equal(wanted.stars(),0);
  ctx.relaxed=true;
  reportMedicAttack(shot); tick(1,[fire]);
  ctx.relaxed=false;
  setPlayRules({mode:'server',world:'relaxed'});
  reportMedicAttack(shot); tick(1,[fire]);
  setPlayRules({});
  tick(1);
  assert.equal(wanted.heat(),0);
  assert.equal(police.cars.length,0);
});

test('one marked patrol for two breaches, physically strung tape, crowd control, packing and departure',t=>{
  const {ctx,police,calls,tick}=rig(t);
  const list=[fire,{...fire,id:2,x:14}];
  tick(1,list);
  const car=police.cars[0], start=car.x;
  assert.ok(car.siren && start < -50);
  assert.equal(ctx.scene.getObjectByName('police-cordon'),undefined);
  let partial=false;
  for (let i=0;i<70;i++) {
    tick(.5,list);
    const strip=ctx.scene.getObjectByName('police-tape');
    if (strip?.visible && strip.geometry.boundingSphere.radius<3) partial=true;
  }
  const cordon=ctx.scene.getObjectByName('police-cordon');
  assert.ok(partial);
  assert.ok(car.x>start+40 && car.x<0 && car.speed===0);
  assert.equal(police.cars.length,1);
  assert.equal(police.units.length,0);
  assert.equal(police.officers.out.length,2);
  assert.ok(police.officers.out.every(r=>r.state==='cordon'));
  assert.equal(cordon.children[0].count,4);
  for (const strip of cordon.children.slice(1)) {
    assert.ok(strip.visible && strip.geometry.boundingSphere.radius>4);
    assert.ok(strip.geometry.attributes.position.array.every(Number.isFinite));
  }
  assert.deepEqual(calls,[[0,12,16]]);
  assert.equal(wanted.stars(),0);
  assert.equal(police.gunfire.stats.shots,0);
  const parked=car.x;
  tick(18);
  assert.equal(cordon.parent,null);
  assert.equal(police.officers.out.length,0);
  assert.ok(!car.siren && car.x>parked+2);
  tick(20);
  assert.equal(police.cars.length,0);
});

test('the patrol on site takes a real slot, warns, then returns sustained fire',t=>{
  const {ctx,police,tick,warnings}=rig(t);
  tick(34,[fire]);
  const car=police.cars[0], people=[...police.officers.out];
  reportMedicAttack({x:0,z:5,byPlayer:true,fatal:false});
  tick(2,[fire],true);
  assert.ok(police.units.some(u=>u.car===car));
  assert.ok(people.every(p=>police.officers.out.includes(p)));
  assert.deepEqual(warnings,['voice_police_last_warning']);
  assert.equal(police.gunfire.stats.shots,0);
  assert.equal(ctx.scene.getObjectByName('police-cordon'),undefined);
  tick(14,[fire],true);
  assert.equal(police.units.length,2);
  assert.ok(police.gunfire.stats.shots>0);
  const count=police.gunfire.stats.shots;
  tick(4,[fire]);
  const stopped=police.gunfire.stats.shots;
  tick(4,[fire]);
  assert.ok(stopped>=count);
  assert.equal(police.gunfire.stats.shots,stopped);
});

test('a pursuit coming back to the cordon hands off a distant slot to the officers on site',t=>{
  const {ctx,tick,police}=rig(t);
  tick(34,[fire]);
  const onsite=police.cars[0];
  ctx.player.pos={x:390,z:9};
  const e=ctx.traffic.edges.at(-1);
  for (const x of [352,372]) {
    const car=ctx.traffic.spawnPatrol(x,1.55,-Math.PI/2);
    car.ai={edge:e,s:x-350,seg:0,laneOff:1.55};
    ctx.traffic.cars.add(car);
  }
  ctx.traffic.nearestPatrol=()=>ctx.traffic.cars.values().next().value;
  reportMedicAttack({x:390,z:5,byPlayer:true,fatal:false,victim:{}});
  tick(3,[fire],true);
  assert.equal(police.units.length,2);
  assert.ok(!police.units.some(u=>u.car===onsite));
  ctx.player.pos={x:1,z:9};
  tick(.3,[fire],true);
  assert.ok(police.units.some(u=>u.car===onsite));
  assert.deepEqual(police.units.map(u=>u.slot).sort(),[0,1]);
});

test('a scene reset removes its own parked crew and all tape immediately',t=>{
  const {ctx,layer,tick,police}=rig(t);
  tick(32,[fire]);
  assert.ok(ctx.scene.getObjectByName('police-cordon'));
  layer.reset();
  assert.equal(police.cars.length+police.officers.out.length+police.blockers.length,0);
  assert.equal(ctx.scene.getObjectByName('police-cordon'),undefined);
});

test('a queue on the perpendicular access road lets the crew finish on foot along the wall',t=>{
  const {ctx,police,tick}=rig(t);
  const wall=[[0,-25],[10,-25],[10,25],[0,25]];
  ctx.world.interiors={models:new Map([['house',{f:{o:wall}}]])};
  ctx.world.buildingAt=(x,z)=>x>=0 && x<=10 && Math.abs(z)<=25;
  const queue={x:-22,z:1.55,y:0,speed:0,len:5,wid:2,heading:-Math.PI/2};
  ctx.traffic.cars.add(queue);
  const scene=[{...fire,z:0}];
  tick(40,scene);
  assert.equal(police.cars.length,1);
  assert.ok(police.cars[0].x < queue.x-4);
  assert.equal(police.officers.out.length,2);
  assert.equal(ctx.scene.getObjectByName('police-cordon').children[0].count,4);
  for (const officer of police.officers.out) {
    assert.ok(officer.x<0 && Math.abs(officer.z)>10);
  }
});

test('without a fire a nearby ambient patrol responds to the medic before reinforcements',t=>{
  const {ctx,police,tick}=rig(t);
  const e=ctx.traffic.edges.find(e=>e.a.x===-50);
  const car=ctx.traffic.spawnPatrol(-21,1.55,-Math.PI/2);
  car.ai={edge:e,s:29,seg:0,laneOff:1.55};
  ctx.traffic.cars.add(car);
  ctx.traffic.nearestPatrol=()=>car;
  reportMedicAttack({x:0,z:5,byPlayer:true,fatal:false});
  tick(2,[],true);
  assert.equal(police.units[0].car,car);
  assert.ok(car.siren && !ctx.traffic.cars.has(car));
  assert.equal(police.gunfire.stats.shots,0);
  tick(18,[],true);
  assert.equal(police.stats.commandeered,1);
  assert.ok(police.stats.deploys>=1 && police.gunfire.stats.shots>0);
});
