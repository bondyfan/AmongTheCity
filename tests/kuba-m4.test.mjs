import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { register } from 'node:module';
import { decodeMap } from '../js/mapcodec.js';
import { bayPoint, STOP_HALF_LENGTH, STOP_HALF_WIDTH } from '../js/k-silu.js';
import { FINISH } from '../server-city/races/course.js';
import { makeRoute, distance, SHELTER, underRoof } from '../js/welcome/story/m4/route.js';
import { HALL } from '../js/welcome/story/m4/site.js';
import { lines } from '../js/welcome/story/m4/dialogue.js';
register(new URL('./three-alias.mjs',import.meta.url));
const { Scene, PerspectiveCamera }=await import('three');
const { mount,start }=await import('../js/welcome/story/m4/index.js');
const { drive }=await import('../js/welcome/story/m4/drive.js');
const { toggleHeadlights }=await import('../js/car-lights.js');
const { bindIgnition, toggleIgnition, ignitionStep }=await import('../js/ignition.js');
const { Vehicles }=await import('../js/vehicles.js');
const { Traffic }=await import('../js/traffic.js');
const { Player }=await import('../js/player.js');
const { installDummies }=await import('../js/characters/dummy.js');
await import('./car-canvas.mjs');
installDummies();

function segment(p, [x,z], [a,b]) {
  const u=a-x, v=b-z;
  const t=Math.max(0,Math.min(1,((p.x-x)*u+(p.z-z)*v)/(u*u+v*v || 1)));
  return Math.hypot(p.x-x-u*t,p.z-z-v*t);
}
test('the route stays on drivable lanes in the actual Czech tiles and the stops clear structures',()=>{
  const tiles=['0_-1','0_0','1_0'].map(id=>decodeMap(gunzipSync(readFileSync(
    new URL('../public/data/regions/cz/tiles/'+id+'.atc',import.meta.url)))));
  const streets=[],walls=[];
  for(const t of tiles) {
    for(const r of t.roads) if(r.d) {
      for(let i=1;i<r.p.length;i++) {
        const [x,z]=r.p[i];
        if (x>2650 && x<5450 && z>-1650 && z<1000) streets.push([r.p[i-1],r.p[i],r.w]);
      }
    }
    for (const {o} of t.buildings) for(let i=0;i<o.length;i++) walls.push([o[i],o[(i+1)%o.length]]);
    for (const {p} of t.barriers) for(let i=1;i<p.length;i++) walls.push([p[i-1],p[i]]);
  }
  assert.equal(distance(start,FINISH),0);
  for (const p of [start,HALL,SHELTER]) {
    const clearance=walls.reduce((d,[a,b])=>Math.min(d,segment(p,a,b)),Infinity);
    assert.ok(clearance>3,JSON.stringify({p,clearance}));
    assert.ok(streets.some(([a,b])=>segment(p,a,b)<9));
  }
  const route=makeRoute();
  assert.ok(route.length>3000 && route.length<4000);
  for(let d=0;d<route.length;d+=2) {
    const p=route.pose(d);
    assert.ok(streets.some(([a,b,w])=>segment(p,a,b)<w/2+.1), JSON.stringify({d,p}));
    assert.ok(Number.isFinite(p.h) && Number.isFinite(route.speed(d)));
  }
  assert.ok(underRoof(SHELTER));
  assert.equal(underRoof(route.pose(route.marks.cover)),false);
  assert.ok(distance(route.pose(route.length),HALL)<65);
});

test('each spoken line has its own Czech recording',()=>{
  for (const id of Object.keys(lines)) {
    const data=readFileSync(new URL('../public/assets/sounds/dubina/m4/'+id+'.mp3',import.meta.url));
    assert.ok(data.length>10000 && data.subarray(0,3).toString()==='ID3',id);
  }
});

function channel() {
  let line;
  const state={voices:[],failures:[],wins:0,
    hint(text) { state.text=text; },
    target(p,label) { state.pin=p; state.label=label; },
    say(id,who,words,done) {
      assert.equal(who,['joke','question','go'].includes(id)?'Ty':'Kuba');
      assert.equal(words,lines[id]);
      const cue=line={id,done,left:Math.max(1.9,words.length/14)};
      state.voices.push(id);
      return {stop(){ if (line===cue) line=null; }};
    },
    complete(...args){assert.equal(args.length,0);state.wins++;},
    fail(reason){state.failures.push(reason);},
    tick(dt) {
      if (line && (line.left-=dt)<=0) {
        const prev=line;
        line=null;
        prev.done();
      }
    },
    get talking(){return !!line;},
  };
  return state;
}

// A deterministic driver stays 42 m behind the vehicle's actual poses.
// Stopping, starting, and switching lamps use the game's ignition handler.
function play(mobile=false) {
  const mission=channel();
  const van={...start,y:220,kind:'van',speed:0,mesh:{parent:{}},ignition:'running'};
  const ctx={active:true,game:{car:van},traffic:{cars:new Set()},player:{pos:{...start}}};
  const history=[],patrol=makeRoute(true);
  let length=0,now=0;
  const view={
    guide(active) { this.guiding=active; },
    get travelled() { return length; },
    place(p,v,d) {
      length+=d;
      if (!history.length || d) history.push({...p,length});
      this.truck=p;
    },
    pass(at) { return at<patrol.length?patrol.pose(at):null; },
    shot(){},
  };
  const rider={body:{inCar:van},update(){}};
  van.seats=[null,rider.body];
  const trip=drive(ctx,mission,van,rider,view,mobile);
  trip.begin();
  const input=bindIgnition(new EventTarget(),()=>van,()=>null,c=>toggleIgnition(c,now),c=>toggleHeadlights(c,0));
  const source=mobile?{}:'keyboard';
  function press(ms) {
    input.press('KeyF',now,source);
    now+=ms;
    input.release('KeyF',now,source);
  }
  function tick(follow=false) {
    if (follow && length>42) {
      while(history.length>1 && history[1].length<=length-42) history.shift();
      van.x=history[0].x;
      van.z=history[0].z;
    }
    now+=100;
    ignitionStep(van,now);
    mission.tick(.1);
    trip.update(.1);
  }
  function until(fn,follow=true) {
    for(let i=0;i<4000 && !fn() && !mission.failures.length;i++) tick(follow);
    assert.ok(fn(),JSON.stringify({text:mission.text,failures:mission.failures,van:[van.x,van.z],truck:view.truck}));
  }
  function hide() {
    until(()=>mission.pin===SHELTER);
    Object.assign(van,SHELTER);
    tick();
    assert.match(mission.text,/Zhasni/);
  }
  return {ctx,mission,van,trip,view,press,tick,until,hide};
}

test('only a stationary van inside the painted rectangle starts the patrol',()=>{
  const {mission,van,view,tick,until,trip}=play();
  until(()=>mission.pin===SHELTER);
  assert.equal(view.guiding,true);
  assert.match(mission.label,/Žluté stání/);
  const place=(u,v,speed=0)=>{
    const [x,z]=bayPoint(u,v);
    Object.assign(van,{x,z,speed});
    tick();
  };
  for(const sign of [-1,1]) {
    place(sign*(STOP_HALF_WIDTH+.1),0);
    assert.equal(mission.pin,SHELTER);
    place(0,sign*(STOP_HALF_LENGTH+.1));
    assert.equal(mission.pin,SHELTER);
    assert.match(mission.text,sign<0?/Minul/:/žlutém obdélníku/);
  }
  place(0,1,1);
  assert.match(mission.text,/Úplně zastav/);
  assert.equal(view.guiding,true);
  place(0,1);
  assert.equal(view.guiding,false);
  assert.equal(mission.pin,null);
  assert.match(mission.text,/Zhasni/);
  assert.deepEqual(mission.failures,[]);
  trip.dispose();
});

for (const mobile of [false,true]) test('tail, hide, restart, observe the warehouse once '+(mobile?'on touch':'on keyboard'),()=>{
  const {ctx,van,mission,view,press,tick,until,hide,trip}=play(mobile);
  hide();
  assert.ok(mission.text.includes(mobile?'Světla':'F'));
  ctx.active=false;
  const at=view.truck;
  for(let i=0;i<180;i++) tick();
  assert.equal(view.truck,at);
  ctx.active=true;
  press(130);
  tick();
  assert.equal(van.headlights,false);
  assert.match(mission.text,/Vypni motor/);
  until(()=>mission.voices.includes('engine'),false);
  press(750);
  tick();
  assert.equal(van.ignition,'off');
  until(()=>mission.text.includes('Nastartuj'),false);
  press(700);
  tick();
  assert.equal(van.ignition,'cranking');
  until(()=>van.ignition==='running',false);
  until(()=>mission.pin===HALL);
  Object.assign(van,HALL);
  until(()=>mission.wins===1,false);
  for(let i=0;i<30;i++) tick();
  assert.equal(mission.wins,1);
  assert.deepEqual(mission.failures,[]);
  for (const line of ['bmw','follow','scratch','joke','teri','question','service','lights','engine','clear','breakers','go','return'])
    assert.equal(mission.voices.filter(id=>id===line).length,1,line);
  assert.deepEqual(mission.voices.slice(-3),['breakers','go','return']);
  trip.dispose();
});

test('a late distance warning leaves room for the exchange about the scratch',()=>{
  const {mission,van,view,tick,until,trip}=play();
  until(()=>view.travelled>503);
  const offset=mission.voices.length;
  for(let i=0;i<100 && !mission.voices.includes('scratch');i++) {
    Object.assign(van,{x:view.truck.x+105,z:view.truck.z});
    tick();
  }
  until(()=>mission.voices.includes('joke'));
  assert.deepEqual(mission.voices.slice(offset),['scratch','joke']);
  until(()=>!mission.talking);
  Object.assign(van,{x:view.truck.x+105,z:view.truck.z});
  tick();
  assert.equal(mission.voices.at(-1),'far');
  trip.dispose();
});

test('Kuba only asks for switches still on at the bay and stays quiet as the patrol draws near',()=>{
  for (const ready of ['lights','engine','both','quick','late']) {
    const {mission,van,press,tick,until,trip}=play();
    until(()=>mission.pin===SHELTER);
    Object.assign(van,SHELTER);
    if (ready==='lights') press(80);
    if (ready==='engine' || ready==='both') press(750);
    if (ready==='engine') press(80);
    tick();
    if (ready==='late') for(let i=0;i<83;i++) tick();
    if (van.headlights) press(80);
    if (van.ignition!=='off') press(750);
    until(()=>mission.text.includes('Nastartuj'),false);
    assert.deepEqual(mission.failures,[]);
    const after=mission.voices.slice(mission.voices.indexOf('hide')+1);
    const expected={lights:['engine','still'],engine:['lights','still'],both:['still'],
      quick:['lights','still'],late:['lights','engine']};
    assert.deepEqual(after,[...expected[ready],'clear'],ready);
    trip.dispose();
  }
});

test('one police star, a blinking search or losing the passenger ends the tail once',()=>{
  for (const reason of ['star','search','seat']) {
    const {ctx,van,tick,mission,until}=play();
    until(()=>mission.voices.includes('bmw'));
    if (reason!=='seat') ctx.wanted={stars:()=>Number(reason==='star'),searching:()=>reason==='search'};
    else van.seats[1]=null;
    tick();tick();
    assert.equal(mission.failures.length,1);
    assert.match(mission.failures[0],reason==='seat'?/Kuba/:/Policie/);
    assert.equal(mission.wins,0);
  }
});

test('the patrol detects a running engine, lights switched back on, and an early getaway',()=>{
  for (const error of ['engine','lamp','motion']) {
    const {hide,press,tick,van,mission}=play();
    hide();
    press(50);
    if(error!=='engine') press(800);
    for(let i=0;i<108;i++) tick();
    if(error==='lamp') press(70);
    if(error==='motion') van.speed=.5;
    for(let i=0;i<90;i++) tick();
    assert.equal(mission.wins,0);
    assert.equal(mission.failures.length,1,error);
    assert.match(mission.failures[0],/Hlídka/);
  }
});

test('tailgating, losing the truck and wrecking the loan end the mission',()=>{
  for (const reason of ['near','far','wreck']) {
    const {tick,van,view,mission}=play();
    if(reason==='wreck') van.damage=1;
    for(let i=0;i<1200 && !mission.failures.length;i++) {
      if (reason==='near' && view.truck) Object.assign(van,{x:view.truck.x+9,z:view.truck.z});
      tick();
    }
    assert.equal(mission.failures.length,1,reason);
    assert.match(mission.failures[0],{near:/zrcátku/,far:/ujela/,wreck:/provoz/}[reason]);
  }
});

function host() {
  const scene=new Scene(), camera=new PerspectiveCamera();
  const vehicles=new Vehicles(scene);
  const traffic=new Traffic({roads:[],signals:[],onTileLoaded(){}},vehicles);
  const world={walkY:()=>0,surfaceY:()=>({y:0}),supportY:()=>0,collide:()=>false,carHulls:()=>[]};
  const player=new Player(scene,start.x,start.z,start.h,'driver');
  const parked=[],game={car:null};
  const storyCars={
    addCar(...args){const c=vehicles.add(...args); parked.push(c); return c;},
    exitCar(){game.car=null;player.setInCar(null);},
    removeCar(c){parked.splice(parked.indexOf(c),1);vehicles.remove(c);},
    dropPatrol(c){vehicles.remove(c);},
  };
  return {scene,camera,vehicles,world,traffic,player,parked,game,storyCars,active:true};
}
test('real van, passenger, BMW and patrol are removed on cancellation, the original car survives',()=>{
  const ctx=host(), mission=channel();
  const own=ctx.game.car=ctx.vehicles.add('octavia',start.x,start.z,start.h,0x345698);
  ctx.player.setInCar(own);
  const mod=mount(ctx,mission), van=ctx.parked[0];
  assert.ok(van.unlocked && van.story);
  assert.equal(mod.use(),false);
  assert.equal(ctx.game.car,own);
  const root=ctx.scene.getObjectByName('Odtah');
  assert.ok(root.getObjectByName('plošina') && root.getObjectByName('škrábanec'));
  const unloaded=ctx.vehicles.add('bmw',4999.31,665.65,0,0xc51219);
  assert.equal(root.getObjectByName('škrábanec').parent.userData.registration,unloaded.mesh.userData.registration);
  ctx.vehicles.remove(unloaded);
  function step() {
    mission.tick(.05);
    mod.update(.05);
    mod.afterCamera(.05);
    assert.deepEqual(mission.failures,[]);
  }
  for(let i=0;i<140;i++) step();
  assert.equal(van.seats?.[1]?.inCar,van);
  ctx.storyCars.exitCar();
  ctx.player.setInCar(van);
  ctx.game.car=van;
  for(let i=0;i<7600 && mission.pin!==SHELTER;i++) {
    step();
    const p=root.position;
    if (distance(p,van)>45) {
      van.x+=(p.x-van.x)*.02;
      van.z+=(p.z-van.z)*.02;
    }
  }
  assert.equal(mission.pin,SHELTER);
  const lines=ctx.scene.getObjectByName('žluté stání');
  const sign=ctx.scene.getObjectByName('vjezd pod střechu');
  assert.ok(lines.visible && sign.visible && lines.material.isMeshBasicMaterial);
  assert.ok(sign.position.y+sign.geometry.boundingSphere.center.y>4.4);
  assert.ok(ctx.world.storyCoach.covered(SHELTER.x,SHELTER.z,2));
  assert.ok(!ctx.world.storyCoach.covered(SHELTER.x,SHELTER.z,6));
  assert.ok(!ctx.world.storyCoach.covered(...bayPoint(-6,0),2));
  ctx.camera.position.y=8;
  [van.x,van.z]=bayPoint(-7.8,28);
  step();
  assert.equal(sign.parent.visible,true);
  [van.x,van.z]=bayPoint(0,19);
  step();
  assert.equal(sign.parent.visible,false);
  assert.ok(lines.visible);
  Object.assign(van,SHELTER);
  step();
  assert.ok(!lines.visible && !sign.visible);
  assert.ok(ctx.scene.getObjectByName('průjezd'));
  assert.ok(ctx.scene.getObjectByName('patrol-markings'));
  const nextToWall={x:SHELTER.x+4*Math.cos(SHELTER.h),z:SHELTER.z-4*Math.sin(SHELTER.h)};
  assert.equal(ctx.world.storyCoach.collide(nextToWall,.5),true);
  assert.equal(ctx.world.storyCoach.collide({...SHELTER},.5),false);
  mod.dispose();
  mod.dispose();
  assert.equal(mission.talking,false);
  assert.equal(ctx.traffic._sirens.size,0);
  assert.equal(ctx.world.storyCoach,undefined);
  assert.deepEqual([...ctx.vehicles.cars],[own]);
  assert.equal(ctx.parked.length,0);
  assert.equal(ctx.scene.getObjectByName('průjezd'),undefined);
  assert.equal(ctx.scene.getObjectByName('žluté stání'),undefined);
  assert.equal(ctx.scene.getObjectByName('vjezd pod střechu'),undefined);
  assert.equal(ctx.scene.getObjectByName('Kuba'),undefined);
  assert.equal(ctx.scene.getObjectByName('Odtah'),undefined);
  assert.equal(ctx.player.inCar,null);
  ctx.player.dispose();
  ctx.vehicles.remove(own);
});

test('an exception during initial dialogue unwinds everything already mounted',()=>{
  const ctx=host();
  assert.throws(()=>mount(ctx,{say(){throw Error('interrupted');}}),/interrupted/);
  assert.equal(ctx.vehicles.cars.size,0);
  assert.equal(ctx.scene.getObjectByName('Kuba'),undefined);
  assert.equal(ctx.scene.getObjectByName('Odtah'),undefined);
  ctx.player.dispose();
});
