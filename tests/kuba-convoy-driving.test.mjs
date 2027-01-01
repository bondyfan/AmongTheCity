import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { bodyGap } from '../js/traffic-clearance.js';
import { course } from '../js/welcome/story/m2/drive/road.js';
import { merge, offset, pickup, start } from '../js/welcome/story/m2/drive/site.js';
import { stubVehicles } from './flow-harness.mjs';
import './car-canvas.mjs';

register(new URL('./three-alias.mjs',import.meta.url));
const { convoy }=await import('../js/welcome/story/m2/drive/convoy.js');

function setup(dt=.05,live={}) {
  const cars=new Set(), calls=[], signs=new Set(), patrols=new Set();
  const ctx={vehicles:{cars},player:{pos:start},traffic:{patrols,people:[]},
    roadLaw:{limit:90},world:{surfaceY:()=>({y:0,road:true})},...live};
  const spots=pickup(ctx), road=course(spots.kuba);
  const state={s:0,side:0,min:0,max:0,closest:Infinity};
  function add(p,speed=0) {
    const mesh={visible:true,position:{set(){}},rotation:{}};
    const c={x:p.x,z:p.z,y:0,heading:p.h,len:4.45,wid:1.86,speed,steer:0,mesh};
    cars.add(c);
    return c;
  }
  const lead=add(spots.kuba), car=add(spots.player);
  car.len=4.32;
  const voice={busy:false,say:id=>calls.push(id)};
  const trip=convoy(ctx,{target(){},hint(text){state.text=text;}},voice,lead,car,'E');
  function move(c,s,v,side=0) {
    const p=offset(road.at(s),side,0);
    Object.assign(c,{x:p.x,z:p.z,heading:p.h+(v<0?Math.PI:0),speed:Math.abs(v),vGround:Math.abs(v)});
    c.y=ctx.world.surfaceY(c.x,c.z).y;
  }
  function tick() {
    const last={...car};
    assert.equal(trip.step(dt),undefined);
    assert.deepEqual(car,last);
    Object.assign(state,road.project(lead));
    state.min=Math.min(state.min,state.side);
    state.max=Math.max(state.max,state.side);
    if (lead.blink) signs.add(lead.blink);
    for (const c of cars) if (c!==lead && Math.abs(lead.y-c.y)<2.4) {
      const room=bodyGap(lead.x,lead.z,lead.heading,lead.len,lead.wid,c.x,c.z,c.heading,c.len,c.wid);
      assert.ok(room>.15,'body overlap '+JSON.stringify({s:state.s,side:state.side,room}));
      state.closest=Math.min(state.closest,room);
    }
  }
  const straight=road.straights.at(-1)[0]+80;
  function join(s=straight,v=42) {
    move(car,s+165,v);
    tick();
    assert.ok(Math.abs(state.s-s)<2);
    signs.clear();
  }
  return {ctx,cars,car,lead,road,state,straight,voice,calls,signs,add,move,tick,join,dt};
}

test('giving way on the forecourt does not exhaust the 65 s jam timer',()=>{
  const {add,cars,lead,state,tick,dt}=setup();
  const line={...merge,h:start.h}, stream=new Set();
  for (let frame=0;frame<88/dt;frame++) {
    if (frame<70/dt && frame%60===0) stream.add(add(offset(line,-2.1,50),13));
    for (const c of stream) {
      c.heading=start.h+Math.PI;
      Object.assign(c,offset(c,0,c.speed*dt));
      if (c.x<start.x-20) { cars.delete(c); stream.delete(c); }
    }
    tick();
    assert.ok(lead.speed>=0 && Math.abs(state.side)<.01);
    if (frame<70/dt) assert.ok(state.s<20);
    if (state.s>46) break;
  }
  assert.ok(state.s>46 && state.closest>1);
});

for (const limit of [30,50,70,90,130]) test('Mazda warning uses unrounded ground speed at '+limit+' km/h',()=>{
  const {ctx,car,lead,calls,state,move,tick,join,voice}=setup();
  ctx.roadLaw={limit,threshold:130};
  join(undefined,10);
  ctx.traffic.patrols.add({...lead});
  const threshold=2*limit-10;
  for (const k of [limit+10,threshold-.1,threshold]) {
    move(car,state.s+120,k/3.6);
    car.speed=6;
    tick();
    assert.equal(calls.includes('wait'),k===threshold);
    assert.equal(state.text.startsWith('Zvolni'),k===threshold);
  }
  function run(k,seconds) {
    for (let i=0;i<seconds*20;i++) {
      move(car,state.s+120,k/3.6);
      tick();
    }
  }
  if (limit!==50) return;
  run(100,52);
  run(89,3);
  run(91,1);
  assert.deepEqual(calls,['wait']);
  run(60,2.1);
  voice.busy=true;
  run(92,1);
  voice.busy=false;
  run(60,1);
  assert.deepEqual(calls,['wait']);
  run(90,1);
  assert.deepEqual(calls,['wait','wait']);
});

test('missing sign, flight and a passing patrol do not cue the clip, then a changed sign applies immediately',()=>{
  const {ctx,car,lead,calls,move,tick,join}=setup();
  join(2770,60/3.6);
  ctx.traffic.patrols.add({...lead});
  ctx.roadLaw.limit=50;
  tick();
  ctx.roadLaw.limit=0;
  move(car,2920,160/3.6);
  tick();
  ctx.roadLaw.limit=90;
  tick();
  car.airborne=true;
  ctx.roadLaw.limit=50;
  tick();
  assert.deepEqual(calls,[]);
  car.airborne=false;
  tick();
  assert.deepEqual(calls,['wait']);
});

async function localRoute(t,key='-2,0',pos={x:-8100,z:950}) {
  const { localWorld }=await import('./bridge-world.mjs');
  const { Traffic }=await import('../js/traffic.js');
  const world=await localWorld(t,[key],pos);
  return {world,traffic:new Traffic(world.city,stubVehicles(),world)};
}

test('actual Nissan speed varies with the lead and brakes for a patrol near the Nissan',async t=>{
  const {ctx,car,lead,road,move,tick,state,straight,dt,join}=setup(.05,await localRoute(t));
  ctx.roadLaw.limit=50;
  join();
  let mazda=straight+165;
  const samples=[];
  const patrol=road.at(straight+940);
  ctx.traffic.patrols.add({...patrol,y:ctx.world.surfaceY(patrol.x,patrol.z).y});
  while (state.s<straight+1000) {
    // Both cars brake for the same patrol, keeping the Mazda in sight.
    const playerSpeed=Math.min(47,Math.sqrt(25**2+9*Math.max(0,straight+875-mazda)));
    mazda+=playerSpeed*dt;
    move(car,mazda,playerSpeed);
    const v=lead.speed, s=state.s;
    tick();
    assert.ok(state.s-s<2.51 && state.s>s,JSON.stringify({s,next:state.s,mazda,samples}));
    assert.ok(lead.speed-v<=4.81*dt && v-lead.speed<=6.51*dt);
    assert.ok(lead.speed<=50.01);
    if (state.s-straight>samples.length*100+100) samples.push(+(3.6*lead.speed).toFixed(1));
  }
  t.diagnostic('I/2, km/h per 100 m: '+samples.join(', '));
  assert.ok(samples[1]>=135 && samples[1]<170);
  assert.ok(samples[5]>=172);
  assert.ok(samples[8]<=91 && samples[9]<=91);
});

test('catch-up pace ranges from 1.5 to 2 times the sign on I/2',async t=>{
  const route=await localRoute(t);
  const speeds=[];
  for (const metres of [45,120,200]) {
    const {lead,car,move,tick,state,dt,join}=setup(.05,route);
    join();
    for (let i=0;i<14/dt;i++) {
      const speed=lead.speed;
      move(car,state.s+metres,speed);
      tick();
      assert.ok(Math.abs(lead.speed-speed)<=dt*4.81 && lead.speed<=50.01);
    }
    speeds.push(lead.speed*3.6);
  }
  t.diagnostic('I/2 at 45, 120 and 200 m in km/h: '+speeds.map(v=>v.toFixed(1)));
  assert.ok(Math.abs(speeds[0]-135)<1 && Math.abs(speeds[1]-158)<1 && Math.abs(speeds[2]-180)<1);
});

test('a nearby moving Mazda sets the pace without being overtaken',async t=>{
  const {car,lead,move,tick,state,straight,dt,join}=setup(.05,await localRoute(t));
  join();
  let mazda=straight+165;
  for (let i=0;i<42/dt;i++) {
    move(car,mazda+=37.5*dt,37.5);
    tick();
    assert.ok(mazda>state.s+35);
  }
  t.diagnostic('Mazda at 135, Nissan km/h and distance in m: '+
    (lead.speed*3.6).toFixed(1)+', '+(mazda-state.s).toFixed(1));
  assert.ok(Math.abs(lead.speed-37.5)<.5 && mazda-state.s<55);
  assert.ok(state.min>-.01 && state.max<.01);
});

test('an unmarked bend and a junction brake the actual Nissan before the apex',async t=>{
  const {car,lead,road,move,tick,state,join,dt}=setup(.05,await localRoute(t,'-1,0',{x:-305,z:553}));
  const turn=road.turns[2].s;
  join(turn-240);
  let before,entry,apex,steer=0,slow=Infinity;
  for (let n=0;n<1000 && state.s<turn+130;n++) {
    move(car,state.s+165,25);
    const angle=lead.steer,speed=lead.speed;
    tick();
    assert.ok(Math.abs(lead.steer-angle)<=2.01*dt && speed-lead.speed<=6.51*dt);
    if (state.s<turn-140) before=lead.speed;
    if (state.s<turn-30) entry=lead.speed;
    if (state.s<turn) apex=lead.speed;
    if (state.s>turn+42 && state.s<turn+120) slow=Math.min(slow,lead.speed);
    steer=Math.max(steer,Math.abs(lead.steer));
  }
  t.diagnostic('Bridge approach, entry, apex, next bend in km/h: '+[before,entry,apex,slow].map(v=>(v*3.6).toFixed(1)));
  assert.ok(state.s>turn+120 && before>entry && entry>apex && apex<7);
  assert.ok(steer>.15 && slow<14);
});

test('the Nissan reads its own sign and sees a red light on the following edge',t=>{
  const edges=[];
  const traffic={edgesNear(x,z,visit){edges.forEach(visit);},lightOf:()=>2};
  const {car,lead,road,state,move,join,tick,straight,dt}=setup(.05,{traffic});
  const line=d=>{
    const p=road.at(straight+d);
    return [p.x,p.z];
  };
  edges.push({pts:[line(-20),line(400)],speed:50/3.6},
    {pts:[line(400),line(600)],speed:25,sig:{},sigStop:32});
  join();
  let peak=0,braked=false,brake=0;
  for (let i=0;i<460;i++) {
    move(car,state.s+165,38);
    const v=lead.speed;
    tick();
    peak=Math.max(lead.speed,peak);
    brake=Math.max(brake,(v-lead.speed)/dt);
    if (state.s<straight+399 && lead.speed<v-.01) braked=true;
  }
  t.diagnostic('Local 50, top speed in km/h: '+(3.6*peak).toFixed(1)+', peak braking in m/s²: '+brake.toFixed(2));
  assert.ok(peak>=25 && peak<=100/3.6+.01 && braked);
  assert.ok(brake<=6.51,'hard stop at the signal');
  assert.ok(state.s>straight+429 && state.s<=straight+431.1 && lead.speed<.1);
  traffic.lightOf=()=>0;
  for (let n=0;n<2/dt;n++) tick();
  assert.ok(state.s>straight+436 && lead.speed>5);
});

function passRun(dt,mode,live) {
  const run=setup(dt,live);
  const {ctx,straight,add,road,move,tick,car,lead,state,signs,join}=run;
  let mazda=straight+165, slower=straight+70, oncoming=straight+445, opposing, rear;
  const other=add(road.at(slower),17);
  move(other,slower,17);
  if (mode==='opposing') opposing=add(road.at(oncoming));
  if (mode==='rear') rear=add(offset(road.at(straight-50),-3.25,0),42);
  if (mode==='queue') other.ai={sigQ:true};
  if (mode==='narrow') ctx.world.surfaceY=(x,z)=>({y:0,road:road.project({x,z}).side> -2.6});
  if (mode==='police') ctx.traffic.patrols.add({...road.at(straight+200),y:0});
  if (mode==='walker') ctx.traffic.people.push({...offset(road.at(straight+230),-3.1,0),gy:0});
  join(undefined,34);
  let alongside=false;
  const duration=mode==='late' ? 5 : mode==='rear' ? 2 : mode && mode!=='clear' ? 8 : 11;
  for (let i=0;i<duration/dt;i++) {
    move(car,mazda+=34*dt,34);
    move(other,slower+=17*dt,17);
    if (rear) move(rear,straight-50+42*(i+1)*dt,42,-3.25);
    if (mode==='late' && !opposing && state.side<-.45) {
      oncoming=state.s+290;
      opposing=add(road.at(oncoming));
    }
    if (opposing) move(opposing,oncoming-=24*dt,-24,-3.3);
    const s=state.s, x=state.side, speed=lead.speed;
    tick();
    assert.ok(speed-lead.speed<=6.51*dt && lead.speed-speed<=4.81*dt);
    assert.ok(state.s-s<=dt*50+.01 && Math.abs(state.side-x)<dt*4);
    if (Math.abs(state.s-slower)<1.1) {
      assert.ok(state.side< -2.5);
      alongside=true;
    }
  }
  return {state,signs,alongside,margin:state.s-slower,kmh:lead.speed*3.6};
}

test('real I/2 traffic graph, terrain and lane widths admit a moving pass',async t=>{
  const {state,alongside,margin}=passRun(.05,'clear',await localRoute(t));
  t.diagnostic(JSON.stringify({state,margin}));
  assert.ok(alongside && margin>25 && state.min< -3 && Math.abs(state.side)<.01);
});

for (const dt of [.05,1/60]) test('Nissan passes a moving car and merges at '+Math.round(1/dt)+' Hz',t=>{
  const {state,signs,alongside,margin,kmh}=passRun(dt);
  t.diagnostic(JSON.stringify({state,margin,kmh}));
  assert.ok(alongside && margin>25 && state.min< -3 && Math.abs(state.side)<.01 && state.max<.01);
  assert.ok(signs.has(-1) && signs.has(1) && state.closest>.5);
});

for (const mode of ['opposing','narrow','queue','police','walker','rear','late']) test('no unsafe pass: '+mode,()=>{
  const {state,margin,signs}=passRun(.05,mode);
  if (mode==='late') assert.ok(signs.has(-1) && signs.has(1) && state.min<-.4);
  else assert.ok(state.min>-.01);
  assert.ok(Math.abs(state.side)<.01 && margin< -8,JSON.stringify({state,margin}));
});

test('a late vehicle in the return gap must clear the Nissan before the merge',()=>{
  const {move,car,state,tick,straight,add,road,join,cars,dt}=setup();
  let mazda=straight+165, slower=straight+70, intruder, held=0;
  const target=add(road.at(slower),17);
  join(undefined,34);
  for (let i=0;i<12/dt;i++) {
    move(car,mazda+=34*dt,34);
    move(target,slower+=17*dt,17);
    if (!intruder && state.s-slower>12) intruder=add(road.at(state.s),32);
    if (intruder && held<1.2) {
      move(intruder,state.s,32);
      held+=dt;
      assert.ok(state.side< -3);
    } else if (intruder) cars.delete(intruder);
    tick();
  }
  assert.ok(held>=1.2 && Math.abs(state.side)<.01);
});
