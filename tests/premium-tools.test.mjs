import test from 'node:test';
import assert from 'node:assert/strict';
import { createTools, TOOLS } from '../js/theft/trade/tools.js';
import * as wallet from '../js/wallet.js';
import { createWorkshop } from '../js/premium/tools/model.js';
import { finish, paints, patterns } from '../js/premium/tools/finish.js';
import { install } from '../js/premium/tools/install.js';
import { equipment, options } from '../js/theft/security/equipment.js';
import { legacyId } from '../js/premium/fleet/records.js';

const [pick,pro,starter,decoder] = TOOLS;
const lock = { tool:'pick', phase:'lock', tier:1 };

function setup() {
  wallet.setMoney(40000);
  const values = new Map(), records = new Set(['other:record']);
  const state = { key:'cz:player-a', premium:false, near:true };
  const bag = { store:{ finds:records }, key:'bag-a', save:() => true };
  const dealer = { ready:true, valid:() => state.near };
  const tools = createTools({ bag, dealer, enabled:() => true, notify() {}, tierOf:() => 1 });
  const storage = () => ({
    getItem:k => values.get(k) ?? null,
    setItem(k,v) { if (state.full) throw Error('quota'); values.set(k,v); },
  });
  const equipment = { ...tools, atShop:() => dealer.ready && dealer.valid() };
  const reload = () => createWorkshop({ profileKey:() => state.key, premium:() => state.premium,
    storage, equipment });
  return { values, records, state, bag, tools, equipment, reload, model:reload() };
}

test('Free keeps every ordinary tool, price, repair and tier, Premium grants no equipment',() => {
  const { model, tools, records, values, state } = setup();
  state.premium = true;
  for (const t of TOOLS) assert.equal(model.apply(t,'bay.mesh'),'missing');
  assert.equal(model.observe(null,lock),undefined);
  assert.equal(wallet.money(),40000);
  assert.equal(values.size,0);
  state.premium = false;
  for (const t of TOOLS) {
    if (t.trust) assert.equal(tools.buy(t),false);
    while (tools.trust < t.trust) tools.handedOver();
    const before = wallet.money();
    assert.ok(tools.buy(t));
    assert.equal(before-wallet.money(),t.price);
    assert.equal(model.apply(t,'bay.mesh'),'premium');
  }
  assert.equal(model.diagnostics(),null);
  assert.equal(values.size,0);
  const access = Array.from({length:5},(_,i) => [tools.toolFor(i+1,'lock'),tools.toolFor(i+1,'start')]);
  assert.deepEqual(access,[['pro','hands'],['pro','hands'],['pro','starter'],['pro','decoder'],['decoder','decoder']]);
  const money = wallet.money(), inventory = [...records];
  state.premium = true;
  for (const t of TOOLS) assert.equal(model.apply(t,'violet.race'),'saved');
  assert.deepEqual(model.diagnostics().tiers.map(t => [t.lock,t.start]),access);
  assert.deepEqual([...records],inventory);
  assert.equal(wallet.money(),money);
  assert.equal(tools.skill,0);
  assert.ok(tools.mistake(pro.id,.5));
  assert.equal(tools.quote(pro).health,93);
  state.premium = false;
  assert.ok(tools.buy(pro));
  assert.equal(wallet.money(),money-Math.ceil(pro.price*7/150));
  assert.equal(model.inspect(pro).current,'violet.race');
});

test('each owned tool retains only its own earned finishes across expiry and repair',() => {
  const { model, tools, reload, state } = setup();
  state.premium = true;
  assert.ok(tools.buy(pick));
  for (const p of paints.slice(1)) for (const t of patterns) {
    assert.equal(model.apply(pick,p.id + '.' + t.id),'saved');
  }
  assert.equal(model.apply(pick,'bay.mesh'),'saved');
  assert.equal(model.inspect(pick).saved.length,12);
  for (let i=0;i<5;i++) tools.mistake('pick');
  assert.equal(model.apply(pick,'stock'),'missing');
  state.premium = false;
  assert.ok(tools.buy(pick));
  const resumed = reload();
  assert.equal(resumed.inspect(pick).current,'bay.mesh');
  assert.equal(resumed.apply(pick,'stock'),'saved');
  assert.equal(resumed.apply(pick,'bay.mesh'),'saved');
  tools.handedOver();
  assert.ok(tools.buy(pro));
  assert.equal(resumed.apply(pro,'bay.mesh'),'premium');
  assert.equal(resumed.inspect(pro).current,'stock');
  assert.equal(resumed.apply({...pro},'stock'),'unavailable');
  assert.equal(resumed.apply(starter,'stock'),'missing');
  assert.equal(resumed.apply(decoder,'stock'),'missing');
});

test('a passive report records only actual wear after a result, never targets or identity',() => {
  const { model, state, tools } = setup();
  tools.buy(pick);
  assert.equal(model.observe(null,lock),undefined);
  state.premium = true;
  const report = model.observe(null,{ ...lock, seed:100, carName:'Private', uid:123 });
  assert.equal(model.diagnostics().attempts.length,0);
  assert.ok(tools.mistake('pick',.5));
  state.premium = false;
  report('success',1);
  assert.equal(model.diagnostics(),null);
  state.premium = true;
  assert.deepEqual(model.diagnostics().attempts,[{ ...lock, result:'success', mistakes:1, wear:12 }]);
  model.observe(null,lock)('cancel',0);
  assert.equal(model.diagnostics().attempts.length,1);
  for (let i=0;i<18;i++) model.observe(null,{tool:'hands',tier:2,phase:'start'})('success',i);
  const rows = model.diagnostics().attempts;
  assert.equal(rows.length,12);
  assert.equal(rows.at(-1).mistakes,6);
  assert.equal(rows[0].wear,0);
  assert.equal(tools.skill,0);
  assert.equal(tools.quote(pick).health,88);
});

test('stale panels, profile swaps, character bag changes and remote attempts cannot save',() => {
  const { model, state, bag, values, tools, reload } = setup();
  state.premium = true;
  tools.buy(pick);
  assert.equal(model.apply(pick,'bay.race'),'saved');
  state.near = false;
  assert.equal(model.apply(pick,'copper.silk'),'unavailable');
  assert.equal(model.diagnostics(),null);
  const report = model.observe(null,lock);
  const snapshot = [...values];
  state.near = true;
  state.key = 'mp:player-b';
  report('success',0);
  assert.equal(model.inspect(pick),null);
  assert.equal(model.apply(pick,'copper.silk'),'unavailable');
  assert.equal(reload().inspect(pick).current,'stock');
  state.key = null;
  assert.equal(reload().apply(pick,'bay.race'),'unavailable');
  state.key = 'cz:player-a';
  bag.key = 'bag-b';
  assert.equal(model.apply(pick,'copper.silk'),'unavailable');
  assert.deepEqual([...values],snapshot);
});

test('bad input, future data and storage failures do not replace old records',() => {
  const { model, state, values, tools } = setup();
  state.premium = true;
  tools.buy(pick);
  for (const id of ['bay.silk.x','stock.silk','__proto__','bad','bay.url(x)',null,{}]) {
    assert.equal(finish(id),undefined);
    assert.equal(model.apply(pick,id),'unavailable');
  }
  model.apply(pick,'copper.mesh');
  state.full = true;
  assert.equal(model.apply(pick,'bay.mesh'),'storage');
  model.observe(null,lock)('success',0);
  assert.equal(model.diagnostics().incomplete,true);
  assert.equal(model.diagnostics().attempts.length,0);
  assert.equal(model.inspect(pick).current,'copper.mesh');
  state.full = false;
  const key = [...values.keys()][0];
  for (const raw of ['{','{"v":4}',JSON.stringify({ v:1, items:{pick:{saved:['bogus'],current:'bogus'}}, attempts:[] })]) {
    values.set(key,raw);
    assert.equal(model.apply(pick,'stock'),'storage');
    assert.equal(model.observe(null,lock),undefined);
    assert.equal(values.get(key),raw);
  }
  assert.equal(tools.toolFor(1,'lock'),'pick');
});

test('inactive world and missing theft activity require no global registration',() => {
  const { signal } = new AbortController();
  assert.deepEqual(install({ signal, profileKey:() => null }),{});
  assert.equal(install({ signal, profileKey:() => 'test' }).dispose,undefined);
});

test('switching or archiving a fleet car preserves its own protection without gifting it to a twin',() => {
  const { bag } = setup();
  const same = { kind:'fabia', owned:true, _buySeed:11, color:42, look:1 };
  let car = { ...same };
  const ctx = { bag, owned:() => car, enabled:() => true, notify() {} };
  let gear = equipment(ctx);
  assert.ok(gear.buy(car,options[0]));
  const old = { ...same, fleetId:legacyId({...same, seed:11}) };
  car = { ...old };
  gear = equipment(ctx);
  assert.equal(gear.read(),options[0].bit);
  car.fleetStored = true;
  car = { ...same, fleetId:'twin-one' };
  assert.equal(gear.read(),0);
  assert.ok(gear.buy(car,options[1]));
  car.fleetStored = true;
  car = { ...same, fleetId:'twin-two' };
  assert.equal(gear.read(),0);
  assert.ok(gear.buy(car,options[2]));
  car.fleetStored = false;
  car = { ...same, fleetId:'twin-one' };
  assert.equal(gear.read(),options[1].bit);
  car.fleetStored = true;
  car = { ...same, fleetId:'twin-two' };
  assert.equal(gear.read(),0);
  car = old;
  assert.equal(gear.read(),options[0].bit);
});
