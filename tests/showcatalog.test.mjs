import { test } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeMap } from '../js/mapcodec.js';
import { SHOW_NAME, sellsCars, storeKey } from '../js/stores/showtags.js';
import { showPlaces, markShowroom, markSalesPoint } from '../js/stores/showplaces.js';
import { storeChain } from '../js/stores/chains.js';
import { showroomTerrain } from '../scripts/showroom-terrain.mjs';
import { classify, signBrandOf } from '../js/interiors.js';
import { makeSite, inRing } from '../js/stores/site.js';
import { SHOW_CARS, showLayout, watchDisplay } from '../js/stores/showlayout.js';
import { handoverSpot } from '../js/stores/showdelivery.js';
import { PRICE, showroomOffer } from '../js/prices.js';
import { setPlayRules } from '../js/playrules.js';
import * as wallet from '../js/wallet.js';
import * as fuel from '../js/fuel.js';
import { sanitize } from '../js/savegame.js';
register(new URL('./three-alias.mjs',import.meta.url));
const { carLabel, kindOf, VEHICLE_KINDS, normalizeKind } = await import('../js/vehicles.js');
const { Garage } = await import('../js/garage.js');
const { carId } = await import('../js/room-cars.js');

test('every vehicle profile has an explicit passenger or excluded classification', () => {
  const excluded = ['bus','trolleybus','truck','semi','van','ranger'];
  const passenger = VEHICLE_KINDS.filter(k=>!excluded.includes(k)).sort();
  assert.equal(passenger.length,14);
  assert.equal(showroomOffer('silvia').name,'Nissan Silvia S15 Spec-R');
  assert.equal(showroomOffer('rx7').name,'Mazda RX-7 FD');
  assert.equal(showroomOffer('golf4').note,'po renovaci, rok 2002');
  assert.equal(showroomOffer('tesla').price,1_500_000);
  assert.equal(showroomOffer('roadster').price,8_000_000);
  assert.equal(PRICE.cars.find(c=>c.kind==='tesla').price,120_000);
  assert.deepEqual(Object.keys(PRICE.showroom).sort(),passenger);
  assert.deepEqual(Object.keys(SHOW_CARS).sort(),passenger);
  for (const k of [...excluded,'rescue','ambulance','police','helicopter','__proto__','constructor']) {
    assert.equal(showroomOffer(k),null,k);
  }
  for (const k of passenger) {
    const offer = showroomOffer(k);
    assert.equal(normalizeKind(k),k);
    assert.equal(offer.price,PRICE.showroom[k].price);
    assert.equal(carLabel(k),offer.name);
    assert.ok(Number.isInteger(offer.price) && offer.price > (PRICE.cars.find(c=>c.kind===k)?.price ?? 0));
    assert.equal(SHOW_CARS[k].len,kindOf(k).len);
    assert.equal(SHOW_CARS[k].wid,kindOf(k).wid);
  }
});

test('three real Pardubice locations, one Olfin sales point and no brand leakage', () => {
  const tile = decodeMap(gunzipSync(readFileSync(new URL('../public/data/regions/cz/tiles/0_-1.atc',import.meta.url))));
  const dealers = tile.buildings.filter(f=>sellsCars(f));
  const points = tile.venues.filter(v=>sellsCars(v,v.t));
  assert.deepEqual(dealers.map(v=>v.n.split(' ')[0]).sort(),['Autocentrum','Olfin','TRENDCARS']);
  assert.equal(points.length,1);
  const olfin = dealers.find(f=>f.n.startsWith('Olfin'));
  assert.ok(inRing(olfin.o,...points[0].p));
  const {places,buildings} = showPlaces('cz');
  assert.equal(places.filter(p=>Math.hypot(p.x-points[0].p[0],p.z-points[0].p[1])<80).length,1);
  markSalesPoint(points[0]);
  assert.equal(points[0].n,SHOW_NAME);
  assert.ok(!points[0].b);
  for (const f of dealers) {
    const p = buildings.get(storeKey(f));
    assert.ok(p);
    markShowroom(f);
    assert.equal(f.n,'Autosalon');
    if (p.front==null) {
      assert.equal(storeChain(f),null);
      assert.equal(classify(f),'office');
      assert.equal(signBrandOf(f,'office').label,'Autosalon');
      const fence = tile.barriers.find(b=>inRing(b.p,...f.o[0]) && b.k==='fence');
      assert.ok(fence);
      assert.ok(!inRing(fence.p,p.x,p.z));
      continue;
    }
    const chain=storeChain(f), s=makeSite(f,chain,f._sf);
    assert.equal(chain.label,SHOW_NAME);
    assert.ok(Math.hypot(p.x-s.door.x,p.z-s.door.z)<2);
    assert.ok(showLayout(s).stands.length>0);
  }
});

test('regional index has distinct targets and includes outdoor points', () => {
  for (const [region,n] of Object.entries({cz:793,'be-liege':79,mahe:1,'us-cape':0})) {
    const { places,buildings } = showPlaces(region);
    assert.equal(places.length,n);
    assert.equal(buildings.size,places.filter(p=>p.key!=null).length);
    assert.equal(new Set(places.map(p=>[p.x,p.z].join())).size,n);
    assert.ok(places.every(p=>p.label==='Autosalon' && p.kind==='showroom'));
  }
  assert.ok(showPlaces('cz').places.some(p=>p.key==null));
});

test('the Mahé floor, gate and apron are level and the Liège boundary marker has terrain', () => {
  const root = 'public/data/regions/';
  const mahe=showroomTerrain(root,'mahe');
  const f=JSON.parse(readFileSync(root+'mahe/tiles/0_-22.json')).buildings.find(f=>f.u==='car');
  const p=showPlaces('mahe').buildings.get(storeKey(f));
  assert.ok(p.front!=null);
  for (const [x,z] of [...f.o,[p.x,p.z]]) assert.ok(Math.abs(mahe.heightAt(x,z)-4.65)<.01);
  const liege=showroomTerrain(root,'be-liege');
  for (const p of showPlaces('be-liege').places) assert.ok(liege.ready(p.x,p.z));
});

test('shop trade is required, even if a workshop calls itself an Autosalon', () => {
  for (const u of ['car_repair','car_parts','car_wash','car_rental','tyres','bus','motorcycle',undefined])
    assert.equal(sellsCars({u,n:'Autosalon'}),false);
  for (const n of ['Autoservis Jindra','Truck Shop','Car Rental','Autodíly Pojer','Pneuservis','Myčka','Motobazar','Dodávky Libchavy','Truck prodej a servis'])
    assert.equal(sellsCars({u:'car',n}),false);
  assert.ok(sellsCars({u:'car'}));
});

function session() {
  const parked=[], removed=[];
  const h={parked,parkedFleet:[],game:{},vehicles:{
    add:(kind,x,z,heading,color,look)=>({kind,x,z,heading,color,look,speed:0}),
    remove:c=>removed.push(c),
  }};
  return {garage:new Garage(h),h,parked,removed};
}
const spot={x:123,z:-55,h:.9};
test('wallet, ownership, no theft, local garage and saves for all models in both worlds', () => {
  try {
    for (const world of ['realistic','relaxed']) for (const kind of Object.keys(PRICE.showroom)) {
      setPlayRules({mode:'server',world});
      const {garage,parked}=session();
      wallet.setMoney(0);
      const cost = showroomOffer(kind).price;
      if (world==='realistic') {
        assert.equal(garage.order(kind,1,16,spot,cost),null);
        assert.equal(parked.length,0);
        wallet.setMoney(cost);
      }
      assert.equal(garage.order(kind,1,16,null,cost),null);
      assert.equal(garage.order('truck',1,16,spot,cost),null);
      assert.equal(garage.order(kind,1,16,spot,cost-1),null);
      assert.equal(garage.car,null);
      const car = garage.order(kind,0x1268a8,48,spot,cost);
      assert.ok(car.owned && car.unlocked);
      assert.equal(carId(car),undefined);
      assert.equal(garage.car,car);
      assert.equal(parked.length,1);
      assert.equal(fuel.frac(car),1);
      assert.equal(wallet.money(),0);
      assert.equal(watchDisplay(car,{}),false);
      const next = session();
      const saved = sanitize({car:garage.snapshot()}).car;
      next.garage.restore(saved,false);
      assert.equal(next.parked.length,1);
      assert.deepEqual(next.garage.snapshot(),garage.snapshot());
      assert.equal(next.garage.view(next.garage.car).name,carLabel(kind));
    }
  } finally { setPlayRules(null); }
});

test('trade-in happens once, including a model without a used price', () => {
  const {garage,parked,removed} = session();
  wallet.setMoney(9_000_000);
  const c=garage.order('roadster',123,0,spot,8_000_000);
  assert.equal(garage.tradeInValue(),4_000_000);
  assert.equal(garage.order('fabia',123,0,spot,399_900),null);
  assert.equal(garage.car,c);
  const trade=garage.quote(showroomOffer('fabia').price,true);
  assert.equal(trade.total,0);
  const f=garage.order('fabia',123,0,spot,trade);
  assert.equal(garage.car,f);
  assert.equal(garage.tradeInValue(),200_000);
  assert.deepEqual(parked,[f]);
  assert.deepEqual(removed,[c]);
  assert.equal(wallet.money(),1_000_000);
  assert.equal(garage.view({kind:'van',rescue:true}).offer,null);
});

test('no delivery during tile streaming, in water, or on another player', () => {
  const at={x:20,z:20};
  const cell={};
  const city={chunkIndex:new Map()};
  const world={city,terrain:{ready:()=>true,heightAt:()=>0},stores:{list:[],peers:new Map()},surfaceY:()=>({y:0})};
  const h={world,vehicles:{cars:[]},player:{pos:at,heading:0}};
  assert.equal(handoverSpot(h,at),null);
  city.chunkIndex.set('0,0',cell);
  const clear=handoverSpot(h,at);
  assert.ok(clear);
  world.stores.peers.set('peer',{...clear,state:{veh:{k:'car'}}});
  const other=handoverSpot(h,at);
  assert.ok(Math.hypot(clear.x-other.x,clear.z-other.z)>=6);
  cell.barriers=[{p:[[19,19],[21,19],[21,21],[19,21],[19,19]]}];
  city.chunkIndex.get=()=>cell;
  assert.equal(handoverSpot(h,at),null,'delivery would be behind a fence');
  delete cell.barriers;
  cell.water=[{o:[[-80,-80],[100,-80],[100,100],[-80,100]]}];
  assert.equal(handoverSpot(h,at),null);
});
