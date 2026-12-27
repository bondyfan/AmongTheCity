import {test} from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import {writeFileSync} from 'node:fs';
import {join as pathFor} from 'node:path';
import './car-canvas.mjs';
import {Room} from '../server-city/room.js';
import {LIMITS} from '../server-city/protocol.js';
import {RoomChanges} from '../js/room-changes.js';
import {StreetRoom, streetFrame, readStreet} from '../js/streetroom.js';

register(new URL('./three-alias.mjs',import.meta.url));
const {Scene}=await import('three');
const {Vehicles}=await import('../js/vehicles.js');
const {Traffic,pedalTrapped}=await import('../js/traffic.js');
const {RoomCars}=await import('../js/room-cars.js');
const {driverOf}=await import('../js/shot-driver.js');

const pos={x:10,y:0,z:0};
const people={peds:[]};
const peer=(uid,joined,x=10)=>({uid,...pos,x,state:{joined,sync:1}});
const crowd=n=>({peds:Array.from({length:n},(_,i)=>({...pos,x:10+i/10,
  state:'walk',sch:{key:'0,0/'+i,gen:2},speed:1,heading:1,rush:0}))});
const packetSize=ev=>Buffer.byteLength(JSON.stringify({t:'event',ev:{...ev,rg:'be-liege'}}));
const pose=c=>c ? [c.ai.trip,c.x,c.z,c.speed,c.damage??0,c.driver?.hp??100,!!c.ai.wreck,c.blink??0] : null;
function save(name,rows) {
  if (process.env.QUEUE_TRACE_DIR)
    writeFileSync(pathFor(process.env.QUEUE_TRACE_DIR,name+'.json'),JSON.stringify({
      columns:['ms','trip','source','peer'],car:['trip','x','z','m/s','damage','hp','wreck','blink'],rows
    },null,2));
}

test('a remote oldest player cannot mask the source on this street',()=>{
  const a=new StreetRoom(), b=new StreetRoom(), far=peer('c',1,330);
  const net=(uid,joined,r)=>({uid,net:{joined},remotes:new Map([['c',far],[r.uid,r]])});
  a.begin(net('a',2,peer('b',3,13)),pos,10);
  b.begin(net('b',3,peer('a',2)),{...pos,x:13},10);
  console.log('sources',a.source,b.source,'publisher',a.publish);
  assert.equal(a.source,null);
  assert.equal(b.source,'a');
  assert.equal(a.publish,true);
});

test('a slow first pong cannot make current traffic look a second into the future',async t=>{
  t.mock.timers.enable({apis:['Date'],now:100000});
  t.mock.method(performance,'now',()=>Date.now());
  const c=await import('../js/worldclock.js?queueClock');
  // The server replied immediately, but the client was blocked loading
  // the city for the whole round trip. A 2 s RTT puts it 1 s behind.
  c.setEpoch(Date.now()-2000,2000);
  const room=new StreetRoom();
  let probes=0;
  const net={net:{joined:1,_pingOnce(){probes++;c.setEpoch(Date.now()-5,10);}},remotes:new Map()};
  const frame=()=>streetFrame(pos,{cars:[]},people,null,Date.now()/1000);
  assert.equal(readStreet(frame(),pos,c.nowMs()/1000),null);
  for(let i=0;i<80;i++) {
    room.begin(net,pos,c.nowMs()/1000);
    t.mock.timers.tick(100);
  }
  assert.ok(readStreet(frame(),pos,c.nowMs()/1000));
  assert.ok(Math.abs(c.nowMs()-Date.now())<1);
  assert.equal(probes,2);
  net.net.joined++;
  room.begin(net,pos,c.nowMs()/1000);
  assert.equal(probes,3);
});

test('a crowded station cannot truncate the queue or claim the omitted area',()=>{
  const cars=Array.from({length:12},(_,i)=>({x:12,y:0,z:40+i*7,speed:0,heading:0,
    ai:{key:'0,0/'+i,gen:1,sR:5,wreck:i<2,shotQueue:i>=2}}));
  const packet=streetFrame(pos,{cars},crowd(215),null,100);
  const frame=readStreet(packet,pos,100);
  console.log('dense queue',frame.trips.size,'of',cars.length,'rows',packet.rows.length,'radius',frame.radius);
  assert.equal(frame.trips.size,cars.length);
  assert.ok(frame.radius<22);
  assert.ok(packet.rows.length<=192 && packetSize(packet)<LIMITS.street);
});

test('a packed street stays below the relay byte ceiling including auxiliary fields',()=>{
  const cars=Array.from({length:192},(_,i)=>({x:123,y:209,z:126,speed:12,heading:1,blink:1,
    ai:{key:'-343,119/'+(10000+i)+'#g123456',gen:123456,sR:1000,wreck:1}}));
  const room=new StreetRoom();
  room.publish=true;
  let sent;
  room.end({net:{sendEvent:f=>sent=f}},pos,{cars,now:()=>100},people);
  console.log('peak bytes',packetSize(sent),'rows',sent.rows.length);
  assert.ok(packetSize(sent)<=LIMITS.street && sent.rows.length>90);
  assert.ok(sent.radius<175);
  assert.equal(readStreet(sent,pos,100).trips.size,sent.rows.length);
});

// Drive the real relay at controlled times. Every receiver has its own Traffic,
// fleet, finite queue of packets and RoomChanges. No shared car references.
function street(t) {
  t.mock.timers.enable({apis:['Date'],now:100000});
  t.mock.method(performance,'now',()=>Date.now());
  const relay=new Room('relaxed','relaxed',1);
  let time=100;
  const clients=new Map();
  function join(uid,joined,x,dir,delay=0) {
    const roads=[{t:'primary',w:9,d:1,v:50,p:[[0,220],[0,-500]]}];
    const traffic=new Traffic({roads,signals:[],onTileLoaded(){}},new Vehicles(new Scene()));
    const street=traffic.street=new StreetRoom();
    const packets=[],sent=[],here={...pos,x};
    const net={uid,remotes:new Map(),net:{joined,sendEvent(ev,to) {
      sent.push(structuredClone(ev));
      assert.ok(packetSize(ev)<=(ev.type==='street'?LIMITS.street:LIMITS.event));
      relay.onEvent(uid,JSON.parse(JSON.stringify(ev)),to);
    }}};
    const ws={readyState:1,player:{world:'relaxed'},send(data) {
      const ev=JSON.parse(data).ev;
      if (ev) packets.push({ev,due:time+delay});
    }};
    const changes=new RoomChanges(net);
    const room=new RoomCars(changes,{traffic,game:{},player:{pos:here},parked:[],ghosts:{proxies:()=>[]}});
    const edge=traffic.edges.find(e=>e.fdz<0);
    traffic.clock=()=>time;
    traffic.setViewer({...here,dirX:dir,dirZ:0,fovRad:1.19,aspect:1.5,fogFar:634});
    const trips=new Map();
    function add(i,z,v=8,attach=true) {
      const startS=220-z, key='0,0/'+i;
      let seed=100+i;
      while(pedalTrapped(seed,0)) seed++;
      const p=traffic.addFixed({key,seed,kind:'fabia',t0:time,tEnd:time+200,vK:1,
        route:[{e:edge,base:-startS,turnIn:0,turnOut:0}],startS,len:edge.len-startS,stops:[]});
      p.stops=null;
      trips.set(i,key+'#g0');
      if (attach) {
        traffic._attach(p,time,traffic._nomPose(p,time),{});
        p.body.speed=p.car.speed=v;
      }
    }
    function deliver(ev) {
      if (ev.type==='street') street.receive(ev,net,time);
      else changes.receive(ev);
    }
    function tick(dt) {
      street.begin(net,here,time);
      while(packets[0]?.due<=time+1e-8) deliver(packets.shift().ev);
      traffic.actors=[here,...net.remotes.values()];
      traffic.watchers=[...net.remotes.values()];
      traffic.update(dt,here,null);
      changes.tick();
      room.tick(dt);
      street.end(net,here,traffic,people);
    }
    const car=i=>traffic._liveTrips.get(trips.get(i))?.car;
    function fire(i) {
      const c=car(i);
      assert.ok(c && traffic.drivers.hurt(driverOf(c),{dmg:100}));
      c.damage=.3;
      room.damage(c);
    }
    const client={uid,joined,here,traffic,street,net,add,car,fire,tick,deliver,sent,packets,changes,trips};
    relay.restore(uid,ws,here,joined,!clients.size);
    for(const other of clients.values()) {
      net.remotes.set(other.uid,peer(other.uid,other.joined,other.here.x));
      other.net.remotes.set(uid,peer(uid,joined,x));
    }
    clients.set(uid,client);
    return client;
  }
  function leave(uid) {
    relay.remove(uid);
    clients.delete(uid);
    for(const c of clients.values()) c.net.remotes.delete(uid);
  }
  function advance(s) {
    time=100+s;
    t.mock.timers.setTime(Math.round(time*1000));
  }
  return {join,leave,advance};
}

test('a shot on the second client reaches the source even if the body was not attached yet',t=>{
  const {join,advance}=street(t);
  const a=join('a',1,10,1),b=join('b',2,13,-1);
  a.add(0,0,0,false);
  b.add(0,0,0);
  b.fire(0);
  for(let k=0;k<=40;k++) {
    advance(k/20);
    a.tick(.05); b.tick(.05);
  }
  console.log('missing body', [a,b].map(c=>[c.car(0)?.driver?.hp??null,c.changes.rows.get('driver|t:0,0/0#g0')?.[4][0]]));
  for (const c of [a,b]) assert.ok(c.car(0)?.driver?.dead && c.car(0).ai.wreck);
});

test('a late lethal hit keeps the actual sender even when an earlier wound wins the revision',t=>{
  const {join,advance}=street(t);
  const a=join('a',1,10,1),b=join('b',2,13,-1);
  a.add(0,0,0,false); b.add(0,0,0);
  const id='t:'+b.trips.get(0);
  a.changes.accept(['driver',id,12,'a',[55]],true);
  b.fire(0);
  b.tick(.05);
  for (const {ev} of a.packets.splice(0)) a.deliver(ev);
  a.deliver({type:'change',from:'c',row:['driver',id,15,'c',[35]]});
  assert.equal(a.street.missing.get(b.trips.get(0))?.from,'b');
  advance(.05);
  a.tick(.05);
  assert.ok(a.car(0)?.driver.dead && a.car(0).ai.wreck);
  assert.equal(a.car(0).driver.gasTime,0);
});

test('death, delayed health and a reattached wreck agree before the next physical step',t=>{
  const {join,advance}=street(t);
  const a=join('a',1,10,1),b=join('b',2,13,-1);
  for(const c of [a,b]) { c.add(0,0,0); c.add(1,14,4); }
  a.fire(0);
  a.tick(.05);
  const old=b.packets.splice(0).map(p=>p.ev);
  b.street.begin(b.net,b.here,100);
  b.deliver(old.find(e=>e.type==='street'));
  b.tick(.05);
  console.log('before ledger',b.car(0)?.driver?.hp,b.car(0)?.ai.wreck);
  assert.equal(b.car(0).driver?.hp,0);
  for (const e of old) { b.deliver(e); b.deliver(e); }
  const gone=b.car(0).ai;
  b.traffic._detach(gone);
  b.traffic._ghosts.delete(gone);
  b.add(0,0,0,false);
  advance(.3);
  a.tick(.05); b.tick(.05);
  assert.equal(b.car(0)?.driver?.hp,0);
  assert.equal(b.car(0)?.driver.gasTime,0);
  assert.equal(b.car(0)?.damage,.3);
  assert.equal(b.sent.filter(e=>e.type==='change').length,0);
});

for(const firstShoots of [false,true]) test('queue with opposite views, 20/60 Hz and 100 ms delay, shooter '+(firstShoots?'first':'second'),t=>{
  const {join,advance,leave}=street(t);
  const a=join('a',1,10,1,.1), b=join('b',2,13,-1,.1);
  const shooter=firstShoots?a:b;
  const trace=[];
  function seed(c,attached=true) {
    for(let i=0;i<6;i++) c.add(i,[0,16,36,55,77,102][i],i<2?0:8,attached);
  }
  seed(a); seed(b);
  let samples=0,missing=0,bad=0, maxDist=0,maxSpeed=0,stopped=0,passing=0,cleared=0;
  let clients=[a,b];
  function sample() {
    const [host,guest]=clients;
    if(guest.trips.size!==host.trips.size) throw Error('different fixture schedules');
    for(const [k,id] of host.trips) {
      const c=host.car(k), d=guest.car(k);
      trace.push([Date.now()-100000,id,pose(c),pose(d)]);
      samples++;
      if(!c || !d || c.ai.trip!==id || d.ai.trip!==id) { missing++;continue; }
      if(!!c.driver?.dead!==!!d.driver?.dead || !!c.ai.wreck!==!!d.ai.wreck ||
         Math.abs((c.damage||0)-(d.damage||0))>.002) bad++;
      maxDist=Math.max(maxDist,Math.hypot(c.x-d.x,c.z-d.z));
      maxSpeed=Math.max(maxSpeed,Math.abs(c.speed-d.speed));
      if(k<2) continue;
      if(Math.max(Math.abs(c.speed),Math.abs(d.speed))<.25) stopped++;
      if(Math.max(c.x,d.x)<.8 && Math.abs(c.z)<30) passing++;
      if(Math.max(c.z,d.z)<-10) cleared++;
    }
  }
  for(let step=0;step<=60*24;step++) {
    advance(step/60);
    if(step===30) {
      shooter.fire(0); shooter.fire(1);
      const older=shooter.sent.filter(e=>e.row?.[0]==='driver');
      for(const event of older) shooter.net.net.sendEvent(event);
    }
    if(step===60*4) for(const c of clients) c.add(6,122,10);
    if(step===60*11) {leave(a.uid);clients=[b];}
    if(step===60*12) {
      const returned=join('a',3,10,1,.1);
      seed(returned,false); returned.add(6,122,10,false);
      clients.push(returned);
    }
    for (const c of clients) {
      if(c.uid==='a' && step%3===0) c.tick(.05);
      if(c.uid==='b') c.tick(1/60);
    }
    if(step%15===0 && step>=90 && (step<60*11 || step>=60*13)) sample();
  }
  console.log('queue metrics',JSON.stringify({firstShoots,samples,missing,bad,maxDist,maxSpeed,stopped,passing,cleared}));
  save(firstShoots?'shooter-first':'observer-first',trace);
  assert.equal(missing,0);
  assert.equal(bad,0);
  assert.ok(stopped>0);
  assert.ok(maxDist<3 && maxSpeed<5);
});

test('handover during an active bypass, tail moves past the wreck in the same lane',t=>{
  const {join,advance,leave}=street(t);
  const a=join('a',1,10,1,.08), b=join('b',2,13,-1,.08);
  const trace=[];
  const seed=(c,attach)=>{
    c.add(1,40,10,attach);
    c.add(2,84,10,attach);
    c.add(0,0,0,attach);
  };
  seed(a,true); seed(b,true);
  a.fire(0);
  let move,returning,shared,passed=0,maxDist=0,maxSpeed=0,stopped=0,rows=0;
  for(let step=0;step<48*60;step++) {
    advance(step/60);
    if(!move && !(step%3)) a.tick(.05);
    b.tick(1/60);
    if (!move && b.car(1)?.x<.95 && b.car(1).z>0 && a.car(1).ai.pass?.moving) {
      move=step; shared=b.car(1).ai.pass?.hull===b.car(0);
      leave(a.uid);
    }
    if(move && step===move+45) {
      returning=join('a',3,10,1,.08);
      seed(returning,false);
    }
    if(returning && !(step%3)) returning.tick(.05);
    if(step%15 || step<60 || (move && step<move+120)) continue;
    const c=returning??a;
    for(const i of [0,1,2]) {
      const first=b.car(i), second=c.car(i);
      trace.push([Date.now()-100000,b.trips.get(i),pose(returning?first:second),pose(returning?second:first)]);
      assert.ok(first && second);
      rows++;
      assert.equal(first.ai.trip,second.ai.trip);
      assert.equal(first.driver?.hp,second.driver?.hp);
      assert.equal(!!first.ai.wreck,!!second.ai.wreck);
      assert.ok(Math.abs((first.damage||0)-(second.damage||0))<.002,JSON.stringify([step,i,first.damage,second.damage,c.changes.rows.get("parts|t:"+first.ai.trip)]));
      maxDist=Math.max(maxDist,Math.hypot(first.x-second.x,first.z-second.z));
      maxSpeed=Math.max(maxSpeed,Math.abs(first.speed-second.speed));
      if(i && Math.max(first.speed,second.speed)<.15) stopped++;
    }
    passed=[1,2].filter(i=>Math.max(c.car(i).z,b.car(i).z)<-25).length;
    if (passed===2) break;
  }
  console.log('queue bypass',JSON.stringify({move,shared,passed,rows,stopped,maxDist,maxSpeed}));
  save('bypass',trace);
  assert.ok(shared && move && stopped && passed===2 && maxDist<2 && maxSpeed<4);
});

test('late history is settled, old motion and other generations cannot rewind the wreck',t=>{
  const {join,advance}=street(t);
  const a=join('a',1,10,1),b=join('b',2,13,-1);
  a.add(0,0,0); b.add(0,0,0);
  a.tick(.05); b.tick(.05);
  const early=a.sent.find(e=>e.type==='street'),id='t:'+b.car(0).ai.trip;
  while(!pedalTrapped(b.car(0).ai.seed,0)) b.car(0).ai.seed++;
  b.changes.asked='a';
  b.deliver({type:'changes',from:'a',rows:[['driver',id,7,'a',[0]]]});
  assert.equal(b.car(0).driver.gasTime,0);
  b.deliver({type:'change',from:'a',row:['driver',id,6,'a',[70]]});
  assert.equal(b.car(0).driver.hp,0);
  a.fire(0);
  advance(.25); a.tick(.05); b.tick(.05);
  const motion=b.car(0).ai.motion;
  assert.equal(motion.hp,0);
  b.deliver({...early,from:'a'});
  b.deliver({...early,from:'a',time:100.25});
  assert.equal(b.street.frame.time,100.25);
  const malformed=structuredClone(a.sent.findLast(e=>e.type==='street'));
  malformed.rows[0][2]++;
  malformed.time=100.3;
  b.deliver({...malformed,from:'a'});
  assert.equal(b.street.frame.time,100.25);
  assert.strictEqual(b.car(0).ai.motion,motion);
  assert.equal(b.car(0).driver.gasTime,0);
});

test('a malformed local actor and a partial disk preserve current trips, then the lease expires',t=>{
  const {join,advance}=street(t);
  const a=join('a',1,10,1),b=join('b',2,13,-1);
  a.add(0,10,8); b.add(0,10,8);
  a.tick(.05); b.tick(.05);
  const s=b.car(0).ai;
  assert.ok(b.street.tracks(s));
  const packet=streetFrame(pos,{cars:[{...a.car(0),heading:NaN}]},crowd(2),null,100.25);
  assert.equal(packet.rows.length,2);
  assert.equal(packet.carRadius,0);
  advance(.25);
  b.deliver({...packet,from:'a'});
  b.tick(.05);
  assert.ok(b.street.tracks(s));
  advance(1.2);
  b.tick(.05);
  assert.ok(!b.street.tracks(s) && !s.motion && s.car);
});

test('an unconfirmed wreck report cannot move or damage a car, or reveal it across regions',t=>{
  const {join}=street(t);
  const a=join('a',1,10,1),b=join('b',2,13,-1);
  a.add(0,10,8); b.add(0,0,0);
  const remote=join('far',3,20,1);
  remote.here.rg='be-liege';
  b.fire(0);
  a.packets.length=0;
  b.tick(.05);
  const reports=a.packets.filter(p=>p.ev.report);
  assert.equal(reports.length,1);
  assert.equal(reports[0].ev.rows.length,1);
  assert.ok(!remote.packets.some(p=>p.ev.type==='street'));
  const c=a.car(0),start=c.z;
  a.street.begin(a.net,a.here,100);
  a.deliver(reports[0].ev);
  a.street.reconcile(a.traffic,0,100,a.here);
  assert.equal(c.z,start);
  assert.ok(!c.driver && !c.ai.wreck && !a.street.missing.size);
});

test('ordinary town trips survive a cold join, a detached wreck and two opposite cameras',()=>{
  let now=17900000;
  function town() {
    const grid=Array.from({length:9},(_,i)=>(i-4)*100),roads=[];
    for (const x of grid) for (const cross of [false,true])
      roads.push({t:'primary',d:1,w:9,v:50,p:grid.map(z=>cross?[x,z]:[z,x])});
    const t=new Traffic({roads,signals:[],onTileLoaded(){}},new Vehicles(new Scene()));
    t.clock=()=>now;
    t.street=new StreetRoom();
    t.watchers=[pos];
    return t;
  }
  const a=town();
  a.setViewer({...pos,dirX:1,dirZ:0,fovRad:1.19,aspect:1.5,fogFar:634});
  for(let i=0;i<30;i++) {now+=1/30;a.update(1/30,pos,null);}
  const victims=[...a.cars].filter(c=>!c.ai.ghost && !c.ai.police && !c.ai.fixed &&
    Math.hypot(c.x-pos.x,c.z-pos.z)<185).slice(0,2);
  assert.equal(victims.length,2);
  for (const c of victims) assert.ok(a.drivers.hurt(driverOf(c),{dmg:100}));
  const ids=victims.map(c=>c.ai.trip);
  const b=town();
  b.setViewer({...pos,dirX:-1,dirZ:0,fovRad:1.19,aspect:1.5,fogFar:634});
  const changes=new RoomChanges({uid:'b',net:{sendEvent(){}}});
  new RoomCars(changes,{traffic:b});
  for (const id of ids) changes.accept(['driver','t:'+id,3,'a',[0]],false,true);
  for(let i=0;i<60;i++) {
    now+=.05;
    a.update(.05,pos,null);
    if(!(i%5)) b.street.frame=readStreet(streetFrame(pos,a,people,null,now),pos,now);
    b.update(.05,pos,null);
    if(i===29) {
      const cached=b._liveTrips.get(ids[0]);
      assert.ok(cached?.car?.driver.dead);
      b._detach(cached);
    }
    if (i>=15 && !(i%5)) for (const c of victims) {
      const copy=b._liveTrips.get(c.ai.trip)?.car;
      assert.ok(copy?.driver.dead && copy.ai.wreck);
      assert.equal(copy.kind,c.kind);
      assert.ok(Math.hypot(copy.x-c.x,copy.z-c.z)<.01);
      assert.equal([...b.cars].filter(other=>other.ai.trip===c.ai.trip).length,1);
    }
  }
  const near=tr=>[...tr.cars].filter(c=>Math.hypot(c.x-pos.x,c.z-pos.z)<180).map(c=>c.ai.trip).sort();
  console.log('queue ambient',ids,'180 m',near(a).length,near(b).length);
  assert.deepEqual(near(a),near(b));
});

test('driving samples disprove a speculative wreck without reviving a confirmed dead driver',t=>{
  const {join,advance}=street(t);
  const a=join('a',1,10,1),b=join('b',2,13,-1);
  a.add(0,0,9); b.add(0,0,9);
  b.traffic._wreck(b.car(0).ai);
  a.tick(.05); b.tick(.05);
  assert.ok(!b.car(0).ai.wreck && b.car(0).speed>5);
  b.fire(0);
  advance(.25);
  b.deliver({...a.sent.find(e=>e.type==='street'),time:100.25,from:'a'});
  b.tick(.05);
  assert.ok(b.car(0).driver.dead && b.car(0).ai.wreck && !b.car(0).ai.motion);
});
