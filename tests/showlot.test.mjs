import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { register } from 'node:module';
import { decodeMap } from '../js/mapcodec.js';
import { classify } from '../js/interiors.js';
import { footprintClear } from '../js/parkspot.js';
import { carParcel, openDriveway } from '../js/stores/showgates.js';
import { dealerBayAt, markShowroom, showBays, showPlaces } from '../js/stores/showplaces.js';
import { storeKey } from '../js/stores/showtags.js';
import { storeChain } from '../js/stores/chains.js';
import { makeSite, inRing } from '../js/stores/site.js';
import { showLayout } from '../js/stores/showlayout.js';
register(new URL('./three-alias.mjs',import.meta.url));
const { occupied, forecourt }=await import('../js/stores/showlot.js');

test('Pardubice station and the fenced east dealer have open gates, display cars and marked parking',()=>{
  for (const [file,key] of [['-1_0',4132346189],['0_-1',2662920518]]) {
    const data=decodeMap(gunzipSync(readFileSync(new URL('../public/data/regions/cz/tiles/'+file+'.atc',import.meta.url))));
    const f=data.buildings.find(b=>storeKey(b)===key);
    if(file==='-1_0') {
      const lot=data.buildings.find(carParcel);
      assert.ok(inRing(lot.o,...f.o[0]));
      assert.ok(!showPlaces('cz').buildings.has(storeKey(lot)));
    }
    markShowroom(f);
    const site=makeSite(f,storeChain(f),f._sf);
    const layout=showLayout(site);
    assert.ok(layout.stands.length>=2);
    assert.equal(layout.points.length,layout.stands.length);
    assert.ok(!layout.fixtures.some(f=>f.t==='gondola'));
    for (const car of layout.stands) assert.ok(inRing(f.o,car.x,car.z));
    const place=showPlaces('cz').buildings.get(key);
    assert.ok(place.front!=null);
    const barriers=openDriveway(data.barriers,site);
    const city={chunkIndex:{get:()=>({barriers,buildings:data.buildings.filter(b=>!carParcel(b))})}};
    const [x,z]=site.dw(0,10.5);
    assert.ok(footprintClear(city,x,z,Math.atan2(site.nx,site.nz),18,3.3));
    const bays=showBays(place);
    assert.ok(bays.length>=8);
    for(const b of bays) {
      assert.ok(dealerBayAt(b.x,b.z));
      assert.ok(Math.abs((b.x-site.door.x)*site.ux+(b.z-site.door.z)*site.uz)>5);
    }
  }
});

test('a dealer is never a supermarket and mixed-use housing stays residential',()=>{
  const base={n:'Autosalon',u:'car',o:[[0,0],[40,0],[40,30],[0,30]],h:15};
  assert.equal(classify({...base,t:'yes'}),'office');
  assert.equal(classify({...base,t:'apartments',_counter:true}),'flats');
});

test('a driveway only splits the first transverse fence, retaining both sides and solid walls',()=>{
  const fence={k:'fence',p:[[-24,4],[24,4]],_id:8};
  const others=[{k:'wall',p:[[-31,5],[23,5]]},{k:'fence',p:[[-22,16],[22,16]]}];
  const gate={door:{x:0,z:0},nx:0,nz:1,uL:-10,uR:10};
  const parts=openDriveway([fence,...others],gate);
  assert.equal(parts.length,4);
  assert.deepEqual(parts.slice(2),others);
  assert.notEqual(parts[0]._id,parts[1]._id);
  assert.equal(parts[0].p.at(-1)[0],-9);
  assert.equal(parts[1].p[0][0],9);
  assert.deepEqual(fence.p,[[-24,4],[24,4]]);
});

test('all mapped dealerships have finite, spaced and deterministic outdoor bays',()=>{
  for(const id of ['cz','mahe','be-liege']) for(const p of showPlaces(id).places) {
    const bays=showBays(p);
    assert.ok(bays.some(b=>b.sign));
    assert.ok(bays.length<=14);
    for(const b of bays) {
      assert.ok(Number.isFinite(b.x+b.z+b.heading));
      assert.ok(Math.hypot(p.x-b.x,p.z-b.z)<45);
      assert.ok(!bays.some(o=>o!==b && occupied(b,o)));
    }
  }
});

test('an occupied stand stays empty, taken cars and paid cars survive unloading',()=>{
  const parked=[],removed=[],meshes=[];
  const cars={parked,add:(kind,x,z,heading)=>({x,z,heading,kind}),remove:c=>removed.push(c),driving:()=>null,riding:()=>null};
  const world={city:{},terrain:{heightAt:()=>2,ready:()=>true},stores:{d:{cars}},heightAt:()=>2,surfaceY:()=>({y:2})};
  const h={world,vehicles:{cars:parked},scene:{add:m=>meshes.push(m)},player:{pos:{x:90,z:90}}};
  const place={x:0,z:0,lot:[0,-66,37,1,66,37,1,-98,37,1,98,37,1]};
  const blocker={x:-6.6,z:3.7,heading:Math.PI/2};
  parked.push(blocker);
  const a=forecourt(h,place);
  assert.equal(meshes.length,1);
  assert.equal(a.deck(6.6,3.7),2.073);
  assert.equal(a.deck(0,0),null);
  assert.equal(a.deck(100,3.7),null);
  assert.ok(meshes[0].geometry.attributes.position.array.every(Number.isFinite));
  assert.equal(a.shop.cars.length,2);
  const [bought,taken]=a.shop.cars.map(s=>s.car);
  bought.owned=true;
  taken.z+=20;
  assert.equal(a.shop.replaceable(),undefined);
  a.dispose();
  assert.deepEqual(parked,[blocker,bought,taken]);
  const b=forecourt(h,place);
  assert.equal(b.shop.cars.length,0);
  b.dispose();
  assert.equal(removed.length,0);
});
