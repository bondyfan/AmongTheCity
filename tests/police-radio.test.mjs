import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
import { MPEGDecoder } from 'mpg123-decoder';
import * as wanted from '../js/wanted.js';
import { CrimeLaw, CALL_T } from '../js/crimelaw.js';
import { reports } from '../js/theft/security/reports.js';
import { pickColor } from '../js/carlook.js';
import { PoliceRadio } from '../js/police-radio/dispatch.js';
import { RadioChannel } from '../js/police-radio/channel.js';
import { clips } from '../js/police-radio/clips.js';
import { description, paintName, registration } from '../js/police-radio/phrases.js';

function vehicle(id = 1, registration = '5E3 7082', speed = 7) {
  return { kind:'bmw', color:0x15171b, speed, mesh:{id, userData:{registration}} };
}
const names = parts => parts.map(([name]) => name);

test('the spoken characters match the fictional plate including zeroes, repeated digits and the final cadence', () => {
  for (const plate of ['5E3 7082', '5E1 0033', '5E9 9999', 'S 4156', 'S 21650']) {
    const parts = registration(plate);
    assert.equal(parts[0][0], 'plate');
    assert.equal(names(parts.slice(1)).join('').replaceAll('final',''), plate.replace(' ',''));
    assert.equal(parts[plate.indexOf(' ')+1][1], 160);
    assert.equal(parts.at(-2)[1], 85);
    assert.ok(parts.at(-1)[0].startsWith('final'));
    assert.ok(parts.every(([key]) => Object.hasOwn(clips,key)));
  }
});

test('missing or malformed information never reads part of a plate or arbitrary input', () => {
  for (const text of [null, undefined, {}, '', '5E0 1111', '5E7 123', '5E8 3?44', 'S 123456', '5E1 0000x'])
    assert.deepEqual(names(registration(text)), ['noPlate']);
  assert.deepEqual(names(description({kind:'__proto__',color:NaN}, 'update')), ['update','noModel','noPlate']);
  assert.deepEqual(names(description(vehicle(), 'alert2')).slice(0,4), ['alert2','bmw','black','plate']);
  assert.equal(description({kind:'bus'},'alert1',true)[1][0], 'islandBus');
});

test('fleet colours, saturated paint, black zero and unknowns', () => {
  for (const kind of ['bmw','octavia','van','tesla','truck','bus']) {
    for (let i=0; i<=200; i++) assert.ok(clips[paintName(pickColor(kind,i/200))]);
  }
  assert.deepEqual([0,0x15171b,0x3fa0d8,0xd9641e,0xd9a514,0x7fb23a,0x1fa39a,0x4b2d6b,0xffffff].map(paintName),
    ['black','black','blue','orange','yellow','green','teal','purple','white']);
  for (const h of [null,undefined,-1,0x1000000,'#000000']) assert.equal(paintName(h),null);
});

const estate = () => ({...vehicle(),kind:'octaviaCombi',color:0xb9bec4});
const ambulance = () => ({...vehicle(2,'5E4 2250'),kind:'van',color:0xffffff,service:'ambulance'});

test('service identity survives handover and never comes from paint, a beacon or rescue alone', () => {
  const patrol = {...estate(),police:true};
  for (const [car,expected] of [
    [patrol,['patrolOctavia','plate']],
    [{...patrol,kind:'octavia'},['patrolOctavia','plate']],
    [{...patrol,kind:'compactSUV'},['patrolCar','plate']],
    [{...estate(),siren:true,_cop:{}},['octaviaCombi','silver','plate']],
    [{...ambulance(),rescue:false},['ambulance','plate']],
    [{...ambulance(),rescue:true,service:'funeral'},['funeral','plate']],
    [{...ambulance(),service:null},['van','white','plate']],
    ...['tactical','army','tank'].map(armourKind=>[{...patrol,armourKind},[armourKind,'noPlate']]),
  ]) {
    for (const lead of ['alert1','alert2','update']) {
      const parts = names(description(car,lead));
      assert.deepEqual(parts.slice(0,expected.length+1),[lead,...expected]);
      assert.ok(parts.every(k=>Object.hasOwn(clips,k)));
    }
  }
});

test('one compressed recording, audible speech in every non-overlapping fragment', async () => {
  const b = readFileSync(new URL('../public/assets/sounds/police-radio.mp3',import.meta.url));
  const decoder = new MPEGDecoder();
  await decoder.ready;
  try {
    const {channelData,sampleRate,errors} = decoder.decode(b);
    assert.deepEqual(errors,[]);
    // mpg123-decoder returns a stereo pair even for the mono source.
    assert.equal(sampleRate,24000);
    const samples = channelData[0];
    let end = 0;
    for (const [key,[offset,duration]] of Object.entries(clips).sort((a,b)=>a[1][0]-b[1][0])) {
      assert.ok(offset > end && duration > 250,key);
      end = offset + duration;
      assert.ok(end * sampleRate / 1000 <= samples.length,key);
      const segment = samples.subarray(offset * sampleRate / 1000, end * sampleRate / 1000);
      let sum = 0;
      for (const s of segment) sum += s*s;
      assert.ok(Math.sqrt(sum / segment.length) > .04,key);
    }
  } finally {
    decoder.free();
  }
  for (let i=0; i<10; i++) assert.ok(clips[i] && clips['final'+i]);
});

// Step the real wanted clock and sight latch. Only the sound device and the
// patrol's line of sight are simulated.
function fixture(car = vehicle()) {
  wanted.reset();
  const unit = {x:10,z:0,sees:false};
  const police = {units:[unit],sees:false,orders:{voiceLeft:0}};
  const ctx = {car, onFoot:!car, x:0, z:0, police};
  const calls = [], duck = [];
  let until = 0, cuts = 0, releases = 0;
  const channel = {
    ready:()=>true,
    busy:()=>wanted.time() < until,
    cancel() { if (this.busy()) cuts++; until = 0; },
    duck(on) { duck.push(on); },
    play(parts) {
      assert.equal(this.busy(),false);
      calls.push(names(parts));
      until = wanted.time() + .6;
      for (const [key,gap] of parts) {
        assert.ok(Object.hasOwn(clips,key),key);
        until += (clips[key][1]+gap)/1000;
      }
    },
    release() { this.cancel(); releases++; },
  };
  const radio = new PoliceRadio(channel,false,()=>0);
  return {
    ctx, police, calls, duck, radio,
    keys:()=>calls.map(c=>c[0]),
    get cuts() { return cuts; },
    get releases() { return releases; },
    finishTurn() { this.step(Math.max(0, until - wanted.time()) + .2); },
    step(seconds, sees, enabled=true, detained=false) {
      if (sees !== undefined) unit.sees = police.sees = sees;
      for (let i=0; i<Math.round(seconds*20); i++) {
        wanted.update(.05,ctx);
        radio.update(wanted,ctx,enabled,detained);
      }
    },
  };
}

for (const [factory,handover,clip,sub] of [
  [()=>({...estate(),police:true}),{inTraffic:true},'stolenPatrol','Hledá se policejní Škoda Octavia.'],
  [ambulance,{serviceTaken:true},'stolenAmbulance','Hledá se sanitka záchranné služby.'],
]) {
  test(clip + ' goes out once on dispatch timeout, without guessing sight or reading a plate', () => {
    const car=factory(), f=fixture(car), notices=[];
    const law=new CrimeLaw({wanted,toast:(_title,opts)=>notices.push(opts.sub)});
    law.takeVehicle(car,handover);
    law.update(119,car);
    f.step(1,false);
    assert.deepEqual(f.calls,[]);
    law.update(32,car);
    f.step(12);
    assert.deepEqual(f.calls,[[clip],['ack1']]);
    assert.deepEqual(notices,[sub]);
    assert.equal(wanted.heat(),24);
  });

  test(clip + ' and the complete plate share the first identification when a patrol sees the theft', () => {
    const car=factory(), f=fixture(car);
    const law=new CrimeLaw({wanted,policeAt:()=>true});
    law.takeVehicle(car,handover);
    f.step(18,true);
    assert.deepEqual(f.calls,[['run1'],[clip,...names(registration(car.mesh.userData.registration))],['ack1']]);
    assert.equal(f.cuts,0);
    assert.equal(wanted.radioReports.stolen,null);
  });
}

test('a late paramedic call identifies the stolen ambulance, never the unseen replacement', () => {
  const car=ambulance(), f=fixture(car), law=new CrimeLaw({wanted});
  car.rescue=true;
  assert.equal(law.carjack(car,{}),'call');
  car.rescue=false;
  law.takeVehicle(car,{serviceTaken:true});
  f.ctx.car={...estate(),police:true};
  law.update(CALL_T+.1,f.ctx.car);
  f.step(12,false);
  assert.deepEqual(f.calls,[['stolenAmbulance','robbery'],['ack1']]);
  assert.equal(wanted.heat(),46);
  f.step(6,true);
  assert.deepEqual(f.calls.at(-1),['alert1','patrolOctavia',...names(registration('5E3 7082'))]);
});

test('a station witness and a later theft during the same search report each service vehicle once', () => {
  const car={...estate(),police:true,stationPatrol:true}, f=fixture(car);
  const law=new CrimeLaw({wanted,witnesses:()=>[{}]});
  const security=reports({law:()=>law,driving:()=>car,notify(){}},{active:()=>false});
  security.event(car,'unlock',0,0,3);
  car.theftAccess='open';
  law.takeVehicle(car,{});
  security.event(car,'drive',0,0,3);
  law.update(CALL_T+.1,car);
  f.step(9,false);
  assert.deepEqual(f.calls,[['stolenPatrol'],['ack1']]);
  const other=f.ctx.car=ambulance();
  law.takeVehicle(other,{serviceTaken:true});
  law.update(151,other);
  f.step(6);
  assert.deepEqual(f.calls.at(-1),['stolenAmbulance']);
  assert.equal(wanted.heat(),24);
});

test('a witnessed switch freezes the stolen service vehicle and its plate until dispatch can reply', () => {
  const f=fixture(estate()), law=new CrimeLaw({wanted,policeAt:()=>true});
  wanted.add('rychlost');
  f.step(18,true);
  f.finishTurn();
  const car=f.ctx.car=ambulance();
  law.takeVehicle(car,{serviceTaken:true});
  f.police.recognition={id:wanted.searchId(),vehicleChange:car,unknown:false};
  f.step(.8,true);
  assert.equal(f.keys().at(-1),'switched');
  car.mesh.userData.registration='5E8 7777';
  f.finishTurn();
  assert.deepEqual(f.calls.at(-1),['stolenAmbulance',...names(registration('5E4 2250'))]);
  f.step(13);
  assert.equal(f.calls.flat().filter(key=>key==='stolenAmbulance').length,1);
  assert.equal(f.cuts,0);
});

test('a civilian twin with the same paint and plate cannot inherit a theft call', () => {
  const car={...estate(),police:true}, f=fixture(car);
  const law=new CrimeLaw({wanted,policeAt:()=>true});
  law.takeVehicle(car,{inTraffic:true});
  const replacement=estate();
  replacement.mesh.id=2;
  f.ctx.car=replacement;
  f.step(20,true);
  assert.deepEqual(f.calls[1].slice(0,4),['alert1','octaviaCombi','silver','plate']);
  assert.deepEqual(f.calls[2],['stolenPatrol']);
  assert.equal(f.calls.flat().filter(key=>key==='plate').length,1);
});

test('a listed patrol is announced again only after a new sighting reopens the search', () => {
  const car={...estate(),police:true}, f=fixture(car), law=new CrimeLaw({wanted});
  law.takeVehicle(car,{inTraffic:true});
  law.update(121,car);
  f.step(8,false);
  wanted.clear();
  f.step(6);
  law.update(121,car);
  assert.equal(wanted.radioReports.stolen,null);
  assert.equal(wanted.stars(),0);
  f.police.recognition={spotsTheft:()=>true,remember(){}};
  law.update(.2,car,f.police);
  f.step(18,true);
  assert.equal(wanted.lastStarEvent().source,'police');
  assert.deepEqual(f.calls.filter(parts=>parts[0]==='stolenPatrol'),
    [['stolenPatrol'],['stolenPatrol',...names(registration('5E3 7082'))]]);
});

test('injuries delaying dispatch never turn one service theft into two reports', () => {
  const car=ambulance(), f=fixture(car), law=new CrimeLaw({wanted,policeAt:()=>true});
  f.police.orders.voiceLeft=3;
  wanted.add('srazeni',undefined,{});
  f.step(3,false);
  law.takeVehicle(car,{serviceTaken:true});
  f.police.orders.voiceLeft=0;
  f.step(13);
  assert.deepEqual(f.calls[0],['hurt1']);
  assert.equal(f.calls.flat().filter(key=>key==='stolenAmbulance').length,1);
  assert.ok(!f.keys().includes('theft'));
});

test('an aborted call, a failed takeover and a cleared case leave no service theft on the radio', () => {
  const car=ambulance(), f=fixture(car), law=new CrimeLaw({wanted}), caller={};
  car.rescue=true;
  law.carjack(car,caller);
  caller.dead=true;
  law.takeVehicle(car,{serviceTaken:false});
  law.update(160,car);
  assert.equal(wanted.radioReports.stolen,null);
  law.takeVehicle(car,{serviceTaken:true});
  law.update(160,car);
  assert.ok(wanted.radioReports.stolen);
  wanted.clear();
  wanted.add('kradez');
  f.step(8,false);
  assert.deepEqual(f.calls,[['theft'],['ack1']]);
});

test('a witness, even a second report, never claims sight or gives away a change of car', () => {
  const f = fixture();
  f.step(1,true);
  assert.deepEqual(f.calls,[]);
  wanted.add('kradez');
  f.step(6,false);
  wanted.add('rychlost');
  f.ctx.car = vehicle(2,'5E4 2250');
  f.step(10);
  assert.deepEqual(f.keys(),['theft','ack1','speeding']);
  f.step(20);
  assert.deepEqual(f.keys(),['theft','ack1','speeding','check1','seek2']);
  f.step(5,true);
  assert.deepEqual(f.keys().slice(-2),['run1','alert1']);
  assert.equal(f.calls.at(-1).slice(4).join('').replaceAll('final',''),'5E42250');
});

test('the reply checks actual branches at airtime and stays on the main road during a fast sweep',()=>{
  for (const [fast,release,key] of [[false,false,'seek1'],[false,true,'seek2'],[true,false,'seek2']]) {
    const f = fixture();
    wanted.add('kradez');
    f.police.search = {plan:{fast}};
    const u = f.police.units[0];
    Object.assign(u,{mode:'rail',search:{kind:'side'}});
    f.step(18,false);
    assert.equal(f.keys().at(-1),'check1');
    u.release=release;
    f.step(6);
    assert.equal(f.keys().at(-1),key);
  }
});

test('a withdrawn search team never announces a new sweep',()=>{
  const f = fixture();
  wanted.add('kradez');
  f.step(18,false);
  assert.equal(f.keys().at(-1),'check1');
  f.police.units.length=0;
  f.step(32);
  assert.equal(f.keys().at(-1),'check1');
  assert.equal(f.keys().filter(key=>key.startsWith('check')).length,1);
});

test('chase, one identification, intermittent tracking, loss, local search, reacquisition and clear', () => {
  const f = fixture();
  wanted.add('rychlost');
  f.step(30,true);
  assert.deepEqual(f.keys(),['run1','alert1','speeding','ack1','track1']);
  f.step(1,false);
  f.step(2,true);
  assert.equal(f.calls.length,5);
  f.step(24,false);
  assert.deepEqual(f.keys().slice(5),['lost1','coords1','check1','seek2']);
  f.step(5,true);
  assert.equal(f.keys().at(-1),'found1');
  f.step(5,false);
  assert.equal(f.keys().at(-1),'coords2');
  wanted.clear();
  f.step(6);
  assert.equal(f.keys().at(-1),'end1');
  f.finishTurn();
  assert.equal(f.releases,1);
  assert.equal(f.cuts,0);
});

test('switching cars and getting out preserve the active sentence and replace only pending reports', () => {
  const f = fixture(vehicle(1,'5E8 7614',0));
  wanted.add('kradez');
  f.step(5,true);
  assert.deepEqual(f.keys(),['seen1','alert1']);
  f.ctx.car = {...vehicle(2),kind:'golf4'};
  f.step(.5);
  f.ctx.car = {...vehicle(3),kind:'octavia',color:0xb8433a};
  f.step(1);
  assert.equal(f.cuts,0);
  assert.deepEqual(f.keys(),['seen1','alert1']);
  f.finishTurn();
  assert.deepEqual(f.calls.at(-1).slice(0,4),['update','octavia','red','plate']);
  f.ctx.car = null;
  f.ctx.onFoot = true;
  f.step(1);
  assert.equal(f.keys().at(-1),'update');
  f.finishTurn();
  assert.equal(f.keys().at(-1),'out1');
  assert.equal(f.cuts,0);
  f.step(70,false);
  assert.equal(f.keys().filter(k=>k.startsWith('end')).length,1);
  assert.equal(f.radio.active,false);
});

test('officer orders take precedence, detention cancels speech and a muted channel stays silent', () => {
  const f = fixture(null);
  wanted.add('rvacka');
  f.police.orders.voiceLeft = 1;
  f.step(2,true);
  assert.equal(f.calls.length,0);
  f.police.orders.voiceLeft = 0;
  f.step(1);
  f.police.orders.voiceLeft = 1;
  f.step(.5);
  assert.equal(f.duck.at(-1),true);
  assert.deepEqual(f.keys(),['foot1']);
  f.step(.1,true,true,true);
  assert.equal(f.cuts,1);
  f.step(.1,true,false);
  assert.equal(f.releases,1);
  wanted.clear();
  f.step(5);
  assert.deepEqual(f.keys(),['foot1']);
});

test('late network completion cannot resurrect a cancelled request', async t => {
  let resolve;
  const loading = new Promise(done=>{resolve=done;});
  let requests = 0, reads = 0;
  t.mock.method(globalThis,'fetch',(url,{signal})=>{
    requests++;
    assert.equal(url,'assets/sounds/police-radio.mp3');
    assert.equal(signal.aborted,false);
    return loading;
  });
  const channel = new RadioChannel(()=>({ctx:{state:'running',decodeAudioData:async()=>({})}}));
  assert.equal(channel.ready(),false);
  assert.equal(channel.ready(),false);
  channel.release();
  resolve({ok:true,arrayBuffer:async()=>{reads++;return new ArrayBuffer(4);}});
  await new Promise(done=>setImmediate(done));
  assert.equal(channel.bank,null);
  assert.equal(requests,1);
  assert.equal(reads,0);
});

test('losing contact mid-number lets the plate finish and does not repeat it on reacquisition', () => {
  const f = fixture();
  wanted.add('kradez');
  f.step(7,true);
  f.step(3,false);
  assert.deepEqual(f.keys(),['run1','alert1']);
  f.finishTurn();
  assert.deepEqual(f.keys(),['run1','alert1','lost1']);
  f.step(16,true);
  assert.equal(f.keys()[3],'found1');
  assert.ok(f.keys().includes('theft'));
  f.step(6);
  assert.equal(f.keys().at(-1),'track1');
  f.step(6,false);
  f.step(9,true);
  assert.equal(f.keys().at(-1),'found2');
  assert.equal(f.calls.filter(parts=>parts.includes('plate')).length,1);
  assert.equal(f.cuts,0);
});

test('muting interrupts an active plate and the next incident does not replay stale speech', () => {
  const f = fixture();
  wanted.add('rychlost');
  f.step(8,true);
  f.step(.1,true,false);
  assert.equal(f.cuts,1);
  assert.equal(f.radio.active,false);
  wanted.clear();
  f.step(.5,false);
  wanted.add('rychlost');
  f.ctx.car = {...vehicle(9),kind:'golf4'};
  f.step(5,true);
  assert.deepEqual(f.keys(),['run1','alert1','run2','alert2']);
  assert.equal(f.calls.at(-1)[1],'golf4');
});

function rescue(p, mode = 2) {
  const job = {p,confirmed:false};
  job.unit = {job,onCall:true,mode};
  return job;
}

test('one report for a cluster, one medical response, one handover and no double count', () => {
  const f = fixture();
  const people = [{},{},{}], collision = {};
  const job = rescue(people[1]);
  f.ctx.ambulance = {calls:{jobs:new Set([job])}};
  for (const p of people) {
    wanted.add('srazeni',undefined,p,'police',undefined,collision);
    f.step(.4,false);
  }
  wanted.add('srazeni',undefined,people[0],'call',0,collision);
  f.step(12);
  assert.deepEqual(f.calls,[['impact','hurt3','aid1'],['helpAck']]);
  assert.equal(wanted.victims(),3);
  job.unit.mode = 4;
  f.step(4);
  assert.deepEqual(f.keys().slice(2),['arrival','check1']);
  people[1].dead = true;
  wanted.add('zabiti',undefined,people[1],'police',undefined,collision);
  f.step(14);
  assert.ok(f.calls.some(c=>c.includes('critical1') && !c.includes('hurt2')));
  assert.equal(f.calls.flat().includes('dead1'),false);
  job.cpr = {revived:true};
  people[1].dead = false;
  f.step(14);
  assert.ok(f.calls.some(c=>c.includes('revived') && !c.includes('hurt3')));
  assert.equal(f.calls.flat().filter(k=>k.startsWith('aid')).length,1);
  assert.equal(wanted.victims(),3);
  wanted.clear();
  assert.equal(wanted.radioReports.hurt,0);
  assert.equal(wanted.radioReports.reason,null);
});

test('three critical patients are reported dead only when confirmed, never announce unrelated aid', () => {
  const f = fixture();
  const jobs = [{},{},{}].map(casualty => rescue({casualty,dead:true}));
  f.ctx.ambulance = {calls:{jobs:new Set([...jobs,rescue({})])}};
  for (const j of jobs) {
    j.unit.funeral = true;
    wanted.add('zabiti',undefined,j.p.casualty);
  }
  f.step(10,false);
  assert.deepEqual(f.calls[0],['critical3']);
  for (const j of jobs) j.confirmed=true;
  f.step(10);
  assert.ok(f.keys().includes('dead3'));
  assert.ok(!f.calls.flat().some(k=>k.startsWith('aid')));
});

test('large groups use no numerals, stay distinct beyond the heat cap and are not restored from the star counter', () => {
  for (const n of [5,9,10,11,12,13]) {
    const f = fixture();
    for (let i=0;i<n;i++) wanted.add('zabiti',undefined,{});
    f.step(5,false);
    assert.deepEqual(f.calls[0], ['deadGroup']);
    const snap = wanted.snapshot();
    wanted.restore(snap);
    assert.equal(wanted.radioReports.dead,0);
  }
});

test('only actual deployed units trigger backup and airborne replies, just once per pursuit', () => {
  const f = fixture();
  wanted.add(250,'incident');
  f.police.units.push({kind:'tactical',car:{},release:true},{kind:'army',car:{},dead:true});
  f.police.air={dispatched:true,sees:false,units:[{kind:'gunship',away:true}]};
  f.step(9,false);
  assert.deepEqual(f.keys(),['report','ack1']);
  f.police.units[1].release=false;
  f.step(6);
  assert.deepEqual(f.keys().slice(-2),['special1','specialAck']);
  f.police.units[2].dead=false;
  f.step(12);
  assert.ok(f.keys().includes('army1'));
  f.police.air.units[0].away=false;
  f.police.air.sees=true;
  f.step(19);
  assert.ok(f.keys().includes('airEye'));
  for (const k of ['special1','army1','air1']) assert.equal(f.keys().filter(key=>key===k).length,1);
});

test('a surrender is acknowledged only when an officer actually approaches the stopped driver', () => {
  const f=fixture();
  wanted.add('prepadeni');
  f.step(1,true);
  f.ctx.car.speed=0;
  f.police.officers={out:[{state:'seize',sees:true}]};
  f.step(12);
  assert.deepEqual(f.keys(),['run1','stopAck']);
  f.step(3,true,true,true);
  assert.equal(f.radio.phase,'detained');
});

test('the pause between commands stays clear, the incident comes first after the warning', () => {
  const f=fixture();
  const order=f.police.orders;
  for(let i=0;i<3;i++) wanted.add('srazeni',undefined,{});
  order.voiceLeft=2;
  f.step(2,true);
  order.voiceLeft=0;
  order.pendingWarning=true;
  f.step(.8);
  order.pendingWarning=false;
  order.voiceLeft=2.75;
  f.step(2.75);
  assert.deepEqual(f.calls,[]);
  order.voiceLeft=0;
  f.step(1);
  assert.deepEqual(f.calls,[['impact','hurt3']]);
  f.ctx.car.speed=0;
  f.police.officers={out:[{state:'seize',sees:true,cuffT:1}]};
  f.step(7);
  assert.deepEqual(f.calls,[['impact','hurt3']]);
});

test('the actual collision and witness paths identify one group, cancelled reports stay private', () => {
  const f=fixture(), car=f.ctx.car, p={x:0,z:0,by:car,state:'rag'};
  const witness={};
  const law=new CrimeLaw({wanted,witnesses:()=>[witness]});
  law.vehicleCasualty({...p,dead:true},true,car);
  witness.dead=true;
  law.update(CALL_T+.1);
  f.step(2,false);
  assert.deepEqual(f.calls,[]);
  law.policeAt=()=>true;
  for (const person of [p,{...p},{...p}]) law.vehicleHit(person,car);
  law.policeAt=()=>false;
  law.vehicleHit(p,car);
  f.step(CALL_T,false);
  law.update(CALL_T+.1);
  f.step(3);
  assert.deepEqual(f.calls[0],['impact','hurt3']);
  assert.equal(wanted.radioReports.hurt,3);
  assert.equal(wanted.radioReports.dead,0);
  assert.equal(f.calls.flat().filter(k=>k.startsWith('hurt')).length,1);
});

test('one revived officer is linked through the rescue handover, without a second injury announcement', () => {
  const f=fixture();
  const officer={casualty:{}};
  const job=rescue({dead:true},4);
  job.reportIdentity=officer.casualty;
  f.ctx.ambulance={calls:{jobs:new Set([job])}};
  wanted.add('zabiti_policisty',undefined,officer);
  f.step(12,false);
  assert.deepEqual(f.calls[0],['police','critical1']);
  assert.ok(f.keys().includes('arrival'));
  job.p.dead=false;
  job.cpr={revived:true};
  f.step(4);
  assert.ok(f.calls.some(c=>c.length===1 && c[0]==='revived'));
  assert.equal(wanted.radioReports.hurt,1);
  assert.equal(wanted.radioReports.dead,0);
});

for (const detained of [false,true]) {
  const event = detained ? 'arrest' : 'death';
  test(event + ' interrupts a plate without a final transmission or a stale vehicle in the new life', () => {
    const f=fixture();
    wanted.add('kradez');
    f.step(5,true);
    assert.ok(f.radio.reading && f.calls.at(-1).includes('plate'));
    const heat=wanted.heat(), before=f.calls.length;
    f.radio.reset(wanted.radioReports,detained);
    assert.equal(f.cuts,1);
    assert.equal(f.releases,1);
    assert.equal(wanted.heat(),heat);
    assert.equal(f.radio.active,false);
    assert.equal(f.radio.known,null);
    assert.equal(f.radio.reading,false);
    assert.equal(f.radio.bulletin,null);
    assert.deepEqual(f.radio.queue,[]);
    f.step(5,true,detained,detained);
    wanted.clear();
    f.step(1,false,true,detained);
    f.radio.reset(wanted.radioReports);
    f.step(12,false);
    assert.equal(f.calls.length,before);
    f.ctx.car=vehicle(2,'5E9 3331');
    wanted.add('rychlost');
    f.step(5,true);
    assert.deepEqual(f.keys().slice(before),['run1','alert1']);
    assert.equal(f.calls.at(-1).slice(4).join('').replaceAll('final',''),'5E93331');
  });

  test(event + ' clears queued aid, casualties and the scheduled reply before a skipped return', () => {
    const f=fixture(null), person={};
    const job=rescue(person);
    f.ctx.ambulance={calls:{jobs:new Set([job])}};
    wanted.add('srazeni',undefined,person);
    f.step(3,false);
    assert.deepEqual(f.calls,[['impact','hurt1','aid1']]);
    assert.equal(f.radio.bulletin.answer,'helpAck');
    if (detained) f.radio.update(wanted,f.ctx,true,true);
    else f.radio.reset(wanted.radioReports);
    assert.equal(f.cuts,1);
    assert.equal(wanted.radioReports.hurt,0);
    assert.equal(wanted.radioReports.medical,null);
    assert.equal(wanted.radioReports.reasonAt,-Infinity);
    assert.equal(wanted.victims(),1);
    // Stars clear and the return is skipped between two audio ticks.
    wanted.clear();
    f.step(10,false);
    assert.equal(f.calls.length,1);
    job.unit.mode=4;
    wanted.add('rvacka');
    f.step(9,false);
    assert.deepEqual(f.keys().slice(1),['assault','ack1']);
  });
}

test('arrest cancels a closing line even when the stars have already cleared', () => {
  const f=fixture();
  wanted.add('kradez');
  f.step(2,false);
  wanted.clear();
  f.step(.1,false);
  assert.deepEqual(f.radio.queue,['end']);
  f.step(5,false,true,true);
  assert.equal(f.radio.active,false);
  assert.deepEqual(f.keys(),['theft']);
});

test('an old decode completing during a new pursuit cannot replace its sound bank', async t => {
  const pending=[], requests=[];
  t.mock.method(globalThis,'fetch',async (_url,{signal})=>{
    requests.push(signal);
    return {ok:true,arrayBuffer:async()=>new ArrayBuffer(8)};
  });
  const ctx={state:'running',decodeAudioData:()=>new Promise(resolve=>pending.push(resolve))};
  const channel=new RadioChannel(()=>({ctx}));
  const radio=new PoliceRadio(channel);
  const tick=()=>new Promise(resolve=>setImmediate(resolve));
  wanted.reset();
  wanted.add('kradez');
  radio.update(wanted,{},true);
  await tick();
  radio.reset(wanted.radioReports);
  assert.ok(requests[0].aborted);
  wanted.clear();
  wanted.add('rvacka');
  radio.update(wanted,{},true);
  await tick();
  const fresh={};
  pending[1](fresh);
  await tick();
  pending[0]({});
  await tick();
  assert.equal(channel.bank,fresh);
  assert.ok(!requests[1].aborted);
  radio.reset(wanted.radioReports);
  assert.ok(requests[1].aborted && !channel.bank && !channel.graph);
});

test('release stops a retained audio graph once even after its nominal deadline', () => {
  const channel=new RadioChannel(()=>null);
  let stopped=0;
  channel.graph={ctx:{state:'suspended',currentTime:12}};
  channel.current={until:11,stop(){stopped++;}};
  channel.release();
  channel.release();
  assert.equal(stopped,1);
  assert.equal(channel.current,null);
});

test('campaign radio cancels its delayed plate call and active speech without ending a phone conversation', async t => {
  register(new URL('./three-alias.mjs',import.meta.url));
  const { manhunt }=await import('../js/heist-police.js');
  const { city }=await import('../js/heist-route.js');
  const { Scene }=await import('three');
  wanted.reset();
  t.mock.timers.enable({apis:['setTimeout']});
  const calls=[];
  const talk={one(line){this.role=line[3];calls.push(line[0]);},stop(){this.role='';calls.push('stop');}};
  const start=()=>{
    const hunt=manhunt({world:{heightAt:()=>0},scene:new Scene(),talk,car:city.centre});
    hunt.update(.1,false);
    return hunt;
  };
  const first=start();
  first.stopRadio();
  t.mock.timers.tick(1500);
  first.dispose();
  assert.deepEqual(calls,[]);
  const next=start();
  t.mock.timers.tick(1500);
  next.stopRadio();
  talk.role='friend';
  next.dispose();
  assert.deepEqual(calls,['radio-01','stop']);
  start().dispose();
  t.mock.timers.tick(1500);
  assert.deepEqual(calls,['radio-01','stop']);
  wanted.reset();
});

test('forty impacts and returning CPR cases give one group report, a live pursuit and the intact plate', () => {
  const f=fixture(), jobs=new Set(), collision={};
  f.ctx.ambulance={calls:{jobs}};
  const people=Array.from({length:40},()=>({casualty:{}}));
  for (const p of people) {
    wanted.add('srazeni',undefined,p,'police',undefined,collision);
    wanted.add('srazeni',undefined,p.casualty,'call',undefined,collision);
    f.step(.2,true);
  }
  const r=wanted.radioReports;
  assert.equal(r.total,40);
  assert.equal(r.impacts,40);
  assert.equal(r.dead,0);
  for (const p of people.slice(0,8)) {
    const job={p:{dead:true},reportIdentity:p.casualty};
    jobs.add(job);
    wanted.add('zabiti',undefined,p,'police',undefined,collision);
  }
  f.step(19,true);
  assert.deepEqual([r.hurt,r.critical,r.dead],[32,8,0]);
  for (const [i,j] of [...jobs].entries()) {
    if (i<6) j.confirmed=true;
    else { j.p.dead=false; j.cpr={revived:true}; }
    f.step(1,true);
  }
  f.step(25,true);
  assert.deepEqual([r.hurt,r.critical,r.dead,r.total],[34,0,6,40]);
  const keys=f.calls.flat();
  assert.equal(keys.filter(k=>k==='impactGroup').length,1);
  assert.equal(keys.filter(k=>k==='deadGroup').length,1);
  assert.ok(!keys.some(k=>/^(hurt|dead|critical)([1-4]|N|Many)$/.test(k)));
  assert.equal(keys.filter(k=>/^run/.test(k)).length,1);
  assert.deepEqual(f.calls.find(a=>a.includes('plate')).slice(-8),names(registration('5E3 7082')));
  assert.equal(f.cuts,0);
});

test('a stopped or unseen driver is not reported fleeing after a group collision',()=>{
  for (const visible of [false,true]) {
    const f=fixture();
    for(let i=0;i<8;i++) wanted.add('srazeni',undefined,{});
    f.step(2,visible);
    if (visible) f.ctx.car.speed=0;
    f.step(13,visible);
    assert.ok(f.calls.flat().includes('hurtGroup'));
    assert.ok(!f.keys().some(k=>/^(run|track)/.test(k)));
  }
});

test('an immediate new case resets group suppression and preserves the previous transmission',()=>{
  const f=fixture();
  for(let i=0;i<2;i++){
    wanted.clear();
    wanted.add('srazeni',undefined,{});
    f.step(i ? 8 : 2,false);
  }
  assert.equal(f.calls.flat().filter(k=>k==='hurt1').length,2);
  assert.equal(f.cuts,0);
});
