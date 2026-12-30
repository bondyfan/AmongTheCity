import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import './car-canvas.mjs';
import {stubVehicles} from './flow-harness.mjs';
register(new URL('./three-alias.mjs',import.meta.url));
const {Scene,Group}=await import('three');
const {Traffic}=await import('../js/traffic.js');
const {kindOf}=await import('../js/vehicles.js');
const {Police}=await import('../js/police.js');
const {Ambulance}=await import('../js/ambulance.js');
const {bodyGap}=await import('../js/traffic-clearance.js');
const {giveWay,responsePlan,endResponse}=await import('../js/emergency-lane.js');
const {playerSiren}=await import('../js/player-siren.js');

function road(w,p) { return {w,p,d:1,v:50,t:'primary'}; }
function rig(w=7,junction=false,motorway=false) {
  const roads=[road(w,[[0,230],[0,-250]])];
  if (motorway) {
    Object.assign(roads[0],{t:'motorway',ow:1,ln:2,v:100});
    roads.push({...roads[0],p:[[15,-250],[15,230]]});
  }
  if (junction) roads.push(road(7,[[-160,0],[210,0]]));
  const scene=new Scene(),vehicles=stubVehicles(),add=vehicles.add;
  vehicles.add=function(kind,...args) {
    const c=add.call(this,kind,...args);
    c.len=kindOf(kind).len; c.wid=kindOf(kind).wid;
    c.mesh=new Group();scene.add(c.mesh);
    return c;
  };
  const t=new Traffic({roads,signals:[],onTileLoaded(){}},vehicles);
  let now=100;
  const e=t.edges.find(e=>e.fdz<-.99 && e.a.z===230);
  const end=junction ? e.b.out.find(o=>o.fdz<-.99) : e;
  const me={x:22,z:22,y:0};
  const a=new Ambulance({traffic:t,scene,vehicles,peds:{peds:[],groundAt:()=>0}});
  const pol=new Police({traffic:t,scene,vehicles,wanted:{stars:()=>0}});
  t.clock=a.clock=pol.clock=()=>now;
  t.maxCars=0;t._simT=now;t._scanT=Infinity;t.actors=[];a._ambientAt=Infinity;
  function put(z,v=0,edge=e,lane=1) {
    const startS=edge.fdx>.99 ? z-edge.a.x : (z-edge.a.z)/edge.fdz;
    const route=[{e:edge,base:-startS,turnIn:0,turnOut:0}];
    const nx=edge.b.out.find(o=>o.fdx*edge.ldx+o.fdz*edge.ldz>.99);
    if (nx) route.push({e:nx,base:edge.len-startS,turnIn:0,turnOut:0});
    for (const l of route) l.e.sig=null;
    const p=t._fixed({key:'case'+t.cars.size,kind:'octavia',seed:t.cars.size+1,t0:now,tEnd:now+120,vK:1,
      route,startS,len:edge.len-startS+(nx?.len ?? 0),stops:[]});
    p.ln=p.lnF=lane;
    p.stops=null;
    if (!v) p.nwait=60;
    t._nomTo(p,now);
    t._attach(p,now,t._nomPose(p,now));
    assert.ok(p.car,'queue admitted at '+z);
    p.car.speed=p.body.speed=v;
    return p;
  }
  function medic(start=130,target=-50,exit=end) {
    const p={x:exit.fdx>.99 ? -target : 6,y:0,z:exit.fdx>.99 ? 7 : target};
    a.peds.peds.push(p);
    const job={p,age:0,attempt:0,confirmed:false};
    assert.ok(a.dispatch(job,{e,s:230-start,length:start-target,path:e===exit ? [] : [exit],walk:6}));
    return job.unit;
  }
  function patrol(start=152) {
    const stop=252;
    const cordon={x:0,z:-36,route:{e,s:230-start},next:new Map(),stops:new Map([[e,stop]]),
      speedLimit:u=>Math.sqrt(9*Math.max(0,stop-u.s)),near:u=>stop-u.s<1,
      heading:()=>0,post:r=>({x:r.x,z:r.z,speed:0}),pose(){}};
    cordon.unit=pol.dispatchScene(cordon);
    assert.ok(cordon.unit?.car?.siren);
    return cordon.unit;
  }
  let min=Infinity,turn=0,jump=0;
  function tick(van,cop,dt=.05) {
    const units=[van,cop].filter(Boolean);
    const prev=units.map(u=>({...u.car}));
    now+=dt;
    t.blockers=[...a.cars,...pol.blockers];
    t.update(dt,me,null);
    if (cop) pol.update(dt,me);
    if (van && van.mode!==4) a.update(dt,me);
    const cars=[...t.cars,...units.map(u=>u.car)];
    for (const [i,c] of cars.entries()) {
      for (const o of cars.slice(i+1)) {
        const d=bodyGap(c.x,c.z,c.heading,c.len,c.wid,o.x,o.z,o.heading,o.len,o.wid);
        min=Math.min(min,d);
        assert.ok(d>=0,'overlap '+JSON.stringify([now,d,c.x,c.z,o.x,o.z]));
      }
    }
    for (const [i,u] of units.entries()) {
      const o=prev[i],h=u.heading-o.heading;
      turn=Math.max(turn,Math.abs(Math.atan2(Math.sin(h),Math.cos(h)))/dt);
      jump=Math.max(jump,Math.hypot(u.x-o.x,u.z-o.z)-Math.max(o.speed,u.speed)*dt);
    }
    return {time:now-100,min,turn,jump};
  }
  return {e,end,t,a,pol,scene,vehicles,put,medic,patrol,tick,me};
}

for (const w of [7,5.1]) test('two responders clear a standing queue at '+w+' m',()=>{
  const {put,medic,patrol,tick,t,e}=rig(w);
  const queue=[20,28,36,44,52].map(z=>put(z));
  if (w===7) for (const z of [21,29,37,45,53]) queue.push(put(z,0,e.twin));
  const van=medic(),cop=patrol();
  let stats,open=false,together=false,clear=false;
  for (let i=0;i<620;i++) {
    stats=tick(van,cop);
    if (van.z<55 && van.z>24) open ||= queue.every(p=>p.refuge?.out);
    if (van.z<13 && cop.z>16) {
      together=true;
      assert.ok(queue[0].refuge?.out && queue[0].refuge.hold>0);
      assert.ok(t._heldVisible(queue[0]));
    }
    if (van.z<13 && cop.z<13) clear=true;
    if (clear && van.mode===4 && cop.mode==='parked' && queue.every(p=>!p.refuge)) break;
  }
  console.log('queue',w,stats,{open,together,clear,ambulance:van.z,patrol:cop.z,angle:cop.heading,count:t.cars.size});
  assert.ok(open && clear && together);
  assert.equal(van.mode,4);assert.equal(cop.mode,'parked');
  assert.ok(Math.abs(cop.heading)<.09);
  assert.equal(t.responses.size,0);
  assert.ok(queue.every(p=>t.cars.has(p.car) && !p.refuge && Math.abs(Math.abs(p.sx)-w*.27)<.06));
  assert.ok(stats.min>.14 && stats.turn<1.15 && stats.jump<.09);
});

test('a tightly spaced queue rolls and steers both ways without any sideways step',()=>{
  const {put,medic,patrol,tick,e}=rig(7);
  const queue=[];
  for (const edge of [e,e.twin]) for (const z of [22,27.7,33.4,39.1]) {
    const p=put(z,0,edge);
    queue.push({p,z,x:p.sx,dir:edge.fdz,turn:0,back:0,out:0,roll:0});
  }
  const van=medic(),cop=patrol();
  let slide=0,min=Infinity;
  for (let i=0;i<500;i++) {
    const previous=queue.map(({p})=>[p.sx,p.sz,p.sh]);
    min=tick(van,cop).min;
    for (const [j,r] of queue.entries()) {
      const {p,dir}=r,[x,z,h]=previous[j];
      const dx=p.sx-x,dz=p.sz-z;
      const yaw=Math.atan2(Math.sin(p.sh-h),Math.cos(p.sh-h));
      const mid=h+yaw/2;
      const sideways=dx*Math.cos(mid)-dz*Math.sin(mid);
      const fwd=-dx*Math.sin(mid)-dz*Math.cos(mid);
      if (p.refuge?.out) {
        slide=Math.max(slide,Math.abs(sideways));
        assert.ok(fwd>=-1e-6 && Math.abs(sideways)<.0001);
        assert.ok(Math.abs(yaw)<=fwd*.28+.00001);
      }
      const lateral=(p.sx-r.x)*-dir;
      if (lateral>r.out) { r.out=lateral; r.roll=(p.sz-r.z)*dir; }
      r.turn=Math.max(r.turn,-dir*Math.sin(-p.sh));
      r.back=Math.max(r.back,dir*Math.sin(-p.sh));
    }
    if (van.mode===4 && cop.mode==='parked' && queue.every(r=>!r.p.refuge)) break;
  }
  console.log('steering',{min,slide},queue.map(({p,z,x,dir,turn,back,out,roll})=>
    [turn,back,out,roll,(p.sz-z)*dir,p.sx-x].map(n=>+n.toFixed(3))));
  assert.ok(queue.every(r=>r.turn>.1 && r.back>.1 && r.out>.55 && r.roll>3 &&
    (r.p.sz-r.z)*r.dir>r.roll+3 && Math.abs(r.p.sx-r.x)<.065 &&
    -r.dir*Math.cos(r.p.sh)>.9997 && !r.p.refuge));
  assert.ok(min>.14 && van.mode===4 && cop.mode==='parked');
});

test('without space at the stop line a driver stays still, including the heading',()=>{
  const {put,e,medic,tick}=rig(7);
  const p=put(51),start=[p.sx,p.sz,p.sh];
  e.sig={};e.sigStop=p.s;
  const van=medic(85);
  for (let i=0;i<80;i++) {
    tick(van);
    assert.deepEqual([p.sx,p.sz,p.sh],start);
  }
  assert.ok(p.refuge?.out);
  e.sig=null;
  for (let i=0;i<80;i++) tick(van);
  assert.ok(p.sz<48 && p.sx>2.42);
});

test('a shared dispatch point never stacks responders or replaces a civilian',()=>{
  const {t,put,medic,patrol,tick}=rig();
  const car=put(130),original=car.car,van=medic(130),cop=patrol(130);
  assert.ok(cop.z>van.z+6 && van.z>car.sz+6);
  let stats;
  for (let i=0;i<520 && (cop.mode!=='parked' || van.mode!==4);i++) stats=tick(van,cop);
  console.log('same start',stats,{ambulance:van.z,patrol:cop.z});
  assert.ok(van.mode===4 && cop.mode==='parked' && t.cars.has(original));
});

test('a short run-out still leaves the patrol aligned on its own side',()=>{
  const {e,put,medic,patrol,tick}=rig(8.5);
  for (const z of [-1,6,13]) { put(z); put(z,0,e.twin); }
  const van=medic(40,-42),cop=patrol(56);
  let stats;
  for (let i=0;i<320 && cop.mode!=='parked';i++) stats=tick(van,cop);
  console.log('short exit',stats,{x:cop.x,angle:cop.heading});
  assert.ok(cop.mode==='parked' && cop.x>1.3 && Math.abs(cop.heading)<.09);
});

test('moving drivers give way and recover after the van',()=>{
  const {put,medic,tick}=rig(8);
  const car=put(70,9),van=medic(111,-105);
  let slow=false,returning=false,stats;
  for (let i=0;i<330;i++) {
    stats=tick(van);
    if (van.z>=car.sz) slow ||= car.sx>2.42 && car.car.speed<4;
    else returning ||= car.car.speed>5 && !car.refuge && car.sx<2.32;
  }
  console.log('moving',stats,{slow,returning,van:van.z,civilian:car.sz});
  assert.ok(slow && returning && van.z<car.sz);
});

test('cross traffic waits short of the junction then clears it',()=>{
  const {e,put,medic,tick}=rig(7,true);
  const p=put(-37,10,e.b.inn.find(o=>o.fdx>.99)),van=medic(57);
  let wait=false,after=false,stats;
  for(let i=0;i<260;i++) {
    stats=tick(van);
    if (van.z>0) wait ||= p.refuge && p.sx<-5 && p.car.speed<.5;
    else after ||= p.sx>10;
  }
  console.log('junction',stats,{wait,after,van:van.z,car:p.sx});
  assert.ok(wait && after && van.mode===4);
});

test('no blue-light response on parallel edges, another deck, or after cancellation',()=>{
  const {t,e,put}=rig(8);
  const p=put(45),car={x:2,z:81,heading:0,speed:14,len:4.7,wid:1.9,y:0,siren:true};
  assert.ok(!giveWay(t,p,.05));
  responsePlan(t,car,[{e:{...e,a:{},b:{},twin:null},base:0}],0,149);
  assert.ok(!giveWay(t,p,.05));
  responsePlan(t,car,[{e,base:0}],0,149);
  p.sy=7;
  assert.ok(!giveWay(t,p,.05));
  p.sy=0;
  assert.ok(giveWay(t,p,.05).out);
  endResponse(t,car);
  p.refuge=null;
  assert.ok(!giveWay(t,p,.05));
});

test('a stolen ambulance toggles once per hold and only the original driver can finish a press',()=>{
  const {a,t,medic}=rig();
  const car=medic().car;
  assert.ok(a.reserve(car,true) && a.steal(car));
  assert.equal(car.rescue,false);
  assert.equal(car.service,'ambulance');
  let driver=car, ready=true, heard=null, honks=0;
  const siren=playerSiren({driver:()=>driver,ready:()=>ready,honk:c=>{assert.equal(c,car);honks++;},
    warning:{update(u,d){heard=u.car;assert.equal(d,0);},stop(){heard=null;}}});
  const key={},touch={};
  siren.press(t,key,0);
  siren.release(key,110);
  assert.equal(honks,1);
  assert.equal(car.siren,false);
  siren.press(t,touch,150);
  siren.release(key,300);
  siren.step(.05,749);
  assert.equal(car.siren,false);
  siren.step(.05,750);
  assert.ok(car.siren && t._sirens.has(car) && t.responses.has(car) && heard===car);
  t._tickSirens(0);
  assert.equal(car._cop.st,1);
  t._tickSirens(.25);
  assert.equal(car._cop.st,2);
  siren.step(.05,2800);
  siren.release(touch,2900);
  assert.ok(car.siren);
  assert.equal(honks,1);
  siren.press(t,touch,3000);
  siren.release(touch,3050);
  assert.equal(honks,2);
  assert.ok(car.siren);
  siren.press(t,key,3100);
  siren.release(key,3700);
  assert.ok(!car.siren && !t.responses.has(car) && !t._sirens.has(car) && !heard);
  assert.equal(car._cop.st,0);
  siren.press(t,touch,4000);
  siren.release(touch,4100,true);
  siren.press(t,key,4200);
  ready=false;
  siren.step(.05,4900);
  ready=true;
  siren.release(key,5000);
  assert.equal(car.siren,false);
  siren.press(t,key,5100);
  driver={...car};
  siren.release(key,5900);
  assert.ok(!car.siren && !driver.siren);
  driver=car;
  siren.press(t,key,6000);
  siren.step(.05,6600);
  assert.ok(car.siren && t.responses.has(car));
  driver=null;
  siren.step(.05,6700);
  assert.ok(!car.siren && !t.responses.has(car) && !heard);
  assert.equal(honks,2);
});

test('player priority follows the actual turn, clearing the old road, reverse and off-road',()=>{
  const {a,t,medic,e,end}=rig(7,true);
  const car=medic(32).car;
  assert.ok(a.steal(car));
  const siren=playerSiren({driver:()=>car,ready:()=>true});
  siren.press(t,'H',0);
  siren.step(.05,610);
  const path=()=>t.responses.get(car)?.route.map(l=>l.e);
  assert.deepEqual(path(),[e,end]);
  Object.assign(car,{x:6,z:0,heading:-Math.PI/2,speed:5});
  siren.step(.05);
  assert.deepEqual(path(),[e.b.out.find(o=>o.fdx>.99)]);
  car.speed=-3;
  siren.step(.05);
  assert.ok(car.siren && !path());
  Object.assign(car,{x:35,z:22,speed:5});
  siren.step(.05);
  assert.ok(car.siren && !path());
  siren.stop();
  assert.equal(car.siren,false);
});

test('player drives between two yielding queues, both return once the rear clears',()=>{
  const {a,t,medic,put,tick,e}=rig(7);
  const queue=[];
  for (const edge of [e,e.twin]) for (const z of [30,39,48]) {
    const p=put(z,0,edge);
    queue.push({p,x:p.sx});
  }
  const car=medic(85).car;
  assert.ok(a.steal(car));
  Object.assign(car,{x:0,speed:7});
  t.actors=[car];
  const siren=playerSiren({driver:()=>car,ready:()=>true});
  siren.press(t,'H',0);
  let open=false,min=Infinity;
  for (let i=0;i<380;i++) {
    car.z-=car.speed*.05;
    siren.step(.05,600+50*i);
    tick();
    open ||= queue.every(({p,x})=>p.refuge?.out && Math.abs(p.sx)>Math.abs(x)+.5);
    for (const {p} of queue)
      min=Math.min(min,bodyGap(car.x,car.z,car.heading,car.len,car.wid,p.sx,p.sz,p.sh,p.body.len,p.body.wid));
  }
  assert.ok(open && min>.14,'queues opened='+open+', minimum gap='+min);
  assert.ok(car.siren && queue.every(({p,x})=>!p.refuge && Math.abs(p.sx-x)<.07));
  siren.stop();
});

test('a player siren opens a motorway corridor in the direction of travel only',()=>{
  const {a,t,put,tick,e}=rig(11,false,true);
  const other=t.edges.find(edge=>edge.fdz>.99);
  const left=put(48,17,e,0), right=put(35,17), opposite=put(15,17,other);
  const van=a._van(0,104,0);
  Object.assign(van,{speed:25,y:0,rescue:false});
  const siren=playerSiren({driver:()=>van,ready:()=>true});
  siren.press(t,'H',0);
  for (let i=0;i<60;i++) {
    van.z-=van.speed*.05;
    siren.step(.05,600+50*i);
    tick();
    assert.equal(opposite.emergencyOffset,0);
  }
  assert.ok(left.sx < -2.25 && right.sx > 2.25, JSON.stringify([left.sx,right.sx]));
  assert.deepEqual([left.car.blink,right.car.blink],[-1,1]);
  assert.deepEqual([left.ln,right.ln],[0,1]);
  siren.stop();
  for (let i=0;i<75;i++) tick();
  assert.deepEqual([left.emergencyOffset,right.emergencyOffset],[0,0]);
  assert.ok(Math.abs(left.sx+1.875)<.16 && Math.abs(right.sx-1.875)<.16);
});

test('a ninety-degree ambulance turn has continuous motion and a planned stop',()=>{
  const {e,medic,tick}=rig(7,true);
  const van=medic(84,-57,e.b.out.find(o=>o.fdx>.99));
  let stats;
  for(let i=0;i<440 && van.mode!==4;i++) stats=tick(van);
  console.log('turn',stats,van.x,van.z);
  assert.ok(stats.turn<1.1 && stats.jump<.08 && van.mode===4 && van.x>43 && van.x<56);
});

test('a spectator on the exit and a physically impassable lane both hold the van',()=>{
  const {me,e,medic,tick}=rig(7,true);
  me.z=0;
  const van=medic(84,-57,e.b.out.find(o=>o.fdx>.99));
  for (let i=0;i<420;i++) tick(van);
  assert.ok(van.speed<.1 && van.x>10 && van.x<17);
  me.z=20;
  for (let i=0;i<200 && van.mode!==4;i++) tick(van);
  assert.ok(van.mode===4);
  const narrow=rig(3.8);
  const car=narrow.put(38),other=narrow.medic();
  for (let i=0;i<340;i++) narrow.tick(other);
  // The civilian advances as it pulls over, so measure the final bumper
  // clearance against its actual position rather than its starting mark.
  assert.ok(car.sx+car.body.wid/2<1.91 && other.z>car.sz+5 && other.speed<.2);
});

test('an occupied crossing stops the ambulance until the walker clears it',()=>{
  const {t,medic,tick}=rig();
  const van=medic();
  t.walkers=[{x:1.9,y:0,z:58,body:false,must:true}];
  for (let i=0;i<260;i++) {
    tick(van);
    assert.ok(van.z>61);
    if (i===179 || i===259) console.log('crossing',{time:(i+1)/20,speed:van.speed,z:van.z});
    if (i>=179) assert.equal(van.speed,0);
  }
  assert.ok(van.z<65);
  t.walkers=[];
  for (let i=0;i<300 && van.mode!==4;i++) tick(van);
  assert.equal(van.mode,4);
});

test('fire engine opens a corridor, deploys and stops requesting priority',async()=>{
  const {createLayer}=await import('../js/incidents/fire-service.js');
  const {t,put,scene,vehicles,tick}=rig(8);
  const cars=[40,48,56].map(z=>put(z));
  const f={id:'test',x:18,z:-30,groundY:0,y:6,radius:5,phase:'burn',intensity:1,age:4,suppress(){}};
  const layer=createLayer({scene,traffic:t,world:{heightAt:()=>0},vehicles});
  let open=false,passed=false,min=Infinity,phase;
  try {
    for(let i=0;i<650;i++) {
      tick();
      layer.update(.05,[f]);
      const truck=scene.getObjectByName('HZS');
      if (!truck) continue;
      phase=truck.userData.phase;
      const c=[...t.responses.keys()][0];
      if (!c) continue;
      open ||= c.z>60 && cars.every(p=>p.refuge?.out);
      passed ||= c.z<26;
      for (const p of cars) min=Math.min(min,bodyGap(c.x,c.z,c.heading,c.len,c.wid,
        p.sx,p.sz,p.sh,p.body.len,p.body.wid));
      if (phase==='water') break;
    }
    console.log('fire engine',{open,passed,min,phase});
    assert.ok(open && passed && min>.2 && phase==='water');
    assert.ok(cars.every(p=>!p.refuge));
  } finally { layer.dispose(); }
  assert.equal(t.responses?.size,0);
});

test('player aid follows the shared line through standing traffic and treats only on arrival',async()=>{
  const {RoomAmbulances,approachLine}=await import('../js/room-ambulance.js');
  const {a,put,t,tick}=rig(7);
  const responses=new RoomAmbulances(a),p={x:7,y:0,z:-25,h:0};
  const queue=[30,38,46,54].map(z=>put(z));
  const call={id:'player-test',line:approachLine(a,p),eta:30000};
  let min=Infinity,open=false,passed=false;
  try {
    for(let i=0;i<470;i++) {
      tick();
      responses.draw('one',p,call,12000+i*50,.05);
      const u=responses.active.get('one')?.unit;
      if (!u) continue;
      open ||= queue.every(o=>o.refuge?.out);
      passed ||= u.z<20;
      for (const o of queue) min=Math.min(min,bodyGap(u.x,u.z,u.heading,u.car.len,u.car.wid,
        o.sx,o.sz,o.sh,o.body.len,o.body.wid));
      if (u.crew) break;
    }
    const u=responses.active.get('one').unit;
    console.log('player aid',{open,passed,min,z:u?.z,phase:u?.crew?.phase});
    assert.ok(open && passed && min>.15 && u.crew && u.z< -15 && !u.speed);
    assert.ok(!t.responses?.size);
  } finally { responses.clear(); }
});

test('a late clock never carries a called ambulance past a roadblock or starts care there',async()=>{
  const {RoomAmbulances,approachLine,readLine}=await import('../js/room-ambulance.js');
  const {a,t,tick}=rig(7);
  const responses=new RoomAmbulances(a),p={x:7,y:0,z:-25,h:0};
  const call={id:'blocked',line:approachLine(a,p),eta:30000};
  const path=readLine(call.line,p);
  let now=call.eta-1000*path.length/11+1;
  const wall={x:0,z:65,y:0,len:5,wid:7,heading:0};
  t.parkedHulls=[{...wall,z:path.points[0].z},wall];
  const draw=()=>{
    tick();
    responses.draw('one',p,call,now,.05);
    now+=50;
    return responses.active.get('one').unit;
  };
  try {
    assert.ok(!draw());
    now+=3200;
    t.parkedHulls.shift();
    const u=draw();
    assert.ok(Math.abs(u.z-path.points[0].z)<.1);
    for (let i=0;i<200;i++) draw();
    assert.ok(u.z>70 && u.z<74 && u.speed<.1);
    now+=21000;
    draw();
    assert.ok(!u.crew && u.z>70);
    t.parkedHulls=[];
    let max=0;
    for (let i=0;i<330 && !u.crew;i++) {
      const z=u.z;
      draw();
      max=Math.max(max,z-u.z);
    }
    console.log('delayed player aid',{max,z:u.z,phase:u.crew?.phase});
    assert.ok(max<.64 && u.crew && u.z< -15 && !u.speed && !t.responses.size);
  } finally { responses.clear(); }
});

test('parked cars and a blocked verge limit the shoulder manoeuvre',()=>{
  const {put,t,medic,tick}=rig(8);
  const p=put(51),parked={x:3.5,z:51,y:0,len:5,wid:.7,heading:0};
  t.parkedHulls=[parked];
  t.kerbOf=()=>-p.edge.offSign;t.kerbIntrudes=1.2;
  const u=medic();
  let min=Infinity;
  for(let i=0;i<430 && u.mode!==4;i++) {
    tick(u);
    min=Math.min(min,bodyGap(p.sx,p.sz,p.sh,p.body.len,p.body.wid,
      parked.x,parked.z,parked.heading,parked.len,parked.wid));
  }
  assert.ok(min>.1 && u.mode===4);
});
