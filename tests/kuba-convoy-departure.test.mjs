import test from 'node:test';
import assert from 'node:assert/strict';
import { localWorld } from './bridge-world.mjs';
import { stubVehicles } from './flow-harness.mjs';
import { bodyGap } from '../js/traffic-clearance.js';
import { course } from '../js/welcome/story/m2/drive/road.js';
import { pickup, start } from '../js/welcome/story/m2/drive/site.js';
import './car-canvas.mjs';

const { convoy }=await import('../js/welcome/story/m2/drive/convoy.js');
const { Traffic }=await import('../js/traffic.js');
const { kindOf }=await import('../js/vehicles.js');

// Keep the real graph, grades, vehicle sizes, steering, brakes and right
// of way. Only fix when the other driver reaches the station entrance.
function approaching(traffic,now,distance,fromBehind) {
  let e=traffic.edges.find(e=>fromBehind
    ? e.pts[0][0]===-13051.7 && e.pts.at(-1)[0]===-13026.5
    : e.pts.at(-1)[0]===-12992.3 && e.len>100);
  const startS=e.len-distance;
  const route=[{e,base:-startS,turnIn:0,turnOut:0}];
  let len=distance;
  for (let i=0;i<3;i++) {
    e=e.b.out.find(o=>o.fdx*e.ldx+o.fdz*e.ldz>.97);
    route.push({e,base:len,turnIn:0,turnOut:0});
    len+=e.len;
  }
  const p=traffic._fixed({key:'counter',kind:'octavia',seed:42,t0:now,tEnd:now+200,vK:1,route,startS,len,stops:[]});
  p.stops=null;
  traffic._nomTo(p,now);
  traffic._attach(p,now,traffic._nomPose(p,now));
  p.body.speed=p.car.speed=13;
  return p;
}

// At 26 m the drivers used to be stuck even after 40 s. At 58 m
// the rise initially hid the oncoming driver from the Nissan.
for (const {name,loan,distance,fromBehind,dt} of [
  {name:'oncoming car beside the loan Golf',loan:true,distance:26,dt:.05},
  {name:'oncoming car farther uphill',distance:58,dt:1/60},
  {name:'through traffic from behind',fromBehind:true,distance:25,dt:.05},
]) test('Přelouč: yield before crossing Jaselská, '+name,async t=>{
  const world=await localWorld(t,['-3,-1'],start);
  world.interiors={hidden:new Set()};
  const vehicles=stubVehicles(), add=vehicles.add;
  vehicles.add=function(kind,x,z,...args) {
    const {len,wid}=kindOf(kind);
    return Object.assign(add.call(this,kind,x,z,...args),{len,wid,y:world.surfaceY(x,z).y});
  };
  const traffic=new Traffic(world.city,vehicles,world);
  const ctx={vehicles,player:{pos:start},traffic,world};
  const golf=loan && vehicles.add('golf',start.x-2.6,start.z-1.1,start.h);
  const {kuba,player}=pickup(ctx), road=course(kuba);
  const lead=vehicles.add('silvia',kuba.x,kuba.z,kuba.h);
  const car=vehicles.add('rx7',player.x,player.z,player.h);
  lead.ai={};
  const trip=convoy(ctx,{target(){},hint(){}},{say(){}},lead,car,'E');
  let now=100;
  traffic.clock=()=>now;
  traffic.maxCars=0;
  traffic._scanT=Infinity;
  traffic._simT=now;
  const npc=approaching(traffic,now,distance,fromBehind);
  traffic.parkedHulls=golf ? [lead,golf] : [lead];
  let closest=Infinity,s=0,brake=0,passed=false;
  for (let i=0;i<20/dt && s<46;i++) {
    now+=dt;
    traffic.blockers=traffic.parkedHulls.map(hull=>({x:hull.x,z:hull.z,y:hull.y,half:hull.len/2+.35,hull}));
    traffic.update(dt,car,car);
    const speed=lead.speed;
    assert.equal(trip.step(dt),undefined);
    s=road.project(lead).s;
    brake=Math.max(brake,(speed-lead.speed)/dt);
    const c=npc.car;
    if (c) {
      closest=Math.min(closest,bodyGap(lead.x,lead.z,lead.heading,lead.len,lead.wid,c.x,c.z,c.heading,c.len,c.wid));
      if (fromBehind ? c.x>lead.x+7 : c.x<lead.x-3) passed=true;
    }
  }
  t.diagnostic(JSON.stringify({s,seconds:now-100,closest,brake}));
  assert.ok(passed && s>=46,'both drivers must clear the merge');
  assert.ok(closest>.7 && brake<=6.51);
  assert.deepEqual([car.x,car.z],[player.x,player.z]);
});
