import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { bindPremiumAccount, hasPremium } from '../js/premium/access.js';
import { readStand } from '../js/premium/ventures/model.js';

register(new URL('./three-alias.mjs', import.meta.url));
const disk = new Map();
let denied = false;
Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
  getItem:key=>disk.get(key) ?? null,
  setItem(key,value){if(denied) throw Error('quota');disk.set(key,String(value));},
  removeItem:key=>disk.delete(key),
}});
const dom = new Proxy(function(){}, {
  get:(_,k)=>k===Symbol.toPrimitive?()=>'':k===Symbol.iterator?function*(){}:k==='length'?0:k==='hidden'?true:dom,
  set:()=>true,apply:()=>dom,construct:()=>dom,
});
globalThis.window=globalThis.document=dom;
mock.timers.enable({apis:['setTimeout']});
const wallet=await import('../js/wallet.js');
const {parse,serialize,blank,FREE_SAVE_KEY}=await import('../js/savegame.js');
const c=await import('../js/career.js');
const safe={x:973,z:-1111.66,y:216.7,h:.8};
const label={name:'U Jezu',paint:1};
const saved=()=>JSON.parse(disk.get(FREE_SAVE_KEY));

function load(realistic=true) {
  wallet.reset();
  c.choose({mode:'single',freeroam:true,start:'brno',realistic});
  const h={game:{mode:'play'},input:{keys:new Set(),onKey(){}},parked:[],parkedFleet:[],
    player:{pos:{x:965.1,z:-1115.3},y:216.7,heading:0,grounded:true},
    world:{city:{pois:[{t:'fuel',p:[970,-1111]}],paved:[]}},minimap:{},worldMap:{},
    vehicles:{add:(kind,x,z,heading,color)=>({kind,x,z,heading,color}),remove(){}}};
  c.attach(h);
  c.update(1/60);
}

test('v3 remains optional and opaque future data survives an unrelated save',()=>{
  assert.equal('ventures' in parse(serialize(blank())).state,false);
  const future={realistic:{v:7,prototype:'x',boat:'next',extra:{n:7}}};
  const copy=parse(serialize({...blank(),ventures:future})).state;
  assert.equal(readStand(copy.ventures.realistic),null);
  assert.deepEqual(copy.ventures.realistic,{v:7,boat:'next',extra:{n:7}});
});

test('real career commits once with wallet and shore, rejects stale, denied and unverified operations',async t=>{
  t.mock.method(globalThis,'fetch',async url=>{
    assert.equal(url,'/account/premium/status');
    return Response.json({uid:'test-23',mode:'test',active:true,plan:'monthly',
      serverTime:Date.now(),expiresAt:Date.now()+60000});
  });
  t.after(()=>bindPremiumAccount(null,false));
  load();
  assert.equal(c.saveVenture(undefined,'stand',label,safe),false);
  assert.equal(wallet.money(),2500);
  await bindPremiumAccount('test-23',true);
  assert.ok(hasPremium());
  denied=true;
  assert.equal(c.saveVenture(undefined,'stand',label,safe),false);
  denied=false;
  assert.equal(wallet.money(),2500);
  assert.equal(c.ventureState(),undefined);
  assert.equal(c.saveVenture(undefined,'stand',label,safe),true);
  const stand=c.ventureState();
  assert.equal(c.saveVenture(undefined,'stand',label,safe),false);
  assert.equal(c.saveVenture(stand,'boat',{},safe),true);
  assert.equal(saved().money,350);
  assert.equal(saved().point,'ventures');
  assert.equal(saved().pos.x,973);
  assert.equal(saved().ventures.realistic.boat,'sport');
  assert.equal(c.saveVenture(c.ventureState(),'serve',{drink:'Espresso'},safe),true);
  assert.equal(wallet.money(),405);
  assert.equal(saved().money,405);
  assert.equal(saved().stats.earned,55);
  assert.equal(saved().stats.spent,2150);
  assert.ok(c.autosave('sleep'));
  assert.equal(saved().ventures.realistic.sold,1);
  load(false);
  assert.equal(c.ventureState(),undefined);
  assert.equal(c.saveVenture(undefined,'stand',{name:'Volno',paint:2},safe),true);
  assert.equal(wallet.money(),405);
  assert.equal(saved().ventures.relaxed.name,'Volno');
  assert.equal(saved().ventures.realistic.name,'U Jezu');
  load();
  assert.equal(c.ventureState().boat,'sport');
  const newer=JSON.stringify({...saved(),savedAt:saved().savedAt+1});
  disk.set(FREE_SAVE_KEY,newer);
  assert.equal(c.saveVenture(c.ventureState(),'serve',{drink:'Cappuccino'},safe),false);
  assert.equal(wallet.money(),405);
  assert.equal(disk.get(FREE_SAVE_KEY),newer);
  await bindPremiumAccount(null,false);
  assert.equal(c.ventureState().stock,2);
});
