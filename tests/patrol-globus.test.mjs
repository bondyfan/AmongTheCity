import test from 'node:test';
import assert from 'node:assert/strict';
import {bootCity, loadAround, stubVehicles, T_NOON} from './flow-harness.mjs';
import * as wanted from '../js/wanted.js';
import {WORLD} from '../js/worldsettings.js';
import {tierFor} from '../js/policetune.js';

const city=await bootCity();
await loadAround(city,850,-590);
await loadAround(city,-360,-2910);
const {Traffic}=await import('../js/traffic.js');
const {Police}=await import('../js/police.js');
const {laneAt}=await import('../js/ailane.js');
const {pointInPolygon,chunkKey}=await import('../js/geo.js');
const {through}=await import('../js/patrol-drive.js');

// Northbound beside Palác Pardubice to the Globus access road. The
// reference driver takes the shortest directed route, independently of
// the police planner. No turns or navigation data are passed to Police.
function escapeRoute(tr) {
  const first=tr.edges.find(e=>e.a.x===986.2 && e.b.x===953.4);
  const queue=[{e:first,cost:0,path:[]}], seen=new Set();
  while(queue.length) {
    queue.sort((a,b)=>b.cost-a.cost);
    const {e,cost,path}=queue.pop();
    if(seen.has(e)) continue;
    seen.add(e);
    const next=path.concat(e);
    if(e.b.x===-236.4 && e.b.z===-3108.5) return next;
    for(const n of e.b.out) if(!seen.has(n)&&n!==e.twin && n.ldx!=null)
      queue.push({e:n,cost:cost+n.len,path:next});
  }
  throw Error('missing route');
}

const world={
  buildingAt(x,z) {
    return city.chunkIndex.get(chunkKey(x,z))?.buildings.find(b=>
      pointInPolygon(x,z,b.o) && !b.i?.some(h=>pointInPolygon(x,z,h)));
  }
};
const round=x=>Math.round(x*10)/10;
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const dt=.05;

const vehicles=stubVehicles(), tr=new Traffic(city,vehicles);
test('Poděbradská roundabout is traversable by a patrol without snapping to its exit',t=>{
  const route=escapeRoute(tr);
  const i=route.findIndex(e=>e.a.x===292.3 && e.a.z===-2857.7);
  const j=route.findIndex(e=>e.a.x===275.2 && e.a.z===-2943.2);
  assert.ok(i>=0 && j>i && route.slice(i,j).some(e=>e.road.rb));
  const police=new Police({traffic:tr,vehicles,wanted,city:world});
  t.after(()=>police.dispose());
  const tier=police.tier=tierFor(5);
  const u=police.dispatchScene({route:{e:route[i],s:2}});
  u.cordon=null;
  u.committed=route.slice(i,j+2);
  const {x,z}=route[j].b;
  for(let k=0;k<900 && u.edge!==route[j];k++) {
    const old={x:u.x,z:u.z,h:u.heading};
    police._drive(u,dt,x,z,x,z,false,false,tier);
    assert.ok(distance(old,u)<=u.speed*dt+1e-6);
    assert.ok(Math.cos(u.heading-old.h)>.99);
    assert.ok(!u.release);
  }
  assert.equal(route.indexOf(u.edge),j);
});

function replay(density) {
  const police=new Police({traffic:tr,vehicles,wanted,city:world,rnd:()=>.83,
    vitals:{down:()=>false,damage(){}}});
  let now=T_NOON, length=0;
  tr.clock=police.clock=()=>now;
  tr.maxCars=density;
  tr.patrolP=WORLD.police;
  const path=escapeRoute(tr).map(e=>{
    const base=length;
    length+=e.len;
    return {e,base};
  });
  assert.ok(length>3110 && length<3130);
  assert.ok(path.some(p=>p.e.road.n==='Hradecká') && path.some(p=>p.e.road.n==='Poděbradská'));
  const breaks=path.filter(({e},i)=>i&&!through(path[i-1].e,e)).length;
  const car={kind:'octavia',len:4.6,wid:1.82,speed:25};
  const ctx={car,police,onFoot:false};
  const samples=new Map();
  let elapsed=0, gap=0, longest=0, seen=0, near=0, units=0, traffic=0, air=0, first=null, endStars;
  let max=0,peak=0,stalled=0,closeGap=0,longestFar=0;
  const sections=[];
  wanted.reset();
  wanted.restore({heat:999,victims:12});
  assert.equal(wanted.stars(),5);
  try {
    for(let s=5;s<length;s+=car.speed*dt){
      const p=laneAt(path,0,0,s,1.6,{});
      const {e,base}=path[p.i];
      // Fixed input trace. Slow for roundabouts, accelerate out of them.
      const bend=path.find(q=>q.e.road.rb && q.base+q.e.len>=s);
      const target=Math.min(31,Math.sqrt(64+12*Math.max(0,(bend?.base??Infinity)-s-4)));
      car.speed=Math.min(car.speed+dt*4,target);
      ctx.x=car.x=p.x;ctx.z=car.z=p.z;
      car.heading=Math.atan2(-p.dx,-p.dz);
      car.y=police._roadY({edge:e,s:s-base,x:p.x,z:p.z});
      now+=dt;
      elapsed+=dt;
      tr.setViewer({x:p.x,z:p.z,dirX:p.dx,dirZ:p.dz});
      tr.blockers=police.blockers;
      tr.actors=[{...car,half:2.5}];
      tr.update(dt,car,car);
      wanted.update(dt,ctx);
      police.update(dt,ctx);
      const live=police.units;
      const sight=live.some(u=>u.sees);
      const nearest=Math.min(...live.map(u=>distance(u,car)));
      gap=sight ? 0 : gap+dt;
      longest=Math.max(gap,longest);
      if(sight) {seen+=dt;first??=elapsed;}
      if(nearest<60) near+=dt;
      closeGap=nearest<60 ? 0 : closeGap+dt;
      longestFar=Math.max(closeGap,longestFar);
      if(police.air.sees) air+=dt;
      traffic+=tr.cars.size*dt;
      units+=live.length*dt;
      peak=Math.max(peak,live.length);
      const k=Math.floor(s/1000);
      const row=sections[k]??={travel:0,time:0,player:0,steps:0};
      row.steps++;row.player+=car.speed;
      for(const u of live){
        const prev=samples.get(u.car);
        if(prev && now-prev.step<dt*1.5){
          const v=distance(u,prev)/dt;
          max=Math.max(max,v);
          if(v<.6) stalled+=dt;
          if(distance(u,car)===nearest) {row.travel+=v;row.time++;}
        }
        samples.set(u.car,{x:u.x,z:u.z,step:now});
      }
      if(process.env.PATROL_TRACE && Math.round(elapsed/dt)%100===0)
        console.log(Math.round(elapsed),Math.round(s),wanted.stars(),tr.cars.size,police.air.sees,
          live.map(u=>[u.slot,Math.round(distance(u,car)),Math.round(u.speed*3.6),u.sees?'S':'',u.search?.kind].join('/')).join(' '));
    }
    endStars=wanted.stars();
  } finally { police.dispose();wanted.reset(); }
  return {density,breaks,length:round(length),elapsed:round(elapsed),cars:round(traffic/elapsed),peak,units:round(units/elapsed),
    first:round(first),longest:round(longest),seen:round(seen),near:round(near),longestFar:round(longestFar),air:round(air),endStars,
    stalled:round(stalled),max:round(max*3.6),speeds:sections.map(r=>[round(r.player*3.6/r.steps),round(r.travel*3.6/r.time)])};
}

for(const density of [0,WORLD.traffic]) test('AFI to Globus, traffic '+density,()=>{
  const result=replay(density);
  console.log(JSON.stringify(result));
  assert.equal(result.breaks,0,'a directed junction was rejected on the escape route');
  assert.equal(result.peak,9);
  assert.ok(result.units>8 && result.endStars===5);
  assert.ok(result.first<2 && result.longest<15 && result.seen>110);
  assert.ok(result.near>70 && result.longestFar<24 && result.stalled<100);
  assert.ok(result.max<=52*3.6 && result.max>=135);
  if(density) assert.ok(result.cars>45);
  else assert.ok(result.speeds[0][1]>95);
});
