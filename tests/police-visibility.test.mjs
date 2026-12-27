import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { CrimeLaw, CALL_T } from '../js/crimelaw.js';
import { RoadLaw, policeNear, nearestLane } from '../js/roadlaw.js';
import * as W from '../js/wanted.js';
import { drawPolice } from '../js/minimap-police.js';
import { drawCars } from '../js/minimapchrome.js';
import { RoomChanges } from '../js/room-changes.js';
import { sharePeople } from '../js/room-people.js';

register(new URL('./three-alias.mjs',import.meta.url));
const { Group } = await import('three');
const { Pedestrians } = await import('../js/pedestrians.js');
const { Officers } = await import('../js/policecops.js');
const { Carjack } = await import('../js/carjack.js');

const car = (speed, x=0, z=2.5) => ({x,z,y:0,speed,heading:0,len:4.5,wid:1.8});

function incident(police=false) {
  W.reset();
  const messages = [];
  const law = new CrimeLaw({wanted:W, policeAt:()=>police, toast:msg=>messages.push(msg),
    witnesses:()=>[{}]});
  const me = car(0);
  const sys = Object.assign(Object.create(Pedestrians.prototype),{
    playerCar:me,peds:[],cars:[],panic(){},_spawnBlood(){},
    onPedHit(p){ law.vehicleHit(p,me); },
    onPedKilled(p){ if(p.by===me) law.vehicleCasualty(p,true,me); },
  });
  function pass(speed,x=0,other=false,dead=false) {
    const mesh=new Group();
    const p={mesh,cit:{group:mesh},x,z:0,y:0,heading:0,free:1,hitCd:0,pose:1,
      state:dead?'dead':'walk',hp:dead?0:100,dead,speed:0,ragdollPose(){}};
    sys.peds=[p];
    sys.cars=other?[car(speed)]:[];
    me.speed=other?0:speed;
    sys._hitPass(1/60);
    return p;
  }
  function wait(seconds) {
    for(let i=0;i<seconds*20;i++) { law.update(.05); W.update(.05); }
  }
  return {law,pass,wait,messages,me,sys};
}

test('clear and near misses, avoidance, other drivers and corpses are never charged',()=>{
  const {law,pass,wait,messages,me}=incident(true);
  assert.equal(pass(13,1.26).by,undefined);
  assert.ok(pass(1.3).sidestep);
  const struck=pass(12,0,true);
  assert.ok(struck.dead && struck.by!==me);
  pass(11,0,false,true);
  wait(11);
  assert.deepEqual([W.stars(),W.heat(),law.calls.length,messages.length],[0,0,0,0]);
  assert.equal(W.lastStarEvent(),null);
});

test('one light contact only warns, a repeat counts without adding a casualty',()=>{
  const {pass,law,messages,wait}=incident(true);
  assert.ok(pass(2.4).sidestep);
  assert.equal(W.heat(),0);
  assert.equal(law.calls.length,0);
  wait(21);
  pass(2.8);
  assert.equal(messages.length,2);
  assert.equal(W.stars(),0);
  wait(1);
  pass(2.5);
  assert.deepEqual([W.stars(),W.victims(),W.lastStarEvent().reason],[1,0,'ohrozeni']);
});

test('a witness reports an earlier injury during a safe pass, then the search expires',()=>{
  const {pass,law,messages,wait}=incident();
  const p=pass(5);
  assert.equal(p.state,'rag');
  assert.equal(p.hp,100);
  assert.equal(law.calls.length,1);
  wait(CALL_T-.2);
  assert.equal(W.stars(),0);
  pass(13,1.26);
  wait(.3);
  assert.deepEqual([W.stars(),W.heat(),law.calls.length],[1,34,0]);
  const e=W.lastStarEvent();
  assert.equal(e.source,'call');
  assert.equal(e.reason,'srazeni');
  assert.equal(e.occurredAt,0);
  assert.ok(Math.abs(e.awardedAt-CALL_T)<.06);
  assert.match(messages.at(-1),/ohlásil sražení/);
  wait(63);
  assert.equal(W.stars(),0);
  assert.equal(W.lastStarEvent(),e);
  assert.deepEqual(W.snapshot(),{heat:0,victims:0,crime:''});
  W.reset();
  assert.deepEqual(W.starEvents(),[]);
});

test('a fatal collision is reported once, with or without a patrol',()=>{
  for (const police of [true,false]) {
    const {pass,wait,law}=incident(police);
    assert.ok(pass(12).dead);
    assert.equal(law.calls.length,police?0:1);
    wait(10);
    assert.deepEqual([W.stars(),W.heat(),W.victims()],[2,52,1]);
    assert.deepEqual(W.starEvents().map(e=>[e.from,e.to,e.reason]),[[0,2,'zabiti']]);
  }
});

test('one pass through four people reaches two stars with a patrol or a delayed call',()=>{
  for (const police of [true,false]) {
    for (const [speed,totals,levels] of [[5,[34,42,50,58],[1,1,2,2]], [12,[52,60,68,76],[2,2,2,2]]]) {
      const {pass,wait,law}=incident(police);
      for (let i=0;i<4;i++) {
        const p=pass(speed);
        assert.equal(p.dead,speed===12);
        if (police) assert.deepEqual([W.heat(),W.stars(),W.victims()],[totals[i],levels[i],i+1]);
        wait(.75);
      }
      if (!police) {
        assert.deepEqual([W.heat(),law.calls.length],[0,4]);
        wait(CALL_T-3+.1);
        for (let i=0;i<4;i++) {
          assert.deepEqual([W.heat(),W.stars(),W.victims()],[totals[i],levels[i],i+1]);
          wait(.75);
        }
      }
      wait(63);
      assert.deepEqual([W.heat(),W.stars(),W.victims()],[0,0,0]);
    }
  }
});

test('a remote collision cannot charge the local driver or double a simultaneous local impact',()=>{
  for (const localFirst of [true,false]) {
    const {pass,me,sys,wait,law}=incident(true);
    const p=pass(0);
    const slot={key:'1,4/8',gen:5,body:p,span:20};
    Object.assign(p,{pose:0,sch:slot,free:0,rush:0});
    Object.assign(sys,{_pool:new Map([[slot.key,slot]]),now:()=>1,_arcAt:()=>({arc:1,sign:1})});
    const sent=[];
    const changes=new RoomChanges({uid:'a',net:{sendEvent:e=>sent.push(e)}});
    sharePeople(changes,sys);
    const packet={type:'change',from:'b',row:['walker','1,4/8#5',1,'b',[0,0,1,-8,true]]};
    me.speed=12;
    if (localFirst) sys._hitPass(1/60);
    changes.receive(packet);
    changes.receive(packet);
    sys._hitPass(1/60);
    wait(CALL_T+1);
    assert.ok(p.dead);
    assert.equal(sent.length,Number(localFirst));
    assert.equal(law.calls.length,0);
    assert.deepEqual([W.heat(),W.stars(),W.victims()],localFirst?[52,2,1]:[0,0,0]);
  }
});

test('officer collision checks rounded corners, direction and level',()=>{
  W.reset();
  const officers=new Officers({wanted:W});
  function run(x,z,y=0) {
    const o={x,y,z,hp:100,state:'chase',casualty:{}};
    officers._runOver(o,{pcar:car(10,0,0)},1/60);
    return o.state;
  }
  assert.equal(run(1.18,-2.53),'chase');
  assert.equal(run(1.16,0),'chase');
  assert.equal(run(0,-2.4,6),'chase');
  assert.equal(run(0,2.4),'chase');
  assert.equal(W.stars(),0);
  assert.equal(run(0,-2.45),'down');
  assert.deepEqual([W.stars(),W.victims()],[3,1]);
});

test('the ejected driver takes one impact through a continuous overlap',()=>{
  const c=car(3.5);
  const j=new Carjack();
  const calls=[];
  j.onRunOver=(_,dead)=>calls.push(dead);
  const r={x:0,z:0,y:5,heading:0,phase:'run',hp:100,dead:false,state:'walk',
    body:{group:new Group(),ragdollPose(){}}};
  assert.equal(j._struck(r,c,.05),false);
  r.y=0;
  assert.equal(j._struck(r,c,.05),true);
  for(let i=0;i<5;i++) assert.equal(j._struck(r,c,.05),false);
  assert.deepEqual(calls,[false]);
  assert.equal(r.hp,58);
});

test('diagnostics only retain bounded charge codes and simulation seconds',()=>{
  W.reset();
  for (let i=0;i<15;i++) {
    W.add(23,'custom label',{x:5,z:7},{},'unknown');
    W.clear();
    W.update(.1);
  }
  assert.equal(W.starEvents().length,12);
  const e=W.lastStarEvent();
  assert.deepEqual(e,{from:0,to:1,reason:'other',source:'direct',occurredAt:e.awardedAt,awardedAt:e.awardedAt});
  assert.equal(typeof e.awardedAt,'number');
});

const edge=(x,limit=50)=>({pts:[[x,0],[x,-200]],speed:limit/3.6,road:{w:6},off0:0,offSign:1});
function street(e) {
  W.reset();
  const patrol={x:1,y:0,z:-100,ai:{}};
  const traffic={patrols:new Set([patrol]),light:2,lightOf(){return this.light;},
    edgesNear(x,z,visit){visit(e);}};
  const law=new RoadLaw({traffic,wanted:W});
  return {patrol,traffic,law};
}

test('red requires an actual crossing in the approach lane while red',()=>{
  for(const [initial,x,heading,speed,stars] of [[2,0,0,9,1],[0,0,0,9,0],[2,6,0,9,0],[2,0,Math.PI/2,9,0],[2,0,0,1,0]]) {
    const e={...edge(0),sig:{},sigStop:95};
    const {law,traffic}=street(e);
    traffic.light=initial;
    const c=car(9,0,-94);
    law.update(.04,c);
    Object.assign(c,{x,z:-98.1,heading,speed});
    law.update(.04,c);
    traffic.light=2;
    Object.assign(c,{z:-99.5,heading:0,speed:10});
    law.update(.04,c);
    assert.equal(W.stars(),stars);
    if(stars) assert.equal(W.lastStarEvent().reason,'cervena');
  }
});

test('the HUD can remember a limit off-road, enforcement cannot',()=>{
  const {law}=street(edge(0,20));
  const c=car(15,0,-100);
  law.update(.1,c);
  c.x=12;
  for(let i=0;i<12;i++) law.update(.1,c);
  assert.equal(law.limit,20);
  assert.equal(W.stars(),0);
  c.x=0;
  for(let i=0;i<12;i++) law.update(.1,c);
  assert.equal(W.stars(),1);
  assert.equal(W.lastStarEvent().source,'road');
});

test('road selection prefers a matching heading and height over a crossing or upper deck',()=>{
  const terrain={heightAt:()=>0};
  function road(x,y) {
    const e=edge(x);
    e.road.p=e.pts;
    e.road._prof={terrain,ready:true,n:2,ds:200,y:[y,y]};
    return e;
  }
  const upper=road(1,6), current=road(0,0), cross=road(1,0);
  cross.pts=[[-50,-150],[50,-50]];
  const near=(x,z,f)=>[upper,cross,current].forEach(f);
  assert.equal(nearestLane(near,1,-99,0,-1,{},0,terrain).e,current);
  assert.equal(nearestLane(near,1,-99,0,-1,{},6,terrain).e,upper);
});

test('police witnesses need a crew, the same road level and an unobstructed view',()=>{
  const {patrol,traffic}=street(edge(0));
  const police={officers:{los:()=>false,out:[]},units:[]};
  const sees=()=>policeNear(0,-100,50,traffic,police,0);
  assert.equal(sees(),false);
  police.officers.los=()=>true;
  assert.ok(sees());
  patrol.y=6;
  assert.equal(sees(),false);
  patrol.y=0;patrol.driver={dead:true};
  assert.equal(sees(),false);
  patrol.driver=null;patrol.ai=null;
  assert.equal(sees(),false);
  police.units.push({car:{x:1,z:-100,y:0,mesh:{userData:{carState:{driver:null}}}}});
  assert.equal(sees(),false);
  police.officers.out.push({x:1,z:-100,y:0,state:'chase'});
  assert.ok(sees());
});

test('minimap tracks the same car through 0, 1, 0, including crew, foot and air filters',()=>{
  const log=[];
  const g=new Proxy({}, {get:(obj,key)=>obj[key]??((...args)=>log.push([key,obj.fillStyle,...args]))});
  const T={cx:100,cy:100,ox:10,oz:20,c:0,s:1,k:2}, c={x:15,z:30,ai:{}};
  const unit={car:c,sees:false}, police={cars:[],officers:{out:[]},air:{units:[]}};
  const opts={stars:0,patrols:new Set([c]),police};
  function draw() {
    log.length=0;
    drawCars(g,T,100,[c],10,20,3,opts.patrols);
    drawPolice(g,T,100,opts,1);
    return log.filter(row=>row[0]==='translate').map(row=>row.slice(2));
  }
  const fills=()=>log.filter(row=>row[0]==='fill'||row[0]==='fillRect').map(row=>row[1]);
  assert.deepEqual(draw(),[[80,110]]);
  assert.deepEqual(fills(),['#3277ab']);
  police.cars.push(c);c.pursuit=unit;c.ai=null;opts.stars=1;
  assert.deepEqual(draw(),[[80,110]]);
  assert.ok(fills().includes('#ff354f'));
  assert.equal(unit.sees,false);
  opts.stars=0;
  assert.deepEqual(draw(),[[80,110]]);
  assert.deepEqual(fills(),['#3277ab']);
  opts.stars=1;unit.release=true;
  draw();
  assert.ok(!fills().includes('#ff354f'));
  c.seats=[{}];
  assert.deepEqual(draw(),[]);
  c.seats=[];c.mesh={userData:{carState:{driver:null}}};
  assert.deepEqual(draw(),[]);
  police.officers.out.push({x:12,z:21,state:'back'},{x:13,z:23,state:'down'},
    {x:20,z:25,fist:{dead:true}},{x:12,z:91,state:'chase'},{x:10,z:32,state:'aboard'});
  police.air.units.push({x:20,z:40});
  assert.deepEqual(draw(),[[98,104]]);
  opts.stars=5;
  assert.deepEqual(draw(),[[98,104],[60,120]]);
  opts.stars=0;
  assert.deepEqual(draw(),[[98,104]]);
});
