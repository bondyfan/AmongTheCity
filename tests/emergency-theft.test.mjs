import test from 'node:test';
import assert from 'node:assert/strict';
import { CrimeLaw, CALL_T } from '../js/crimelaw.js';
import { PatrolRecognition } from '../js/patrol-recognition.js';
import { reports } from '../js/theft/security/reports.js';
import { createLawHud } from '../js/lawhud.js';
import * as wanted from '../js/wanted.js';

const van = () => ({kind:'van',service:'ambulance',x:0,y:3,z:0,speed:0});
const patrol = () => ({kind:'octavia',police:true,x:0,y:3,z:0,speed:0});
const witness = x => ({...patrol(),x,ai:{}});

function scene() {
  wanted.reset();
  const notices = [];
  const law = new CrimeLaw({wanted,toast:msg=>notices.push(msg)});
  const police = {
    recognition:new PatrolRecognition(), traffic:{patrols:new Set()}, _pool:[],
    officers:{out:[]}, P:{x:500,y:0,z:100}, _los:()=>true, reportsSight:true,
    roll:.99, draws:0, rnd() { this.draws++; return this.roll; },
  };
  function tick(car,seconds) {
    for (let i=0;i<Math.round(seconds*20);i++) {
      law.update(.05,car,police);
      wanted.update(.05,{car,police});
    }
  }
  return {law,police,tick,notices};
}

test('only a successful takeover, never a livery, reservation or legitimate vehicle',()=>{
  const {law,tick}=scene();
  function allowed(car, handover) {
    law.takeVehicle(car,handover);
    law.update(200,car);
    assert.equal(law.emergency.progress,null);
  }
  allowed(van(),{serviceTaken:false});
  allowed(patrol(),{});
  allowed({...van(),service:'funeral'},{serviceTaken:true});
  allowed({kind:'van'},{inTraffic:true});
  allowed({...patrol(),armourKind:'army'},{theft:true});
  law.policeAt=()=>true;
  for (const key of ['owned','story','playerAid','proxy','loan','securityCopy','home','spawnLife','scriptedIgnition']) {
    allowed({...van(),[key]:true},{serviceTaken:true,theft:true});
    allowed({...patrol(),[key]:true},{inTraffic:true,theft:true});
  }
  law.policeAt=()=>false;
  const c=van();
  law.takeVehicle(c,{serviceTaken:true});
  tick(null,180); // passenger or on foot
  assert.equal(law.emergency.progress,null);
  c.owned=true;
  tick(c,180);
  assert.equal(law.emergency.progress,null);
  assert.equal(wanted.heat(),0);
});

test('a witnessed takeover of an empty ambulance or traffic patrol is immediate at its actual height',()=>{
  for (const car of [van(), patrol()]) {
    const {law,tick}=scene();
    law.policeAt=(x,z,r,y)=>x===car.x && z===car.z && y===car.y && r===50;
    law.takeVehicle(car,{serviceTaken:!car.police,inTraffic:car.police});
    assert.equal(wanted.heat(),24);
    assert.equal(wanted.lastStarEvent().source,'police');
    tick(car,200);
    assert.equal(wanted.stars(),0);
    assert.equal(wanted.starEvents().length,1);
  }
});

test('dispatch finds stationary vehicles with the engine off, once, on simulation time',()=>{
  for (const [car,duration] of [[van(),150],[patrol(),120]]) {
    const {law,police,tick,notices}=scene();
    car.ignition='off';
    law.takeVehicle(car,{inTraffic:car.police,serviceTaken:!car.police});
    tick(car,duration-1);
    assert.equal(law.emergency.progress,99);
    assert.equal(wanted.stars(),0);
    tick(car,1.1);
    assert.deepEqual([wanted.heat(),wanted.lastStarEvent().reason,wanted.lastStarEvent().source],[24,'kradez','call']);
    assert.equal(law.emergency.progress,null);
    assert.equal(police.recognition.known.has(car),true);
    assert.match(notices[0],/Dispečink/);
    tick(car,240);
    assert.equal(wanted.stars(),0);
    assert.equal(law.emergency.progress,100);
    assert.equal(wanted.starEvents().length,1);
    // On the bulletin even after losing the pursuit. A real sighting can
    // reopen the search, not staying in an empty garage or changing seats.
    police.traffic.patrols.add(witness(10));
    tick(car,1);
    assert.equal(wanted.stars(),1);
    assert.equal(wanted.lastStarEvent().source,'police');
  }
});

test('exit, a different car, a late network ID and re-entry preserve each clock and the same pass',()=>{
  const {law,police,tick}=scene(), a=van(), b=patrol();
  law.takeVehicle(a,{serviceTaken:true});
  police.traffic.patrols.add(witness(15));
  tick(a,90);
  assert.equal(police.draws,1);
  tick(null,3);
  assert.equal(law.emergency.progress,null);
  law.takeVehicle(b,{inTraffic:true});
  tick(b,6);
  assert.equal(police.draws,2);
  assert.ok(law.emergency.progress<=5);
  a.cid='u:late';
  law.takeVehicle(a,{});
  tick(a,59);
  assert.equal(law.emergency.progress,99);
  assert.equal(police.draws,2);
  tick(a,1.1);
  assert.equal(wanted.stars(),1);
  assert.ok(police.recognition.known.has(a.cid));
});

test('a siren speeds up the existing clock only while active',()=>{
  const {law,tick}=scene(), a=van();
  law.takeVehicle(a,{serviceTaken:true});
  tick(a,40);
  a.siren=true;
  tick(a,60);
  a.siren=false;
  tick(a,4);
  assert.equal(wanted.stars(),0);
  tick(a,1.1);
  assert.equal(wanted.lastStarEvent().source,'call');
});

test('a real crew must see the vehicle on the same road level, with one draw per encounter',()=>{
  const {law,police,tick}=scene(), c=patrol(), u=witness(12);
  law.takeVehicle(c,{inTraffic:true});
  for (const invalid of [c,{...witness(15),ai:null},{...witness(10),driver:{dead:true}},
    {...witness(8),seats:[{}]},{...witness(8),damage:1},{...witness(9),owned:true},witness(40)])
    police.traffic.patrols.add(invalid);
  police.traffic.patrols.add(u);
  u.y=10;
  tick(c,1);
  u.y=c.y;
  police._los=()=>false;
  tick(c,1);
  police._los=()=>true;
  police.city={solidAt:x=>x>5 && x<6};
  tick(c,1);
  assert.equal(police.draws,0);
  police.city=null;
  police.roll=.04;
  tick(c,15);
  assert.equal(police.draws,1);
  assert.equal(wanted.stars(),0);
  police._los=()=>false;
  tick(c,2);
  u.x=42; police._los=()=>true;
  tick(c,3);
  u.x=10;
  tick(c,30);
  assert.equal(police.draws,1);
  u.x=95;
  tick(c,1);
  u.x=10;
  tick(c,1);
  assert.equal(police.draws,2);
  assert.equal(wanted.lastStarEvent().source,'police');
  assert.equal(wanted.heat(),24);
});

test('two officers and their car share one roll, a second crew has its own',()=>{
  const {law,police,tick}=scene(), c=van(), unit={car:witness(11)};
  law.takeVehicle(c,{serviceTaken:true});
  police._pool.push(unit);
  police.officers.out.push({unit,x:9,z:0,y:3},{unit,x:15,z:0,y:3});
  tick(c,1);
  assert.equal(police.draws,1);
  c.siren=true;
  police.roll=.09;
  tick(c,1);
  assert.equal(police.draws,1);
  police.traffic.patrols.add(witness(23));
  tick(c,1);
  assert.equal(police.draws,2);
  assert.equal(wanted.lastStarEvent().source,'police');
});

test('a paramedic or police witness retains the original robbery charge, a failed call leaves dispatch',()=>{
  for (const how of ['immediate','approach','call','failed']) {
    const {law,tick}=scene(), c=van(), victim={};
    c.rescue=true;
    law.policeAt=()=>how==='immediate';
    law.carjack(c,victim);
    law.policeAt=()=>how==='approach';
    c.rescue=false;
    law.takeVehicle(c,{serviceTaken:true});
    tick(c,1);
    assert.equal(law.emergency.progress,null);
    if (how==='failed') victim.dead=true;
    tick(c,CALL_T);
    assert.equal(law.calls.length,0);
    if (how==='failed') {
      assert.equal(wanted.stars(),0);
      tick(c,141);
      assert.equal(wanted.heat(),24);
    } else {
      assert.equal(wanted.heat(),46);
      assert.equal(wanted.lastStarEvent().reason,'prepadeni');
      assert.equal(wanted.lastStarEvent().source,how==='call'?'call':'police');
      tick(c,160);
      assert.equal(wanted.stars(),0);
      assert.equal(wanted.starEvents().length,1);
    }
  }
});

test('station lock and ignition use the same report, never a second generic missing car alert',()=>{
  for (const how of ['witness','police','quiet']) {
    const {law,police}=scene(), c={...patrol(),stationPatrol:true,cid:'u:station:7:8'};
    const notices=[];
    law.witnesses=()=>how==='witness'?[{}]:[];
    law.policeAt=()=>how==='police';
    const security=reports({law:()=>law,driving:()=>c,police:()=>police,notify:m=>notices.push(m)},
      {active:()=>false});
    security.event(c,'unlock',0,0,3);
    c.theftAccess='open';
    law.takeVehicle(c,{});
    c.theftAccess='started';
    security.event(c,'drive',0,0,3);
    for (let i=0;i<2600;i++) {
      security.step(.05);
      law.update(.05,c,police);
      wanted.update(.05,{car:c,police});
    }
    assert.deepEqual(notices,[]);
    assert.equal(wanted.starEvents().length,1);
    assert.equal(wanted.lastStarEvent().source,how==='police'?'police':'call');
    assert.equal(wanted.stars(),how==='quiet'?1:0);
  }
});

test('an active search learns the plate without another charge and clear cancels the clock',()=>{
  const {law,police,tick}=scene(), car=patrol();
  wanted.add('strelba');
  law.takeVehicle(car,{inTraffic:true});
  law.update(121,car,police);
  assert.equal(wanted.heat(),24);
  assert.ok(police.recognition.known.has(car));
  law.clear();
  wanted.clear();
  tick(car,170);
  assert.equal(wanted.stars(),0);
  assert.equal(law.emergency.progress,null);
});

test('the HUD writes changed percentages only and distinguishes a listed plate from a new theft',()=>{
  const classes=new Set(['hidden']), values=[];
  const el={firstElementChild:{},lastElementChild:{},
    classList:{toggle:(k,on)=>on?classes.add(k):classes.delete(k)},
    setAttribute:(key,value)=>values.push([key,value]),style:{setProperty:(key,value)=>values.push([key,value])}};
  const hud=createLawHud({getElementById:id=>id==='vehicle-suspicion'?el:null});
  const car=van();
  const risk=n=>hud(car,0,'Sanitka',0,n);
  risk(0);
  assert.ok(!classes.has('hidden'));
  risk(76);
  risk(76);
  assert.equal(values.length,4);
  assert.deepEqual(values.slice(-2),[['aria-valuenow','76'],['--level','76%']]);
  assert.ok(classes.has('high'));
  assert.equal(el.lastElementChild.textContent,'76 %');
  risk(100);
  assert.equal(el.firstElementChild.textContent,'Hledaný vůz');
  hud(null,0,'',0,100);
  assert.ok(classes.has('hidden'));
});
