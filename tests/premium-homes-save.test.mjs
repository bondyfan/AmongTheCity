import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { catalog } from '../js/premium/homes/catalog.js';
import { readHomes } from '../js/premium/homes/ledger.js';

register(new URL('./three-alias.mjs', import.meta.url));

test('deeds use the career checkpoint and survive expiry and unrelated saves', async t => {
  const disk=new Map();
  let locked=false, active=true;
  const dom=new Proxy(function(){}, {
    get:(_,k)=>k===Symbol.toPrimitive?()=>'':k===Symbol.iterator?function*(){}:k==='length'?0:k==='hidden'?true:dom,
    set:()=>true, apply:()=>dom, construct:()=>dom,
  });
  const storage={
    getItem:key=>disk.get(key)??null,
    setItem(key,value){if(locked) throw Error('full');disk.set(key,String(value));},
    removeItem:key=>disk.delete(key),
  };
  Object.assign(globalThis,{window:dom,document:dom});
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:storage});
  t.mock.timers.enable({apis:['setTimeout']});
  t.mock.method(globalThis,'fetch',async url=>{
    assert.equal(url,'/account/premium/status');
    return Response.json({uid:'test',active,mode:'test',plan:'monthly',serverTime:Date.now(),expiresAt:Date.now()+60000});
  });
  const access=await import('../js/premium/access.js');
  const wallet=await import('../js/wallet.js');
  const {FREE_SAVE_KEY,parse,serialize}=await import('../js/savegame.js');
  const [studio,flat,other]=catalog;
  await access.bindPremiumAccount('test',true);
  t.after(()=>access.bindPremiumAccount(null,false));
  const read=()=>parse(disk.get(FREE_SAVE_KEY)).state;
  const c=await import('../js/career.js');
  const player={pos:{x:10,z:20},y:0,heading:0,grounded:true};
  const h={player, game:{mode:'play'}, parked:[],parkedFleet:[], input:{keys:new Set(),onKey(){}},
    world:{city:{pois:[],paved:[]}},minimap:{},worldMap:{},vehicles:{remove(){},add(){}}};
  const choice={mode:'single',start:'brno',freeroam:true,realistic:true};
  c.choose(choice);
  c.attach(h);
  c.update(1/60);
  assert.equal(c.homeState(),undefined);
  assert.equal(c.saveHome(undefined,flat.id,'buy'),false);
  assert.equal(disk.get(FREE_SAVE_KEY),undefined);
  wallet.setMoney(flat.price+other.price);
  locked=true;
  assert.equal(c.saveHome(undefined,flat.id,'buy'),false);
  assert.equal(wallet.money(),flat.price+other.price);
  assert.equal(c.homeState(),undefined);
  locked=false;
  assert.ok(c.saveHome(undefined,flat.id,'buy'));
  assert.equal(wallet.money(),other.price);
  assert.equal(read().money,other.price);
  assert.equal(read().stats.spent,flat.price);
  assert.equal(read().point,'homes');
  assert.equal(readHomes(read().homes.realistic).active,studio);
  assert.equal(c.saveHome(undefined,other.id,'buy'),false);
  assert.equal(c.saveHome(c.homeState(),flat.id,'buy'),false);
  assert.ok(c.saveHome(c.homeState(),flat.id,'select'));
  assert.equal(wallet.money(),other.price);
  active=false;
  await access.refreshPremium();
  assert.equal(c.saveHome(c.homeState(),other.id,'buy'),false);
  assert.ok(c.autosave('mission'));
  assert.equal(readHomes(read().homes.realistic).active,flat);
  const position=read().pos;
  c.choose(choice);
  assert.equal(readHomes(c.homeState()).active,flat);
  c.choose({...choice,realistic:false});
  assert.equal(c.homeState(),undefined);
  c.choose(choice);
  c.attach(h);
  c.update(1/60);
  active=true;
  await access.refreshPremium();
  assert.equal(readHomes(c.homeState()).active,flat);
  const newer=serialize({...read(),pos:position,savedAt:read().savedAt+1});
  disk.set(FREE_SAVE_KEY,newer);
  assert.equal(c.saveHome(c.homeState(),other.id,'buy'),false);
  assert.equal(wallet.money(),other.price);
  assert.equal(disk.get(FREE_SAVE_KEY),newer);

  const mp={mode:'server',uid:'test',world:'realistic',version:1};
  c.choose(mp);
  c.attach(h);
  c.update(1/60);
  assert.equal(c.homeState(),undefined);
  wallet.setMoney(flat.price+other.price);
  assert.ok(c.saveHome(undefined,flat.id,'buy'));
  const mpKey=c.multiplayerKey();
  const slot=parse(disk.get(mpKey)).state;
  assert.equal(readHomes(slot.homes.realistic).active,studio);
  slot.homes.realistic.active=flat.id;
  const changed=serialize(slot);
  disk.set(mpKey,changed);
  assert.equal(c.autosave('mission'),false);
  assert.equal(c.saveHome(c.homeState(),other.id,'buy'),false);
  assert.equal(wallet.money(),other.price);
  assert.equal(disk.get(mpKey),changed);
  c.choose({...mp, uid:'second'});
  assert.equal(c.homeState(),undefined);
  c.choose(mp);
  assert.equal(readHomes(c.homeState()).active,flat);
});

test('offline account recovery keeps the deed and debit together for just one character', async t => {
  const { accountSaves, useSaves, soloStore } = await import('../js/account-saves.js');
  const { freeSlot } = await import('../js/free-slots.js');
  const { parse } = await import('../js/savegame.js');
  const { homeChange } = await import('../js/premium/homes/ledger.js');
  const disk=new Map(), remote={};
  const storage={
    getItem:key=>disk.get(key)??null,
    setItem:(key,value)=>disk.set(key,String(value)),
    removeItem:key=>disk.delete(key),
  };
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:storage});
  t.after(()=>useSaves(null));
  const key=freeSlot('a'.repeat(32)), sibling=freeSlot('b'.repeat(32));
  const [,flat] = catalog;
  const buy=homeChange(undefined,flat.id,'buy');
  const {next}=homeChange(buy.next,flat.id,'select');
  const state={v:3,money:buy.cost+17,freeCharacter:{name:'Reality',realistic:true}};
  const tick=()=>new Promise(resolve=>setImmediate(resolve));
  useSaves(accountSaves({uid:'A'},async()=>{throw Error('offline');},()=>{}));
  const old=soloStore(key);
  assert.ok(old.save({...state,money:state.money-buy.cost,homes:{realistic:next}}));
  await tick();
  useSaves(accountSaves({uid:'B'},assert.fail,assert.fail));
  assert.equal(soloStore(key).peek().reason,'empty');
  assert.equal(old.save(state),false);
  useSaves(accountSaves({uid:'A'},async(_,row)=>{
    const clean=parse(JSON.stringify(row.state));
    remote[row.slot]={revision:row.revision,state:clean.state};
  },assert.fail));
  assert.equal(soloStore(sibling).peek().reason,'empty');
  assert.equal(soloStore(key).load().state.money,17);
  await tick();
  assert.equal(remote[key].state.money,17);
  disk.clear();
  useSaves(accountSaves({uid:'A',saves:remote},assert.fail,assert.fail));
  const restored=soloStore(key).load().state;
  assert.equal(readHomes(restored.homes.realistic).active,flat);
  assert.equal(restored.money,17);
  const future={v:2,ids:['future'],active:'future',notes:['untouched']};
  const newer=parse(JSON.stringify({...restored,homes:{realistic:future}})).state;
  assert.equal(readHomes(newer.homes.realistic),null);
  assert.deepEqual(newer.homes.realistic,future);
});
