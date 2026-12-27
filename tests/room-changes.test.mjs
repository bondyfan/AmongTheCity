import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import {RoomChanges} from '../js/room-changes.js';
import {shareInteriors} from '../js/room-interiors.js';
import {sharePeople} from '../js/room-people.js';
import {readStreet,streetFrame,StreetRoom} from '../js/streetroom.js';
import {diffCars} from '../js/coopdiff.js';
register(new URL('./three-alias.mjs',import.meta.url));
const {BoatRoom}=await import('../js/boating/room.js');
const {types}=await import('../js/boating/models.js');
const {BikeRoom}=await import('../js/bikeroom.js');
const {RoomCars,carId}=await import('../js/room-cars.js');
const {hearShot}=await import('../js/room-combat.js');

function room(uid='a',peer='b') {
  const events=[];
  const remotes=new Map([[peer,{uid:peer,state:{sync:1,joined:2}}]]);
  const ch=new RoomChanges({uid,remotes,net:{sendEvent:(ev,to)=>events.push({...structuredClone(ev),from:uid,to})}});
  return Object.assign(ch,{events,remotes});
}

test('directed catch-up is bounded, ordered and idempotent and contains no one-shot effects',()=>{
  const a=room(),b=room('b','a'),applied=[];
  for(const s of [a,b])s.register('data',()=>true,(key,v,replay)=>applied.push([key,v,replay]));
  for(let i=0;i<520;i++)a.put('data','car'+i,[i,'x'.repeat(220)]);
  assert.equal(a.rows.size,512);
  a.events.length=0;
  b.tick();
  a.receive(b.events[0]);
  while (a.replies.size) { a.next=0; a.tick(); }
  for(const packet of a.events) {
    assert.equal(packet.to,'b');
    assert.ok(JSON.stringify(packet).length<4000);
    b.receive(packet); b.receive(packet);
  }
  assert.equal(applied.length,512);
  assert.ok(applied.every(a=>a[2]));
  b.put('data','car519',[0]);
  b.receive(a.events.at(-1));
  assert.deepEqual(b.rows.get('data|car519')[4],[0]);
  b.receive({type:'change',from:'c',row:['data','bad',999,'a',[0]]});
  assert.equal(b.rows.has('data|bad'),false);
});

test('street rows keep a wreck, a new generation and exactly one alias of the old one',()=>{
  const pos={x:0,z:0};
  const car=(key,gen,wreck=0)=>({...pos,y:2,heading:1,speed:0,ai:{key,gen,sR:5,wreck}});
  const cars=[car('0,0/2',9),car('0,0/2#g9',9,1)];
  const packet=streetFrame(pos,{cars},{peds:[]},null,8);
  const a=readStreet(packet,pos,8);
  assert.equal(a.sets[0].size,1);
  assert.equal(a.sets[0].get('0,0/2#g9').impact,-1);
  packet.rows[0][2]++;
  const s=new StreetRoom();
  s.frame=readStreet(packet,pos,8);
  assert.equal(s.frame.trips.size,2);
  assert.ok(!s.covers(0,{key:'0,0/2',gen:9},pos));
  assert.ok(s.covers(0,{key:'0,0/2',gen:11},pos));
  const c={key:'0,0/2',gen:9,...pos};
  assert.equal(diffCars([c],[{...c,gen:10}]).same,0);
  assert.equal(diffCars([c],[{...c,key:c.key+'#g9'}]).same,1);
});

test('windows survive unloaded buildings and public fixtures never import private state',()=>{
  const changes=room(),windows={records:new Map()},ledger=new Map();
  const sim={windows,models:new Map(),visit:{ledger}};
  shareInteriors(changes,{interiors:sim});
  const put=(kind,key,data)=>changes.accept([kind,key,1,'b',data]);
  assert.ok(put('window','321:23/56/-443/3/8#1',[[.2,0],[.1,0]]));
  assert.equal(windows.records.get(321).size,1);
  assert.ok(!put('window','432:bad',[[1,Infinity]]));
  const addr='123.00/-24.50/14';
  assert.ok(put('fixture',addr+':D0.3',[74,true]));
  assert.ok(put('lift',addr+':V1',[0,4,false]));
  assert.deepEqual(ledger.get(addr),{'D0.3':{hp:74,open:true,knocks:0},V1:4});
  assert.ok(!put('fixture',addr+':__proto__',[1,true]));
});

test('a remote pedestrian hit is applied once, with no attributed local crime or reflected hit',()=>{
  const c=room(),s={key:'1,4/8',gen:5,body:{hp:100}};
  const p={_pool:new Map([[s.key,s]]),hurt(b,hit){assert.ok(hit.remote);b.hp-=hit.dmg;this.sharedHit(s,b.hp,hit,false);}};
  sharePeople(c,p);
  const ev={type:'change',row:['walker','1,4/8#5',1,'b',[62,1,1,1,false]],from:'b'};
  c.receive(ev);c.receive(ev);
  assert.equal(s.body.hp,62);
  assert.equal(c.events.length,0);
  assert.equal(p.sharedHealth({...s,gen:6}),undefined);
});

test('a late driver disconnect parks just one enterable car, ignoring personal and malformed ids',()=>{
  const ch=room(),parked=[],calls=[];
  const ctx={game:{},player:{pos:{x:1,z:0}},parked,traffic:{cars:[],claimSlot:(...a)=>calls.push(a)},
    ghosts:{proxies:()=>[]},vehicles:{add:kind=>({kind,mesh:{rotation:{},position:{set(){}}}})}};
  const cars=new RoomCars(ch,ctx);
  const v={kd:'van',cid:'t:0,3/2#g90',x:10,y:15,z:-3,h:2,cl:1234};
  cars.drive('b',v,{});
  cars.release('b',v,true);
  cars.tick(1);cars.tick(1);
  assert.deepEqual(calls[0],['0,3/2',90]);
  assert.equal(parked.length,1);
  assert.equal(parked[0].unlocked,true);
  assert.equal(parked[0].x,10);
  assert.equal(carId({owned:true,cid:v.cid}),undefined);
  assert.equal(ch.accept(['park','u:z',3,'b',['__proto__',1,1,2,3,4,0]]),false);
  assert.equal(ch.accept(['pane','p:1/1:1',3,'b',['van',[{p:[1,2],n:[0,0,1]}]]]),false);
});

test('NPC boats follow the street source, a boarded hull is unique and an abandoned boat returns',async()=>{
  const changes=room(),street={frame:{x:0,z:0,time:10,boats:[['a1:10,0',1,2,0,1,4,29],['b0:50,2',5,2,0,0,0,0]]}};
  const {Waters}=await import('../js/boating/waters.js');
  const river={o:[[-30,-500],[30,-500],[30,500],[-30,500]]};
  const city={chunkIndex:new Map(),waterways:[{p:[[0,-500],[0,500]],w:12}]};
  for (const x of [-1,0]) for (const z of [-1,0])
    city.chunkIndex.set(x+','+z,{water:[river],roads:[]});
  const waters=new Waters({city,terrain:{ready:()=>true}},null);
  const game={p:{pos:{x:0,z:0}},boats:[],waters,add(b){this.boats.push(b);},drop(b){this.boats.splice(this.boats.indexOf(b),1);}};
  const r=new BoatRoom(game,changes,street);
  r.tick(10.2);
  assert.equal(game.boats.length,2);
  assert.ok(Math.abs(game.boats[0].z-1.2)<.01);
  const b=game.boats[1];
  changes.remotes.set('b',{state:{water:{bid:b.bid,id:types[0].id}},x:25,z:5,h:1});
  r.tick(10.3);
  assert.equal(game.boats.length,1);
  changes.remotes.clear();
  street.frame=null;
  r.tick(11);
  assert.equal(game.boats.length,2);
  assert.equal(game.boats[1].x,25);
  assert.equal(r.follow,false);
});

test('a disconnected cyclist leaves one versioned bike instead of refilling the original rack',()=>{
  const c=room(),b=new BikeRoom();
  b.share(c);
  c.remotes.set('b',{uid:'b',x:22,z:5,y:2,h:1,state:{bike:['rack:5:6',3,1,44,0,0,0,0,1,2]}});
  b.sync(c.remotes,null,'a');
  c.remotes.clear();
  b.sync(c.remotes,null,'a');
  assert.equal(b.parked.get('rack:5:6').rev,4);
  assert.equal(b.parked.get('rack:5:6').x,22);
});

test('shot effects use the remote source, no raycast, no out-of-range or forged material',()=>{
  const calls=[];
  const fx={fire:()=>calls.push('flash'),impact:()=>calls.push('impact')};
  const f={sounds:{fire:(g,p,i,remote)=>calls.push([p.x,remote])},fx,combat:{}};
  const ev={slot:1,start:[1,2,3],end:[4,5,6],mat:'glass',normal:[1,0,0]};
  for(const e of [ev,{...ev,slot:44},{...ev,end:[400,0,0]},{...ev,start:[NaN,0,0]}])
    hearShot(e,{x:1,z:3},f,{pos:{x:0,z:0}});
  assert.deepEqual(calls,[[1,true],'flash','impact']);
});

test('concurrent cracks combine even across unequal clocks, delivery order and replay',()=>{
  const owners=[room(),room('b','a')];
  for (const changes of owners) {
    const windows={records:new Map()};
    shareInteriors(changes,{interiors:{windows,models:new Map(),visit:{ledger:new Map()}}});
    changes.windows=windows;
  }
  const [a,b]=owners;
  a.clock=40;
  a.windows.onDamage(3,8,[[.3,.1]]);
  b.windows.onDamage(3,8,[[-.2,.1]]);
  for (const c of owners) {
    c.receive(c===a ? b.events[0] : a.events[0]);
    const hits=c.windows.records.get(3).get(8);
    assert.deepEqual(hits,[[-.2,.1],[.3,.1]]);
    assert.equal(c.rows.get('window|3:8')[4].length,2);
  }
  b.windows.onDamage(3,8,[[-.2,.1],[.3,.1],[.3,.1]]);
  a.receive(b.events[1]);
  a.receive(b.events[0]);
  assert.equal(a.windows.records.get(3).get(8).length,3);
  assert.deepEqual(a.rows,b.rows);
});

test('parked copies stream back in and a sunken trip stays retired',()=>{
  const ch=room(),parked=[],pos={x:0,z:0};
  const ctx={game:{},player:{pos},parked,traffic:{cars:[],claimSlot(){}},ghosts:{proxies:()=>[]},
    vehicles:{add:kind=>({kind,mesh:{rotation:{},position:{set(){}}}}),remove(){}}};
  const cars=new RoomCars(ch,ctx),id='t:1,2/3#g100';
  ch.accept(['park',id,1,'b',['van',15,0,1,2,3,0]]);
  cars.tick(1);
  assert.equal(parked.length,1);
  pos.x=650;
  cars.tick(1);
  assert.equal(parked.length,0);
  pos.x=1;
  cars.tick(1);
  assert.equal(parked[0].cid,id);
  ch.accept(['park',id,2,'b',[]]);
  cars.tick(1);
  assert.equal(parked.length,0);
});

test('residents use a stable plan slot, scoped to the same building and floor',async()=>{
  const {shareResidents}=await import('../js/room-residents.js');
  const changes=room(),street={},model={f:{_id:452},bb:{minX:10,minZ:12,maxX:18,maxZ:22}};
  const o={roomId:'452:n0',model,fi:1,hp:100,x:12,y:4,z:16,heading:1,walkT:0,speed:1,
    mesh:{visible:true,position:{set(){}},rotation:{}},animate(){}};
  const sim={occupants:[o]},shared=shareResidents(changes,{interiors:sim},street);
  assert.equal(shared.seed(model,0).random(),shared.seed(model,0).random());
  const inside=shared.packet(11,10);
  street.frame={x:11,z:10,inside};
  assert.ok(!shared.follow({...o,fi:2},.1));
  assert.ok(!shared.follow({...o,roomId:'451:n0'},.1));
  o.x=15;
  assert.ok(shared.follow(o,.1));
  assert.equal(o.x,12);
  changes.receive({type:'change',from:'b',row:['resident',o.roomId,12,'b',[84,0,0,1]]});
  assert.equal(o.hp,84);
  assert.equal(changes.events.length,0);
  model.quiet=true;
  assert.deepEqual(shared.packet(11,10),[]);
});

test('stale impacts and duplicate legacy samples cannot discard street updates',()=>{
  const pos={x:0,z:0};
  const row=[0,'0,0/1',7,0,0,1,1,1,1,-1,0,-1];
  const frame={x:0,z:0,radius:180,time:1,rows:[row,row]};
  const s=new StreetRoom();
  s.frame=readStreet(frame,pos,1);
  assert.equal(s.frame.sets[0].size,1);
  const old={motion:s.frame.sets[0].get(row[1]),trip:'0,0/1#g7'};
  assert.ok(s.tracks(old));
  s.frame=readStreet({...frame,time:1.2},pos,1.2);
  assert.ok(!s.tracks(old));
});

test('successive hits retain the original branch order through break and rejoin',()=>{
  const a=room(),b=room('b','a');
  const hits=[[.482,.1],[.483,.1],[.481,.1]];
  for (const changes of [a,b]) {
    const windows={records:new Map()};
    shareInteriors(changes,{interiors:{windows,models:new Map(),visit:{ledger:new Map()}}});
    changes.windows=windows;
  }
  for (let i=0;i<hits.length;i++) {
    const sequence=hits.slice(0,i+1);
    a.windows.onDamage(3,8,sequence);
    b.receive(a.events[i]);
    assert.deepEqual(b.windows.records.get(3).get(8),sequence);
  }
  b.receive(a.events[0]);
  assert.deepEqual(b.windows.records.get(3).get(8),hits);
  assert.deepEqual(a.rows,b.rows);
});

test('simultaneous damage preserves tyre and light masks, falls and fixture health',()=>{
  const ch=room();
  new RoomCars(ch,{});
  sharePeople(ch,{_pool:new Map()});
  const ledger=new Map();
  shareInteriors(ch,{interiors:{windows:{},models:new Map(),visit:{ledger}}});
  function both(type,id,early,late,expected) {
    ch.accept([type,id,26,'b',late]);
    ch.accept([type,id,15,'a',early]);
    assert.deepEqual(ch.rows.get(type+'|'+id)[4],expected);
  }
  both('parts','p:1',['van',70,1,2],['van',40,4,1],['van',70,5,3]);
  both('walker','0,1/2#12',[30,1,0,0,false],[60,0,0,0,true],[30,1,0,0,true]);
  both('fixture','2.00/1.00/7:D0.3',[23,false],[100,true],[23,true]);
});

test('venue health follows only the matching visit, never a later shopper, job or private actor', async()=>{
  const {shareResidents}=await import('../js/room-residents.js');
  const {venueActor,actorSource}=await import('../js/npc-impact.js');
  const make=uid=>{
    const changes=room(uid),world={scene:{},interiors:{occupants:[]}};
    shareResidents(changes,world,{});
    const add=id=>venueActor(world.scene,{group:{position:{x:1,y:2,z:3},rotation:{},visible:true}},2,world,id);
    return {add,changes,source:actorSource(world)};
  };
  const a=make('a'),b=make('b');
  for(const key of ['store:409:s2','store:409:desk','store:409:v3:582','airport:3222']){
    const local=a.add(key),peer=b.add(key);
    a.source.hurt(local,{dmg:23,vx:1,vy:0,vz:0});
    b.changes.receive(a.changes.events.shift());
    assert.equal(peer.hp,77);
    assert.equal(b.changes.events.length,0);
    peer.cit.dispose();
    const restored=b.add(key);
    assert.equal(restored.hp,77);
    b.source.hurt(restored,{dmg:77});
    const row=b.changes.events.shift().row;
    assert.ok(a.changes.accept(row,false,true));
    assert.equal(local.mesh.visible,false);
    assert.ok(a.add(key).dead);
  }
  assert.equal(b.add('store:409:v3:583').hp,100);
  assert.equal(a.add('store:410:s2').hp,100);
  a.source.hurt(a.add(),{dmg:20});
  assert.equal(a.changes.events.length,0);
  assert.ok(!a.changes.accept(['resident','job:5',9,'b',[0,0,0,0]]));
});

test('Dev Mode publishes an unlocked parked car before boarding, including for a fresh login',async()=>{
  const {CAR_KINDS}=await import('../js/vehicles.js');
  const make=(uid,peer)=>{
    const changes=room(uid,peer);
    const parked=[];
    const vehicles={add:(kind,x,z,h,color,look)=>({kind,color,look,mesh:{rotation:{},position:{set(){}}}})};
    const cars=new RoomCars(changes,{game:{},player:{pos:{x:0,z:0}},parked,vehicles,
      traffic:{cars:[],claimSlot(){assert.fail('spawn claimed a traffic slot');}},ghosts:{proxies:()=>[]}});
    return {changes,cars,parked};
  };
  const host=make('a','b'),guest=make('b','a');
  const spawn=(client,kind,x)=>{
    const c={kind,x,y:221.3,z:-129,heading:Math.PI*2+.6,color:0x913acd,look:116,unlocked:true,
      mesh:{rotation:{},position:{set(){}}}};
    client.parked.push(c);
    client.cars.spawn(c);
    client.cars.tick(1);
    return c;
  };
  for (const [i,k] of [...CAR_KINDS,'roadster'].entries()) {
    const c=spawn(host,k,i*10);
    assert.equal(host.changes.events.length,1);
    const ev=host.changes.events.shift();
    assert.equal(ev.row[0],'park');
    assert.equal(ev.row[1],c.cid);
    guest.changes.receive(ev);
    guest.changes.receive(ev);
    guest.cars.tick(1);
    const other=guest.parked.filter(p=>p.cid===c.cid);
    assert.equal(other.length,1);
    const p=other[0];
    assert.deepEqual([p.kind,p.color,p.look,p.x,p.y,p.z,p.heading,p.unlocked],
      [k,c.color,c.look,c.x,c.y,c.z,.6,true]);
    guest.cars.start(p);
    assert.equal(p.cid,c.cid);
  }
  assert.equal(guest.changes.events.length,0);
  assert.equal(guest.parked.length,host.parked.length);
  const back=make('a','b');
  // A new car created before the first snapshot cannot overwrite the one
  // from that account's previous visit, even with the same model and paint.
  const second=spawn(back,host.parked[0].kind,-10);
  back.changes.asked='b';
  back.changes.receive({type:'changes',from:'b',rows:[...guest.changes.rows.values()]});
  back.cars.tick(1);
  assert.notEqual(second.cid,host.parked[0].cid);
  assert.equal(back.parked.length,host.parked.length+1);
  assert.equal(new Set(back.parked.map(c=>c.cid)).size,back.parked.length);
  assert.equal(back.changes.events.length,1);
  for (const flag of ['story','owned','rescue']) {
    const privateCar={...second,[flag]:true};
    delete privateCar.cid;
    back.cars.spawn(privateCar);
    assert.equal(privateCar.cid,undefined);
  }
  assert.equal(back.changes.events.length,1);
});
