import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
import { trip, FARE } from '../js/welcome/kuba/trip.js';
import { PALAC, PAVEMENT, TURN, ENTRY, APPROACH as approach, BEND, distance, toStation } from '../js/welcome/kuba/route.js';
import { STATION_DROPOFF as STATION, STATION_HOST as host } from '../js/welcome/station-meet.js';
import { departure } from '../js/welcome/next/departure.js';
import { hullContains } from '../js/carhull.js';
import { blank, serialize, parse, welcomeState } from '../js/savegame.js';
import * as wallet from '../js/wallet.js';
register(new URL('./three-alias.mjs',import.meta.url));
const { Scene, Group } = await import('../libs/three.module.js');
const { passenger } = await import('../js/welcome/kuba/passenger.js');
const { Navigation } = await import('../js/navigation.js');
// Navigation uses the fastest loaded road when pricing a short walk from
// a GPS endpoint. Include the same neighbouring tiles as the station.
const roads = ['0_-1','-1_0','-1_-1','0_0'].flatMap(id=>
  JSON.parse(readFileSync(new URL('../public/data/tiles/'+id+'.json',import.meta.url))).roads);
const city = {roads};
const nav = new Navigation(city);

function leg(from,to) {
  nav.setDestination(to.x,to.z);
  nav.reroute(from.x,from.z);
  assert.equal(nav.partial,false);
  const [x,z] = nav.route.at(-1);
  assert.ok(distance({x,z},to)<3,JSON.stringify([from,to,x,z]));
  return nav.route.map(([x,z])=>({x,z}));
}
function parking() {
  return [ENTRY,approach,...leg(approach,STATION)];
}
test('Palackého footway and the service road to the right-hand organizer',()=>{
  const foot = city.roads.find(r=>r.t==='footway' && r.p.some(([x,z])=>x===873.7 && z===-497.5)
    && r.p.some(([x,z])=>x===846 && z===-487.9));
  assert.ok(foot);
  assert.ok(Math.abs((PAVEMENT.x-846)*9.6/27.7+PAVEMENT.z+487.9)<foot.w/2);
  assert.ok(leg({x:7.5,z:-125.5},PALAC).length>20);
  assert.ok(leg(PALAC,TURN).some(p=>p.x===107.3));
  assert.equal(toStation(PALAC),TURN);
  assert.equal(toStation(TURN),ENTRY);
  assert.ok(distance(TURN,ENTRY)<12);
  assert.equal(toStation(ENTRY),approach);
  leg(ENTRY,approach);
  assert.equal(toStation(approach),STATION);
  const path=leg(approach,STATION);
  assert.ok(path.some(p=>distance(p,BEND)<.1));
  const prev=path.at(-2);
  const right=(STATION.x-prev.x)*(host.z-STATION.z)-(STATION.z-prev.z)*(host.x-STATION.x);
  assert.ok(right>0 && distance(host,STATION)<7);
});

function start(saved,heading=1.93) {
  const state = saved?.welcome ?? welcomeState({phase:'explore',elapsed:120});
  wallet.setMoney(saved?.money ?? 2500);
  const scene = new Scene();
  const car = { ...PALAC,y:0,heading,speed:0,kind:'octavia',mesh:new Group(),wid:1.81,len:4.7 };
  scene.add(car.mesh);
  const player = { pos:{...PALAC},y:0,inCar:car,seat:0 };
  car.seats = [player];
  const ctx = {
    game:{mode:'play',car},player,scene,wallet,state,active:true,health:100,
    world:{walkY:()=>0,supportY:()=>0,heightAt:()=>0,collide:()=>false,carHulls:()=>[]},
    vitals:{down:()=>ctx.health===0,hp:()=>ctx.health},
    worldMap:{setWaypoint(x,z) { this.waypoint = x==null ? null : {x,z}; }},
    get phase() { return state.phase; },get elapsed() { return state.elapsed; },
    setPhase(p) { state.phase=p; },
    save() {
      ctx.saved = parse(serialize({...blank(),money:wallet.money(),welcome:state})).state;
      return true;
    },
  };
  const events = [];
  const mod = trip(ctx,{
    incoming(ctx,decide) {
      ctx.decide=decide;
      return {
        show() { ctx.ring='ring'; },
        get ringing() { return ctx.ring==='ring'; },
        get talking() { return ctx.ring==='talking'; },
        answer() { ctx.ring='talking'; return true; },
        dispose() { ctx.ring=null; },
      };
    },
    passenger(ctx,spot) { const a=passenger(ctx,spot); ctx.body=a.body; return a; },
    display:()=>({update:(d,h)=>ctx.hint=h,dispose(){},hide(){}}),
    notify:(text,sub)=>events.push([text,sub].join(' ')),
  });
  const tick = (n=1)=>{
    for (let i=0;i<n;i++) {
      if (ctx.active) state.elapsed+=.05;
      mod.update(.05);
    }
  };
  function accept() { tick(); assert.ok(mod.answer()); ctx.decide(true); tick(); }
  function drive(path,mps=15) {
    for (const point of path) {
      const n = Math.ceil(distance(car,point)/(.05*mps));
      car.speed = mps;
      for (let i=n;i>0;i--) {
        car.x+=(point.x-car.x)/i;
        car.z+=(point.z-car.z)/i;
        tick();
      }
    }
    car.speed=0;
  }
  return {ctx,car,state,tick,accept,drive,events,mod};
}

test('offer waits for control, reload is silent and a decline allows a later callback',()=>{
  const {ctx,state,tick,mod} = start();
  state.elapsed = 119;
  tick();
  assert.equal(ctx.ring,undefined);
  state.elapsed = 120;
  ctx.active = false;
  tick(30);
  ctx.active = true;
  ctx.player.ragdoll = {};
  tick();
  assert.equal(ctx.ring,undefined);
  ctx.player.ragdoll=null;
  tick();
  assert.equal(ctx.ring,'ring');
  assert.equal(mod.ringing,true);
  assert.equal(mod.answer(),true);
  assert.equal(mod.ringing,false);
  assert.equal(mod.answer(),false);
  const resumed = start(ctx.saved);
  resumed.tick();
  assert.equal(resumed.ctx.ring,undefined);
  resumed.tick(530);
  assert.equal(resumed.state.phase,'explore');
  assert.equal(resumed.state.kuba.outcome,'missed');
  ctx.decide(false);
  ctx.decide(true);
  assert.equal(ctx.saved.welcome.kuba.outcome,'declined');
  assert.equal(ctx.saved.welcome.phase,'explore');
  assert.equal(mod.begin(),true);
  ctx.decide(true);
  assert.equal(state.phase,'kuba');
  assert.deepEqual(ctx.worldMap.waypoint,PALAC);
  assert.equal(wallet.money(),2500);
});

test('an ignored ring becomes one persistent callback with no forced navigation',()=>{
  const {ctx,state,tick,mod,events} = start();
  ctx.worldMap.setWaypoint(15,35);
  const previous = ctx.worldMap.waypoint;
  tick();
  assert.equal(mod.ringing,true);
  tick(245);
  assert.equal(mod.ringing,false);
  assert.equal(ctx.saved.welcome.kuba.outcome,'missed');
  assert.equal(state.phase,'explore');
  state.elapsed += 72000;
  tick(10);
  assert.equal(events.length,1);
  assert.equal(ctx.worldMap.waypoint,previous);
  assert.equal(mod.answer(),false);
  const later=start(ctx.saved);
  later.tick();
  assert.equal(later.mod.begin(),true);
  later.ctx.decide(true);
  assert.equal(later.state.phase,'kuba');
  assert.equal(later.state.kuba.outcome,undefined);
  assert.equal(later.mod.target(),PALAC);
});

test('campaign can be started early, suspended in transit and called back again',()=>{
  const {ctx,car,state,tick,mod} = start();
  state.elapsed=4;
  assert.equal(mod.begin(),true);
  assert.equal(ctx.ring,'talking');
  ctx.decide(true);
  tick(160);
  assert.equal(car.seats[1],ctx.body);
  assert.equal(mod.cancel(),true);
  assert.equal(car.seats[1],null);
  assert.equal(mod.cancel(),false);
  assert.equal(state.phase,'explore');
  assert.equal(state.kuba.picked,undefined);
  assert.equal(ctx.worldMap.waypoint,null);
  tick(3000);
  assert.equal(mod.ringing,false);
  assert.equal(mod.begin(),true);
  ctx.decide(true);
  tick(160);
  assert.equal(car.seats[1],ctx.body);
  assert.equal(mod.target(),TURN);
  assert.equal(wallet.money(),2500);
  mod.dispose();
});

test('wrong vehicle, taken seat, passing by and sliding cannot start boarding',()=>{
  const {ctx,car,accept,tick,mod} = start();
  accept();
  car.kind='bus';
  tick(30);
  assert.match(ctx.hint,/volným/);
  car.kind='octavia';
  car.seats[1]={};
  tick(30);
  assert.equal(ctx.body.boarding,null);
  car.seats[1]=null;
  car.vGround=4;
  tick(30);
  assert.equal(ctx.body.boarding,null);
  car.vGround=0;
  tick(16);
  assert.equal(car.seats[1],ctx.body);
  car.speed=3;
  tick();
  assert.equal(car.seats[1],null);
  mod.dispose();
  assert.equal(ctx.scene.getObjectByName('Kuba'),undefined);
});

test('switching screens silences ringing and never traps the player in a call',()=>{
  const {ctx,state,tick,mod} = start();
  tick();
  ctx.active=false;
  tick(100);
  assert.equal(ctx.ring,null);
  ctx.active=true;
  tick();
  assert.equal(ctx.ring,null);
  tick(530);
  assert.equal(state.kuba.outcome,'missed');
  assert.equal(mod.answer(),false);
  assert.equal(ctx.ring,null);
});

test('the approach accepts a new player pin, the return leg and cleanup leave it alone',()=>{
  const {ctx,tick,accept,mod} = start();
  accept();
  ctx.worldMap.setWaypoint(7,-125);
  const mine = ctx.worldMap.waypoint;
  tick(160);
  assert.ok(ctx.body.inCar);
  assert.equal(ctx.worldMap.waypoint,mine);
  assert.equal(mod.route(),true);
  assert.deepEqual(ctx.worldMap.waypoint,TURN);
  mod.dispose();
  assert.deepEqual(ctx.worldMap.waypoint,mine);
});

test('waiting by the old terminal doors never drops off the passenger',()=>{
  const {ctx,state,tick,accept,drive,mod} = start();
  accept();
  tick(150);
  drive(leg(PALAC,{x:97.6,z:-139.7}));
  drive([{x:85.9,z:-132.8},{x:78.4,z:-130.7},{x:24,z:-131}]);
  tick(140);
  assert.equal(state.phase,'kuba');
  assert.ok(ctx.body.inCar && !ctx.body.exiting);
  assert.deepEqual(ctx.worldMap.waypoint,TURN);
  assert.equal(wallet.money(),2500);
  mod.dispose();
});

test('a blocked passenger door or a different floor prevents a drop-off',()=>{
  const {ctx,car,state,tick,accept,drive,mod} = start();
  accept();
  tick(160);
  drive(leg(PALAC,TURN));
  drive(parking());
  car.heading=-Math.PI/2;
  car.y=3;
  tick(40);
  assert.match(ctx.hint,/úrovni/);
  car.y=0;
  ctx.world.collide=p=>distance(p,STATION)<2.5;
  tick(38);
  assert.match(ctx.hint,/dveří/);
  assert.equal(state.phase,'kuba');
  assert.equal(wallet.money(),2500);
  assert.equal(ctx.body.inCar,car);
  mod.dispose();
});

test('driving off while Kuba is stepping out pays nothing',()=>{
  const {ctx,car,state,tick,accept,drive} = start();
  accept();
  tick(150);
  drive(leg(PALAC,TURN));
  drive(parking());
  tick(17);
  assert.ok(ctx.body.exiting);
  car.speed=3;
  tick();
  assert.equal(state.kuba.outcome,'missed');
  assert.equal(wallet.money(),2500);
});

test('a detour and a stop during the drive never time out the fare',()=>{
  // Kinematic travel along the real GPS polylines. Traffic and actual
  // steering are exercised separately in welcome-kuba-browser.mjs.
  const {ctx,car,state,tick,accept,drive,mod} = start(undefined,-1.21);
  const origin={x:7.5,z:-125.5};
  Object.assign(car,origin);
  accept();
  drive(leg(origin,PALAC),12.5);
  tick(140);
  assert.ok(state.kuba.picked,ctx.hint);
  ctx.active=false;
  const time=state.elapsed;
  tick(1000);
  assert.equal(state.elapsed,time);
  ctx.active=true;
  state.elapsed+=72000;
  tick(200);
  car.heading=1.93;
  drive(leg(PALAC,TURN),12.5);
  drive(parking(),12.5);
  car.heading=-Math.PI/2;
  for (let step=0; step<55 && !state.kuba.outcome; step++) tick();
  assert.equal(state.kuba.deadline,undefined);
  assert.equal(state.kuba.outcome,'delivered');
  assert.equal(wallet.money(),3350);
  mod.dispose();
});

for (const why of ['wreck','injury','reset','left','dispose']) {
  test(why+' releases the passenger and preserves a new personal waypoint',()=>{
    const {ctx,car,state,accept,tick,mod} = start();
    accept();
    tick(150);
    assert.ok(state.kuba.picked,ctx.hint);
    assert.ok(ctx.body.inCar===car && ctx.body.seat===1);
    ctx.worldMap.setWaypoint(TURN.x,TURN.z);
    const mine=ctx.worldMap.waypoint;
    if (why==='wreck') car.damage=1;
    if (why==='injury') { ctx.health=0; ctx.active=false; }
    if (why==='reset') car.x+=100;
    if (why==='left') ctx.game.car=null;
    if (why==='dispose') mod.dispose();
    tick();
    assert.equal(car.seats[1],null);
    assert.equal(wallet.money(),2500);
    if (why!=='dispose') assert.equal(state.kuba.outcome,'missed');
    assert.equal(ctx.worldMap.waypoint,mine);
  });
}

for (const heading of [-Math.PI/2,Math.PI/2])
test('real boarding, restored checkpoint, organizer and one serialized fare, heading '+heading,()=>{
  const a = start(undefined,-1.21);
  a.accept();
  a.tick(190);
  assert.ok(a.state.kuba.picked,a.ctx.hint);
  assert.ok(a.ctx.body.mesh.parent===a.car.mesh);
  a.mod.dispose();
  a.ctx.saved.welcome.kuba.deadline=1;
  const {ctx,car,state,tick,drive,events,mod} = start(a.ctx.saved);
  const walk=departure(ctx);
  assert.equal(state.kuba.deadline,undefined);
  assert.equal(mod.waitingForReboard,true);
  tick(150);
  assert.equal(mod.waitingForReboard,false);
  assert.ok(ctx.body.inCar===car,ctx.hint);
  assert.ok(!events.some(text=>text.includes('po Palackého')));
  assert.deepEqual(ctx.worldMap.waypoint,TURN);
  drive(leg(PALAC,TURN));
  assert.deepEqual(ctx.worldMap.waypoint,ENTRY);
  drive([ENTRY,approach,BEND]);
  assert.match(ctx.hint,/doleva/);
  const aisle=leg(BEND,STATION);
  drive(aisle.slice(0,-1));
  assert.match(ctx.hint,/vpravo/);
  drive(aisle.slice(-1));
  car.heading=heading;
  assert.deepEqual(ctx.worldMap.waypoint,STATION);
  assert.equal(wallet.money(),2500);
  tick(18);
  assert.ok(ctx.body.exiting);
  assert.equal(wallet.money(),2500);
  // The full door and step-out sequence takes about 1.62 seconds.
  // Never award a fare before the passenger leaves his seat.
  for (let step=0; step<38 && ctx.body.exiting; step++) {
    assert.equal(wallet.money(),2500);
    tick();
  }
  assert.equal(state.kuba.outcome,'delivered');
  assert.equal(car.seats[1],null);
  assert.equal(ctx.worldMap.waypoint,null);
  assert.equal(ctx.saved.money,3350);
  assert.equal(ctx.saved.welcome.kuba.paid,true);
  const atExit = ctx.saved;
  assert.match(events.at(-1),/pořádá závody na Dubinu/);
  assert.doesNotMatch(events.at(-1),/odem/);
  assert.equal(state.phase,'station');
  mod.dispose();
  const atDoor=distance(ctx.body.pos,host);
  for (let i=0;i<100;i++) {
    walk.update(.05);
    assert.ok(!hullContains(car,ctx.body.pos.x,ctx.body.pos.z,.32));
    assert.ok(distance(ctx.body.pos,host)>1);
  }
  assert.ok(atDoor>2 && distance(ctx.body.pos,host)<1.5,JSON.stringify(ctx.body.pos));
  for (let i=0;i<210;i++) walk.update(.05);
  assert.equal(ctx.scene.getObjectByName('Kuba'),undefined);
  ctx.save();
  for (const snapshot of [atExit,ctx.saved]) {
    const restored = start(snapshot);
    restored.tick(200);
    assert.equal(wallet.money(),2500+FARE);
    assert.equal(restored.state.phase,'station');
    assert.equal(restored.ctx.body,undefined);
  }
});

test('Kuba offers one detour hint in a queue with a stopped car ahead',()=>{
  const {ctx,state,mod,tick,accept,events,car}=start();
  accept();
  tick(160);
  const blocked={x:car.x-6*Math.sin(car.heading),z:car.z-6*Math.cos(car.heading),speed:4};
  ctx.traffic={cars:new Set([blocked])};
  const hints=()=>events.filter(line=>line.includes('nespěchám')).length;
  tick(180);
  assert.equal(hints(),0);
  blocked.speed=0;
  tick(600);
  assert.equal(hints(),1);
  assert.equal(state.phase,'kuba');
  mod.dispose();
});

test('leaving a repeat ride keeps the original completion and prize',()=>{
  const {ctx,state,mod,tick}=start({welcome:welcomeState({phase:'kuba',kuba:{paid:true},
    next:{completed:true,won:true,prizePaid:true}})});
  tick();
  assert.equal(mod.cancel(),true);
  assert.equal(state.phase,'life');
  assert.equal(ctx.saved.welcome.kuba.outcome,'delivered');
  assert.equal(ctx.saved.welcome.next.prizePaid,true);
  assert.equal(ctx.saved.welcome.next.won,true);
  assert.equal(ctx.saved.money,2500);
  mod.dispose();
});

test('a completed ride can be replayed without a second payout',()=>{
  const {ctx,car,state,tick,accept,drive,events,mod}=start();
  state.kuba.paid=true;
  accept();
  tick(160);
  drive(leg(PALAC,TURN));
  drive(parking());
  car.heading=-Math.PI/2;
  for (let step=0; step<55 && !state.kuba.outcome; step++) tick();
  assert.equal(state.kuba.outcome,'delivered');
  assert.equal(ctx.saved.money,2500);
  assert.doesNotMatch(events.at(-1),/850/);
  mod.dispose();
});
