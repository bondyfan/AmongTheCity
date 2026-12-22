import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { stubVehicles } from './flow-harness.mjs';
register(new URL('./three-alias.mjs',import.meta.url));
const { Group } = await import('three');
const { updateBlink } = await import('../js/semitrailer.js');
const { setEpoch,resetClock } = await import('../js/worldclock.js');
const { WORLD_EPOCH_MS } = await import('../js/config.js');
const { Traffic } = await import('../js/traffic.js');
const { kindOf } = await import('../js/vehicles.js');
const { bodyGap } = await import('../js/traffic-clearance.js');
const { streetFrame, readStreet, followCar } = await import('../js/streetroom.js');

function street(width=9, bend=false, crossing=false, cuts=[]) {
  const vehicles=stubVehicles(), add=vehicles.add;
  vehicles.add=function(kind,...args) {
    const c=add.call(this,kind,...args);
    c.len=kindOf(kind).len; c.wid=kindOf(kind).wid;
    return c;
  };
  const road={t:'primary',w:width,d:1,v:50,p:bend ? [[0,100],[0,0],[400,0]] : [[0,100],[0,-500]]};
  if (bend==='exit') road.p=[[0,100],[0,-11.17],[160,-201.85]];
  const points=[100,...cuts,-500];
  const roads=cuts.length ? points.slice(1).map((z,i)=>({...road,p:[[0,points[i]],[0,z]]})) : [road];
  if (crossing) roads.push({...road,p:crossing===true ? [[-100,0],[500,0]] : crossing});
  const t=new Traffic({roads,signals:[],onTileLoaded(){}},vehicles);
  let now=100;
  t.clock=()=>now;
  t._simT=now;
  t.maxCars=0;
  t._scanT=Infinity;
  t.actors=[];
  const forward=t.edges.find(e=>e.fdz<0);
  function put(kind,z,speed=12,e=forward) {
    const startS=(e.fdz>0 ? 500 : 100)-z;
    const route=[{e,base:-startS,turnIn:0,turnOut:0}];
    let len=e.len-startS;
    for (let i=0;i<cuts.length+Number(!!crossing);i++) {
      // The graph builder splits the roads at their common junction.
      // Keep both trips going through it and exercise unsignalled priority.
      const next=e.b.out.find(o=>o.fdx*e.ldx+o.fdz*e.ldz>0.99);
      e.sig=null;
      route.push({e:next,base:len,turnIn:0,turnOut:0});
      len+=next.len;
      e=next;
    }
    const p=t._fixed({key:kind+t.cars.size,kind,seed:t.cars.size+1,t0:100,tEnd:300,vK:1,
      route,startS,len,stops:[]});
    p.stops=null;
    t._nomTo(p,now);
    t._attach(p,now,t._nomPose(p,now));
    if (p.car) p.body.speed=p.car.speed=speed;
    return p;
  }
  function tick(dt=0.05) { now+=dt; t.update(dt,{x:10,y:0,z:0},null); }
  return {t,put,tick};
}

const player = () => ({x:2.1,z:0,y:0,footId:'p'});
const gap = (a,b) => bodyGap(a.x,a.z,a.heading,a.len,a.wid,b.x,b.z,b.heading,b.len,b.wid);
function stationary(t,c) {
  const p={px:c.x,pz:c.z,ph:c.heading,py:c.y,sx:c.x,sz:c.z,sh:c.heading,sy:c.y,body:c,edge:{},seed:3,car:c};
  c.ai=p;
  c.mesh={position:{set(){}},rotation:{}};
  t.cars.add(c);
  const drive=t._drive;
  t._drive=function(s,...args) { if(s!==p) drive.call(this,s,...args); };
  return c;
}

for(const hz of [60,5]) test('van and queue behind a stopped bus at '+hz+' fps',()=>{
  const {t,put,tick}=street();
  const bus=stationary(t,{x:2.1,y:0,z:0,len:12.2,wid:2.55,heading:0,speed:0});
  assert.equal(put('van',6).car,null);
  const a=put('van',55,16), b=put('octavia',88,16);
  let min=Infinity;
  for(let i=0;i<24*hz;i++) {
    tick(1/hz);
    min=Math.min(min,gap(a.car,bus),gap(a.car,b.car));
    assert.equal(a.pass,null);
    assert.equal(b.pass,null);
  }
  console.log('queue',hz,'fps, min gap',min);
  assert.ok(min>1.5 && min<3);
  assert.ok(a.car.speed<0.1 && b.car.speed<0.1);
  t.cars.delete(bus);
  for(let i=0;i<4*hz;i++) tick(1/hz);
  assert.ok(a.sz<0 && b.car.speed>2);
});

test('crossing bus tail remains solid past patience, bridge is clear',()=>{
  for (const y of [0,6]) {
    const {t,put,tick}=street();
    const c=stationary(t,{x:7,y,z:0,len:11,wid:2.5,heading:Math.PI/2,speed:0});
    const p=put('van',40);
    p.crsT=10;
    let min=Infinity;
    for(let i=0;i<75;i++) {tick(0.2);min=Math.min(min,gap(p.car,c));}
    console.log('crossing',y,'m elevation, min planar gap',min);
    if (!y) assert.ok(min>=0.19 && p.sz>0 && p.car.speed<0.1);
    else assert.ok(p.sz< -20);
  }
});

test('a rounded 90 degree bend slows the approach and releases on exit',()=>{
  for (const kind of ['octavia','bus']) {
    const {tick,put}=street(9,true);
    const p=put(kind,55,14);
    let h=0,turn=0,apex=0,entry=0;
    for(let i=0;i<450;i++) {
      tick();
      if (p.sz>=10 && p.sz<11) entry=p.car.speed;
      if (p.sh< -0.5 && p.sh> -1.05) apex=Math.max(apex,p.car.speed);
      turn=Math.max(turn,Math.abs(p.sh-h)*20);
      h=p.sh;
    }
    console.log(kind,{entry,apex,turn,exit:p.car.speed});
    assert.ok(entry>0 && entry<10 && apex>1 && apex<6);
    assert.ok(turn<1.2 && p.car.speed>10 && p.sx>45);
  }
});

test('stationary player, signal before departure, clearance and return',()=>{
  const {t,put,tick}=street();
  const p=put('van',42), walker=player();
  t.actors=[walker];
  p.car.mesh=new Group();
  function checkLights(left,right) {
    try {
      resetClock();
      setEpoch(WORLD_EPOCH_MS+100);
      updateBlink(p.car);
      assert.equal(p.car._bl.L[0].visible,left);
      assert.equal(p.car._bl.R[0].visible,right);
      resetClock();
      setEpoch(WORLD_EPOCH_MS+500);
      updateBlink(p.car);
      assert.ok(!p.car._bl.L[0].visible && !p.car._bl.R[0].visible);
    } finally { resetClock(); }
  }
  let stop,signal,move,back,off,min=Infinity;
  for(let i=0;i<620;i++) {
    tick();
    const s=i/20, c=p.car;
    if (c.speed<0.05) stop??=s;
    if (c.blink===-1) signal??=s;
    if (signal && c.speed>0.1) move??=s;
    if (c.blink===1) back??=s;
    if (back && !c.blink) off??=s;
    min=Math.min(min,bodyGap(c.x,c.z,c.heading,c.len,c.wid,walker.x,walker.z,0,0.6,0.6));
    if (signal && !back) assert.equal(c.blink,-1);
    if (move && !off) assert.ok(c.speed<=3);
    if (s===back) checkLights(false,true);
    if (s===off) checkLights(false,false);
    if (s===signal) {
      checkLights(true,false);
      const pos={x:0,z:0};
      const f=streetFrame(pos,t,{peds:[]},null,8);
      const m=readStreet(f,pos,8).sets[0].get(p.key), peer={};
      assert.equal(m.gen,p.gen);
      followCar({motion:m,body:{}},peer,8);
      assert.equal(peer.blink,-1);
    }
  }
  console.log({stop,signal,move,back,off,min});
  assert.ok(signal-stop>=5 && signal-stop<=10);
  assert.ok(move-signal>=1.3 && move<back && back<off);
  assert.ok(min>0.3 && Math.abs(p.sx-2.1)<0.15 && p.sz< -25);
  assert.equal(p.car.blink,0);
});

test('departure, red light, bus dwell and narrow road never authorize passing',()=>{
  for (const reason of ['left','red','dwell','narrow','car']) {
    const {t,put,tick}=street(reason==='narrow' ? 4.5 : 9);
    const p=put('van',42);
    t.actors=[{...player(),x:p.sx}];
    if (reason==='car') t.actors[0].footId=null;
    for(let i=0;i<400;i++) {
      if(i===140) {
        if (reason==='left') t.actors=[];
        if (reason==='red') { p.nt=107; p.nwait=40; }
        if (reason==='dwell') { p.stops=[{arc:p.sR,dwell:40}]; p.standT=-30; }
      }
      tick();
      assert.ok(!p.car.blink,reason);
    }
    if(reason==='left') assert.ok(p.sz<0 && !p.footWait);
    else assert.ok(p.sz>0 && p.car.speed<0.1,reason);
  }
});

test('oncoming traffic and people prevent departure, then retry',()=>{
  const {t,put,tick}=street();
  const p=put('van',42);
  t.actors=[player()];
  const oncoming=stationary(t,{x:-1.6,y:0,z:-60,len:4.7,wid:1.9,heading:Math.PI,speed:12});
  for(let i=0;i<370;i++) {tick();assert.ok(!p.car.blink);}
  t.cars.delete(oncoming);
  t.people=[{x:0,y:0,z:-3}];
  for(let i=0;i<50;i++) {tick();assert.ok(!p.car.blink);}
  t.people=[];
  for(let i=0;i<20;i++) tick();
  assert.equal(p.car.blink,-1);
  t.parkedHulls=[{x:0,z:-4,y:0,len:5,wid:2,heading:0}];
  tick();
  assert.equal(p.car.blink,0);
  assert.ok(p.car.speed<0.01);
  t.parkedHulls=[];
  for(let i=0;i<320;i++) tick();
  assert.ok(p.sz< -20 && !p.pass);
});

test('turning bus cannot sweep through a stopped van at low frame rate',()=>{
  const {t,put,tick}=street(9,true);
  const c=stationary(t,{x:10,y:0,z:2.1,len:5.2,wid:2.1,heading:-Math.PI/2,speed:0});
  const p=put('bus',55,14);
  let min=Infinity,turn=0;
  for(let i=0;i<80;i++) {
    tick(0.2);
    min=Math.min(min,gap(p.car,c));
    turn=Math.max(turn,Math.abs(p.sh));
  }
  console.log('blocked turn',{min,turn});
  assert.ok(min>0 && min<4 && turn>0.25 && p.car.speed<0.3);
  t.cars.delete(c);
  for(let i=0;i<80;i++) tick(0.2);
  assert.ok(p.sx>45);
});

test('walker crossing back into the bypass stops the van',()=>{
  const {t,put,tick}=street();
  const p=put('van',42), w=player();
  t.actors=[w];
  for(let i=0;i<350 && !p.pass?.moving;i++) tick();
  assert.ok(p.pass?.moving);
  w.x=0;
  for(let i=0;i<100;i++) {
    tick();
    assert.ok(bodyGap(p.sx,p.sz,p.sh,p.car.len,p.car.wid,w.x,w.z,0,0.6,0.6)>0.25);
  }
  assert.ok(p.car.speed<0.1 && p.sz>0);
  t.actors=[];
  for(let i=0;i<300;i++) tick();
  assert.ok(p.sz< -20 && !p.pass);
});

test('right bypass signals on the right, then on the left when rejoining',()=>{
  const {t,put,tick}=street(15);
  const p=put('van',42);
  t.actors=[{...player(),x:p.sx}];
  t.parkedHulls=[{x:-1.6,z:-2,y:0,len:5,wid:2,heading:0}];
  const home=p.sx;
  let outbound,returning,shift=0;
  for(let i=0;i<620;i++) {
    tick();
    if (p.car.blink>0) outbound??=i;
    if (p.car.blink<0) returning??=i;
    shift=Math.max(shift,p.sx-home);
  }
  console.log({home,outbound,returning,shift,x:p.sx,z:p.sz,wait:p.footWait});
  assert.ok(outbound>100 && returning>outbound && shift>1.8);
  assert.ok(Math.abs(p.sx-home)<0.15 && p.sz< -20 && !p.car.blink);
});

test('two moving NPCs at a crossing yield and both continue',()=>{
  const {t,put,tick}=street(9,false,true);
  const a=put('van',42,13), b=put('bus',38,13,t.edges.find(e=>e.fdx>0));
  const refs=[t.stealRef(a.car),t.stealRef(b.car)];
  let min=Infinity;
  for(let i=0;i<80;i++) {
    tick(0.2);
    min=Math.min(min,gap(a.car,b.car));
    assert.deepEqual(t.stealRef(a.car),refs[0]);
    assert.deepEqual(t.stealRef(b.car),refs[1]);
  }
  console.log('moving crossing',min,a.sz,b.sx);
  assert.ok(min>0 && min<12);
  assert.ok(a.sz< -20 && b.sx>20);
});

for (const kind of ['parked','driver','object','pedestrian','wreck']) test('signals and passes a stationary '+kind+' on a normal street',()=>{
  const {t,put,tick}=street(kind==='pedestrian'?6:7);
  const p=put('octavia',44);
  p.seed=44;
  const home=p.sx;
  const obstacle={x:home,y:0,z:0,len:4.7,wid:1.9,heading:0, speed:0};
  if (kind==='parked') {
    t.parkedHulls=[obstacle];
    t.blockers=[{...obstacle,half:2.7,hull:obstacle}];
  } else if (kind==='wreck') {
    stationary(t,obstacle).ai.wreck=1;
  } else if (kind==='driver') t.actors=[{...obstacle,passId:'car:peer'}];
  else if (kind==='object') {
    obstacle.len=obstacle.wid=1.6;
    t.blockers=[{x:home,y:0,z:0,half:0.8}];
  } else {
    obstacle.len=obstacle.wid=1.1;
    t.actors=[{...player(),x:home}];
  }
  let stop,signal,returning,min=Infinity;
  for(let i=0;i<670;i++) {
    tick();
    if (p.car.speed<0.05) stop??=i/20;
    if (p.car.blink<0) signal??=i/20;
    if (p.car.blink>0) returning??=i/20;
    min=Math.min(min,gap(p.car,obstacle));
  }
  console.log(kind,{stop,signal,returning,min,x:p.sx,z:p.sz});
  assert.ok(signal-stop>=5 && signal-stop<=10 && returning>signal);
  assert.ok(p.sz< -24 && Math.abs(p.sx-home)<0.2 && min>0.3);
  assert.equal(p.car.blink,0);
});

test('moving a parked hull cancels the signal and starts a fresh wait',()=>{
  const {t,put,tick}=street(8);
  const p=put('van',42);
  const car={x:p.sx,y:0,z:0,len:4.7,wid:1.9,heading:0,speed:0};
  t.actors=[car];
  for(let i=0;i<400 && !p.car.blink;i++) tick();
  assert.equal(p.car.blink,-1);
  car.z-=1;
  for(let i=0;i<100;i++) {tick();assert.equal(p.car.blink,0);}
  for(let i=0;i<420;i++) tick();
  assert.ok(p.sz< -20 && !p.pass);
});

test('can finish returning with an opposing car already alongside',()=>{
  const {t,put,tick}=street(8);
  const p=put('octavia',44);
  t.actors=[{...player(),x:p.sx}];
  for(let i=0;i<460 && !(p.pass?.d>=p.pass?.back-0.4);i++) tick();
  assert.ok(p.pass?.moving);
  const c=stationary(t,{x:-2.2,y:0,z:p.sz-0.4,len:4,wid:1.75,heading:Math.PI,speed:0});
  let min=Infinity;
  for(let i=0;i<190;i++) {tick();min=Math.min(min,gap(p.car,c));}
  assert.ok(min>0.18 && p.sz< -24 && !p.pass);
});

// Hradecká at Sportovní, straightened into local coordinates. The middle
// link is just 22.34 m long. The driver stops on the link before it.
for (const foot of [true,false]) test('Hradecká queue passes a standing '+(foot?'walker':'car')+' across short links',()=>{
  const {t,put,tick}=street(9.5,false,false,[11.17,-11.17,-59.19]);
  const cars=[put('octavia',45),put('fabia',67),put('octaviaCombi',89)];
  const target=foot ? {...player(),len:1.1,wid:1.1,heading:0} :
    {x:2.1,z:0,y:0,len:4.7,wid:1.9,heading:0,passId:'car:me',speed:0};
  t.actors=[target];
  let horns=0, min=Infinity, stop, signal;
  const passed=new Set();
  t.onHonk=()=>horns++;
  for (let i=0; i<1300 && passed.size<3; i++) {
    tick();
    for (const p of cars) {
      if (passed.has(p)) continue;
      if (p===cars[0]) {
        if (p.car.speed<0.05) stop??=i/20;
        if (p.car.blink<0) signal??=i/20;
      }
      min=Math.min(min,gap(p.car,target));
      if (p.sz< -22 && !p.pass && !p.car.blink && Math.abs(p.sx-2.1)<0.2) passed.add(p);
    }
  }
  assert.ok(signal-stop>=5 && signal-stop<=10);
  assert.equal(passed.size,3);
  assert.ok(min>0.25);
  assert.equal(horns,0);
});

test('a short link does not hide a narrowing, signal or give-way line',()=>{
  for (const reason of ['width','red','give']) {
    const {t,put,tick}=street(9.5,false,false,[11.17,-11.17]);
    const p=put('octavia',45);
    const e=p.route[1].e;
    if (reason==='width') e.road.w=4;
    if (reason==='red') { e.sig={}; e.sigStop=9; }
    if (reason==='give') p.edge.ctl=1;
    t.actors=[player()];
    for (let i=0;i<440;i++) {
      tick();
      assert.ok(!p.car.blink,reason);
    }
    assert.ok(p.sz>10 && p.car.speed<0.1);
  }
});

test('a car still angled from entering the road has room to steer before the next turn',()=>{
  const {t,put,tick}=street(9.5,'exit');
  const p=put('fabia',8.35,0);
  // Start just past the first junction, 1.74 m left of the lane centre.
  p.px=p.body.x=p.sx=p.car.x=p.sx-1.74;
  p.ph=p.body.heading=p.sh=p.car.heading=-0.52;
  const car={x:2.1,z:0,y:0,len:4.7,wid:1.9,heading:0,speed:0,passId:'me'};
  t.actors=[car];
  let min=Infinity,signal;
  for (let i=0;i<600;i++) {
    tick();
    if (p.car.blink<0) signal??=i/20;
    min=Math.min(min,gap(p.car,car));
  }
  assert.ok(signal>=5 && signal<=10);
  assert.ok(min>0.25 && p.sz< -13 && !p.pass);
});

test('a car at the kerb beside the player leaves the left side free',()=>{
  const {t,put,tick}=street(7);
  const p=put('octavia',45);
  const parked={x:3.85,z:2,y:0,len:4,wid:1.85,heading:0};
  t.parkedHulls=[parked];
  t.actors=[{...player(),x:p.sx}];
  let min=Infinity;
  for(let i=0;i<580;i++) {
    tick();
    min=Math.min(min,gap(p.car,parked));
  }
  assert.ok(min>0.2 && p.sz< -20 && !p.pass);
});

test('an approaching driver slows for an ongoing pass, then both drive on',()=>{
  const {t,put,tick}=street(9.5);
  const p=put('octavia',45);
  t.actors=[player()];
  for(let i=0;i<360 && !p.pass?.moving;i++) tick();
  assert.ok(p.pass?.moving);
  const other=put('fabia',90,13,t.edges.find(e=>e.fdz>0));
  let min=Infinity, slowed=false;
  for (let i=0;i<420;i++) {
    tick();
    if (other.car.speed<3) slowed=true;
    min=Math.min(min,gap(p.car,other.car));
    if (other.sz>20 && p.sz< -20) break;
  }
  assert.ok(slowed && min>0.2);
  assert.ok(!p.pass && other.sz>20 && p.sz< -20);
});

test('a bus in the adjacent lane is not a crossing from the right',()=>{
  for (const side of [-1,1]) {
    const {t,put,tick}=street(13);
    const p=put('octaviaCombi',42);
    const bus=stationary(t,{x:p.sx+side*3.1,y:0,z:0,len:12.2,wid:2.55,heading:0,speed:0});
    for(let i=0;i<130;i++) {
      tick();
      assert.ok(gap(p.car,bus)>0.8);
      assert.ok(p.car.speed>8);
    }
    assert.ok(p.sz< -20);
  }
});

test('returning after a pass checks the remaining path past a stopped bus',()=>{
  for (const distance of [16,22]) {
    const {t,put,tick}=street(10.5);
    const p=put('octaviaCombi',42);
    const car={x:p.sx,y:0,z:0,len:4.7,wid:1.9,heading:0,speed:0,passId:'me'};
    t.actors=[car];
    for(let i=0;i<500 && !(p.pass && p.pass.d>p.pass.back-2);i++) tick();
    assert.ok(p.pass?.moving);
    assert.equal(p.car.blink,1);
    const bus=stationary(t,{x:-2.1,y:0,z:-distance,len:12.2,wid:2.55,heading:Math.PI,speed:0});
    for(let i=0;i<150;i++){
      tick();
      assert.ok(gap(p.car,bus)>0.3 && gap(p.car,car)>0.3);
    }
    if(distance===16) {
      assert.ok(p.pass && p.car.speed<0.05);
      t.cars.delete(bus);
      for(let i=0;i<20;i++) tick();
      assert.ok(p.car.speed>1);
      for(let i=0;i<130;i++) tick();
    }
    assert.ok(!p.pass && p.sz< -25 && p.car.speed>6);
    assert.equal(p.car.blink,0);
  }
});

test('indicate through a wait and a turn off a wide road onto a narrow side road',()=>{
  for(const side of [-1,1]){
    const {t,put,tick}=street(10.5,false,true);
    const p=put('octaviaCombi',48,10);
    const turn=p.edge.b.out.find(e=>e.fdx*side>0.99);
    turn.road.w=4.8;
    turn.road.t='service';
    turn.sig=null;
    p.next=p.route[1].e=turn;
    p.routeEnd=p.routeM=p.route[1].base+turn.len;
    p.route[0].turnOut=p.route[1].turnIn=Math.PI/2;
    const queue=stationary(t,{x:p.sx,z:4,y:0,len:4.6,wid:1.8,heading:0,speed:0});
    let lead, stopped=0;
    for(let i=0;i<280;i++){
      tick();
      if(p.car.blink) lead??=p.sz;
      if(p.car.speed<0.1) stopped++;
      if(lead) assert.equal(p.car.blink,side);
    }
    assert.ok(lead>16 && stopped>20);
    assert.ok(p.sz>8 && gap(p.car,queue)>1);
    t.cars.delete(queue);
    let turning=false;
    for(let i=0;i<230;i++){
      tick();
      assert.ok(-side*p.sh> -0.25,'steers towards the correct exit');
      if(Math.abs(p.sh)>.35 && Math.abs(p.sh)<1) {
        turning=true;
        assert.equal(p.car.blink,side);
      }
    }
    assert.ok(turning && side*p.sx>19);
    assert.equal(p.car.blink,0);
  }
});

test('an inside turn beyond 90 degrees picks up the exit before steering into opposing traffic',()=>{
  const {put,tick}=street(10.5,false,[[-100,-50],[0,0],[500,250]]);
  const p=put('octaviaCombi',35,9);
  const turn=p.edge.b.out.find(e=>e.fdx>0.6);
  turn.sig=null;
  p.next=p.route[1].e=turn;
  p.routeEnd=p.routeM=p.route[1].base+turn.len;
  p.route[0].turnOut=p.route[1].turnIn=Math.acos(-turn.fdz);
  for(let i=0;i<320;i++) {
    tick();
    if(p.sx>9) {
      assert.ok(p.edge===turn);
      assert.ok(p.sz*turn.fdx-p.sx*turn.fdz>p.car.wid/2);
    }
  }
  assert.ok(p.sx>30 && p.car.speed>5);
});
