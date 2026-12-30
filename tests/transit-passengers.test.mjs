import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeMap } from '../js/mapcodec.js';

register(new URL('./three-alias.mjs',import.meta.url));
const { Group, Scene, Vector3 }=await import('three');
const { installDummies }=await import('../js/characters/dummy.js');
const { Traffic }=await import('../js/traffic.js');
const { Pedestrians }=await import('../js/pedestrians.js');
const { wireCityLife }=await import('../js/citylife.js');
const { Chatter }=await import('../js/chatter.js');
const { door, distance, platform, waitingPlace }=await import('../js/transit/platform.js');
const { mapShelters }=await import('../js/stop-shelters/map.js');
const { CALL_ENTRY_ONLY, CALL_EXIT_ONLY }=await import('../js/tiledata.js');
const { SITE, hash32 }=await import('../js/crowdsites.js');
const { DW }=await import('../js/dwell.js');
installDummies();
const T=17899320;
const dt=.05;
function fixture({shelter=true,trolley=false,flags=[0,CALL_ENTRY_ONLY,0]}={}) {
  const scene=new Scene(), pos={x:7,z:2};
  const roads=[{t:'primary',d:1,w:8,_id:1,p:[[0,100],[0,-100]]}];
  const cell={roads,buildings:[],furniture:shelter ? [{k:'shelter',a:270,p:[[7.6,1]]}] : []};
  const city={roads,pois:[{t:'bus_stop',p:[6,0]}],chunkIndex:new Map([['0,0',cell]])};
  const peds=new Pedestrians(scene,city);
  let now=T;
  const traffic={cars:new Set(),standingAt:Traffic.prototype.standingAt};
  const {buses,passengers}=wireCityLife({city,peds,traffic});
  assert.equal(peds.busPassengers,passengers);
  buses.clock=buses.real.clock=()=>now;
  const stops=[{x:6,z:60},...flags.map((f,i)=>({x:6,z:-40*i,f}))];
  const line={id:81,ref:'16',stops,headway:900,N:[0,50,100,150],phase:(T-20)/900-19888,trolley};
  buses.real._byStop.set('60,0',[{line,i:1}]);
  const key='bus:81:19888';
  const chatter=passengers.chatter=new Chatter(null,{peds});
  function bus(k=key,tag=line) {
    const mesh=new Group();
    const body=mesh.userData.body=new Group();
    mesh.add(body);
    scene.add(mesh);
    const car={mesh,kind:trolley?'trolleybus':'bus',len:trolley?12.2:11,wid:2.5,
      x:2,y:0,z:trolley?6.8:6.2,speed:0,heading:0,seats:['driver','player']};
    const calls=tag.stops.slice(1).map((s,i)=>({...s,arc:i*40+10}));
    car.ai={car,atStop:0,stand:0,standT:.7,sR:10,stops:calls,
      fixed:{key:k,tag,seed:123,startCall:1,stops:calls}};
    traffic.cars.add(car);
    return car;
  }
  function tick(sec=dt) {
    for(let i=0;i<Math.round(sec/dt);i++) {
      now+=dt;
      for(const car of traffic.cars) car.mesh.position.set(car.x,car.y,car.z);
      passengers.update(dt,pos);
      chatter._step(dt);
      chatter._reactCd-=dt;
      chatter._t+=dt;
    }
  }
  return {scene,pos,peds,passengers,buses,traffic,chatter,bus,tick,line,key,jump:t=>now+=t};
}

test('one citizen waits on the actual slats, puts away phone/watch, takes the correct trip and leaves by its middle door',()=>{
  const {key,peds,passengers:sys,bus,tick,chatter,scene,line,pos}=fixture();
  tick();
  const p=sys.people[0], mesh=p.mesh;
  assert.equal(p.key,key);
  assert.equal(p.i,1);
  assert.equal(p.exit,3,'skip entry-only stop');
  assert.equal(p.sit,1);
  assert.ok(Math.abs(p.x-7.51)<1e-5 && Math.abs(p.z-1)<1e-5);
  const kinds=new Set();
  for(let i=0;i<29;i++) {tick(1);kinds.add(p.outdoorEdit?.kind);}
  assert.ok(kinds.has('phone') && kinds.has('wait'));
  assert.equal(sys.people.length,1);
  const car=bus();
  const before=JSON.stringify(car.ai.fixed);
  tick(.25);
  assert.ok(p.sit>0 && p.sit<1);
  assert.equal(sys.actions.active.has(p),false);
  assert.ok(chatter._live.some(u=>u.ped===p && u.id.startsWith('bus_')));
  tick(.6);
  assert.equal(p.state,'board');
  let last;
  for(let i=0;i<85 && p.state==='board';i++) {last={x:p.x,z:p.z};tick();}
  assert.equal(p.state,'ride');
  assert.ok(distance(last,door(car,'front'))<.41);
  assert.equal(mesh.parent,car.mesh.userData.body);
  assert.equal(mesh.userData.transitDeck,true);
  assert.ok(!chatter._live.some(u=>u.ped===p));
  tick(6);
  assert.equal(p.sit,1);
  assert.deepEqual(car.seats,['driver','player']);
  assert.equal(JSON.stringify(car.ai.fixed),before);
  assert.equal(sys.people.filter(q=>q.pid===p.pid).length,1);
  car.ai.atStop=-1;car.ai.stand=1;car.speed=5;
  pos.x+=220;
  car.z-=40;tick(.4);
  assert.ok(sys.people.includes(p),'keep a rider while the same physical bus is still streamed');
  pos.x-=220;
  assert.ok(Math.abs(mesh.getWorldPosition(new Vector3()).z-car.z)<3);
  car.ai.atStop=1;car.ai.sR=50;car.speed=0;tick(5);
  assert.equal(p.state,'ride','entry-only stop');
  car.ai.stand=2;car.ai.sR=79;car.ai.atStop=-1;car.speed=4;car.z-=35;tick(4);
  assert.equal(p.state,'ride','never alight by timetable while still moving');
  car.ai.atStop=2;car.ai.sR=90;car.speed=0;car.z-=5;
  car.ai.standT=.1;tick();
  assert.equal(p.state,'ride','wait for the panels to open');
  car.ai.standT=.7;tick();
  assert.equal(p.state,'exit');
  assert.equal(mesh.parent,scene);
  assert.ok(distance(p,door(car,'mid'))<.5);
  tick(3);
  assert.equal(p.state,'leave');
  assert.equal(mesh.userData.transitDeck,false);
  assert.equal(p.mesh,mesh);
  assert.equal(p.line,line);
  assert.ok(!peds.drive.on(p.x,p.z));
  sys.dispose();
  assert.equal(mesh.parent,null);
  assert.equal(sys.actions.active.size,0);
});

test('same number or earlier run is not the booked bus, and a missed boarding never teleports',()=>{
  const {passengers:sys,bus,tick,chatter,traffic,line}=fixture({shelter:false});
  tick(1);
  const p=sys.people[0];
  const wrong=bus('bus:82:19888',{...line,id:82});
  const early=bus('bus:81:19887');
  tick(.3);
  assert.equal(p.state,'wait');
  assert.equal(chatter._live.filter(u=>u.id==='bus_other').length,1);
  traffic.cars.delete(wrong);
  traffic.cars.delete(early);
  const car=bus();
  car.ai.standT=4.7;tick(.3);
  assert.equal(p.state,'wait');
  car.ai.standT=0;tick(.45);
  assert.equal(p.state,'board');
  car.ai.atStop=-1;car.speed=2;
  tick();
  assert.equal(p.state,'return');
  tick(2);
  assert.equal(p.state,'wait');
  assert.equal(p.mesh.visible,true);
  car.ai.stolen=1;car.ai.atStop=0;car.speed=0;tick(1);
  assert.equal(p.state,'wait');
  sys.dispose();
});

test('no departure at an exit-only call, terminus or a stop followed solely by entry-only calls',()=>{
  for(const flags of [[CALL_EXIT_ONLY,0],[0],[0,CALL_ENTRY_ONLY]]) {
    const {passengers:sys,tick,bus}=fixture({flags});
    tick(1);
    assert.equal(sys.people.length,0);
    bus();tick(2);
    assert.ok(!sys.people.some(p=>p.state==='wait'||p.state==='board'));
    sys.dispose();
  }
});

test('a pole occupies a waiting spot and a blocked exit is never used',()=>{
  const {peds,passengers:sys,bus,tick}=fixture({shelter:false});
  const stop=platform(peds,{x:6,z:0});
  const pole=waitingPlace(peds,stop,false,[]);
  sys.world={collide:q=>distance(q,pole)<.5 || q.z<-30};
  tick();
  const p=sys.people[0];
  assert.ok(distance(p,pole)>.5);
  const car=bus();
  tick(6);
  assert.equal(p.state,'ride');
  Object.assign(car,{z:-74});
  Object.assign(car.ai,{stand:2,atStop:2,sR:90});
  tick(4);
  assert.equal(p.state,'ride');
  sys.world.collide=()=>false;
  tick(.6);
  assert.equal(p.state,'exit');
  sys.dispose();
});

test('a later trip does not refill a visible bench, and crowd shutdown releases the rider',()=>{
  const {peds,passengers:sys,bus,tick,line,buses}=fixture();
  tick();
  const actor=sys.people[0];
  const car=bus();
  tick(6);
  assert.equal(actor.state,'ride');
  const next={...line,id:82};
  buses.real._byStop.get('60,0').push({line:next,i:1});
  tick(1);
  assert.equal(sys.people.length,1);
  peds.max=0;tick();
  assert.equal(sys.people.length,0);
  assert.equal(actor.mesh.parent,null);
  assert.equal(car.mesh.userData.body.children.length,0);
});

test('street itineraries leave the bus queue to transit and still find a tram',()=>{
  const {peds}=fixture();
  const r={p:[[-15,6],[20,6]],_pedCum:[0,35],_plen:35};
  peds.sites.add(SITE.STOP,9,6,null,{tram:true,spot:{x:9,z:6}});
  const found=peds._stopsBeside({span:35,lo:0,cross:[],steps:[{r,off:0,dir:1,base:0,len:35}]});
  assert.deepEqual(found.filter(s=>s.kind===DW.STOP).map(s=>s.site.tram),[true]);
});

test('trolleybus has its own door anchors, no duplicate on a repeated call or mesh replacement',()=>{
  const {passengers:sys,tick,bus,key,traffic,line,jump}=fixture({shelter:false,trolley:true});
  tick(1);
  const p=sys.people[0];
  const car=bus();
  assert.ok(Math.abs(door(car,'front').z-1.68)<1e-6);
  assert.ok(Math.abs(door(car,'mid').z-6.8)<1e-6);
  car.ai.fixed.startCall=2;
  car.ai.stops.pop();
  line.stops[2]={...line.stops[1]};
  tick(.3);
  assert.ok(p.state!=='board' && p.state!=='ride');
  sys.dispose();
  traffic.cars.clear();
  line.stops[2]={x:6,z:-40};
  tick(.5);
  const q=sys.people[0];
  const next=bus(key);
  tick(4);
  assert.equal(q.state,'ride');
  traffic.cars.delete(next);
  const replacement=bus();
  tick(2);
  assert.equal(q.mesh.parent,replacement.mesh.userData.body);
  assert.equal(sys.people.filter(o=>o.key===key).length,1);
  jump(60);tick();
  assert.equal(q.mesh.parent,null);
  sys.dispose();
});

const read=(dir,id)=>decodeMap(gunzipSync(readFileSync(new URL('../public/data/regions/cz/'+dir+'/'+id+'.atc',import.meta.url))));
test('real Pardubice platform, served line direction, unchanged ETA and surveyed bench',()=>{
  const tile=read('tiles','0_-1');
  mapShelters(tile,tile.buildings,1e8);
  const cell={buildings:tile.buildings.filter(b=>b._stopShelter?.square),furniture:[]};
  const pois=tile.pois.filter(p=>p.t==='bus_stop' && p.p[0]===974.5 && p.p[1]===-638.1);
  const city={roads:tile.roads.filter(r=>r.d),pois,
    chunkIndex:new Map([['8,-6',cell]])};
  const peds=new Pedestrians(new Scene(),city);
  const {buses,passengers}=wireCityLife({city,peds,traffic:{cars:new Set()}});
  const files=['0_-1','-1_-1','0_0','-1_0'];
  for(const id of files) buses.real.addFile(id,read('routes',id));
  const stop={x:974.5,z:-638.1}, calls=[];
  const eta=buses.real.eta(stop.x,stop.z,T);
  assert.equal(buses.eta(stop.x,stop.z,T,calls),eta);
  assert.ok(calls.some(c=>c.line.id===3839845 && c.i===3 && c.line.ref==='16'));
  assert.ok(calls.every(c=>buses.real.runs(c.line,Number(c.key.split(':')[2]))));
  const place=waitingPlace(peds,platform(peds,stop),true,[]);
  assert.ok(place.height>0, JSON.stringify({place,site:platform(peds,stop),s:cell.buildings.map(b=>b._stopShelter)}));
  buses.clock=()=>eta-2;
  passengers.update(dt,stop);
  assert.ok(passengers.people.some(p=>p.due===eta));
  passengers.dispose();
});

test('line 16 in live Traffic, from Masarykovo náměstí to Zimní stadion with no forced door or passenger events',async()=>{
  const {stubVehicles}=await import('./flow-harness.mjs');
  const vehicles=stubVehicles(), scene=new Scene();
  const add=vehicles.add.bind(vehicles);
  vehicles.add=(...args)=>{
    const car=add(...args);
    car.mesh=new Group();
    return car;
  };
  const tile=read('tiles','0_-1');
  mapShelters(tile,tile.buildings,1e8);
  const roads=tile.roads.filter(r=>r.d && r.p.some(([x,z])=>x>200 && x<2200 && z>-1550 && z<0));
  roads.forEach((r,i)=>r._id=i+1);
  const pois=tile.pois.filter(p=>p.t==='bus_stop' && p.p[0]===974.5 && p.p[1]===-638.1);
  const cell={buildings:tile.buildings.filter(b=>b._stopShelter?.square),furniture:[]};
  const city={roads,pois,signals:[],chunkIndex:new Map([['8,-6',cell]])};
  const traffic=new Traffic(city,vehicles),peds=new Pedestrians(scene,city);
  const life=wireCityLife({city,peds,traffic});
  const {buses,passengers}=life;
  const file=read('routes','0_-1');
  buses.real.addFile('0_-1',{...file,routes:file.routes.filter(r=>r.id===3839845)});
  const line=buses.real.lines[0];
  assert.equal(line.ref,'16');
  let k=Math.floor(T/line.headway);
  while (!buses.real.runs(line,k) || (hash32(line.id,3,k,0xabc)>>>0)%3) k++;
  const key='bus:'+line.id+':'+k;
  let now=buses.real.depart(line,k)+line.N[3];
  buses.clock=traffic.clock=()=>now;
  const pos={x:1060,z:-510},states=[];
  let p;
  for(let n=0;n<2400;n++) {
    now+=dt;
    traffic.update(dt,pos,null);
    life.update(dt,pos,.5);
    const car=traffic._pool.get(key)?.car;
    if (car) Object.assign(pos,{x:car.x+18,z:car.z+18});
    p??=passengers.people.find(q=>q.key===key && q.i===3 && q.platform);
    if (!p || p.state===states.at(-1)) continue;
    assert.ok(passengers.people.includes(p));
    states.push(p.state);
    if (p.state==='ride') assert.equal(p.mesh.parent,car.mesh);
    if (p.state==='exit') {
      assert.equal(car.ai.atStop,1);
      assert.equal(p.mesh.parent,scene);
      assert.equal(p.line.stops[p.exit].n,'Zimní stadion');
    }
    if (p.state==='leave') break;
  }
  assert.deepEqual(states,['wait','board','ride','exit','leave']);
  passengers.dispose();
});
