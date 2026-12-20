import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
register(new URL('./three-alias.mjs',import.meta.url));
const {RoomAid,witness}=await import('../js/room-aid.js');
const {readLine,vanPose}=await import('../js/room-ambulance.js');
const {Ambulance}=await import('../js/ambulance.js');
const {Player}=await import('../js/player.js');
const {Scene,Group}=await import('three');
const {CityNetWS}=await import('../js/netcity.js');
const {_setRegionForTest}=await import('../js/regions.js');

const saved=new Map();
globalThis.localStorage={
  getItem:key=>saved.get(key)??null,
  setItem:(key,value)=>saved.set(key,value),
  removeItem:key=>saved.delete(key),
};
let serial=0;
async function setup({roll=0,world='relaxed',uid='p',start=10000,street=true}={}) {
  const vitals=await import('../js/vitals.js?aid='+ ++serial);
  const scene=new Scene(), cars=new Set(), sirens=new Set();
  const player=new Player(scene,0,6,0,uid);
  player.y=0;
  const traffic={edges:street?[{len:200,pts:[[-200,0],[0,0]],cum:[0,200]}]:[],
    setSiren:(car,on)=>on?sirens.add(car):sirens.delete(car)};
  const vehicles={cars,add(kind,x,z,heading){
    const c={kind,x,z,heading,mesh:new Group()};
    cars.add(c); scene.add(c.mesh); return c;
  },remove(c){cars.delete(c); scene.remove(c.mesh)}};
  const peds={peds:[],groundAt:()=>0};
  const service=new Ambulance({scene,traffic,vehicles,peds});
  const net={net:{code:world,joined:serial},online:true,uid,remotes:new Map()};
  const log={time:start,revived:0,fees:0,requests:[]};
  const revive=()=>{player.endRagdoll(); vitals.revive()};
  const aid=new RoomAid({net,player,vitals,service,hospital(){log.fees++;revive()},
    revive,send:(to,id)=>log.requests.push({to,id}),show:s=>log.hud=s,clock:()=>log.time,random:()=>roll});
  vitals.onDown(()=>{player.lieDown();aid.down()});
  vitals.onRevive(()=>log.revived++);
  const fall=()=>{vitals.damage(400);return aid.mine.id};
  const tick=time=>{log.time=time;aid.tick(.03);return [...service.responses][0]};
  function peer(name,x=0,y=0,z=6,state={}) {
    const r={uid:name,name,lastSeen:performance.now(),state:{x,y,z,h:0,...state}};
    net.remotes.set(name,r);
    return r;
  }
  return {vitals,player,scene,cars,sirens,net,aid,log,peds,fall,tick,peer};
}

test('no expiry without help, hospital only once, H outside a rescue falls through',async()=>{
  const {aid,log,vitals,fall,tick,player}=await setup();
  assert.equal(aid.press(),false);
  fall();
  tick(10000000);
  assert.ok(vitals.down() && player.ragdoll.stay);
  assert.equal(log.hud.remaining,null);
  assert.ok(aid.press());
  assert.equal(aid.press(),false);
  assert.equal(log.fees,1);
  assert.equal(log.revived,1);
  assert.equal(vitals.hp(),100);
  assert.equal(player.ragdoll,null);
});

test('both ends check a living caller and a 3D limit including exactly 10 m',async()=>{
  const a=await setup(), b=await setup({uid:'b'});
  const id=a.fall();
  const r=a.peer('b',6,8.001), ev={id,from:'b'};
  assert.equal(a.aid.receive(ev),false);
  r.state.y=8;
  r.state.down=1;
  assert.equal(a.aid.receive(ev),false);
  r.state.down=0;
  assert.equal(a.aid.receive({...ev,from:'absent'}),false);
  assert.equal(a.aid.receive({...ev,id:'stale'}),false);
  const patient=b.peer('p',10.001,0,6,{down:1,aid:{id}});
  assert.equal(b.aid.press(),false);
  patient.state.x=10;
  b.aid.press(); b.aid.press();
  assert.deepEqual(b.log.requests,[{id,to:'p'}]);
  assert.ok(a.aid.receive(ev));
  const first=a.aid.mine;
  a.peer('c');
  assert.equal(a.aid.receive({id,from:'c'}),false);
  assert.equal(a.aid.dispatch('Kolemjdoucí'),false);
  assert.equal(a.aid.mine,first);
  a.aid.press();
  const next=a.fall();
  assert.notEqual(next,id);
  assert.equal(a.aid.receive(ev),false);
  a.tick(first.eta+50000);
  assert.equal(a.log.revived,1);
  assert.ok(a.vitals.down());
});

test('10 m stays inclusive when subtraction rounds up at Pardubice station',async()=>{
  const a=await setup(), b=await setup({uid:'b'});
  const x=28.796941672329762;
  assert.ok((x+10)-x>10);
  a.player.pos.x=x;
  const id=a.fall();
  b.peer('p',x,0,6,{down:1,aid:{id}});
  b.player.pos.x=x+10.000001;
  assert.equal(b.aid.press(),false);
  b.player.pos.x=x+10;
  assert.ok(b.aid.press());
  a.peer('b',x+10);
  assert.ok(a.aid.receive({id,from:'b'}));
  const w={state:'walk',hp:30,x:x+10,gy:0,z:6};
  a.peds.peds=[w];
  assert.equal(witness(a.peds,{x,y:0,z:6}),w);
});

test('only a living nearby passer-by can dispatch, even if a body is closer',async()=>{
  const a=await setup({roll:.99999999,street:false});
  const p={x:0,y:0,z:6},w={state:'walk',hp:30,x:6,gy:8,z:6};
  a.peds.peds=[{...w,dead:true},{...w,state:'down'},{...w,hp:0},{...w,carried:true},
    {...w,gy:8.001},{...w,state:'ko'},{...w,mesh:{visible:false}}];
  assert.equal(witness(a.peds,p),undefined);
  a.fall(); a.tick(14000);
  assert.equal(a.aid.mine.eta,undefined);
  a.peds.peds.push(w);
  assert.equal(witness(a.peds,p),w);
  a.tick(14400);
  assert.equal(a.aid.mine.by,'Kolemjdoucí');
  assert.equal(a.aid.mine.eta,84400);
  assert.ok(a.tick(84399).speed>0);
  assert.ok(a.tick(84400).crew);
  a.tick(115000);
  assert.equal(a.log.revived,1);
});

test('real van and both medics align at 30 s, joining in transit, one on-site revival',async()=>{
  const a=await setup(),b=await setup({uid:'b'});
  const id=a.fall();
  a.peer('helper',10);
  assert.ok(a.aid.receive({from:'helper',id}));
  const call=a.aid.mine;
  assert.equal(call.eta-call.called,30000);
  assert.ok(JSON.stringify(call).length<1000);
  a.net.remotes.clear();
  const u=a.tick(34000);
  assert.ok(u.speed>0 && u.car.siren && u.car.mesh.parent===a.scene);
  const before=u.x;
  b.peer('p',0,0,6,{down:1,aid:structuredClone(call)});
  const other=b.tick(34000);
  assert.equal(other.x,before);
  assert.equal(other.z,u.z);
  a.tick(39999);
  assert.ok(u.x>before && !u.crew);
  a.tick(40000);
  assert.equal(u.speed,0);
  assert.ok(u.crew && u.car.siren);
  for(const time of [44500,47000,49000]) {
    a.tick(time); b.tick(time);
    assert.equal(u.crew.phase,other.crew.phase);
  }
  assert.equal(u.crew.phase,'aid');
  for(const actor of u.crew.actors) {
    assert.ok(actor.body.group.visible);
    assert.ok(Math.hypot(actor.x,actor.z-6)<1);
  }
  assert.ok(a.vitals.down());
  a.tick(65000); a.tick(80000);
  assert.equal(a.log.revived,1);
  assert.equal(a.log.fees,0);
  assert.equal(a.vitals.hp(),100);
  assert.deepEqual([a.player.pos.x,a.player.pos.z],[0,6]);
  assert.equal(a.cars.size+a.sirens.size,0);
  b.net.remotes.clear(); b.tick(80000);
  assert.equal(b.cars.size+b.sirens.size,0);
  assert.equal(b.log.revived,0);
});

test('H during treatment cancels the scene and stale deadlines cannot heal a new fall',async()=>{
  const a=await setup();
  a.fall(); a.aid.dispatch('Pavel');
  const u=a.tick(49000);
  assert.ok(u.crew);
  a.aid.press();
  assert.equal(a.cars.size+a.sirens.size,0);
  a.fall(); a.tick(99999);
  assert.ok(a.vitals.down());
  assert.equal(a.log.fees,1);
  assert.equal(a.log.revived,1);
});

test('patient rejoin retains position and ETA only for the same account, map and world',async()=>{
  const a=await setup();
  a.player.pos.x=12;
  a.fall(); a.aid.dispatch('Pavel');
  const call=a.aid.mine;
  a.tick(35000); a.aid.leave();
  assert.equal(a.cars.size,0);
  a.tick(80000);
  assert.equal(a.log.revived,0);
  assert.equal(a.log.hud.offline,true);
  for (const opts of [{uid:'another'},{world:'realistic'}]) {
    const b=await setup(opts);
    b.aid.resume();
    assert.equal(b.aid.mine,null);
  }
  _setRegionForTest('mahe');
  try {
    const b=await setup();
    b.aid.resume();
    assert.equal(b.aid.mine,null);
  } finally { _setRegionForTest(null); }
  const b=await setup({start:37000});
  b.aid.resume();
  assert.deepEqual(b.aid.mine,call);
  assert.equal(b.player.pos.x,12);
  assert.ok(b.tick(38000).speed>0);
  b.tick(70000);
  assert.equal(b.log.revived,1);
  assert.equal(saved.has(b.aid.key),false);
});

test('a replaced tab cannot dispatch a second crew or overwrite the next session',async()=>{
  const old=await setup();
  old.fall();
  old.aid.leave(true);
  const fresh=await setup({start:20000});
  fresh.aid.resume();
  assert.ok(fresh.aid.dispatch('Pavel'));
  const active=saved.get(fresh.aid.key);
  assert.equal(old.aid.dispatch('Kolemjdoucí'),false);
  old.aid.leave();
  assert.equal(saved.get(fresh.aid.key),active);
  fresh.aid.press();
  assert.equal(saved.has(fresh.aid.key),false);
});

test('the nearest unassisted patient is offered before a closer active response',async()=>{
  const a=await setup();
  a.peer('first',2,0,6,{down:1,aid:{id:'incall00',called:10000,eta:40000,by:'Pavel'}});
  a.peer('second',7,0,6,{down:1,aid:{id:'waiting1'}});
  a.peer('third',4,0,6,{down:1,aid:{id:'waiting2'}});
  a.aid.press();
  assert.deepEqual(a.log.requests,[{to:'third',id:'waiting2'}]);
});

test('region gate and malformed route rejection',()=>{
  let calls=0;
  CityNetWS.onEvent(()=>calls++);
  for (const rg of ['mahe','be-liege','cz']) CityNetWS._dispatch({t:'event',ev:{type:'callAid',rg}});
  assert.equal(calls,1);
  const p={x:0,y:0,z:0};
  for (const line of [null,[],[1,2,3,1,2,3],[0,0,0,2,3,Infinity],Array(130).fill(2)])
    assert.equal(readLine(line,p),null);
  const path=readLine([0,0,0,0,0,50],p);
  assert.equal(vanPose(path,12,12).speed,0);
});
