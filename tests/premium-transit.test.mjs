import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
import { bindPremiumAccount, hasPremium } from '../js/premium/access.js';
import { bindJourney } from '../js/premium/travel/journey.js';
import { destination } from '../js/premium/travel/destinations.js';
import { canExit, connections, nextExit, platform, resolveCall, stopId,
  transitDestination } from '../js/premium/transit/network.js';

register(new URL('./three-alias.mjs',import.meta.url));
const { install } = await import('../js/premium/transit/install.js');
const { RealLines } = await import('../js/realtransit.js');
const { buildTramLine, departOf } = await import('../js/tramlines.js');
const { TramWait } = await import('../js/tramwait.js');
const { phoneActions, favourites, connection } = await import('../js/premium/transit/actions.js');
const { boardingNow, dueIn } = await import('../js/premium/transit/service.js');
const { makeRides } = await import('../js/premium/transit/ride.js');
const file = name => JSON.parse(readFileSync(new URL('../public/data/routes/'+name+'.json',import.meta.url)));
const now = 17899320 + 1800;

function context() {
  const hints=[], pins=[];
  const world = {
    city:{ chunkIndex:{ get:()=>({roads:[]}) } }, terrain:{ready:()=>true},
    collide:()=>false, walkY:()=>2, buildingHitAt:()=>false,
  };
  const ctx = {
    game:{mode:'play'}, profileKey:()=>'slot1', regionId:()=>'cz', signal:new AbortController().signal,
    isBusy:()=>false, career:{ isFreePlay:()=>true, multiplayerKey:()=>null }, world, hints,pins,
    worldMap:{setWaypoint:(x,z)=>pins.push([x,z])}, phone:{close(){}}, hint:t=>hints.push(t),
    player:{ pos:{x:3,z:-5},heading:0,y:2,grounded:true,mesh:{position:{set(){}},rotation:{}} },
    cityLife:{ buses:{real:{lines:[],now:()=>now},lines:[],traffic:{cars:new Set()},now:()=>now} },
  };
  return ctx;
}

function bus(ctx,kind='bus') {
  const { buses }=ctx.cityLife;
  const line={ id:12,ref:'16',real:true,trolley:kind==='trolleybus',stops:[
    {x:3,z:15,n:'První'}, {x:3,z:-5,n:'Park'}, {x:3,z:-23,n:'Dlouhá'}, {x:3,z:-41,n:'Nádraží',f:2},
  ] };
  buses.real.lines.push(line);
  const car={x:0,z:0,y:2,kind,wid:2.5,len:kind==='bus'?11:12.2,heading:0,speed:0};
  const fixed=Object.freeze({key:'bus:12:8',tag:line,startCall:1});
  const ai=car.ai={car,atStop:0,stand:0,standT:1,stops:line.stops.slice(1),fixed};
  buses.traffic.cars.add(car);
  buses.traffic.standingAt=p=>({left:4,stop:p.stops[p.atStop]});
  return { car,ai,line,key:fixed.key };
}

function completeWalk(rides) {
  for (let n=0;n<150 && rides.current?.walk;n++) rides.step(.05);
  assert.ok(!rides.current?.walk,'passage finished');
}

test('line 16 uses the corrected Masarykovo platform and a directed, searchable call',()=>{
  const ctx=context(), real=ctx.cityLife.buses.real=new RealLines({},{});
  real.clock=()=>now;
  real.addFile('16',file('0_-1'));
  ctx.player.pos={x:975,z:-638};
  const row=connections(ctx,'zimni stadION').find(r=>r.line.id===3839845);
  assert.equal(row.at,3);
  assert.equal(row.dest,4);
  assert.equal(row.stand,'1');
  assert.ok(dueIn(ctx,row.line,3)>=0);
  const id=stopId(row.line,row.at), target=transitDestination(ctx,id);
  assert.deepEqual(target,{kind:'transit',id,name:'Masarykovo náměstí',x:974.5,z:-638.1,region:'cz'});
  assert.deepEqual(destination(ctx,target),target);
  assert.equal(destination(ctx,{...target,x:2}),null);
  assert.equal(transitDestination(ctx,stopId(row.line,0)),null);
  assert.equal(transitDestination(ctx,id+'x'),null);
  real.lines=[];
  assert.equal(transitDestination(ctx,id),null);
});

test('Prague 5 follows the actual TramWait platform rather than the rail node',()=>{
  const ctx=context(), data=file('-20_-2');
  const line=buildTramLine(data,data.routes.find(r=>r.id===105480));
  const trams=ctx.cityLife.trams={routes:new Map([[line.id,{line}]]),pending:0,now:()=>now};
  const wait=ctx.cityLife.tramWait=new TramWait(trams,{sites:{add:()=>({})}});
  wait.addLine(line);
  ctx.player.pos={...line.stops[1]};
  trams.list=[];
  wait.update(ctx.player.pos);
  const target=transitDestination(ctx,stopId(line,1));
  assert.equal(line.ref,'5');
  assert.equal(target.name,'Ohrada');
  assert.equal(target.x,wait.plat.get(line.stops[1].wk).x);
  assert.ok(Math.abs(Math.hypot(target.x-line.stops[1].x,target.z-line.stops[1].z)-2.4)<.001);
  assert.equal(connections(ctx,'tramvaj').length,1);
  assert.ok(dueIn(ctx,line,1)>=0);
  trams.enabled=false;
  assert.equal(transitDestination(ctx,target.id),null);
});

test('entry-only, exit-only, off-path, retired and stale stops cannot be used incorrectly',()=>{
  const ctx=context(), {line}=bus(ctx);
  const a=stopId(line,1), b=stopId(line,2);
  assert.equal(connection(ctx,b,a),null);
  line.stops[2].f=1;
  assert.equal(nextExit(line,1),3);
  assert.equal(canExit(line,2),false);
  assert.equal(connection(ctx,a,b),null);
  line.stops[2].f=8;
  assert.equal(resolveCall(ctx,b),null);
  line.stops[2].f=0;
  line.stops[1].x++;
  assert.equal(connection(ctx,a,b),null);
  line.shadow=true;
  assert.deepEqual(connections(ctx),[]);
});

test('Free rider needs a real open door, correct deck, active trip and reachable destination',()=>{
  const ctx=context(), {ai,car,key,line}=bus(ctx);
  const rides=makeRides(ctx);
  assert.equal(hasPremium(),false);
  assert.equal(boardingNow(ctx)[0].i,1);
  ctx.player.y=8;
  assert.equal(boardingNow(ctx).length,0);
  ctx.player.y=2;
  ctx.player.pos.x=-3;
  assert.equal(boardingNow(ctx).length,0);
  ctx.player.pos.x=3;
  ai.standT=.1;
  assert.ok(rides.board(key));
  ai.standT=2;
  car.speed=2;
  assert.ok(rides.board(key));
  car.speed=0;
  line.stops[1].f=2;
  assert.ok(rides.board(key));
  line.stops[1].f=0;
  ai.stolen=true;
  assert.ok(rides.board(key));
  ai.stolen=false;
  ai.stops.length=2;
  assert.ok(rides.board(key,3));
  ctx.isBusy=()=>true;
  assert.ok(rides.board(key,2));
  assert.equal(rides.current,null);
});

for (const kind of ['bus','trolleybus']) test(kind+' carries the Free player and E requests the next safe exit',()=>{
  const ctx=context(), {car,ai,key}=bus(ctx,kind), rides=makeRides(ctx);
  assert.equal(rides.board(key,3),'');
  assert.equal(ctx.game.car,undefined);
  assert.equal(car.seats,undefined);
  assert.deepEqual(ctx.player.pos,{x:3,z:-5});
  assert.equal(rides.current.walk.name,'front');
  completeWalk(rides);
  ai.atStop=-1; ai.stand=1; car.z=-8; car.speed=6;
  rides.step(.05);
  assert.equal(ctx.player.pos.z,-8);
  assert.equal(ctx.player.y,2.48);
  assert.equal(rides.choose(1),false);
  ctx.player.transitRide.use();
  assert.equal(rides.current.target,2);
  assert.equal(ai.stolen,undefined);
  car.z=-18; car.speed=0; ai.atStop=1;
  rides.step(.05);
  assert.ok(rides.current.walk.exit);
  assert.equal(rides.current.walk.name,'mid');
  completeWalk(rides);
  assert.equal(ctx.player.transitRide,null);
  assert.ok(ctx.player.pos.x>2.5 && Math.abs(ctx.player.pos.z+18)<.3);
  assert.equal(ctx.player.y,2);
});

test('a long standstill allows a voluntary exit clear of the adjacent tracks',()=>{
  const ctx=context(), {ai,key}=bus(ctx), rides=makeRides(ctx);
  const rails=[{t:'tram',p:[[3,-40],[3,40]]}];
  ctx.world.city.chunkIndex.get=()=>({roads:[],rails});
  assert.equal(rides.board(key),'');
  completeWalk(rides);
  ai.atStop=-1;
  ai.stand=1;
  for (let i=0;i<460;i++) rides.step(.1);
  assert.equal(rides.current.key,key);
  assert.equal(ctx.hints.filter(m=>m.includes('Spoj stojí')).length,1);
  rides.use();
  assert.equal(ctx.player.transitRide,null);
  assert.ok(ctx.player.pos.x>4.89);
});

test('blocked alighting continues, a lost vehicle cannot strand the player or steal a ride',()=>{
  const ctx=context(), {car,ai,key}=bus(ctx), rides=makeRides(ctx);
  assert.equal(rides.board(key),'');
  completeWalk(rides);
  const safe=rides.current.safe;
  ctx.world.collide=()=>true;
  ai.atStop=1; car.z=-18;
  rides.step(.05);
  assert.ok(rides.current);
  ctx.cityLife.buses.traffic.cars.clear();
  rides.step(.05);
  assert.equal(ctx.player.transitRide,null);
  assert.equal(ctx.player.pos.x,safe.x);
  assert.equal(ctx.player.pos.z,safe.z);
});

for (const [kind,door,z] of [['bus','front',-4.55],['bus','mid',-.2],['bus','rear',2.21],
  ['trolleybus','front',-5.12],['trolleybus','mid',0],['trolleybus','rear',5.12]]) {
  test(kind+' walks through '+door+' on a rotated chassis and climbs the sill only after opening',()=>{
    const ctx=context(), {car,ai,key}=bus(ctx,kind), rides=makeRides(ctx);
    car.heading=Math.PI/2;
    const p=ctx.player;
    Object.assign(p.pos,{x:z+.17,z:-2.35});
    let strides=0;
    p._animate=()=>strides++;
    ai.standT=.02;
    assert.equal(rides.offer().key,key);
    assert.equal(rides.board(key,undefined,true),'');
    assert.equal(rides.current.walk.name,door);
    let climbed=false, crossed=false;
    for (let i=0;i<200 && rides.current.walk;i++) {
      const before={...p.pos};
      ai.standT+=.033;
      rides.step(.033);
      assert.ok(Math.hypot(p.pos.x-before.x,p.pos.z-before.z)<.112);
      if (ai.standT<.62) assert.ok(p.pos.z<=-1.87);
      if (p.y>2.005 && p.y<2.475) climbed=true;
      if (p.pos.z>=-1.30 && p.pos.z< -1.2) {
        assert.ok(Math.abs(p.pos.x-z)<.001);
        crossed=true;
      }
    }
    assert.ok(climbed && crossed && strides>10);
    assert.equal(ctx.cityLife.buses.crossing,null);
    assert.deepEqual(p.pos,{x:0,z:0});
    assert.equal(p.y,2.48);
  });
}

test('a blocked step, early departure or loss of the bus leaves the player outside',()=>{
  const ctx=context(), {car,ai,key}=bus(ctx), rides=makeRides(ctx);
  ctx.world.collide=()=>true;
  assert.ok(rides.board(key));
  assert.equal(rides.current,null);
  ctx.world.collide=()=>false;
  for (const fail of ['moved','removed']) {
    assert.equal(rides.board(key),'');
    rides.step(.1);
    if (fail==='moved') { ai.atStop=-1;car.speed=2; }
    else ctx.cityLife.buses.traffic.cars.clear();
    rides.step(.05);
    assert.equal(rides.current,null);
    assert.deepEqual(ctx.player.pos,{x:3,z:-5});
    assert.equal(ctx.cityLife.buses.crossing,null);
    ai.atStop=0;car.speed=0;
  }
});

test('a late press at the door cannot take the wheel, and crossing does not move the timetable',()=>{
  const ctx=context(), {ai,key}=bus(ctx), rides=makeRides(ctx);
  const buses=ctx.cityLife.buses;
  let left=1.8;
  buses.traffic.standingAt=p=>({left,stop:p.stops[p.atStop]});
  assert.equal(rides.offer().key,key);
  assert.match(rides.board(key,undefined,true),/zavírají/);
  assert.equal(rides.current,null);
  left=3;
  assert.equal(rides.board(key,undefined,true),'');
  const before=JSON.stringify(ai.fixed);
  assert.equal(buses.crossing.walk.name,'front');
  completeWalk(rides);
  assert.equal(JSON.stringify(ai.fixed),before);
  assert.equal(ai.stolen,undefined);
  assert.equal(buses.crossing,null);
});

test('finishing a step onto the kerb stays on the pavement after the bus disappears',()=>{
  const ctx=context(), {car,ai,key}=bus(ctx), rides=makeRides(ctx);
  assert.equal(rides.board(key),'');
  completeWalk(rides);
  car.z=-18; ai.atStop=1;
  rides.step(.05);
  for(let i=0;i<60 && !rides.current?.walk?.kerb;i++) rides.step(.05);
  const walk=rides.current.walk;
  assert.ok(walk.kerb);
  ctx.cityLife.buses.traffic.cars.clear();
  car.speed=3; car.z=-20;
  const z=ctx.player.pos.z;
  rides.step(.05);
  assert.equal(ctx.player.pos.z,z);
  completeWalk(rides);
  assert.equal(rides.current,null);
  assert.equal(ctx.player.pos.z,walk.spot.z);
});

test('tram carries the rider between stops without taking the wheel, then auto-exits',()=>{
  const ctx=context(), rides=makeRides(ctx);
  const line=buildTramLine({legs:[[0,0,0,0,-200,0,-200]],stops:[
    ['A',3,0,0,3,-4],['B',3,0,-20,3,-24],['C',3,0,-40,3,-44],
  ]},{id:50,m:2,p:[1],s:[0,1,2],sd:[0,20,40],ref:'5'});
  const tr={key:'tram:50:0',line,i:0,x:0,z:0,k:0,kind:0,v:0,delay:0,stop:true,sr:0};
  const trams=ctx.cityLife.trams={list:[tr],live:new Map([[tr.key,tr]]),routes:new Map([[line.id,{line}]]),
    now:()=>departOf(line,0)+line.N[tr.i]+1,yAt:()=>2};
  ctx.player.pos=platform(ctx,line,0);
  tr.hidden=true;
  assert.ok(rides.board(tr.key));
  tr.hidden=false;
  assert.equal(rides.board(tr.key,2),'');
  tr.stop=false; tr.sr=10; tr.v=6;
  rides.step(.05);
  assert.equal(rides.current.next,1);
  assert.ok(rides.choose(1));
  tr.i=1; tr.stop=true; tr.sr=20; tr.v=0;
  rides.step(.05);
  assert.equal(rides.current,null);
  assert.equal(ctx.player.pos.z,-24);
  assert.equal(trams.live.get(tr.key),tr);
});

test('Premium checks current source, scoped favourites, renewal, navigation and travel delegation',async t=>{
  const ctx=context(), {line}=bus(ctx), mem=new Map(), trips=[];
  const a=stopId(line,1), b=stopId(line,3);
  const storage=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:k=>mem.get(k)??null,setItem:(k,v)=>mem.set(k,v),
  }});
  const off=bindJourney({request(target){trips.push(target);return true;},dispose(){}});
  t.after(async()=>{
    off();
    await bindPremiumAccount(null,false);
    if (storage) Object.defineProperty(globalThis,'localStorage',storage);
    else delete globalThis.localStorage;
  });
  const act=phoneActions(ctx);
  await bindPremiumAccount(null,false);
  for (const type of ['favorite','navigate','trip']) await act(type,b,null,a);
  assert.equal(mem.size+trips.length+ctx.pins.length,0);
  t.mock.method(globalThis,'fetch',async(url)=>{
    assert.equal(url,'/account/premium/status');
    return Response.json({uid:'rider',active:true,mode:'test',plan:'monthly',serverTime:Date.now(),expiresAt:Date.now()+60000});
  });
  await bindPremiumAccount('rider',true);
  assert.ok(hasPremium());
  await act('favorite',b,null,a);
  assert.deepEqual(favourites(ctx),[[a,b]]);
  ctx.profileKey=()=>'slot2';
  await act('favorite',b,null,a);
  assert.deepEqual(favourites(ctx),[]);
  ctx.profileKey=()=>'slot1';
  ctx.regionId=()=>'mahe';
  assert.deepEqual(favourites(ctx),[]);
  ctx.regionId=()=>'cz';
  await act('navigate',b);
  assert.deepEqual(ctx.pins,[[3,-41]]);
  ctx.net={};
  await act('trip',b);
  ctx.net=null; ctx.isBusy=()=>true;
  await act('trip',b);
  ctx.isBusy=()=>false;
  assert.equal(trips.length,0);
  await act('trip',b);
  assert.deepEqual(trips,[transitDestination(ctx,b)]);
  assert.deepEqual(ctx.player.pos,{x:3,z:-5});
  await bindPremiumAccount(null,false);
  assert.deepEqual(favourites(ctx),[]);
  await act('favorite',b,null,a);
  await act('trip',b);
  assert.equal(trips.length,1);
  await bindPremiumAccount('rider',true);
  assert.deepEqual(favourites(ctx),[[a,b]]);
  await act('favorite',b,null,a);
  assert.deepEqual(favourites(ctx),[]);
});

test('the first E works without opening the phone and never follows a departing bus',async()=>{
  for (const leaving of [true,false]) {
    const ctx=context(), {ai,car,key}=bus(ctx);
    ctx.phoneHome={registerApp:()=>()=>{}};
    ctx.player.pos={x:2.7,z:2.21};
    ai.standT=.1;
    const instance=install(ctx);
    const action=ctx.cityLife.busDoor;
    assert.equal(action.offer().key,key);
    assert.equal(action.use(),true);
    assert.equal(action.use(),true);
    if (leaving) { ai.atStop=-1; car.speed=3; }
    await import('../js/premium/transit/ride.js');
    await new Promise(resolve=>setImmediate(resolve));
    if (leaving) assert.ok(!ctx.player.transitRide);
    else {
      assert.equal(ctx.player.transitRide.walk.name,'rear');
      assert.equal(ctx.player.transitRide.key,key);
    }
    instance.dispose();
    assert.equal(ctx.cityLife.busDoor,undefined);
  }
});

test('app registration is lightweight and disposed with the world',()=>{
  const ctx=context();
  let app;
  ctx.phoneHome={registerApp:a=>{app=a;return ()=>app=null;}};
  const instance=install(ctx);
  assert.equal(app.id,'transit');
  assert.equal(app.title,'MHD');
  instance.step(.05);
  instance.dispose();
  assert.equal(app,null);
});
