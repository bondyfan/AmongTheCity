import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';

register(new URL('./three-alias.mjs',import.meta.url));
const { landmarkOf, landmarkSolids, solidHas } = await import('../js/landmarks.js');
const { decodeMap } = await import('../js/mapcodec.js');
const { servicesInto } = await import('../js/d11services.js');
const { pumpPrice } = await import('../js/prices.js');
const { frameOf, pumpAt, shopAt, indexPumps, resetPumps } = await import('../js/pumps.js');
const { islandsOf } = await import('../js/forecourt.js');
const { siteOf, inRing, apronOf } = await import('../js/stores/site.js');
const { stampFuelShops } = await import('../js/stores/fuel/sites.js');
const { fuelLayout } = await import('../js/stores/fuel/layout.js');
const { FuelShop } = await import('../js/stores/fuel/shop.js');
const { pushOut } = await import('../js/stores/fixtures.js');
const { Bag } = await import('../js/stores/cart.js');
const { STRAP_ID, strapCount, strapPrice } = await import('../js/stores/tie-downs.js');
const { withTrunkFinds } = await import('../js/hunting/trunk-finds.js');
const { withCargoKits, changeTie } = await import('../js/hunting/cargo-kits.js');
const wallet = await import('../js/wallet.js');
const { setPlayRules } = await import('../js/playrules.js');
const { packRoom, roomSize } = await import('../js/webgpu/room-light.js');
const { atlasMark, releaseMark, setWordmarkRenderer } = await import('../js/wordmarkatlas.js');
const { signBrand } = await import('../js/stores/signs.js');
const { chainById } = await import('../js/stores/chains.js');

test('a recycled supermarket slot refreshes the WebGPU page when the Osice sign arrives',()=>{
  const words=[], prior=globalThis.document;
  const g=new Proxy({measureText:()=>({width:200}),fillText:s=>words.push(s)},
    {get:(obj,key)=>obj[key]??(()=>{})});
  globalThis.document={createElement:()=>({getContext:()=>g})};
  setWordmarkRenderer({copyTextureToTexture(){}});
  const sign=id=>{
    const b=signBrand(chainById(id));
    return atlasMark(b,b.label);
  };
  let mol,penny,orlen;
  try {
    mol=sign('fuel-mol');
    penny=sign('penny');
    const {page,slot}=penny.userData.mark;
    releaseMark(penny);
    const version=page.tex.version;
    orlen=sign('fuel-benzina');
    assert.equal(orlen.userData.mark.page,page);
    assert.equal(orlen.userData.mark.slot,slot);
    assert.ok(page.tex.version>version);
    assert.match(words.at(-1),/ORLEN/);
  } finally {
    for (const m of [mol,penny,orlen]) if(m) releaseMark(m);
    setWordmarkRenderer(null);
    if(prior) globalThis.document=prior;
    else delete globalThis.document;
  }
});

function survey(t) {
  for (const _ of stampFuelShops(t,t.buildings)) { /* drain the tile steps */ }
  return t.pois.find(p=>p.t==='fuel');
}

function checkRoute(site,layout) {
  const {room,desk,till,shelf,left,colliders,fixtures}=layout;
  for (const f of fixtures) for (const x of [-1,1]) for (const z of [-1,1]) {
    assert.ok(inRing(site.ring,...room.at(f.a+z*f.d/2,f.b+x*f.w/2)),f.kind);
  }
  const rack=left ? 1.65 : room.W-1.65;
  const path=[[0,room.bd],[1,room.bd],[1,rack],[shelf.a,rack],[desk-1.6,rack],
    [desk-1.6,till.b],[desk-1.6,room.bd],[0,room.bd]];
  for(let i=1;i<path.length;i++) {
    const [a,b]=path[i-1],[u,v]=path[i];
    for(let n=0;n<=100;n++) {
      const p=room.at(a+(u-a)*n/100,b+(v-b)*n/100);
      assert.ok(inRing(site.ring,...p));
      assert.equal(pushOut(colliders,...site.local(...p),.32),null);
    }
  }
}

for (const [tile,points] of [
  ['-1_0',[[-97.6,'benzina'],[-1688.9,'mol']]],
  ['-1_-3',[[-4133.5,'benzina'],[-4192.7,'benzina']]],
  ['0_-1',[[3185.6,'shell']]],
]) test('ATC1 '+tile+': one building per shop, matching worker, door, aisles, pump and price',()=>{
  const path=new URL('../public/data/regions/cz/tiles/'+tile+'.atc',import.meta.url);
  const t=servicesInto(decodeMap(gunzipSync(readFileSync(path))));
  const n=t.buildings.length, fuels=t.pois.filter(p=>p.t==='fuel');
  const prices=p=>['benzin','nafta','elektro'].map(type=>pumpPrice(p.n,type));
  const before=fuels.map(p=>[p.p,frameOf(null,p),prices(p)]);
  resetPumps();
  survey(t);
  indexPumps(t.pois);
  assert.deepEqual(fuels.map(p=>[p.p,frameOf(null,p),prices(p)]),before);
  for(const [x,brand] of points) {
    const p=fuels.find(p=>p.p[0]===x);
    assert.ok(p?.shop,'missing '+x);
    const matches=t.buildings.filter(b=>b._fuelShop && inRing(b.o,...p.shop.map((v,i)=>v+(v-p.cv[i])*.01)));
    assert.equal(matches.length,1);
    const f=matches[0],lm=landmarkOf(f);
    assert.equal(lm.chain.id,'fuel-'+brand);
    const site=siteOf(f,lm.chain,null);
    assert.deepEqual([site.door.x,site.door.z],p.shop);
    const worker=JSON.parse(JSON.stringify(f));
    assert.deepEqual(siteOf(worker,landmarkOf(worker).chain,null).door,site.door);
    assert.equal(site.spots.bay,null);
    assert.ok(apronOf(site,()=>-2).d<=2);
    const walls=landmarkSolids(worker).filter(s=>s.bot<site.floor+1.6);
    for(let d=-1;d<1;d+=.05) assert.ok(!walls.some(s=>solidHas(s,...site.dw(0,d))));
    assert.ok(walls.some(s=>solidHas(s,...site.dw(site.door.w/2+.5,-.05))));
    checkRoute(site,fuelLayout(site));
    const frame=frameOf(null,p), {across,pump}=islandsOf(frame);
    for (const b of across) for (const a of [-pump,pump]) {
      const u=frame.x+frame.lx*a+frame.cx*b,v=frame.z+frame.lz*a+frame.cz*b;
      assert.equal(pumpAt(null,u,v),p);
      assert.equal(shopAt(null,u,v),null);
      assert.equal(inRing(f.o,u,v),false);
    }
  }
  const shops=t.buildings.filter(f=>f._fuelShop);
  survey(t);
  assert.equal(t.buildings.length,n);
  assert.deepEqual(t.buildings.filter(f=>f._fuelShop),shops);
  resetPumps();
});

function example() {
  const roof={t:'roof',h:4.5,o:[[-12,-7],[12,-7],[12,7],[-12,7]]};
  const shop={t:'retail',h:4,o:[[-9,10],[9,10],[9,22],[-9,22]]};
  return servicesInto({pois:[{p:[0,0],n:'MOL',t:'fuel'}],buildings:[roof,shop],roads:[]});
}

test('one sales floor per canopy, paving only in the opening, lights local to the counter',()=>{
  const t=example(),walks=[];
  t.pois.push(structuredClone(t.pois[0]));
  for (const _ of stampFuelShops(t,t.buildings,walks)) {}
  assert.equal(t.pois.filter(p=>p.shop).length,1);
  assert.equal(walks.length,1);
  assert.equal(walks[0].t,'pedestrian');
  assert.ok(inRing(walks[0].o,0,9));
  assert.ok(!inRing(walks[0].o,0,0));
  const f=t.buildings[1],site=siteOf(f,landmarkOf(f).chain,null);
  const layout=fuelLayout(site);
  const store={site,base:100,open:true,full:{layout}};
  const data=new Float32Array(roomSize);
  const eye={x:layout.till.x,y:101.6,z:layout.till.z};
  packRoom(data,0,eye,1,1,null,null,store);
  assert.ok(data[83]>0 && data[95]>0);
  assert.ok(data[87]<0 && data[99]>0);
  assert.ok(Math.hypot(data[80],data[82])<1.5);
  packRoom(data,0,eye,1,1,null,null,null);
  assert.equal(data[83],0);
  assert.equal(data[95],0);
});

test('no new building at unstaffed, obstructed or unsuitable sites',()=>{
  assert.deepEqual(survey(example()).shop,[0,10]);
  for(const edit of [
    t=>t.buildings.pop(),
    t=>delete t.pois[0].cv,
    t=>t.pois[0].n='ČEPRO Tankomat',
    t=>t.pois[0].n='ORLEN Express',
    t=>t.buildings[1].n='Autoservis',
    t=>t.buildings[1].t='house',
    t=>t.buildings[1].u='doityourself',
    t=>t.buildings[1].o[0][1]=6,
    t=>t.buildings.push(structuredClone(t.buildings[1])),
    t=>t.buildings.push({t:'roof',y:4,o:[[-13,12],[13,12],[13,13],[-13,13]]}),
    t=>t.roads.push({p:[[-22,16],[22,16]],w:3.6,d:1}),
    t=>t.roads.push({p:[[-22,8],[22,8]],w:3.6,d:1}),
    t=>t.barriers=[{p:[[-8,9],[8,9]]}],
    t=>t.pois[0].cv=[0,5,1,0,12,7],
  ]) {
    const t=example();
    edit(t);
    const original=structuredClone(t.buildings);
    assert.equal(survey(t).shop,false,String(edit));
    assert.deepEqual(t.buildings,original);
  }
});

function visit() {
  const t=example();
  survey(t);
  const f=t.buildings[1],chain=landmarkOf(f).chain,site=siteOf(f,chain,null);
  const rec={chain,site,f,base:0,open:true},layout=fuelLayout(site);
  const player={y:site.floor+.03},env={player,onFoot:true},notices=[];
  const data=new Map(),storage={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)};
  const read=()=>new Bag(withCargoKits(withTrunkFinds(storage)));
  const bag=read(),world={stores:{bag}};
  const shop=new FuelShop(rec,layout,{player:()=>player,world,bag,wallet,hour:()=>1,toast:s=>notices.push(s)});
  const use=p=>shop.use(p.x,p.z,env);
  const update=(inside=true)=>shop.update(.016,0,0,inside,env);
  setPlayRules({mode:'single',freeroam:true,realistic:true});
  wallet.setMoney(500);
  update();
  return {shop,world,read,bag,use,update,env,notices,...layout};
}

test('one paid kit persists in the shared bag, including tie and release',()=>{
  const {shop,bag,use,read,shelf,till,notices}=visit();
  assert.equal(shop.foodAt(till.x,till.z).menu,'shop');
  assert.ok(use(shelf));
  assert.equal(shop.foodAt(till.x,till.z),null);
  assert.equal(wallet.money(),500);
  assert.equal(strapCount(bag),0);
  wallet.setMoney(strapPrice()-1);
  assert.ok(use(till));
  assert.match(notices.at(-1),/Nemáš dost/);
  assert.equal(strapCount(read()),0);
  assert.equal(wallet.money(),strapPrice()-1);
  wallet.setMoney(500);
  assert.ok(use(till));
  assert.equal(use(till),false);
  assert.equal(wallet.money(),500-strapPrice());
  assert.equal(strapCount(read()),1);
  assert.ok(changeTie(bag,true));
  assert.equal(strapCount(bag),0);
  assert.ok(changeTie(bag,false));
  assert.equal(strapCount(read()),1);
});

test('exit, change of rules, floor, bag, vehicle and full stack cannot charge the shopper',()=>{
  for (const interrupt of [
    v=>v.update(false),
    v=>setPlayRules({mode:'single',freeroam:true,realistic:false}),
    v=>v.env.player.y+=4,
    v=>v.world.stores.bag=v.read(),
    v=>v.env.onFoot=false,
    v=>v.bag.items.set(STRAP_ID,99),
    v=>v.bag.store.setItem=()=>{throw Error('Storage unavailable');},
  ]) {
    const v=visit();
    v.use(v.shelf);
    interrupt(v);
    const n=strapCount(v.bag);
    v.update();
    v.use(v.till);
    assert.equal(wallet.money(),500);
    assert.equal(strapCount(v.bag),n);
  }
});
