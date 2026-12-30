import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import './car-canvas.mjs';
import { stubVehicles } from './flow-harness.mjs';
import * as wanted from '../js/wanted.js';
import { PoliceRadio } from '../js/police-radio/dispatch.js';
import { FLEET } from '../js/policetune.js';
register(new URL('./three-alias.mjs',import.meta.url));
const { Police } = await import('../js/police.js');

const dt = .05;
function vehicle(cid,z=0) {
  return {x:0,y:0,z,cid,kind:'bmw',color:0x15171b,speed:5,heading:Math.PI,len:4.6,wid:1.82,
    mesh:{userData:{registration:'5E3 7082'}}};
}

// Stage a straight street with fixed speeds. Exercise the normal police,
// wanted and radio updates without bullets or steering changing the test.
function street(t, kind, duty='moving', roll=.95) {
  wanted.reset();
  const five = ['tank','transport','air'].includes(kind);
  wanted.restore(five ? {heat:250,victims:12} : {heat:210,victims:4});
  const city = {}, vehicles = stubVehicles();
  const traffic = {patrols:new Set(),setSiren(c,on){c.siren=on;}};
  const police = new Police({traffic,city,vehicles,wanted,vitals:{down:()=>false},rnd:()=>.95});
  let time=100, draws=0;
  police.clock=()=>time;
  police._recruitAt=Infinity;
  police._drive=(unit,dt)=>{unit.car.z=unit.z-=unit.speed*dt;};
  police.gunfire.shoot=()=>'blocked';
  if(kind!=='air') police.air._launch=()=>{}; // no extra observers at five stars
  const calls=[];
  const radio=new PoliceRadio({ready:()=>true,busy:()=>false,duck(){},release(){},
    play:parts=>calls.push(parts.map(([id])=>id))},false,()=>0);
  const me=vehicle('a'), other=vehicle('b',-5);
  function step(car=me, z=car?.z ?? 0) {
    time+=dt;
    const ctx={x:car?.x ?? 0,y:car?.y ?? 0,z,car,onFoot:!car,police};
    wanted.update(dt,ctx);
    police.update(dt,ctx);
    radio.update(wanted,ctx,true);
  }
  const c=vehicles.add('octavia',0,13,0);
  c.speed=duty==='moving' ? 2.5 : 0;
  let u, officer;
  if(kind==='traffic') {
    traffic.patrols.add(c);
    c.ai={car:c,edge:{pts:[]},reverse:1};
  } else if (kind==='transport') {
    u={kind,clearTarget:(x,z,ctx)=>police._los(x,z,ctx.px,ctx.pz,Math.hypot(x-ctx.px,z-ctx.pz))};
    officer=police.officers.rappel(u,0,{heading:0,ground:0});
    Object.assign(officer,{x:0,y:0,z:13,state:'chase',landingY:null});
  } else if (kind==='air') {
    const air=police.air;
    air._fix({px:0,py:0,pz:0});
    air._launch(duty,1,Math.PI,80);
    air._fly=()=>{}; // hold heading and range, leave the real pilot scan enabled
    u=air.units[0];
    u.delivered=true;
    u.fired=true;
  } else {
    u=c.pursuit=Object.assign(police._pool[0],{free:false,kind,car:c,x:0,y:0,z:13,speed:c.speed,wid:c.wid,
      slot:FLEET.indexOf(kind),mode:duty==='parked' ? 'parked' : 'rail',nextShot:Infinity});
    if(duty==='foot') {
      police._deploy(u,1);
      officer=police.officers._rec.find(r=>r.unit===u);
      officer.nextShot=Infinity;
    }
    if(duty==='release') { u.release=true; u.releaseAt=Infinity; }
    if(duty==='cordon') u.cordon={x:0,z:13};
  }
  police.rnd=()=>{draws++;return roll;};
  t.after(()=>{police.dispose();wanted.reset();});
  function walk() {
    step(me);
    for(let i=0;i<34;i++) step(null,-i*.15);
  }
  return {police,city,c,u,officer,me,other,step,walk,calls,draws:()=>draws};
}

const cases = [
  ...['patrol','tactical','army','tank'].flatMap(kind=>
    ['moving','stopped','parked','release',...(kind==='tank' ? [] : ['foot'])].map(duty=>[kind,duty])),
  ['patrol','cordon'], ['traffic','reversing'], ['transport','landed'],
];

for (const [kind,duty] of cases) {
  test(kind+' '+duty+' alone reports a witnessed boarding and the correct plate',t=>{
    const {police,walk,step,other,calls,draws}=street(t,kind,duty);
    const heat=wanted.heat(), stars=wanted.stars();
    walk();
    assert.equal(stars,kind==='tank'||kind==='transport'?5:4);
    step(other);
    assert.equal(police.recognition.unknown,false,'witness lost the driver at boarding');
    assert.equal(police.search.fix.z,other.z);
    assert.ok(police.search.fix.driving && police.sees && wanted.seen());
    for(let i=0;i<60;i++) {
      other.z-=.05;
      step(other);
      assert.ok(police.sees && !wanted.searching());
    }
    assert.equal(draws(),0);
    assert.deepEqual([wanted.heat(),wanted.stars()],[heat,stars]);
    assert.equal(calls.filter(([id])=>id==='switched').length,1);
    assert.deepEqual(calls.find(([id])=>id==='alert2'),
      ['alert2','bmw','black','plate','5','E','3','7','0','8','final2']);
    assert.ok(!calls.some(([id])=>/^(lost|coords|seek|check)/.test(id)));
  });

  test(kind+' '+duty+' alone misses an unseen switch once, then knows the old car',t=>{
    const {police,city,walk,step,me,other,calls,draws}=street(t,kind,duty,.20);
    walk();
    assert.ok(police.sees && wanted.seen());
    const fix={...police.search.fix};
    city.buildingAt=(x,z)=>z>2 && z<6;
    step(other);
    assert.equal(draws(),0);
    assert.ok(!police.sees && police.recognition.unknown);
    city.buildingAt=null;
    for(let i=0;i<78;i++) step(other);
    assert.equal(draws(),1);
    assert.ok(!police.sees && wanted.searching());
    assert.deepEqual(police.search.fix,fix);
    assert.ok(!calls.some(([id])=>id==='switched'));
    assert.ok(calls.some(([id])=>id==='lost1'));
    step(me);
    assert.ok(police.sees && wanted.seen());
    assert.equal(draws(),1);
  });

  test(kind+' '+duty+' can recognize an unseen replacement by face below 20 percent',t=>{
    const {police,city,walk,step,other,calls,draws}=street(t,kind,duty,.19999);
    walk();
    city.solidAt=(x,y,z)=>Math.abs(z-4)<.2;
    step(other);
    assert.equal(draws(),0);
    assert.ok(police.recognition.unknown && !police.sees);
    city.solidAt=null;
    for(let i=0;i<35;i++) step(other);
    assert.equal(draws(),1);
    assert.ok(police.sees && wanted.seen() && !police.recognition.unknown);
    assert.equal(calls.filter(([id])=>id==='switched').length,1);
  });
}

for (const kind of ['gunship','transport']) {
  test(kind+' has to see both the pedestrian and the vehicle',t=>{
    const {police,walk,step,other,calls,draws}=street(t,'air',kind);
    walk();
    assert.ok(police.air.sees && wanted.seen());
    step(other);
    assert.ok(police.air.sees && police.sees && police.search.fix.driving);
    assert.ok(police.recognition.known.has(other.cid));
    for(let i=0;i<35;i++) step(other);
    assert.equal(draws(),0);
    assert.equal(calls.filter(([id])=>id==='switched').length,1);
  });
  for (const reason of ['deck','away','no contact']) test(kind+' cannot identify under '+reason,t=>{
    const {police,city,u,walk,step,other,calls}=street(t,'air',kind);
    if(reason==='no contact') u.away=1;
    walk();
    if(reason==='deck') city.supportY=(x,z)=>z<=-5 ? 7 : 0;
    u.away=reason==='away' ? 1 : 0;
    const fix={...police.search.fix};
    for(let i=0;i<12;i++) step(other);
    assert.ok(!police.sees && !police.air.sees && police.recognition.unknown);
    assert.deepEqual(police.search.fix,fix);
    assert.ok(!calls.some(([id])=>id==='switched'));
  });
}

test('one visible soldier confirms a series of switches for a patrol behind a wall',t=>{
  const {police,city,walk,step,me,other,calls,draws,officer}=street(t,'army','foot');
  const c=police.vehicles.add('octavia',9,0,0);
  const unit=c.pursuit=Object.assign(police._pool[1],{car:c,free:false,slot:0,x:9,z:0,nextShot:Infinity});
  city.buildingAt=x=>x>4 && x<6;
  walk();
  for(const car of [other,vehicle('c',-3),me,other]) {
    for(let i=0;i<10;i++) step(null,car.z);
    step(car);
    assert.ok(!unit.sees && police.sees && !police.recognition.unknown);
    assert.equal(police.search.fix.z,car.z);
    for(let i=0;i<35;i++) step(car);
  }
  assert.equal(calls.filter(([id])=>id==='switched').length,4);
  assert.equal(police.recognition.known.size,3);
  officer.hp=0;
  city.buildingAt=null;
  step({...other});
  assert.ok(unit.sees && police.sees);
  assert.equal(draws(),0);
  assert.equal(wanted.stars(),4);
});

for(const reason of ['dead','empty','wreck','stolen','driverless','bridge','player','officer down','rappel']) {
  test('a previous sighting cannot survive '+reason,t=>{
    const kind=reason==='rappel'?'transport':'tactical';
    const {police,c,u,walk,step,other,officer,draws}=street(t,kind,reason==='officer down'?'foot':'parked');
    walk();
    if(reason==='dead') c.driver={dead:true};
    if(reason==='officer down') { officer.state='down'; officer.hp=0; }
    if(reason==='rappel') officer.state='rappel';
    if(reason==='empty') c.mesh.userData.carState={driver:null};
    if(reason==='wreck') c.damage=1;
    if(reason==='stolen') c.stolen=true;
    if(reason==='driverless') c._driverIn=false;
    if(reason==='bridge') u.y=c.y=6;
    if(reason==='player') c.seats=[{}];
    step(other);
    assert.ok(police.recognition.unknown && !police.sees);
    assert.equal(draws(),0);
  });
}

test('a different crew seeing only the car cannot combine two half sightings',t=>{
  const {police,c,step,other,walk,draws}=street(t,'tactical');
  walk();
  c.driver={dead:true};
  const car=police.vehicles.add('octavia',1,12,0);
  Object.assign(police._pool[1],{free:false,kind:'army',slot:5,x:1,z:12,car,nextShot:Infinity});
  step(other);
  assert.ok(police.recognition.unknown && !police.sees);
  assert.equal(draws(),1);
});

test('starting on foot gives no free vehicle ID, escape and a new search discard prior evidence',t=>{
  const {police,city,step,other,me,draws}=street(t,'army','stopped');
  step(null,-4);
  city.buildingAt=()=>true;
  step(null,-5);
  city.buildingAt=null;
  for(let i=0;i<45;i++) step(other);
  assert.ok(!police.sees && wanted.searching() && police.recognition.unknown);
  assert.equal(draws(),1);
  for(let i=0;i<1220;i++) step(other);
  assert.equal(wanted.stars(),0);
  assert.equal(police.recognition.known.size,0);
  wanted.restore({heat:210,victims:4});
  step(me);
  step(null,-5);
  wanted.restore({heat:210,victims:4});
  step(other);
  assert.ok(police.sees && !police.recognition.vehicleChange);
  assert.deepEqual([...police.recognition.known],['b']);
});

test('a later witnessed entry overrides an earlier face miss for the same car',t=>{
  const {police,step,other,draws}=street(t,'tactical','stopped');
  step();
  step(other);
  assert.ok(police.recognition.unknown);
  for(let i=0;i<8;i++) step(null,other.z);
  step(other);
  assert.ok(police.sees && !police.recognition.unknown);
  assert.equal(draws(),1);
});

for (const kind of ['patrol','tactical','army','tank']) {
  test(kind+' keeps visual identity beyond the close passing range',t=>{
    const {police,c,u,walk,step,other,draws}=street(t,kind,'stopped');
    c.z=u.z=101;
    walk();
    assert.ok(police.sees);
    step(other);
    assert.ok(police.sees && wanted.seen() && !police.recognition.unknown);
    assert.equal(draws(),0);
  });
}
