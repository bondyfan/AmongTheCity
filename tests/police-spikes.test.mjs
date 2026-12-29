import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFileSync } from 'node:fs';
import { MPEGDecoder } from 'mpg123-decoder';
import './car-canvas.mjs';
import * as wanted from '../js/wanted.js';
import { PoliceRadio } from '../js/police-radio/dispatch.js';

register(new URL('./three-alias.mjs',import.meta.url));
const { Scene } = await import('three');
const { Police } = await import('../js/police.js');
const { Vehicles } = await import('../js/vehicles.js');
const { ahead } = await import('../js/police-spikes/road.js');
const { wheelSweep } = await import('../js/police-spikes/contact.js');

function road(a,b) {
  const x = b.x-a.x, z = b.z-a.z, len = Math.hypot(x,z);
  const e = {a,b,len,pts:[[a.x,a.z],[b.x,b.z]],cum:[0,len],vertAng:[0,0],
    fdx:x/len,fdz:z/len,ldx:x/len,ldz:z/len,offSign:1,off0:0,road:{w:7},speed:20};
  a.out.push(e);
  return e;
}

function fixture(t, heat = 80) {
  const scene = new Scene(), vehicles = new Vehicles(scene);
  const car = vehicles.add('octavia',1.75,0,0,0x444444,0);
  car.speed = 25;
  car.y = .2;
  const node = (z,x=0)=>({x,z,out:[]});
  const first = road(node(120),node(-70)), second = road(first.b,node(-2200));
  const tr = {vehicles,edgesNear(x,z,visit) { visit(first); visit(second); },cars:new Set(),
    spawnPatrol:(x,z,h)=>vehicles.add('octavia',x,z,h,0xffffff,0),
    setSiren(c,on) { c.siren=on; }};
  const world = {terrain:{heightAt:()=>0},surfaceY:()=>({y:.2,road:true})};
  const police = new Police({scene,city:world,traffic:tr,vehicles,wanted,rnd:()=>0});
  wanted.reset();
  wanted.add(heat,'chase');
  const spikes = police.spikes;
  police.P.car = car;
  police.sees = true;
  const ctx = {pcar:car, tier:{stars:wanted.stars()}};
  const radioCtx = {car,police,onFoot:false};
  t.after(()=>{
    police.dispose();
    for (const c of vehicles.cars) vehicles.remove(c);
    wanted.reset();
  });
  // Supply an independent witness. The strip patrol must never count as one.
  const tick = (seconds,radio) => {
    for(let i=0;i<Math.round(seconds*20);i++) {
      radio?.update(wanted,radioCtx,true);
      wanted.update(.05,radioCtx);
      if (police.sees) wanted.confirmSight(car,{units:[{x:car.x,z:car.z,sees:true}]});
      spikes.update(.05,ctx);
      police._sync();
    }
  };
  return {scene,vehicles,car,tr,world,police,spikes,ctx,radioCtx,tick,first,second,node};
}

const strip = {x:0,y:.2,z:0,dx:0,dz:-1,width:3,roll:0};

test('a 252 km/h pass crosses both axles between samples, once per tyre',t=>{
  const {car} = fixture(t);
  Object.assign(car,{x:0,z:3.5,speed:70});
  const sweep = wheelSweep(strip,car);
  car.z = -3.5;
  sweep(.1);
  assert.equal(car.flatTyres,15);
  assert.equal(car.flats.front,2);
  assert.equal(car.flats.rear,2);
  assert.ok(car.wheels.every(w=>w.userData.rubber));
  assert.ok(!car.damage);
  car.speed = -70; car.z = 3.5;
  sweep(.1);
  assert.equal(car.flats.count,4);
});

test('one wheel, then the rear on the same side, including a rotated strip',t=>{
  const {car} = fixture(t);
  Object.assign(car,{x:-2,z:1.55,heading:-Math.PI/2});
  const sweep = wheelSweep({...strip,dx:1,dz:0},car);
  car.x = 0;
  sweep(.08);
  assert.equal(car.flatTyres,1);
  assert.equal(car.flats.pull,-1);
  car.x = 2;
  sweep(.08);
  assert.equal(car.flatTyres,5);
  assert.equal(car.flats.rear,1);
});

test('no hit in the next lane, on another deck, in the air or across a teleport',t=>{
  const {car} = fixture(t);
  for (const [x,y,air,z] of [[3,.2,0,2],[0,5,0,2],[0,-4,0,2],[0,.2,1,2],[0,.2,0,50]]) {
    Object.assign(car,{x,y,air,z,speed:50});
    const sweep = wheelSweep(strip,car);
    car.z = -z;
    sweep(.1);
    assert.ok(!car.flatTyres);
  }
});

test('articulated trailer axles follow the fifth wheel and retain separate bits',t=>{
  const {vehicles} = fixture(t);
  const car = vehicles.add('semi',0,10,0,0x555555,0);
  car.speed = 40;
  const sweep = wheelSweep(strip,car);
  for (let i=0;i<5;i++) { car.z -= 4; sweep(.1); }
  assert.equal(car.flatTyres,1023);
  assert.equal(car.flats.count,10);
});

test('one star never deploys, two require a long chase, higher levels escalate earlier',t=>{
  const f = fixture(t,20);
  f.tick(95);
  assert.ok(!f.spikes.active);
  wanted.add(30,'chase');
  f.ctx.tier.stars = wanted.stars();
  assert.equal(wanted.stars(),2);
  f.tick(50);
  assert.ok(!f.spikes.active);
  f.tick(3);
  assert.ok(f.spikes.active);
  f.tick(45);
  assert.ok(!f.spikes.active);
  assert.equal(f.vehicles.cars.size,1);
  f.tick(28);
  assert.ok(f.spikes.active);
});

test('loss of sight, unrecognised replacement, stopped driver and on foot cannot trigger a site',t=>{
  const f = fixture(t,200);
  assert.equal(wanted.stars(),4);
  f.police.sees = false;
  f.tick(18);
  f.police.sees = true;
  f.police.recognition.unknown = true;
  f.tick(18);
  f.police.recognition.unknown = false;
  f.car.speed = 0;
  f.tick(18);
  f.car.speed = 20;
  f.police.P.car = f.ctx.pcar = null;
  f.tick(18);
  assert.ok(!f.spikes.active);
  f.police.P.car = f.ctx.pcar = f.car;
  f.tick(18);
  assert.ok(f.spikes.active);
});

test('place on the actual continuation, leaving an exit, never on a bridge, bend or occupied site',t=>{
  const {tr,world,car,second,first,node} = fixture(t);
  car.speed = 65;
  const p = ahead(tr,world,car);
  assert.ok(-p.z > 6*car.speed && p.x-p.width/2 > 0 && p.parked.z < p.z);
  second.road.br = true;
  assert.ok(!ahead(tr,world,car));
  second.road.br = false;
  second.road.w = 5;
  assert.ok(!ahead(tr,world,car));
  second.road.w = 7;
  tr.cars.add({...p.parked});
  assert.ok(ahead(tr,world,car).z < p.z-10);
  tr.cars.clear();
  tr.cars.add({...p.parked,x:-p.x,z:p.z});
  assert.ok(ahead(tr,world,car).z < p.z-10);
  world.surfaceY = ()=>({y:6,road:true});
  assert.ok(!ahead(tr,world,car));
  world.surfaceY = ()=>({y:.2,road:true});
  first.b.out.length = 0;
  road(first.b,node(-70,800));
  assert.ok(!ahead(tr,world,car));
});

test('a relocation onto an unfolding strip cancels it before arming',t=>{
  const {tick,spikes,car,vehicles} = fixture(t);
  tick(26.5);
  const p = spikes.active;
  assert.ok(p && !p.sweep);
  car.z = p.z + 1.343;
  tick(2);
  assert.ok(!car.flatTyres && !spikes.active && !vehicles.cars.has(p.car));
});

function receiver() {
  let warnings = 0, cuts = 0;
  const channel = {
    held:true, ready:()=>true, busy:()=>channel.held, duck(){},cancel(){},release(){},play(){},
    spikeVoice:()=>channel.loading ? null : 'warning',
    playSpikeWarning(voice) {
      assert.equal(voice,'warning');
      warnings++;
      return ()=>cuts++;
    },
  };
  return {radio:new PoliceRadio(channel),channel,get warnings(){return warnings;},get cuts(){return cuts;}};
}

test('a moving patrol sustains real sight and dispatches once in the normal Police.update loop',t=>{
  const {police,car,first,spikes,vehicles} = fixture(t);
  const r = receiver();
  r.channel.held = false;
  // Only the initial patrol position is staged. No forced wanted sight,
  // shortened escalation timer, or hand-written chase or wheel states.
  police.clock = wanted.time;
  police._t = wanted.time();
  police._spawnRail = ()=>first;
  police._recruit(car.x,car.z);
  delete police._spawnRail;
  car.speed = 31;
  const ctx = {car,police,onFoot:false};
  function step() {
    r.radio.update(wanted,ctx,true);
    ctx.x = car.x;
    ctx.z = car.z -= .05*car.speed;
    wanted.update(.05,ctx);
    police.update(.05,ctx);
  }
  for (let i=0;i<700 && !spikes.active;i++) step();
  assert.ok(wanted.seen() && police.sees && !police.recognition.unknown);
  const p = spikes.active;
  assert.ok(p && wanted.time()>=26 && (car.z-p.z)/car.speed>6);
  assert.equal(r.warnings,1);
  assert.ok(police.cars.includes(p.car) && !police.units.includes(p));
  for (let i=0;i<200 && car.z>p.z-4;i++) step();
  assert.equal(car.flatTyres,15);
  wanted.clear();
  step();
  assert.equal(spikes.active,null);
  assert.ok(!police.cars.includes(p.car) && !vehicles.cars.has(p.car));
  assert.equal(r.cuts,1);
});

test('one warning on a free channel only after a patrol exists, no stale radio request',t=>{
  const f = fixture(t), r = receiver();
  f.tick(29,r.radio);
  assert.equal(r.warnings,0);
  assert.ok(!f.spikes.active);
  r.channel.held = false;
  r.channel.loading = true;
  f.tick(1,r.radio);
  assert.ok(!f.spikes.active);
  r.channel.loading = false;
  const spawn = f.tr.spawnPatrol;
  f.tr.spawnPatrol = ()=>null;
  f.tick(1,r.radio);
  assert.equal(r.warnings,0);
  f.tr.spawnPatrol = spawn;
  f.police.sees = false;
  f.tick(1,r.radio);
  assert.equal(r.warnings,0);
  f.police.sees = true;
  f.tick(1,r.radio);
  const p = f.spikes.active;
  assert.equal(r.warnings,1);
  assert.ok(p.car.siren && f.police.cars.includes(p.car) && f.police.blockers.includes(p.blocker));
  assert.equal(f.police.units.length,0);
  assert.equal(f.spikes.model.group.parent,f.scene);
  assert.ok(!p.sweep && -p.z/f.car.speed >= 6);
  f.tick(2,r.radio);
  assert.ok(p.sweep);
  assert.equal(r.warnings,1);
  f.police.sees = false;
  f.tick(3,r.radio);
  assert.ok(wanted.searching());
  assert.equal(f.spikes.active,p);
  f.tick(18,r.radio);
  assert.equal(r.warnings,1);
  assert.equal(f.spikes.active,null);
  assert.equal(f.spikes.model.group.parent,null);
  assert.ok(!p.car.siren && !f.vehicles.cars.has(p.car));
});

test('switching vehicles retires the strip without cutting off the voice on the radio',t=>{
  const f = fixture(t), r = receiver();
  r.channel.held = false;
  f.tick(27,r.radio);
  assert.ok(f.spikes.active);
  assert.equal(r.warnings,1);
  f.spikes.update(.05,{...f.ctx,pcar:null});
  assert.equal(f.spikes.active,null);
  assert.equal(r.cuts,0);
});

test('death, custody, end, immediate new case and reset remove car, blocker, mesh and warning',t=>{
  const f = fixture(t), r = receiver();
  for (const end of ['down','lying','clear','replace','reset']) {
    f.ctx.down = f.ctx.lying = false;
    f.ctx.tier = {stars:3};
    if (!wanted.stars()) wanted.add(80,'chase');
    f.police.P.car = f.car;
    f.police.sees = true;
    r.channel.held = false;
    f.tick(27,r.radio);
    const p = f.spikes.active;
    assert.ok(p,end);
    if (end === 'reset') f.police.reset();
    else {
      if (end === 'clear' || end === 'replace') {
        wanted.clear();
        if (end === 'replace') wanted.add(80,'chase');
        f.ctx.tier.stars = wanted.stars();
      } else f.ctx[end] = true;
      f.tick(.05,r.radio);
    }
    assert.equal(f.spikes.active,null);
    assert.equal(r.cuts,r.warnings);
    assert.ok(!p.car.siren && !p.car.pursuit && !f.vehicles.cars.has(p.car));
    assert.ok(!f.police.cars.includes(p.car) && !f.police.blockers.includes(p.blocker));
    assert.equal(f.spikes.model.group.parent,null);
  }
});

test('both original Czech warnings decode with headroom and fit the advance time',async()=>{
  for (const n of [1,2]) {
    const decoder = new MPEGDecoder();
    await decoder.ready;
    try {
      const mp3 = readFileSync(new URL('../public/assets/sounds/police-spikes'+n+'.mp3',import.meta.url));
      const {channelData:[samples],errors,sampleRate} = decoder.decode(mp3);
      assert.deepEqual(errors,[]);
      assert.equal(sampleRate,24000);
      assert.ok(samples.length/sampleRate+.38 < 5);
      let power = 0, peak = 0;
      for (const v of samples) { peak = Math.max(peak,Math.abs(v)); power += v*v; }
      assert.ok(peak < 1 && Math.sqrt(power/samples.length) > .04);
    } finally { decoder.free(); }
  }
});
