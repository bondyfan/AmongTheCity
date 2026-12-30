import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { read, root, tile, tileKey, unpack } from '../scripts/butchers/sources.mjs';
import { restoreButchers } from '../js/stores/butcher/catalog.js';
import { ANIMALS } from '../js/wildlife/species.js';
import { PRICE, kc } from '../js/prices.js';
import * as wallet from '../js/wallet.js';

register(new URL('./three-alias.mjs',import.meta.url));
const {createHuntSale}=await import('../js/hunting/sale.js');
const {atButcher}=await import('../js/stores/butcher/street.js');
const {counterPlan}=await import('../js/stores/butcher/fixtures.js');
const {moveInUnit}=await import('../js/stores/alza/tenant.js');

function mappedShop(region,name) {
  const dir=root+region+'/';
  const {tiles}=read(dir+'butchers.json');
  const key=Object.keys(tiles).find(k=>tiles[k].units?.some(u=>!name || u[6]===name));
  const t=read(dir+'manifest.json').tiles.find(t=>tileKey(t)===key);
  const payload=unpack(tile(t),t);
  restoreButchers(payload,region,tiles[key]);
  return payload.buildings.flatMap(b=>b._butchers||[]).find(u=>!name || u.name===name);
}
const shop=mappedShop('cz','Maso Francouz');
const animal=(species='roe',scale=1)=>({species,scale,id:'w2,0/1',root:{}});
const income=[];
wallet.onChange((money,delta,what)=>{ if (what!=='set') income.push({money,delta,what}); });

function setup(unit=shop) {
  wallet.reset();
  income.length=0;
  const {door,nx,nz}=unit.e;
  const messages=[],sale=createHuntSale();
  const place=(d=1.35,side=0)=>({x:door[0]+nx*d+nz*side,z:door[1]+nz*d-nx*side});
  const butchers=new Map([[unit,{group:{position:{y:12}}}]]);
  const scene={userData:{}};
  const pickup={layout:counterPlan(),group:{name:'Butcher / '+unit.name,parent:scene}};
  scene.userData.interiorVisit={pickup};
  const position={x:0,z:pickup.layout.deskZ+1};
  const ctx={
    world:{interiors:{butchers}},player:{pos:place(),y:12},game:{mode:'play'},wallet,
    pickupVisit:{scene,camera:{position}},
    cars:[],dt:1/60,held:animal(),notify:text=>messages.push(text),
    sell(expected,credit) {
      if (!expected || expected!==ctx.held || !credit()) return false;
      ctx.held=null;
      return true;
    },
  };
  sale.update(ctx);
  return {ctx,sale,offer:()=>sale.offer(ctx),place,messages,pickup,position};
}

test('all forest species have a frozen, size-sensitive quote and earn the exact displayed Kč',()=>{
  assert.deepEqual(Object.keys(PRICE.job.hunt).sort(),Object.keys(ANIMALS).sort());
  assert.ok(Object.isFrozen(PRICE.job.hunt));
  for (const [species,{name}] of Object.entries(ANIMALS)) {
    let previous=0;
    for (const scale of [.88,1,1.06]) {
      const {ctx,offer,messages}=setup();
      ctx.held=animal(species,scale);
      const amount=Math.round(PRICE.job.hunt[species]*scale**3);
      assert.ok(amount>previous);
      previous=amount;
      const order=offer();
      assert.ok(order.label.includes(name) && order.label.includes(kc(amount)));
      assert.equal(wallet.money(),wallet.START);
      assert.ok(ctx.held);
      assert.equal(order.run(),true);
      assert.equal(ctx.held,null);
      assert.deepEqual(income,[{money:wallet.START+amount,delta:amount,what:'výkup zvěře'}]);
      assert.ok(messages[0].includes(kc(amount)));
      assert.equal(offer(),null);
    }
  }
});

test('no sale without a carried model, in a car, or for an invalid animal',()=>{
  const {ctx,offer}=setup();
  const carried=ctx.held;
  ctx.cargo=()=>carried;
  for (const item of [null,{},animal('toString'),animal('wolf',NaN),animal('bear',99),animal('stag',0)]) {
    ctx.held=item;
    assert.equal(offer(),null);
  }
  assert.equal(atButcher(ctx.world.interiors,ctx.player).name,shop.name);
  ctx.held=carried;
  ctx.game.car={};
  assert.equal(offer(),null);
  ctx.game.car=null;
  for (const key of ['inCar','bike','boarding','exiting','ragdoll']) {
    ctx.player[key]=true;
    assert.equal(offer(),null);
    ctx.player[key]=false;
  }
  assert.deepEqual(income,[]);
});

test('recheck the actual entrance, model and price at confirmation',()=>{
  for (const change of [
    ({ctx,place})=>ctx.player.pos=place(-.1),
    ({ctx,place})=>ctx.player.pos=place(4),
    ({ctx,place})=>ctx.player.pos=place(1,1.5),
    ({ctx})=>ctx.player.y+=3,
    ({ctx})=>ctx.world.interiors.butchers.clear(),
    ({ctx})=>ctx.world.solidAt=()=>true,
    ({ctx})=>ctx.world.buildingHitAt=()=>({}),
    ({ctx})=>ctx.pickupVisit=null,
    ({ctx})=>delete ctx.pickupVisit,
    ({pickup})=>pickup.group.parent=null,
    ({ctx})=>ctx.held=animal(),
    ({ctx})=>ctx.held.scale=.91,
    ({ctx})=>ctx.held=null,
    ({sale})=>sale.dispose(),
  ]) {
    const s=setup(),order=s.offer();
    change(s);
    assert.equal(order.run(),false,String(change));
    assert.deepEqual(income,[]);
    assert.deepEqual(s.messages,[]);
  }
});

test('two confirmations, repeated callback and a stale model can pay only once',()=>{
  const {ctx,offer}=setup(),held=ctx.held;
  const first=offer(),second=offer();
  let again;
  ctx.sell=(expected,credit)=>{
    assert.equal(expected,held);
    assert.equal(second.run(),false);
    assert.equal(offer(),null);
    assert.equal(credit(),true);
    assert.equal(credit(),false);
    again=credit;
    ctx.held=null;
    return true;
  };
  assert.equal(first.run(),true);
  assert.equal(again(),false);
  assert.equal(first.run(),false);
  ctx.held=held;
  assert.equal(second.run(),false);
  assert.equal(offer(),null);
  assert.equal(wallet.money(),wallet.START+650);
  assert.equal(income.length,1);
  ctx.held=animal();
  assert.ok(offer(),'a newly spawned animal in the same territory has a different model');
});

test('a refused reservation or full wallet leaves the animal and the balance intact',()=>{
  const {ctx,offer,messages}=setup(),{held,sell}=ctx;
  ctx.sell=()=>false;
  assert.equal(offer().run(),false);
  assert.deepEqual(messages,[]);
  ctx.sell=sell;
  wallet.setMoney(wallet.MONEY_MAX-1);
  assert.equal(offer().run(),false);
  assert.equal(wallet.money(),wallet.MONEY_MAX-1);
  assert.equal(ctx.held,held);
  assert.deepEqual(income,[]);
  wallet.reset();
  assert.equal(offer().run(),true);
  assert.equal(wallet.money(),wallet.START+650);
});

test('walk to the customer side of the counter in shops restored from each map',()=>{
  for (const unit of [shop,mappedShop('be-liege'),mappedShop('mahe')]) {
    const {offer,position,pickup}=setup(unit);
    position.z=-1.05;
    assert.equal(offer(),null);
    for (let i=0;i<40;i++) moveInUnit(pickup.layout,position,0,-.08);
    const order=offer();
    assert.ok(order);
    const contact=position.z;
    position.z=pickup.layout.deskZ-1;
    assert.equal(offer(),null);
    assert.equal(order.run(),false);
    position.z=contact;
    pickup.group.name='Alza.cz';
    assert.equal(offer(),null);
    pickup.group.name='Butcher / '+unit.name;
    assert.equal(offer().run(),true);
    assert.equal(wallet.money(),wallet.START+650);
  }
});
