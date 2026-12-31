import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { makeCourse, LapClock, SITE, GATE, LIMIT, START, WIDTH, inBounds, clearForCircuit, grade, junction } from '../js/test-drive/course.js';
import { sitePlan } from '../js/test-drive/site.js';
import * as wanted from '../js/wanted.js';
import { setPlayRules } from '../js/playrules.js';
import { applyRoomRules } from '../js/premium/rooms/environment.js';
import { tierFor } from '../js/policetune.js';
import { sanitize } from '../js/savegame.js';
import { PRICE } from '../js/prices.js';
import { _setRegionForTest, setCarryHook, enterRegion, takeArrival } from '../js/regions.js';
import * as wallet from '../js/wallet.js';
register(new URL('./three-alias.mjs',import.meta.url));
const { Garage } = await import('../js/garage.js');
const { driveStep, kindOf } = await import('../js/vehicles.js');
const course=makeCourse();
const centre=(s,d=0)=>course.point(s,d);
function lap(clock,a,b,off=0) {
  for(let i=a;i<b;i+=2) {
    const {x,z}=centre(i,off);
    clock.step(.05,x,z);
  }
}

test('entire 3.7 km deck is graded, clear, ordered and resolves all four wheel paths',()=>{
  const plan=sitePlan();
  assert.ok(course.length>3690 && course.length<3700);
  let min=Infinity,max=0;
  for(let s=0;s<course.length;s+=2) {
    const p=centre(s),q=centre(s+2),y=grade(p.x,p.z);
    assert.ok(Math.abs(grade(q.x,q.z)-y)<.2,'drivable slope');
    min=Math.min(min,y);max=Math.max(max,y);
    for(const n of [-WIDTH+.4,0,WIDTH-.4]) {
      const t=centre(s,n),o={x:t.x+SITE.x,z:t.z+SITE.z};
      assert.equal(plan.collide(o,.48,{y}),false,'clear at '+s);
      assert.equal(plan.contact(o.x,o.z,{},{}).road,true);
      assert.equal(inBounds(o.x,o.z),true);
      assert.equal(clearForCircuit(o.x,o.z),true);
      assert.ok(Math.abs(course.project(t.x,t.z).distance-Math.abs(n))<.04);
    }
  }
  assert.ok(max-min>9);
  for(const [a,b] of [[LIMIT.x,0],[-LIMIT.x,0],[0,LIMIT.z],[0,-LIMIT.z]]) {
    assert.equal(plan.collide({x:SITE.x+a,z:SITE.z+b},1.6),false);
  }
  assert.equal(plan.collide({x:SITE.x+GATE,z:SITE.z-LIMIT.z},.5),false);
  const post={x:SITE.x+GATE+8,z:SITE.z-LIMIT.z};
  assert.ok(plan.covers(post.x,post.z) && plan.collide(post,.5));
  assert.equal(inBounds(SITE.x+GATE,SITE.z-LIMIT.z-3),false);
  for(let z=249;z<429;z++) {
    const x=SITE.x+GATE;
    assert.ok(plan.covers(x,SITE.z-z));
    assert.ok(clearForCircuit(x,SITE.z-z));
    assert.ok(plan.contact(x,SITE.z-z,{},{}).road);
  }
  assert.ok(!plan.covers(SITE.x+GATE,SITE.z-431));
  assert.equal(clearForCircuit(SITE.x+LIMIT.x+8,SITE.z),false);
  assert.equal(clearForCircuit(SITE.x+GATE,SITE.z-444),false);
  for(const a of plan.rails) {
    const p={x:SITE.x+a.x+a.dz*.35,z:SITE.z+a.z-a.dx*.35};
    assert.ok(plan.collide(p,.35));
  }
});

test('the public road at the gate connects to central Brno over actual Czech road tiles',async t=>{
  const { readFile }=await import('node:fs/promises');
  const { loadCity, chunkKey }=await import('../js/geo.js');
  const { lampPlan }=await import('../js/meshes.js');
  const { Navigation }=await import('../js/navigation.js');
  const { mapUrl, REGIONS }=await import('../js/regions.js');
  const { START_PLACES }=await import('../js/config.js');
  const root=new URL('../public/',import.meta.url);
  t.mock.method(globalThis,'fetch',async url=>{
    assert.match(url,/^\/?data\//);
    return new Response(await readFile(new URL(url.replace(/^\//,''),root)));
  });
  const city=await loadCity(mapUrl('manifest',REGIONS.cz));
  const x=SITE.x+GATE,z=SITE.z+junction(GATE);
  const target=START_PLACES.find(p=>p.id==='brno');
  await city.ensureTiles(x,z);
  const k=chunkKey(x,z);
  const lamps=lampPlan(city.chunkIndex.get(k),k,null,city);
  assert.ok(lamps.street.length);
  for(const [a,b] of lamps.street)assert.equal(clearForCircuit(a,b,.85),false,'lamp in the exit lane');
  const nav=new Navigation(city,{overview:mapUrl('overview',REGIONS.cz)});
  nav.setDestination(target.x,target.z);
  nav.update(.016,x,z);
  await nav._tiles.pending;
  nav.update(.016,x,z);
  assert.equal(nav.partial,false);
  assert.equal(nav.coarseFrom,-1);
  assert.ok(nav.remainingM>11000 && nav.remainingM<30000);
  const start=nav.route[0],end=nav.route.at(-1);
  t.diagnostic('Brno '+Math.round(nav.remainingM)+' m, junction offset '+Math.hypot(start[0]-x,start[1]-z).toFixed(2)+' m');
  assert.ok(Math.hypot(start[0]-x,start[1]-z)<3.5);
  assert.ok(Math.hypot(end[0]-target.x,end[1]-target.z)<150);
});

test('lap timing requires forward travel through both sectors, rejects cuts and reverse finish',()=>{
  const c=new LapClock(course);
  lap(c,-28,course.length+5);
  assert.equal(c.lap,2);
  assert.ok(Math.abs(c.last-course.length/40)<.01);
  const best=c.best;
  lap(c,5,1700);
  lap(c,1700,1750,15);
  lap(c,1750,course.length+5);
  assert.equal(c.best,best);
  assert.equal(c.lap,3);
  assert.ok(c.valid);
  const cheat=new LapClock(course);
  lap(cheat,-28,90);
  lap(cheat,course.length-50,course.length+15);
  assert.equal(cheat.last,null);
  for(let s=14;s>=-90;s-=2) {
    const p=centre(s);
    cheat.step(.05,p.x,p.z);
  }
  assert.ok(cheat.back>80);
  assert.equal(cheat.best,null);
});

test('the entire circuit waits for finished ground, even outside the camera, and returns both reservations',async()=>{
  const { holdCircuit }=await import('../js/test-drive/load.js');
  const { CHUNK }=await import('../js/config.js');
  let pending=['near'],released=false;
  const ortho={
    holdTiles:(cells,path)=>{
      assert.equal(path[0],SITE);
      assert.ok(cells.size>40);
      return {status:()=>({pending}),release:()=>{released=true;}};
    },
    pendingInView:()=>false
  };
  const world={mats:{ortho},circuit:sitePlan(),_detail:new Map(),_stale:new Set(),_inflight:new Map(),_hadTerrain:new Map()};
  const hold=holdCircuit(world);
  const {cells}=world._streamHold;
  assert.throws(()=>holdCircuit(world));
  const key=(x,z)=>Math.floor((SITE.x+x)/CHUNK)+','+Math.floor((SITE.z+z)/CHUNK);
  for(const p of course.nodes)assert.equal(cells.get(key(p.x,p.z))?.lod,'full');
  const entry=key(GATE,junction(GATE));
  assert.ok(cells.has(entry));
  for(const k of cells.keys()) {
    world._detail.set(k,'full');
    world._hadTerrain.set(k,true);
  }
  assert.equal(hold.ready(),false);
  pending=[];
  assert.ok(hold.ready());
  world._hadTerrain.set(entry,false);
  assert.equal(hold.ready(),false);
  world._hadTerrain.set(entry,true);
  world._stale.add(entry);
  assert.equal(hold.ready(),false);
  world._stale.clear();
  world._inflight.set(entry,{stale:true});
  assert.equal(hold.ready(),false);
  world._inflight.clear();
  assert.ok(hold.ready());
  hold.release();
  assert.ok(released && !world._streamHold && !hold.ready());
});

test('the approach has continuous asphalt and longitudinal wear on both sides of the gate',async()=>{
  const { surface }=await import('../js/test-drive/surface.js');
  const { Group,MeshStandardMaterial }=await import('three');
  const group=new Group(),material=new MeshStandardMaterial();
  try {
    surface(group,sitePlan(),material);
    const {position,uv}=group.getObjectByName('Brno • asfalt').geometry.attributes;
    const edges=new Set();
    for(let i=0;i<position.count;i++) {
      const x=position.getX(i)-GATE,z=position.getZ(i);
      if(Math.abs(x)!==7 || z> -270 || z< -420)continue;
      assert.equal(uv.getX(i),x<0 ? .25 : .375);
      assert.ok(Math.abs(uv.getY(i)-.45)<1e-5);
      edges.add(x+','+z);
    }
    assert.ok(edges.size>=96);
  } finally {
    for(const obj of group.children)obj.geometry.dispose();
    material.dispose();
  }
});

test('one continuous lap with the real Octavia steering, tyre and suspension model', t=>{
  const plan=sitePlan(),clock=new LapClock(course);
  const world={surfaceY:(x,z,y,t)=>plan.contact(x,z,t,{}),circuit:plan,collide:plan.collide};
  const {len,wid}=kindOf('octavia');
  const car={kind:'octavia',...START,speed:0,yaw:0,steer:0,len,wid,damage:0,offroad:0,ignition:'running'};
  let worst=0;
  for(let i=0;i<8000 && !clock.best;i++) {
    const x=car.x-SITE.x,z=car.z-SITE.z,p=course.project(x,z);
    assert.ok(p.distance<WIDTH,'track departure at '+p.s);
    worst=Math.max(worst,p.distance);
    const target=course.point(p.s+14);
    const right=(target.x-x)*Math.cos(car.heading)-(target.z-z)*Math.sin(car.heading);
    driveStep(car,{gas:Math.max(0,Math.min(1,(16-car.speed)*.8)),steer:.13*right,brake:false},.04,world,[]);
    clock.step(.04,car.x-SITE.x,car.z-SITE.z);
    assert.equal(car.damage,0);
    assert.equal(car.air||0,0);
  }
  assert.ok(clock.best>200 && clock.best<300);
  t.diagnostic('Lap '+clock.best.toFixed(2)+' s, max deviation '+worst.toFixed(2)+' m');
});

test('every showroom model drives on real tyres without becoming a purchasable car',()=>{
  const plan=sitePlan();
  const world={surfaceY:(x,z,y,t)=>plan.contact(x,z,t,{}),circuit:plan,collide:plan.collide};
  const h={parked:[],game:{}},garage=new Garage(h);
  wallet.setMoney(100_000_000);
  for(const kind of Object.keys(PRICE.showroom)) {
    const {len,wid}=kindOf(kind);
    const c=h.game.car={kind,...START,speed:0,yaw:0,steer:0,len,wid,damage:0,offroad:0,
      ignition:'running',testDrive:'loan'};
    for(let i=0;i<100;i++)driveStep(c,{gas:1,steer:0,brake:false},.04,world,[]);
    assert.ok(c.x-START.x>10 && c.speed>4 && c.offroad===0,kind);
    c.speed=0;
    for(const mode of ['loan','stolen']) {
      c.testDrive=mode;
      assert.equal(garage.view(c).offer,null);
      assert.equal(garage.buy(c),false);
    }
    assert.equal(garage.snapshot(),null);
    assert.equal(wallet.money(),100_000_000);
  }
});

test('theft alert is six stars with no fake victims, top pursuit tier and live locator',()=>{
  wanted.reset();
  assert.equal(wanted.testDriveTheft(),true);
  assert.equal(wanted.stars(),6);
  assert.equal(wanted.victims(),0);
  assert.equal(tierFor(wanted.stars()).stars,5);
  for(let i=0;i<300;i++)wanted.update(.25,{car:{testDrive:'stolen'}});
  assert.equal(wanted.stars(),6);
  const checkpoint=sanitize({wanted:wanted.snapshot()});
  wanted.restore(checkpoint.wanted);
  assert.equal(wanted.stars(),6);
  assert.equal(wanted.victims(),0);
  for(let i=0;i<260;i++)wanted.update(.25,{});
  assert.equal(wanted.stars(),0);
  wanted.add(260,'other');
  assert.equal(wanted.stars(),4);
  wanted.reset();
});

test('police-free rooms and relaxed worlds briefly show six and save no pursuit',()=>{
  for(const room of [true,false]) {
    if(room)applyRoomRules({police:false});
    else setPlayRules({mode:'single',freeroam:true,realistic:false});
    try {
      assert.equal(wanted.testDriveTheft(),false);
      assert.equal(wanted.stars(),6);
      assert.equal(wanted.snapshot().heat,0);
      for(let i=0;i<28;i++)wanted.update(.25,{});
      assert.equal(wanted.stars(),0);
    } finally { wanted.reset();setPlayRules(null);applyRoomRules(null); }
  }
});

test('a dealer GPS fix reaches ground and air units without granting visual contact',async()=>{
  const { Police }=await import('../js/police.js');
  const { Traffic }=await import('../js/traffic.js');
  const { stubVehicles }=await import('./flow-harness.mjs');
  const vehicles=stubVehicles(),traffic=new Traffic({roads:[],signals:[],onTileLoaded(){}},vehicles);
  const car={x:22,z:10,y:180,speed:14,heading:0,len:4.6,wid:1.9,testDrive:'stolen'};
  const police=new Police({traffic,city:{},vehicles,wanted,vitals:{down:()=>false},rnd:()=>.7});
  let time=0;
  police.clock=()=>time;
  police.air._clear=()=>false;
  const tick=()=>{
    time+=.05;
    const ctx={...car,car,police,onFoot:false};
    wanted.update(.05,ctx);
    police.update(.05,ctx);
  };
  try {
    wanted.reset();
    wanted.testDriveTheft();
    tick();
    car.z-=4;
    tick();
    assert.equal(police.search.fix.z,car.z);
    assert.equal(police.air.tz,car.z);
    assert.equal(police.sees,false);
    assert.equal(wanted.seen(),false);
    applyRoomRules({police:false});
    tick();
    assert.equal(police.air.units.length,0);
    assert.equal(police.search.fix,null);
  } finally { police.dispose();wanted.reset();applyRoomRules(null); }
});

test('repeat trips return to the same seller, flight forfeits return, no loan survives',async()=>{
  const { TestDrive }=await import('../js/test-drive/session.js');
  const { civilian }=await import('../js/theft/trade/market.js');
  const { carId }=await import('../js/room-cars.js');
  const { frac }=await import('../js/fuel.js');
  const player={pos:{x:12,z:21},heading:.6,y:211,setInCar(c){this.inCar=c;}};
  const fleet=new Set(),game={car:null};
  const world={city:{tile:4800,tileAt:()=>true},terrain:{ready:()=>true,ensure(){}},circuit:sitePlan(),surfaceY:(x,z)=>({y:grade(x-SITE.x,z-SITE.z)})};
  let transfer;
  const host={world,player,game,ready:()=>true,camera(){},enter(){},toast(){},repair(){},
    checkpoint:()=>({owner:'local',revision:42}),
    cross:(to,pose,data)=>(transfer={to,pose,data}),
    cover:(point,back)=>({point,back,dispose(){},present:(api,drawn)=>drawn}),
    vehicles:{add(kind,x,z,heading,color,look) {
      const c={kind,x,z,heading,color,look,mesh:{position:{set(){}},rotation:{set(){}}}};
      fleet.add(c);
      return c;
    }},
    leave(){player.inCar=game.car=null;}, discard(car){fleet.delete(car);}
  };
  const ride=new TestDrive(host,()=>({tick(){},dispose(){}}));
  const take=async kind=>{
    assert.equal(await ride.start(kind,0x367062,7,()=>true),'');
    const c=game.car;
    ride.finish();
    assert.equal(game.car,c);
    ride.present({},false);
    assert.ok(ride.loading);
    ride.present({},true);
    assert.ok(!ride.loading);
    assert.equal(player.inCar,c);
    assert.equal(c.kind,kind);
    assert.equal(c.look,7);
    assert.equal(frac(c),1);
    assert.equal(civilian(c),false);
    assert.equal(carId(c),undefined);
    assert.equal(c.x,START.x);
    assert.equal(fleet.size,1);
    return c;
  };
  wanted.reset();
  assert.ok(await ride.start('unknown',1,1,()=>true));
  assert.equal(fleet.size,0);
  for(const kind of Object.keys(PRICE.showroom)) {
    const c=await take(kind);
    c.z+=19;
    ride.update(.05);
    assert.equal(wanted.stars(),0);
    ride.restart();
    assert.equal(c.z,START.z);
    ride.finish();
    assert.deepEqual(player.pos,{x:12,z:21});
    assert.equal(fleet.size,0);
    assert.equal(world._streamHold,undefined);
    assert.ok(ride.loading.back);
    ride.present({},true);
  }
  const car=await take('silvia');
  car.z=SITE.z-LIMIT.z-5;
  ride.update(.05);
  assert.equal(car.testDrive,'stolen');
  assert.equal(wanted.stars(),6);
  ride.finish();
  assert.equal(game.car,car);
  host.leave();ride.update(.05);
  assert.equal(fleet.size,0);
  wanted.reset();
  Object.assign(player.pos,{x:12,z:21});
  await take('octavia');
  ride.finish();
  assert.equal(fleet.size,0);
  ride.present({},true);
  _setRegionForTest('be-liege');
  try {
    assert.equal(ride.start('silvia',0x367062,7,()=>true),'');
    assert.equal(fleet.size,0);
    assert.equal(transfer.to,'cz');
    assert.deepEqual(transfer.pose,START);
    const outward=transfer.data;
    _setRegionForTest('cz');
    assert.equal(ride.begin(outward),'');
    ride.present({},true);
    ride.finish();
    assert.equal(transfer.to,'be-liege');
    assert.equal(transfer.pose.x,12);
    assert.equal(transfer.data.checkpoint.revision,42);
    // Departure forfeits the trip back even for a driver from another map.
    transfer=null;
    game.car.x=SITE.x+LIMIT.x+7;
    ride.update(.05);
    assert.equal(wanted.stars(),6);
    assert.equal(game.car.testDrive,'stolen');
    assert.equal(world._streamHold,undefined);
    ride.finish();
    assert.equal(transfer,null);
    host.leave();ride.update(.05);
    assert.equal(fleet.size,0);
    wanted.reset();
    applyRoomRules({police:false});
    const free=await take('roadster');
    free.x=SITE.x-LIMIT.x-7;
    ride.update(.05);
    assert.equal(game.car,free);
    assert.equal(free.testDrive,'stolen');
    assert.equal(wanted.stars(),6);
    assert.equal(transfer,null);
  } finally { _setRegionForTest(null);wanted.reset();applyRoomRules(null); }
});

test('one shot region handover preserves the model, protects the other save and never navigates on storage failure',()=>{
  let nav, raw;
  const env={location:{href:'https://example.test/?region=be-liege&tp=9',assign:u=>nav=u},
    sessionStorage:{setItem:(k,v)=>raw=v,getItem:()=>raw,removeItem:()=>raw=null}};
  const testDrive={kind:'silvia',origin:{region:'be-liege',x:10,z:30},checkpoint:{data:{money:2300}}};
  try {
    _setRegionForTest('be-liege');
    setCarryHook(()=>({money:2300,name:'Guest',choice:{mode:'single',freeroam:true}}));
    assert.throws(()=>enterRegion('cz',START,{testDrive},{...env,sessionStorage:null}));
    assert.equal(nav,undefined);
    enterRegion('cz',START,{testDrive},env);
    assert.equal(nav,'https://example.test/');
    _setRegionForTest('cz');
    const hop=takeArrival(env);
    assert.deepEqual(hop.carry.testDrive,testDrive);
    assert.equal(hop.carry.live.money,undefined);
    assert.equal(takeArrival(env),null);
  } finally { _setRegionForTest(null);setCarryHook(null); }
});

test('the real terrain, collision deck, planted trees and crop mask agree at the autodrome',async()=>{
  const { Terrain }=await import('../js/terrain.js');
  const { GrassMask }=await import('../js/grassmask.js');
  const { circuitTrees }=await import('../js/test-drive/planting.js');
  const { raster }=await import('../js/webgpu/crops/survey.js');
  const { chunkKey }=await import('../js/geo.js');
  const terrain=new Terrain();
  terrain.grids.set('13,21',new Int16Array(241**2).fill(1880));
  const plan=sitePlan(terrain);
  const a=START.x,b=START.z;
  assert.ok(Math.abs(terrain.heightAt(a,b)+.2-plan.contact(a,b,null,{}).y)<1e-5);
  assert.equal(terrain.heightAt(a,SITE.z-400),188);
  const trees=[];
  circuitTrees(trees,SITE.x-600,SITE.z-600,SITE.x+600,SITE.z+600);
  assert.ok(trees.length>60);
  assert.ok(trees.every(t=>t.tx>=0 && !clearForCircuit(t.x,t.z)));
  const city={chunkIndex:new Map()};
  const mask=new GrassMask(city);
  for(const z of [b,b-58]) {
    const key=chunkKey(a,z);
    city.chunkIndex.set(key,{green:[],water:[],roads:[],rails:[],buildings:[],paved:[],barriers:[]});
    mask._build(key);
  }
  assert.equal(mask.heightAt(a,b),0);
  assert.ok(mask.heightAt(a,b-58)>0);
  const area={x0:a-40,z0:b-40,x1:a+40,z1:b+40,value:9,
    o:[[a-40,b-40],[a+40,b-40],[a+40,b+40],[a-40,b+40]]};
  assert.equal(raster(new Uint32Array(400),20,1,a-10,b-10,[area]),false);
});
