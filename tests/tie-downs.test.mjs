import test from 'node:test';
import assert from 'node:assert/strict';
import { Bag } from '../js/stores/cart.js';
import { GOODS, goodById, goodsOf } from '../js/stores/catalog.js';
import { STRAP_ID, buyStrap, strapCount, strapPrice, takeStrap, returnStrap } from '../js/stores/tie-downs.js';
import { setPlayRules } from '../js/playrules.js';
import * as wallet from '../js/wallet.js';

function storage() {
  const values = new Map();
  return { getItem: key => values.get(key), setItem: (key,v) => values.set(key,v) };
}
test.afterEach(() => { setPlayRules(null); wallet.reset(); });

test('reusable kits live in the player bag across reloads, outside the food catalogue', () => {
  const store = storage(), bag = new Bag(store, 'one');
  wallet.setMoney(500);
  assert.equal(STRAP_ID, 'tie-down-kit');
  assert.equal(strapPrice(), 249);
  assert.ok(goodById(STRAP_ID).equipment);
  assert.ok(!GOODS.includes(goodById(STRAP_ID)));
  assert.deepEqual(goodsOf('equipment'), []);
  assert.equal(takeStrap(bag), false);
  assert.equal(buyStrap(bag, wallet), true);
  assert.equal(wallet.money(), 251);
  assert.equal(bag.eat(STRAP_ID), null);
  bag.takeAll([{ id: 'mleko', n: 2 }]);
  assert.equal(bag.eat('mleko').id,'mleko');
  assert.equal(bag.count(), 2);
  assert.equal(strapCount(new Bag(store,'two')),0);
  const loaded = new Bag(store, 'one');
  assert.equal(strapCount(loaded),1);
  assert.equal(takeStrap(loaded),true);
  assert.equal(takeStrap(loaded),false);
  assert.equal(strapCount(new Bag(store,'one')),0);
  assert.equal(returnStrap(loaded),true);
  assert.equal(strapCount(new Bag(store,'one')),1);
  assert.equal(wallet.money(),251);
});

test('actual wallet handles unaffordable purchases and zero-price rule sets', () => {
  const bag = new Bag();
  wallet.setMoney(248);
  assert.equal(buyStrap(bag,wallet),false);
  assert.equal(wallet.money(),248);
  wallet.setMoney(0);
  for (const choice of [{mode:'single',freeroam:true,realistic:false},{mode:'server',world:'relaxed'}]) {
    setPlayRules(choice);
    assert.equal(strapPrice(),0);
    assert.equal(buyStrap(bag,wallet),true);
  }
  setPlayRules({mode:'server',world:'realistic'});
  assert.equal(buyStrap(bag,wallet),false);
  assert.equal(wallet.money(),0);
  assert.equal(strapCount(bag),2);
});

test('a full stack or unavailable storage cannot charge or cause a false transfer', () => {
  const store = storage();
  store.setItem('test', JSON.stringify({[STRAP_ID]:99}));
  const bag = new Bag(store,'test');
  wallet.setMoney(500);
  assert.equal(buyStrap(bag,wallet),false);
  assert.equal(returnStrap(bag),false);
  assert.equal(strapCount(bag),99);
  assert.ok(takeStrap(bag));
  store.setItem = () => { throw Error('full'); };
  assert.equal(returnStrap(bag),false);
  assert.equal(takeStrap(bag),false);
  assert.equal(buyStrap(bag,wallet),false);
  assert.equal(strapCount(bag),98);
  assert.equal(strapCount(new Bag(store,'test')),98);
  assert.equal(wallet.money(),500);
});

test('rejected, throwing and reentrant payment callbacks do not duplicate equipment', () => {
  const store=storage(), bag = new Bag(store);
  assert.equal(buyStrap(bag,{canPay:()=>{throw Error('offline');},pay:()=>true}),false);
  for (const pay of [() => false, () => { throw Error('refused'); }]) {
    assert.equal(buyStrap(bag,{pay}),false);
    assert.equal(strapCount(bag),0);
    assert.equal(strapCount(new Bag(store)),0);
  }
  wallet.setMoney(500);
  let reentered;
  wallet.onChange(() => { if (reentered === undefined) reentered=buyStrap(bag,wallet); });
  assert.ok(buyStrap(bag,wallet));
  assert.equal(reentered,false);
  assert.equal(strapCount(new Bag(store)),1);
  assert.equal(wallet.money(),251);
});
