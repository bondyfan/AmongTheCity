import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { register } from 'node:module';
import './car-canvas.mjs';
import { decodeMap } from '../js/mapcodec.js';
import { Terrain, groundFor } from '../js/terrain.js';
import { Bag } from '../js/stores/cart.js';
import { strapPrice, strapCount, STRAP_ID } from '../js/stores/tie-downs.js';
import { setPlayRules } from '../js/playrules.js';
import * as wallet from '../js/wallet.js';
register(new URL('./three-alias.mjs',import.meta.url));
const { classify } = await import('../js/interiors.js');
const { landmarkOf } = await import('../js/landmarks.js');
const { storeChain, chainById } = await import('../js/stores/chains.js');
const { siteOf, makeSite, inRing } = await import('../js/stores/site.js');
const { hobbyLayout } = await import('../js/stores/hobby/layout.js');
const { HobbyShop } = await import('../js/stores/hobby/shop.js');
const { FuelShop } = await import('../js/stores/fuel/shop.js');
const { fuelLayout } = await import('../js/stores/fuel/layout.js');
const { pushOut } = await import('../js/stores/fixtures.js');
const { tenantPanel } = await import('../js/stores/tenant.js');
const { withTrunkFinds } = await import('../js/hunting/trunk-finds.js');
const { withCargoKits, recoverKits } = await import('../js/hunting/cargo-kits.js');

test.afterEach(() => { setPlayRules(null); wallet.reset(); });

const box = { t:'retail', h:7, o:[[0,0],[56,0],[56,42],[0,42]] };
test('only independent DIY buildings become hobby markets', () => {
  for (const n of ['UNI HOBBY','UNI-Hobby','bauMax','Hornbach','OBI','BAUHAUS','HECHT','Mountfield','Brico']) {
    assert.equal(classify({...box,n}),'hobby');
    assert.equal(storeChain({...box,n})?.kind,'hobby');
    assert.equal(tenantPanel({},n),false);
  }
  assert.equal(landmarkOf({...box,u:'doityourself'}).chain.kind,'hobby');
  assert.equal(classify({...box,n:'Lidl',u:'supermarket'}),'supermarket');
  assert.equal(classify({...box,n:'OBI',t:'apartments',u:'doityourself'}),'flats');
  assert.equal(classify({...box,n:'Servis',u:'hardware'}),'shop');
  for (const n of ['ASKO','Sconto','Jysk','IKEA','bauMax nábytek','Nábytek Hobby']) {
    const f={...box,n,u:n==='bauMax nábytek'?'supermarket':'furniture'};
    assert.equal(classify(f),'shop');
    assert.equal(storeChain(f),null);
  }
  for(const f of [{n:'OBI',t:'apartments',u:'doityourself'}, {n:'Hobby Bike',u:'bicycle'},
    {n:'Hobby Bar',u:'bar'}, {n:'OBI',u:'fast_food'}, {n:'Hornbach',u:'department_store'},
    {n:'Bauhaus',t:'roof'}, {n:'Mountfield',u:'supermarket'}, {n:'Brico',lv:6},
    {n:'OBI',y:3}, {n:'Autobazar'}, {n:'HECHT',sealed:true}])
    assert.equal(storeChain({...box,...f}),null);
});

function branch(tile, name, region='cz') {
  const path = new URL('../public/data/regions/'+region+'/tiles/'+tile+'.atc', import.meta.url);
  const cell = decodeMap(gunzipSync(readFileSync(path)));
  const f = cell.buildings.find(o=>o.n===name && storeChain(o)?.kind==='hobby');
  assert.ok(f, name+' '+tile);
  const chain=storeChain(f),site=siteOf(f,chain,cell);
  assert.equal(landmarkOf(f).chain,chain);
  assert.equal(landmarkOf(structuredClone(f)).chain,chain);
  const rec={ f, chain, site, base:0, open:true };
  return { rec, layout:hobbyLayout(site,rec), cell };
}

test('Mr.Bricolage in Liège leaves an approach clear of the adjacent building', () => {
  const {rec:{site,f},cell}=branch('0_-31','Mr.Bricolage','be-liege');
  for (const other of cell.buildings) {
    if (other===f || other.t==='roof' || (other.y??0)>.5) continue;
    for (const d of [.2,1,2,3,4,5]) assert.ok(!inRing(other.o,...site.dw(0,d)));
  }
});

test('the hobby entrance and racks retain headroom above sloping ground', () => {
  const site=makeSite({...box,_gfall:3.2},chainById('unihobby'),0);
  assert.ok(site.floor>2.55);
  assert.ok(site.glassTop-site.floor>2.55);
  assert.ok(site.spots.canopy.y-site.floor>2.55);
  assert.ok(hobbyLayout(site).rows.every(f=>f.h>=4 && f.h<site.hF-site.floor-1));
});

test('the Trnová shop floor clears the surveyed rise below aisle 01', () => {
  const {rec:{site,f},layout:L}=branch('0_-1','Baumax');
  const terrain=new Terrain();
  const grid=readFileSync(new URL('../public/data/terrain/0_-1.bin',import.meta.url));
  terrain.grids.set('0,-1',new Int16Array(grid.buffer, grid.byteOffset,grid.byteLength/2));
  const base=groundFor(f,terrain);
  assert.ok(base+site.floor>terrain.heightAt(500,-2840));
  for (let a=0;a<L.room.D;a++) for (let b=0;b<L.room.W;b++) {
    assert.ok(base+site.floor>terrain.heightAt(...L.room.at(a,b)));
  }
});

for (const [tile, name, region] of [
  ['-1_-1','Uni Hobby'], ['0_-1','Baumax'], ['-1_0','Mountfield'], ['-19_-3','OBI'],
  ['-22_-2','Hornbach'], ['-16_14','Baumax'], ['22_10','Baumax'], ['1_-32','Hubo','be-liege'],
  ['-2_-14','Mountfield'],
]) test(name+' '+tile+' has an unobstructed route through the actual footprint', () => {
  const {rec:{site,f},layout:L}=branch(tile,name,region);
  assert.equal(site.segs.filter(s=>s.kind==='door').length,1);
  assert.ok(L.rows.some(f=>f.h>=4));
  for (const dept of ['tools','garden','timber']) assert.ok(L.rows.some(f=>f.dept===dept),dept);
  for (const [a,b,c,d] of L.colliders) {
    for (const x of [a,b]) for (const z of [c,d]) assert.ok(inRing(f.o,...site.world(x,z)));
    assert.ok(pushOut(L.colliders,(a+b)/2,(c+d)/2,.4));
  }
  const route = [L.room.from(site.door.x,site.door.z), [L.shelf.a,L.shelf.b],
    [L.till.a,L.shelf.b],[L.till.a,L.till.b],[L.till.a,L.shelf.b],[0,L.shelf.b]];
  for(let i=1;i<route.length;i++) {
    const [a,b]=route[i-1],[c,d]=route[i];
    for(let k=1;k<=60;k++) {
      const p=L.room.at(a+(c-a)*k/60,b+(d-b)*k/60);
      assert.ok(inRing(f.o,...p));
      assert.equal(pushOut(L.colliders,...site.local(...p),.42),null);
    }
  }
});

function visit(bag, fuel=false) {
  const chain=chainById(fuel?'fuel-shell':'unihobby');
  const f={...box,n:chain.label},site=makeSite(f,chain,0);
  const rec={ f,chain,site,open:true,base:0 }, player={ y:site.floor+.03 };
  const notes=[],d={ bag,wallet,hour:()=>13,player:()=>player,world:{stores:{bag}},toast:m=>notes.push(m) };
  const L=fuel?fuelLayout(site):hobbyLayout(site,rec);
  const shop=fuel?new FuelShop(rec,L,d):new HobbyShop(rec,L,d);
  const env={player,onFoot:true};
  function at(p) {
    shop.update(.016,p.x,p.z,true,env);
    return shop.use(p.x,p.z,env);
  }
  return {shop,notes,d,env,pick:()=>at(L.shelf),pay:()=>at(L.till)};
}

test('the same bag buys one kit per pickup at either counter in both rule sets', () => {
  for (const realistic of [true,false]) {
    setPlayRules({mode:'single',freeroam:true,realistic});
    wallet.setMoney(500);
    const bag=new Bag();
    let n=0;
    for(const fuel of [false,true]) {
      const v=visit(bag,fuel);
      assert.ok(v.pick());
      v.pick();
      assert.equal(strapCount(bag),n);
      assert.ok(v.pay());
      v.pay();
      n++;
      assert.equal(strapCount(bag),n);
      assert.equal(wallet.money(),500-n*strapPrice());
      assert.match(v.notes.at(-1),realistic?/Zaplaceno/:/zdarma/);
    }
  }
});

test('reservation cancels outside, on rule or bag change and never charges on failure', () => {
  const bag=new Bag(),v=visit(bag);
  wallet.setMoney(0);
  v.pick(); v.pay();
  assert.match(v.notes.at(-1),/Nemáš/);
  assert.equal(strapCount(bag),0);
  wallet.setMoney(300);
  v.shop.update(.016,0,0,false,v.env);
  assert.equal(v.pay(),false);
  v.pick();
  setPlayRules({mode:'server',world:'relaxed'});
  assert.equal(v.pay(),false);
  v.pick();
  v.d.world.stores.bag=new Bag();
  assert.equal(v.pay(),false);
  assert.equal(strapCount(bag),0);
  v.d.world.stores.bag=bag;
  setPlayRules(null);
  bag.items.set(STRAP_ID,99);
  v.pick(); v.pay();
  assert.match(v.notes.at(-1),/plná/);
  assert.equal(strapCount(bag),99);
  assert.equal(wallet.money(),300);
});

test('a reservation cannot be completed from a car, roof, or closed shop', () => {
  const bag=new Bag(),v=visit(bag);
  wallet.setMoney(500);
  v.pick();
  v.env.onFoot=false;
  assert.equal(v.pay(),false);
  v.env.onFoot=true;
  assert.equal(v.pay(),false);
  v.pick();
  v.env.player.y+=6;
  assert.equal(v.pay(),false);
  v.env.player.y-=6;
  v.pick();
  v.d.hour=()=>22;
  assert.equal(v.pay(),false);
  assert.equal(strapCount(bag),0);
  assert.equal(wallet.money(),500);
});

test('a purchased kit attaches to a stag once and returns to the persisted player bag', async t => {
  const {Group} = await import('three');
  const {makeAnimal,disposeAnimal}=await import('../js/wildlife/models.js');
  const {placement,roofSpace}=await import('../js/hunting/cargo-space.js');
  const {restoreCargo}=await import('../js/hunting/trunk-cargo.js');
  const {secure,releaseKit}=await import('../js/hunting/cargo-belts.js');
  const car={kind:'octavia',mesh:new Group()};
  car.mesh.userData.body=new Group();
  const animal={root:makeAnimal('stag'),species:'stag',scale:1};
  t.after(()=>disposeAnimal(animal.root));
  const e=placement(animal,roofSpace(car),[]);
  assert.ok(e);
  restoreCargo(car,e);
  const storage=new Map(), store={getItem:k=>storage.get(k), setItem:(k,v)=>storage.set(k,v)};
  const reload=()=>new Bag(withCargoKits(withTrunkFinds(store)),'test-bag');
  const bag=reload(),v=visit(bag);
  wallet.setMoney(500);
  v.pick(); v.pay();
  assert.ok(!e.belts);
  assert.equal(strapCount(reload()),1);
  assert.ok(secure(e,car,bag));
  assert.equal(secure(e,car,bag),false);
  assert.equal(strapCount(reload()),0);
  assert.ok(releaseKit(e));
  assert.equal(releaseKit(e),false);
  assert.equal(strapCount(reload()),1);
  assert.equal(wallet.money(),251);
  assert.ok(secure(e,car,bag));
  const afterRestart=reload();
  assert.equal(strapCount(afterRestart),0);
  recoverKits(afterRestart);
  recoverKits(afterRestart);
  assert.equal(strapCount(reload()),1);
  assert.equal(releaseKit(e),false);
  assert.equal(strapCount(reload()),1);
});
