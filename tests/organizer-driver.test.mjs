import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeMap } from '../js/mapcodec.js';
import './car-canvas.mjs';
import { START, FINISH, distance } from '../server-city/races/course.js';
register(new URL('./three-alias.mjs',import.meta.url));
const { Scene }=await import('three');
const { Vehicles, driveStep, kindOf }=await import('../js/vehicles.js');
const { drawDriver, racePilot }=await import('../js/race/organizer-pilot.js');
const { organizerRoad }=await import('../js/race/organizer-road.js');
const { organizerFinishMs, createOrganizerDriver }=await import('../js/race/organizer-driver.js');

const roads=['0_-1','0_0'].flatMap(id=>decodeMap(gunzipSync(
  readFileSync(new URL('../public/data/regions/cz/tiles/'+id+'.atc',import.meta.url)))).roads);
const city={roads};
const world={city,collide:()=>false,surfaceY:()=>({y:220,road:true})};
const road=organizerRoad(city);
const scene=new Scene(), fleet=new Vehicles(scene);
fleet.world=world;
const player=fleet.add('octavia',START.x,START.z,START.heading,0x2061aa);
const traffic={vehicles:fleet,cars:new Set(),actors:null};

test('Timing reads first contact with the actual circle, including a pass through in one frame',()=>{
  const point=(x,z=0)=>({x:FINISH.x+x,z:FINISH.z+z});
  assert.equal(organizerFinishMs(point(-10),point(-9),10,20),null);
  assert.equal(organizerFinishMs(point(9),point(10),10,20),null);
  assert.equal(organizerFinishMs(point(-9),point(-7),10,20),15);
  assert.equal(organizerFinishMs(point(-10),point(10),0,100),10);
  assert.equal(organizerFinishMs(point(-9,8),point(9,8),0,100),50);
  assert.equal(organizerFinishMs(point(-9,8.01),point(9,8.01),0,100),null);
  assert.equal(organizerFinishMs(point(-9),point(-5),10,11),10.25);
});

const styles=new Set(Array.from({length:20},(_,i)=>drawDriver(()=>i/20)));
test('Twenty distinct, hidden styles. Even identical draws cannot repeat immediately',()=>{
  assert.equal(styles.size,20);
  for (const k of ['pace','throttle','line','attack','delay','corner','brake']) {
    assert.equal(new Set([...styles].map(p=>p[k])).size,20);
  }
  for (let i=0;i<20;i++) assert.notEqual(drawDriver(()=>.7),drawDriver(()=>.7));
});

test('Every profile can drive the GPS route on an empty flat road',t=>{
  const results=[];
  for (const style of styles) {
    const c=fleet.add('bmw',START.x-5.55*Math.cos(START.heading),START.z+5.55*Math.sin(START.heading),START.heading,0x00a494);
    const drive=racePilot(road,style);
    const hz=[20,30,60,120][results.length%4];
    let ms=null;
    for (let i=1;i<=hz*300 && ms===null;i++) {
      const {x,z}=c;
      driveStep(c,drive(c,[player],1/hz),1/hz,world,[player]);
      ms=organizerFinishMs({x,z},c,(i-1)*1000/hz,i*1000/hz);
    }
    assert.ok(ms>130000 && ms<230000 && !c.damage);
    results.push(Math.round(ms));
    fleet.remove(c);
  }
  t.diagnostic('Empty road with '+results.length+' styles (ms) '+results.join(', '));
  assert.ok(Math.max(...results)-Math.min(...results)>15000);
});

test('Incomplete map aborts before adding a racer or replacing traffic actors',()=>{
  assert.throws(()=>createOrganizerDriver({world:{city:{roads:[]}},traffic}),/Chybí úsek/);
  assert.equal(traffic.actors,null);
  assert.equal(fleet.cars.size,1);
});

test('Pardubice GPS, both entrants on the line, real driver, wheelspin, restart and release',()=>{
  assert.ok(Math.abs(road.end-4455)<3);
  assert.ok(roads.every(r=>!r._ng));
  const driver=createOrganizerDriver({world,traffic});
  driver.reset(player);
  const car=driver.car;
  assert.deepEqual(traffic.actors,[player,car]);
  assert.ok(fleet.cars.has(car) && !traffic.cars.has(car));
  assert.equal(car.mesh.parent,scene);
  assert.ok(car.mesh.visible && car.mesh.userData.carState.driver);
  assert.notEqual(car.kind,player.kind);
  assert.equal(car.wheels.length,4);
  const dx=car.x-player.x, dz=car.z-player.z;
  assert.ok(Math.hypot(dx,dz)>car.wid);
  assert.ok(Math.abs(dx*Math.sin(START.heading)+dz*Math.cos(START.heading))<1e-8);
  assert.equal(car.speed,0);
  let spun=false, leaned=false, steered=false;
  for (let i=1;i<=360;i++) {
    driver.step(1/30,i*1000/30,player);
    fleet.update(1/30);
    spun ||= Math.abs(car.wheels[2].rotation.x)>.1;
    leaned ||= Math.abs(car._roll)>.003;
    steered ||= Math.abs(car.wheels[0].rotation.y)>.03;
  }
  assert.ok(spun && leaned && steered);
  driver.reset(player);
  assert.equal(driver.finishMs,null);
  assert.equal(car.mesh.parent,null);
  assert.equal(driver.car.speed,0);
  assert.equal(fleet.cars.size,2);
  driver.dispose();
  driver.dispose();
  assert.equal(traffic.actors,null);
  assert.equal(fleet.cars.size,1);
});

test('A slower car on Hlaváčova is overtaken under steering and power, with real clearance',()=>{
  const c=fleet.add('bmw',START.x-5.55*Math.cos(START.heading),START.z+5.55*Math.sin(START.heading),START.heading,0x00a494);
  const drive=racePilot(road,drawDriver(()=>.42));
  const ahead={len:4.7,wid:1.83,y:220,speed:7};
  let nearest=Infinity, s=0, passed=false;
  for (let i=0;i<60*75;i++) {
    const p=road.at(710+i*7/60);
    ahead.x=p.x-1.82*p.dz;
    ahead.z=p.z+1.82*p.dx;
    ahead.heading=Math.atan2(-p.dx,-p.dz);
    driveStep(c,drive(c,[ahead],1/60),1/60,world,[ahead]);
    nearest=Math.min(nearest,Math.hypot(c.x-ahead.x,c.z-ahead.z));
    s=road.project(c,s-10,s+10).s;
    if (s>710+i*7/60+20) { passed=true; break; }
  }
  assert.ok(passed && nearest>2 && nearest<6,JSON.stringify({s,nearest}));
  assert.equal(ahead.speed,7);
  assert.ok(!c.damage);
  fleet.remove(c);
});

test('A stopped player outside the traffic pool is seen and passed without moving their car',()=>{
  const driver=createOrganizerDriver({world,traffic});
  const p=road.at(1220);
  const stopped=fleet.add('octavia',p.x-p.dz*1.8,p.z+p.dx*1.8,Math.atan2(-p.dx,-p.dz),0x2061aa);
  const {x,z}=stopped;
  try {
    driver.reset(stopped);
    let s=0, nearest=Infinity;
    for (let i=1;i<=30*90 && s<1240;i++) {
      driver.step(1/30,i*1000/30,stopped);
      const c=driver.car;
      s=road.project(c,s-10,s+10).s;
      nearest=Math.min(nearest,Math.hypot(c.x-x,c.z-z));
    }
    assert.ok(s>=1240 && nearest>1.85 && nearest<7,JSON.stringify({s,nearest}));
    assert.deepEqual([stopped.x,stopped.z,stopped.speed],[x,z,0]);
  } finally {
    driver.dispose();
    fleet.remove(stopped);
  }
});

test('A shove changes the physical car and keeping the throttle down cannot phase through it',()=>{
  const driver=createOrganizerDriver({world,traffic});
  driver.reset(player);
  const c=driver.car;
  const gap=(c.len+kindOf('fabia').len)/2+.2;
  const striker=fleet.add('fabia',c.x+gap*Math.sin(c.heading),c.z+gap*Math.cos(c.heading),c.heading,0xff5566);
  striker.speed=10;
  driveStep(striker,{gas:1,steer:0},.05,world,[c]);
  assert.ok(striker.speed<10 && c.speed>0);
  assert.ok(striker.x<c.x-4);
  fleet.remove(striker);
  driver.dispose();
});

test('A static obstruction causes a physical reverse manoeuvre, no recovery jump',()=>{
  const driver=createOrganizerDriver({world,traffic});
  driver.reset(player);
  const c=driver.car;
  const block={kind:'bus',x:c.x+4.5,z:c.z,heading:0,speed:0,y:c.y,wid:2.5,len:12};
  traffic.cars.add(block);
  let reversed=false;
  for (let i=1;i<=360;i++) {
    const {x,z}=c;
    driver.step(1/30,i*1000/30,player);
    assert.ok(Math.hypot(c.x-x,c.z-z)<1.5);
    reversed ||= c.speed<-.5;
    if (i===150) traffic.cars.delete(block);
  }
  assert.ok(reversed && c.x>block.x+20);
  driver.dispose();
});

test('Full route off camera at different frame rates, no pose playback, no finish deadline',()=>{
  const driver=createOrganizerDriver({world,traffic});
  for (const hz of [20,30,60,120]) {
    driver.reset(player);
    let travelled=0, brake=false;
    const c=driver.car;
    for (let i=1;i<=hz*300 && driver.finishMs==null;i++) {
      const {x,z}=c;
      driver.step(1/hz,i*1000/hz,player);
      const step=Math.hypot(c.x-x,c.z-z);
      assert.ok(step<50/hz);
      travelled+=step;
      brake ||= c._serviceBrake>.15;
      if (driver.finishMs!==null) {
        assert.ok(driver.finishMs>(i-1)*1000/hz && driver.finishMs<=i*1000/hz);
        assert.ok(distance(x,z)>FINISH.radius && distance(c.x,c.z)<=FINISH.radius);
      }
    }
    assert.ok(brake && travelled>4350 && travelled<4550);
    assert.ok(driver.finishMs>130000 && driver.finishMs<230000);
    const result=driver.finishMs;
    driver.step(.05,result+1000,player);
    assert.equal(driver.finishMs,result);
  }
  driver.dispose();
});

test('Two moving entrants can each win by crossing first under their own power',t=>{
  // Hold the BMW draw constant between fixtures. Drive the Octavia on the
  // right from the line, then use automated steering on the same empty road.
  const driver=createOrganizerDriver({world,traffic});
  for (const pace of [42,23]) {
    const octavia=fleet.add('octavia',START.x,START.z,START.heading,0x2061aa);
    try {
      drawDriver(()=>0);
      const random=t.mock.method(Math,'random',()=>.44);
      try { driver.reset(octavia); } finally { random.mock.restore(); }
      const drive=racePilot(road,{pace,throttle:1,delay:0,corner:6.7,brake:9,attack:.7,line:.83,look:.49});
      let crossing=null;
      const hz=60;
      for (let i=1;i<=hz*300 && crossing===null && driver.finishMs===null;i++) {
        const {x,z}=octavia;
        const input=drive(octavia,[driver.car],1/hz);
        driveStep(octavia,x<50 ? {gas:1,steer:0} : input,1/hz,world,[driver.car]);
        driver.step(1/hz,i*1000/hz,octavia);
        crossing=organizerFinishMs({x,z},octavia,(i-1)*1000/hz,i*1000/hz);
      }
      t.diagnostic(JSON.stringify({pace,octavia:crossing,bmw:driver.finishMs}));
      assert.ok(crossing!==null || driver.finishMs!==null);
      assert.equal(crossing!==null && (driver.finishMs===null || crossing<driver.finishMs),pace===42);
    } finally {
      driver.dispose();
      fleet.remove(octavia);
    }
  }
});
