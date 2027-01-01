import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync, readdirSync } from 'node:fs';
import { d11Locate } from '../js/d11.js';
import { AUCTION } from '../js/welcome/story/m8/site.js';
import { BERANKA, GAP, LOT, bays, distance, keysAt, motorway, shipment, start } from '../js/welcome/story/m8/road.js';
import { pursuit } from '../js/welcome/story/m8/pursuit.js';
import { run } from '../js/welcome/story/m8/mission.js';

function setup(tilesReady=()=>true) {
  const pos={...start}, player={pos}, game={}, trucks=[];
  const own={...pos,x:146,speed:0,mesh:{rotation:{},position:{set(){}}}};
  const bait={x:157,z:-70.8,h:1.55};
  const log={lines:[],done:0,failures:[],disposed:0,stops:0,stale:[]};
  const ctx={player,game,active:true,vehicles:{cars:new Set([own])},camReset(){},
    world:{surfaceY:()=>({y:240}),terrain:{ensure(){},ready:()=>true},city:{ensureTiles(){}}}};
  const mission={
    say(id,who,words,done) {
      assert.ok(who && words);
      log.lines.push(id);
      log.stale.push(done);
      return {stop(){log.stops++;}};
    },
    complete(...args){assert.equal(args.length,0);log.done++;},
    target(p){log.pin=p;},hint(message){log.hint=message;},
    fail(reason){log.failures.push(reason);},
  };
  const set={
    prepare(){},meet:()=>bait,brief(){},steal:(c,t)=>t>2,clearMeet(){},
    move(car,p){Object.assign(car,p);},
    truck(p){const car={...p};trucks.push(car);return car;},
    drop(){},garage(){log.garage=true;},limit:()=>Infinity,depart(c){log.lead=c;},
    dispose(){log.disposed++;},
  };
  const scene=run(ctx,mission,set,tilesReady);
  function step(n=1) {
    for(let i=0;i<n;i++) {
      scene.update(.1);
      scene.afterCamera(.1);
      log.stale.at(-1)?.();
    }
  }
  function board() {
    step(8);
    assert.equal(scene.use(),false);
    Object.assign(pos,bait);
    assert.equal(scene.use(),true);
    assert.equal(scene.use(),false);
    game.car=player.inCar=own;
    step(35);
    assert.deepEqual(log.lines,['plates','yellow','lot','bait','gone','fix']);
  }
  function arrive() {
    board();
    assert.ok(scene.allowsPursuit());
    assert.equal(scene.use(),true);
    step(3);
    assert.equal(game.car,own);
    assert.ok(distance(own,motorway(GAP,4.92))<.05);
    const pin=log.pin;
    Object.assign(own,motorway(4.65));
    step(52);
    assert.ok(distance(pin,log.pin)>100);
    Object.assign(own,motorway(4.08));
    step(3);
    assert.equal(log.pin,BERANKA);
    Object.assign(own,BERANKA);
    step(4);
    assert.equal(scene.allowsPursuit(),false);
    assert.equal(trucks.length,3);
    assert.equal(scene.use(),false);
    game.car=player.inCar=null;
  }
  function choose(number) {
    Object.assign(pos,keysAt(trucks.find(c=>c.number===number)));
    step();
    assert.equal(scene.use(),true);
    step(33);
  }
  return {scene,ctx,player,game,own,log,step,board,arrive,choose,trucks,bait};
}

test('At the meet, cancelling stops speech even if an old callback arrives',()=>{
  const {scene,ctx,log}=setup();
  scene.update(.1);
  ctx.active=false;
  log.stale.at(-1)();
  scene.update(10);
  assert.equal(scene.use(),false);
  assert.deepEqual(log.lines,['plates']);
  ctx.active=true;
  scene.update(.1);
  scene.dispose();
  log.stale.at(-1)();
  scene.update(30);
  scene.dispose();
  assert.equal(log.disposed,1);
  assert.equal(log.stops,1);
  assert.equal(log.done,0);
});

test('Moving, exiting or cancelling aborts the optional drive cut',()=>{
  for (const cancel of ['move','exit','cancel']) {
    const {board,scene,ctx,step,own,game,player}=setup();
    board();
    ctx.world.terrain.ready=()=>false;
    assert.equal(scene.use(),true);
    step(3);
    if(cancel==='move') own.speed=1;
    if(cancel==='exit') game.car=player.inCar=null;
    if(cancel==='cancel') scene.dispose();
    ctx.world.terrain.ready=()=>true;
    step(21);
    assert.equal(own.x,146);
    scene.dispose();
  }
});

test('A streamed motorway keeps its indexed driveable road after distant buildings unload',()=>{
  const {board,scene,ctx,step,own}=setup(()=>false);
  board();
  let crossings=0;
  ctx.career={transferred(){crossings++;}};
  ctx.world.city.tile=4800;
  ctx.world.city.tileAt=()=>({state:3});
  assert.ok(scene.use());
  step(2);
  assert.ok(distance(own,motorway(GAP,4.92))<.05);
  assert.equal(crossings,1);
  scene.dispose();
});

test('An occupied shoulder declines the time cut without touching the player vehicle',()=>{
  const {board,scene,ctx,step,own,log}=setup();
  board();
  ctx.vehicles.cars.add(motorway(GAP,4.92));
  assert.ok(scene.use());
  step(2);
  assert.equal(own.x,146);
  assert.equal(scene.use(),false);
  assert.ok(!log.failures.length);
  scene.dispose();
});

test('GPS, signal loss, a mistaken tag and a full tail to the auction in the same car',()=>{
  const {scene,step,own,player,game,log,arrive,choose}=setup();
  arrive();
  choose(74);
  assert.ok(log.lines.includes('wrong'));
  assert.ok(!log.lead);
  choose(47);
  assert.equal(scene.use(),false);
  player.inCar=game.car=own;
  step();
  assert.equal(log.lead.number,47);
  const trail=[];
  for(let i=0;i<4700 && !log.done && !log.failures.length;i++) {
    trail.push({x:log.lead.x,z:log.lead.z});
    if (trail.length>24) Object.assign(own,trail.shift());
    step();
  }
  assert.deepEqual(log.failures,[]);
  assert.equal(log.garage,true);
  assert.equal(game.car,own);
  assert.equal(log.done,1);
  assert.deepEqual(log.lines.slice(-2),['ramp','auction']);
  assert.ok(distance(own,AUCTION)<46);
  scene.dispose();
  assert.equal(log.disposed,1);
});

test('the GPS leg allows a star but covertly following truck 47 does not',()=>{
  const t=setup();
  let stars=1;
  t.ctx.wanted={stars:()=>stars};
  t.arrive();
  assert.deepEqual(t.log.failures,[]);
  stars=0;
  t.choose(47);
  t.player.inCar=t.game.car=t.own;
  t.step();
  assert.equal(t.log.lead.number,47);
  stars=1;
  t.step(3);
  assert.equal(t.log.failures.length,1);
  assert.match(t.log.failures[0],/Policie/);
  assert.equal(t.log.done,0);
});

test('a missing bait or a lost truck ends the mission before the trail can advance',()=>{
  for (const stage of ['bait','inspect','ready']) {
    const t=setup();
    if (stage==='bait') { t.step();t.bait.gone=true; }
    else {
      t.arrive();
      if (stage==='ready') t.choose(47);
      t.trucks.find(c=>c.number===47).sinking=true;
    }
    t.step(5);
    assert.equal(t.log.failures.length,1);
    assert.match(t.log.failures[0],stage==='bait'?/Fabii/:/47/);
    assert.equal(t.log.done,0);
  }
});

test('Losing the truck or sitting on its bumper provokes warning then failure',()=>{
  for (const close of [true,false]) {
    const car={...bays(0)[0]}, chase=pursuit(car);
    let warning, failure;
    for (let i=0;i<650 && !failure;i++) {
      const r=chase.step(.1,car,close?car:BERANKA,Infinity);
      warning ||= r.warn;
      failure=r.failure;
      Object.assign(car,r.pose);
    }
    assert.equal(warning,close?'close':'far');
    assert.match(failure,close?/všiml/:/ztratil/);
  }
});

test('Station aisle, westbound shoulder, three tag positions and inbound Černý Most driveway',()=>{
  const tile=name=>JSON.parse(readFileSync(new URL('../public/data/tiles/'+name+'.json',import.meta.url)));
  const station=tile('0_-1'), prague=tile('-18_-2');
  const aisle=station.roads[2474].p;
  assert.ok(start.x>=aisle.at(-2)[0] && start.x<=aisle.at(-1)[0]);
  assert.ok(Math.abs(start.z-aisle.at(-1)[1])<1.6);
  assert.equal(prague.buildings[1962].n,'Parkovací dům Černý Most');
  const drive=prague.roads[1097];
  assert.equal(drive.ow,1);
  const [x,z]=drive.p.at(-1);
  assert.ok(Math.hypot(x-AUCTION.x+11*Math.sin(AUCTION.h),z-AUCTION.z+11*Math.cos(AUCTION.h))<.1);
  const p=motorway(GAP,4.92), loc=d11Locate(p.x,p.z);
  assert.equal(loc.cw,'W');
  assert.ok(Math.abs(loc.off-4.92)<.02);
  const starts=new Set();
  const street=[5596,475,2300,2769,4639,2721,4638,5830,2303,4927,2301,5575,2358,2359,170,275,2370,5322,419,1097]
    .map(i=>prague.roads[i]);
  function onStreet({x,z}) {
    return street.some(({p,w})=>p.slice(1).some(([x1,z1],i)=>{
      const [x0,z0]=p[i], a=x1-x0, b=z1-z0;
      const t=Math.max(0,Math.min(1,((x-x0)*a+(z-z0)*b)/(a*a+b*b)));
      return Math.hypot(x-x0-t*a,z-z0-t*b)<=w*.5;
    }));
  }
  for(let seed=0;seed<3;seed++) {
    const bay=bays(seed).find(p=>p.number===LOT);
    starts.add(bay.x);
    const route=shipment(bay);
    assert.ok(route.length>4600 && route.length<5250,route.length);
    assert.ok(distance(route.at(route.length),AUCTION)<.01);
    // Stop comparing with the motorway at the last W vertex. On the way
    // into the city the separate shopping-zone slip passes closer to E.
    const fork=route.locate({x:-82947.5,z:-7465.3});
    assert.ok(fork.d<.4);
    for(let s=fork.s;s<route.length;s+=2) {
      const point=route.at(s);
      assert.ok(onStreet(point),'Chlumecká: '+JSON.stringify(point));
    }
    for(let s=300;s<fork.s-3;s+=6) {
      const p=route.at(s), loc=d11Locate(p.x,p.z);
      assert.equal(loc?.cw,'W','at '+s);
      assert.ok(Math.abs(loc.off)<5.3,'offset '+loc.off+' at '+s);
    }
  }
  assert.equal(starts.size,3);
});

test('All dialogue clips ship with a local MP3',()=>{
  const src=readFileSync(new URL('../js/welcome/story/m8/lines.js',import.meta.url),'utf8');
  const ids=[...src.matchAll(/^  (\w+): \['/gm)].map(m=>m[1]+'.mp3');
  const dir=new URL('../public/assets/sounds/dubina/m8/',import.meta.url);
  assert.equal(ids.length,15);
  assert.deepEqual(readdirSync(dir).filter(x=>x.endsWith('.mp3')).sort(),ids.sort());
  for(const id of ids) assert.ok(readFileSync(new URL(id,dir)).length>9000);
});
