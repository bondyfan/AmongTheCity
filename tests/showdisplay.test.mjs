import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { makeSite, inRing } from '../js/stores/site.js';
import { chainById } from '../js/stores/chains.js';
import { showLayout, SHOW_CARS, displayOrder } from '../js/stores/showlayout.js';
import { showBays, showPlaces } from '../js/stores/showplaces.js';
import { PRICE } from '../js/prices.js';
import { GrassMask } from '../js/grassmask.js';
import { chunkKey } from '../js/geo.js';
register(new URL('./three-alias.mjs',import.meta.url));
const { displayModel } = await import('../js/stores/showdisplay.js');
const { ShowShop, resetShowrooms } = await import('../js/stores/showroom.js');
const { forecourt } = await import('../js/stores/showlot.js');
const { terraceCollision, terraceSite } = await import('../js/stores/showterrace.js');
const { ShowSales } = await import('../js/stores/showsales.js');
const { FITTINGS } = await import('../js/stores/fixgeo.js');
const { ceilAt } = await import('../js/stores/shellfx.js');
const { trackDisplays } = await import('../js/stores/showlight.js');
const { Vector4 } = await import('three');

const models=Object.keys(PRICE.showroom);
const chain=chainById('autosalon');
function siteOf(w,d) {
  return makeSite({o:[[0,0],[w,0],[w,d],[0,d]],_gfall:2},chain,0);
}

test('showroom bays fit every car, furniture and cards even on raised, shallow floors', ()=>{
  for (const [w,d] of [[11,8],[14,7],[20,12],[30,16],[50,70]]) {
    const site=siteOf(w,d);
    const {stands,points,fixtures,staff,room}=showLayout(site);
    assert.ok(stands.length);
    assert.equal(staff.length,1);
    assert.equal(stands.length, points.length);
    assert.equal(stands.length,new Set(stands.map(s=>s.kind)).size);
    assert.equal(fixtures.filter(f=>f.t.startsWith('lounge')).length,1);
    if(w===50) assert.equal(stands.length,models.length-2);
    for(const f of fixtures) {
      const g=FITTINGS[f.t]().build();
      g.computeBoundingBox();
      const {min,max}=g.boundingBox;
      assert.ok(max.y+site.floor+.03<ceilAt(site,0),f.t);
      assert.ok(g.attributes.position.array.every(Number.isFinite));
      assert.ok(inRing(site.ring,...room.at(f.a,f.b)));
      if (f.t!=='chair') {
        assert.ok(f.b+min.x>=0 && f.b+max.x<=room.W,f.t);
        assert.ok(f.a-max.z>=0 && f.a-min.z<=room.D,f.t);
      }
      g.dispose();
    }
    for (const st of stands) {
      const p=points.find(p=>p.slot===st.slot);
      assert.ok(inRing(site.ring,p.x,p.z));
      const s=Math.sin(st.heading), c=Math.cos(st.heading);
      for(const {len,wid} of Object.values(SHOW_CARS)) {
        for(const a of [-len/2,len/2]) for(const b of [-wid/2,wid/2]) {
          assert.ok(inRing(site.ring,st.x+s*a+c*b,st.z+c*a-s*b));
        }
      }
    }
  }
});

function showroom(w=50,d=46) {
  resetShowrooms();
  const parked=[],cars={
    parked,add:(kind,x,z,heading,color,look)=>({kind,x,z,heading,look,speed:0,...SHOW_CARS[kind],color}),
    remove:()=>{},driving:()=>null,riding:()=>null,
  };
  const site=siteOf(w,d),layout=showLayout(site);
  const rec={chain,site,key:site.key,f:{o:site.ring},base:0,doorX:site.door.x,doorZ:site.door.z};
  const cards=[];
  const stores={list:[rec],at:()=>rec,d:{cars,hour:()=>12},peers:new Map()};
  const world={stores,city:{},terrain:{heightAt:()=>0,ready:()=>true},walkY:()=>0,heightAt:()=>0,surfaceY:()=>({y:0})};
  const host={vehicles:{cars:parked},world,player:{pos:{x:w/2,z:-1}},scene:{add(){}},game:{}};
  const shop=new ShowShop(rec,layout,{cars});
  rec.full={shop,layout,fit:{updateCard:st=>cards.push(st)}};
  const place={key:site.key,front:0,x:0,z:0,lot:[0,-66,-90,1,66,-90,1,-98,-90,0]};
  return {host,place,shop,rec,cards,cars};
}

test('display action exchanges models between yard and floor without buying, duplicating or losing cars',()=>{
  const {host,place,shop,rec,cards,cars}=showroom();
  const lot=forecourt(host,place);
  assert.equal(lot.shop.cars.length,2);
  assert.equal(cars.parked.length,models.length);
  for(const kind of models) {
    const c=displayModel(host,place,lot.shop,kind,0x457312,32);
    assert.equal(c.kind,kind);
    assert.equal(c.color,0x457312);
    assert.equal(c.look,32);
    assert.ok(c.unlocked && !c.owned && !c._show.gone);
    assert.equal(c._show.o,rec.f.o);
    assert.ok(cards.some(st=>st.name===PRICE.showroom[kind].name));
    assert.deepEqual(cars.parked.map(c=>c.kind).sort(),[...models].sort());
    for(const e of shop.cars) assert.equal(rec.full.layout.stands[e.st.slot].kind,e.car.kind);
  }
  rec.fx={mats:{floorMat:{userData:{contacts:[new Vector4()]}}}};
  trackDisplays(rec,shop.cars);
  const contacts=rec.fx.mats.floorMat.userData.contacts;
  assert.equal(contacts.length,shop.cars.length);
  assert.ok(contacts.every(c=>Math.hypot(c.x,c.y)<100));
  lot.dispose();shop.dispose();
  assert.equal(cars.parked.length,0);
});

test('one-bay stand refuses an occupied model, a bystander, a peer, cargo and anything outside the catalogue',()=>{
  const {host,place,shop,cars}=showroom(11,8);
  assert.equal(shop.cars.length,1);
  const e=shop.cars[0], c=e.car;
  const change=(kind='fabia')=>displayModel(host,place,null,kind,0xff0000,0);
  for(const kind of ['truck','semi','ranger','bus','trolleybus','train','van','constructor']) assert.equal(change(kind),undefined);
  for(const key of ['owned','damage','speed']) {
    c[key]=1;assert.equal(change(),undefined);c[key]=0;
  }
  cars.riding=()=>c;
  assert.equal(change(),undefined);
  cars.riding=()=>null;
  host.hasCargo=()=>true;
  assert.equal(change(),undefined);
  host.hasCargo=()=>false;
  host.world.stores.peers.set('peer',{x:c.x,z:c.z});
  assert.equal(change(),undefined);
  host.world.stores.peers.clear();
  host.player.pos={x:c.x+1,z:c.z};
  assert.equal(change(),undefined);
  assert.deepEqual(cars.parked,[c]);
  host.player.pos={x:c.x+3,z:c.z};
  assert.equal(change().kind,'fabia');
  shop.dispose();
});

test('every mapped marker opens the same unrestricted passenger catalogue on foot',()=>{
  const {host,shop}=showroom();
  host.world.stores.at=()=>null;
  const sales=new ShowSales(host,{}, {},()=>true);
  for (const id of ['cz','be-liege','mahe']) for(const p of showPlaces(id).places) {
    sales.near=[p];
    host.player.pos={x:p.x,z:p.z};
    host.player.y=0;
    assert.equal(sales.current(),p);
    const order=displayOrder(p.key??Math.abs(Math.round(p.x*71+p.z*23)));
    assert.deepEqual(order.sort(),[...models].sort());
    assert.ok(showBays(p).some(b=>b.sign));
  }
  shop.dispose();
});

test('outdoor seating clears sales and visitor bays and stays off steep or occupied ground',()=>{
  const { host,shop }=showroom();
  const marker={x:120,z:40,lot:[0,-66,90,1,66,90,0]};
  host.player.pos={x:120,z:40};
  const lot=forecourt(host,marker), t=lot.terrace;
  assert.ok(t);
  assert.ok(lot.bays.every(b=>Math.hypot(t.x-b.x,t.z-b.z)>4.6));
  assert.equal(lot.shop.cars.length,1);
  const p={x:t.x,z:t.z};
  assert.equal(terraceCollision(t,p,.3,t.y+3),false);
  assert.equal(terraceCollision(t,p,.3,t.y),true);
  assert.ok(Math.hypot(p.x-t.x,p.z-t.z)>.8);
  assert.equal(terraceSite(host,marker,lot.bays,[{...marker,len:7}]),undefined);
  host.world.terrain.heightAt=x=>x*.3;
  host.world.surfaceY=x=>({y:x*.3});
  assert.equal(terraceSite(host,marker,lot.bays,[]),undefined);
  lot.dispose();
  shop.dispose();
});

test('a customer at the marker can change the only car in the four tightest forecourts',()=>{
  const { host,shop }=showroom();
  host.world.stores.at=()=>null;
  let checked=0;
  for (const id of ['be-liege','cz']) for (const p of showPlaces(id).places) {
    if (p.front!=null || p.lot.length!==4 || Math.hypot(p.lot[1],p.lot[2])>=33) continue;
    host.player.pos={x:p.x,z:p.z};
    const lot=forecourt(host,p);
    for (const kind of models) {
      assert.equal(displayModel(host,p,lot.shop,kind,0x444444,0)?.kind,kind);
      assert.equal(lot.shop.cars.length,1);
    }
    host.player.pos=lot.bays[0];
    assert.equal(displayModel(host,p,lot.shop,'tesla',0xffffff,0),undefined);
    lot.dispose();
    checked++;
  }
  assert.ok(checked>=4);
  shop.dispose();
});

test('grass stops at the outdoor showroom even where the map contains no parking polygon',()=>{
  const place=showPlaces('cz').places.find(p=>p.x===-2304.3 && p.z===1246.5);
  const cell={buildings:[],roads:[],rails:[],water:[],green:[],paved:[],trees:[]};
  const mask=new GrassMask({chunkIndex:{get:()=>cell}});
  const check=(x,z)=>{
    const key=chunkKey(x,z);
    if (!mask.masks.has(key)) mask._build(key);
    return mask.heightAt(x,z);
  };
  for (const {x,z,nx,nz} of showBays(place)) {
    for (const u of [-1.6,0,1.6]) for (const v of [-5.7,0,5.7])
      assert.equal(check(x+nz*u+nx*v,z-nx*u+nz*v),0);
  }
  assert.ok(check(place.x,place.z+20)>0);
});
