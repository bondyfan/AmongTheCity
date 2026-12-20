import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { Armory } from '../js/armory.js';
import { parse, serialize, blank } from '../js/savegame.js';
import * as wallet from '../js/wallet.js';
register(new URL('./three-alias.mjs',import.meta.url));
const { Dealer, readVan } = await import('../js/dealer.js');
const { findMeeting, walkClear, distance } = await import('../js/dealer-place.js');

const flat = () => ({ city:{chunkIndex:new Map()}, walkY:()=>10, collide:()=>false });
const origin = {x:0,z:0};

test('a loaded car park is preferred, the entire walk is checked and the marker is behind the boot',()=>{
  const world = flat();
  world.city.chunkIndex.set('0,0',{paved:[{t:'parking',o:[[45,10],[85,10],[85,40],[45,40]]}]});
  const spot = findMeeting(world,origin,[]);
  assert.equal(spot.name,'Parkoviště');
  assert.ok(spot.d < 5000 && spot.d > 20);
  assert.ok(Math.abs(distance(spot,spot.door)-3.2)<.01);
  const car = {...spot,len:4.76,wid:1.94,heading:spot.h};
  assert.ok(walkClear(world,origin,spot.door,[car]));
  const next = findMeeting(world,origin,[car]);
  assert.ok(distance(next,spot)>5.5);
  world.collide = p => distance(p,origin)>15;
  assert.equal(findMeeting(world,origin,[]),null);
  world.collide = ()=>false;
  world.walkY = (x,z) => Math.hypot(x,z)>15 ? 16 : 10;
  assert.equal(findMeeting(world,origin,[]),null);
});

test('direct access cannot cross parked cars, wall, missing terrain or open water',()=>{
  const world=flat(), end={x:61,z:0};
  assert.ok(!walkClear(world,origin,end,[{x:48,z:0,heading:0,wid:2,len:4}]));
  world.collide = p=>p.x>21 && p.x<22;
  assert.ok(!walkClear(world,origin,end));
  world.collide = ()=>false;
  world.terrain={ready:()=>false};
  assert.equal(findMeeting(world,origin,[]),null);
  delete world.terrain;
  const water={o:[[-300,-300],[300,-300],[300,300],[-300,300]]};
  for(let i=-2;i<=2;i++) for(let j=-2;j<=2;j++) world.city.chunkIndex.set(i+','+j,{water:[water]});
  assert.equal(findMeeting(world,origin,[]),null);
});

function fixture() {
  const arms = new Armory(null,false);
  const dealer = Object.assign(Object.create(Dealer.prototype),{
    world:flat(),arms,foot:{arms},elapsed:1.7,selection:1,lift:1,
    blocked:()=>false, walking:()=>true, player:{pos:{...origin},y:10},
    place:{x:0,z:-3.2,h:0,y:10,door:{...origin}},
    shop:{refresh(){},panel:{isOpen:true,close(){this.isOpen=false;}}},
  });
  return dealer;
}

test('cancelling restores the previous route or followed player and leaves a new manual pin alone',()=>{
  const d=fixture();
  d.beacon={set(){}};
  d.map={waypoint:{x:808,z:75},followUid:'guest',followName:'Kamarád',
    setWaypoint(x,z) {
      this.followUid=null;
      this.followName='';
      this.waypoint=x===null ? null : {x,z};
    }};
  const meeting=d.place;
  d.pin();
  d.pin();
  assert.deepEqual(d.map.waypoint,origin);
  assert.equal(d.map.followUid,null);
  d.cancel();
  assert.deepEqual(d.map.waypoint,{x:808,z:75});
  assert.equal(d.map.followUid,'guest');
  d.place=meeting;
  d.pin();
  d.map.setWaypoint(-4,58);
  d.cancel();
  assert.deepEqual(d.map.waypoint,{x:-4,z:58});
  assert.equal(d.map.followUid,null);
});

test('no remote purchase, mid-lift purchase, stale panel, other floor or overdraft',()=>{
  const d=fixture(), panel=d.shop.panel;
  wallet.reset();
  d.player.pos.x=3;
  assert.equal(d.take(),false);
  d.player.pos.x=0; d.walking=()=>false;
  assert.equal(d.take(),false);
  d.walking=()=>true;
  d.player.pos.x=0; d.player.y=13;
  assert.equal(d.take(),false);
  d.player.y=10; d.elapsed=.85;
  assert.equal(d.take(),false);
  d.elapsed=2; panel.close();
  assert.equal(d.take(),false);
  panel.isOpen=true;
  wallet.setMoney(1399);
  assert.equal(d.take(),false);
  assert.equal(wallet.money(),1399);
  assert.equal(d.arms.owns(1),false);
  assert.equal(d.foot.pendingWeapon,undefined);
});

test('one charge under re-entry and repeat clicks, no free reload on returning, both guns fire',()=>{
  const d=fixture(), panel=d.shop.panel;
  wallet.setMoney(10000);
  const deltas=[];
  wallet.onChange((_,delta,label)=>{
    if (label==='set') return;
    deltas.push(delta);
    d.take(); // simulate re-entry while pay() notifies its listeners
  });
  for (const slot of [1,2]) {
    d.selection=slot; panel.isOpen=true;
    d.arms.equip(slot);
    assert.equal(d.arms.slot,0);
    assert.ok(d.take());
    assert.equal(d.take(),false);
    assert.equal(d.foot.pendingWeapon,slot);
    d.arms.equip(slot);
    const before=d.arms.ammo.rounds;
    assert.equal(d.arms.step(.3,{pressed:true}),'shot');
    panel.isOpen=true;
    assert.ok(d.take());
    assert.equal(d.arms.ammo.rounds,before-1);
    d.arms.equip(0);
  }
  assert.deepEqual(deltas,[-1400,-3600]);
  assert.equal(wallet.money(),5000);
});

test('autosave preserves paid ammo with the wallet, sandbox and dev grants stay local, hospital cannot unlock',()=>{
  const arms=new Armory(null,false);
  assert.ok(arms.purchase(1,()=>true));
  arms.refill();
  assert.equal(arms.owns(2),false);
  arms.refillSlot(2);
  assert.ok(arms.owns(2));
  arms.inventory[1].rounds=7;
  const save = parse(serialize({...blank(),guns:arms.snapshot(),money:1100})).state;
  assert.equal(save.money,1100);
  assert.deepEqual(save.guns,[{slot:1,rounds:7,reserve:72}]);
  arms.restore(save.guns);
  assert.equal(arms.owns(2),false);
  assert.equal(arms.inventory[1].rounds,7);
  arms.restore([{slot:2,rounds:999,reserve:1},{slot:'1',rounds:12,reserve:72}]);
  assert.deepEqual(arms.snapshot(),[]);
  const free=new Armory(null,true);
  assert.ok(free.owns(1) && free.owns(2));
  assert.deepEqual(free.snapshot(),[]);
  free.restore(save.guns);
  free.refillSlot(1);
  assert.deepEqual(free.snapshot(),save.guns);
});

test('a peer sees just the public van pose, never offers, ammo, purchase state or balance',()=>{
  const d=fixture(), state={...origin,van:d.packet};
  assert.deepEqual(state.van,[0,10,-3.2,0,1]);
  assert.deepEqual(readVan(state,origin),{x:0,y:10,z:-3.2,h:0,lift:1});
  assert.equal(readVan(state,{x:300,z:0}),undefined);
  assert.equal(readVan({...state,x:501},origin),undefined);
  for (const van of [[0,0,0,0,2],[0,NaN,0,0,1],{},[0,0,0,0,1,1]])
    assert.equal(readVan({...state,van},origin),undefined);
});
