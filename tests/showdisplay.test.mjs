import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { makeSite, inRing } from '../js/stores/site.js';
import { chainById } from '../js/stores/chains.js';
import { showLayout, SHOW_CARS } from '../js/stores/showlayout.js';
import { showBays, showPlaces } from '../js/stores/showplaces.js';
import { PRICE } from '../js/prices.js';
import { GrassMask } from '../js/grassmask.js';
import { chunkKey } from '../js/geo.js';
register(new URL('./three-alias.mjs',import.meta.url));
const { changeFloor, nearbyDisplay } = await import('../js/stores/showdisplay.js');
const { ShowShop, resetShowrooms } = await import('../js/stores/showroom.js');
const { forecourt } = await import('../js/stores/showlot.js');
const { terraceCollision, terraceSite } = await import('../js/stores/showterrace.js');
const { ShowSales } = await import('../js/stores/showsales.js');
const { StoreWorld } = await import('../js/stores/world.js');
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
    if(w===50) assert.equal(stands.length,models.length);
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

test('large rooms display all models in the hall with spacing adapted to both dimensions',()=>{
  for (const [w,d] of [[50,46],[90,30],[38,125],[65,75]]) {
    const {host,place,shop,rec,cars}=showroom(w,d);
    const lot=forecourt(host,place);
    assert.equal(lot.shop.cars.length,0);
    assert.deepEqual(cars.parked.map(c=>c.kind).sort(),[...models].sort());
    assert.equal(shop.floors,1);
    assert.equal(changeFloor(host,shop),false);
    const {room,stands}=shop.layout;
    for (const [axis,length] of [['a',room.D],['b',room.W]]) {
      const centres=stands.map(st=>st[axis]);
      assert.ok(Math.max(...centres)-Math.min(...centres) > length*.54,axis+' left empty');
    }
    rec.fx={mats:{floorMat:{userData:{contacts:[new Vector4()]}}}};
    trackDisplays(rec,shop.cars);
    const contacts=rec.fx.mats.floorMat.userData.contacts;
    assert.equal(contacts.length,shop.cars.length);
    assert.ok(contacts.every(c=>Math.hypot(c.x,c.y)<Math.max(w,d)));
    lot.dispose();shop.dispose();
    assert.equal(cars.parked.length,0);
  }
});

test('each physical placard and door identifies one model, never a distant or absent car',()=>{
  const {host,place,shop,rec}=showroom();
  const sales=new ShowSales(host,{}, {},()=>true);
  sales.near=[place];
  host.player.y=rec.base+rec.site.floor;
  for (const e of shop.cars) {
    const {st,car}=e;
    const p=shop.layout.points.find(p=>p.slot===st.slot);
    host.player.pos=p;
    assert.equal(sales.target()?.entry,e);
    assert.ok(sales.target().spec);
    assert.equal(sales.current(),place);
    assert.equal(sales.open({}),false);
    host.player.pos={x:car.x-1.6*Math.cos(car.heading),z:car.z+1.6*Math.sin(car.heading)};
    assert.equal(nearbyDisplay(shop,host.player.pos)?.entry,e);
    host.player.y+=4;
    assert.equal(sales.current(),null);
    host.player.y-=4;
    host.player.inCar=car;
    assert.equal(sales.current(),null);
    host.player.inCar=null;
    car._show.gone=true;
    assert.equal(sales.current(),null);
    car._show.gone=false;
  }
  host.player.pos=rec.site.door;
  assert.equal(sales.current(),null);
  assert.equal(sales.open(),false);
  shop.dispose();
});

test('small branches expose all models on foot, with matching cards and no replacement of occupied cars',()=>{
  for (const [w,d] of [[11,8],[21,11],[21,20]]) {
    const {host,place,shop,rec,cars,cards}=showroom(w,d);
    const sales=new ShowSales(host,{}, {},()=>true);
    sales.near=[place];
    const {room,staff}=shop.layout;
    const [x,z]=room.at(staff[0].a-1.96,staff[0].b);
    host.player.pos={x,z};
    host.player.y=rec.base+rec.site.floor;
    assert.ok(sales.target()?.desk);
    assert.equal(sales.current(),null);
    assert.ok(shop.floors>1);
    const c=shop.cars[0].car;
    for (const key of ['owned','damage','speed']) {
      c[key]=1;assert.equal(changeFloor(host,shop),false);c[key]=0;
    }
    cars.riding=()=>c;
    assert.equal(changeFloor(host,shop),false);
    cars.riding=()=>null;
    host.hasCargo=()=>true;
    assert.equal(changeFloor(host,shop),false);
    host.hasCargo=()=>false;
    host.world.stores.peers.set('peer',{x:c.x,z:c.z});
    assert.equal(changeFloor(host,shop),false);
    host.world.stores.peers.clear();
    host.traffic={people:[{x:c.x,z:c.z}]};
    assert.equal(changeFloor(host,shop),false);
    host.traffic.people=[];
    host.player.pos={x:c.x,z:c.z};
    assert.equal(changeFloor(host,shop),false);
    assert.equal(cards.length,0);
    host.player.pos={x,z};
    const seen=new Set(), first=cars.parked.map(c=>c.kind);
    for(let i=0;i<shop.floors;i++) {
      assert.equal(shop.floor,i);
      assert.equal(new Set(cars.parked.map(c=>c.kind)).size,first.length);
      for(const {car,st} of shop.cars) {
        seen.add(car.kind);
        assert.equal(shop.layout.stands[st.slot].kind,car.kind);
        const point=shop.layout.points.find(p=>p.slot===st.slot);
        assert.equal(shop.specName(point.x,point.z),PRICE.showroom[car.kind].name);
        assert.equal(car._show.o,rec.f.o);
      }
      // E (the touch action) and B both work from the same reception point.
      const world={panel:{isOpen:false},sales};
      assert.equal(i%2 ? sales.open() : StoreWorld.prototype.use.call(world,{onFoot:true}),true);
    }
    assert.equal(shop.floor,0);
    assert.deepEqual(cars.parked.map(c=>c.kind),first);
    assert.equal(cards.length,shop.floors*first.length);
    assert.deepEqual([...seen].sort(),[...models].sort());
    shop.dispose();
  }
});

test('markers without physical cars never open a shop',()=>{
  const {host,shop}=showroom();
  host.world.stores.at=()=>null;
  const sales=new ShowSales(host,{}, {},()=>true);
  for (const id of ['cz','be-liege','mahe']) for(const p of showPlaces(id).places) {
    sales.near=[p];
    host.player.pos={x:p.x,z:p.z};
    host.player.y=0;
    assert.equal(sales.current(),null);
    assert.equal(sales.open(),false);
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
    const seen=new Set();
    for (let i=0;i<models.length;i++) {
      assert.equal(changeFloor(host,lot.shop),true);
      assert.equal(lot.shop.cars.length,1);
      seen.add(lot.shop.cars[0].car.kind);
    }
    assert.deepEqual([...seen].sort(),[...models].sort());
    host.player.pos=lot.bays[0];
    assert.equal(changeFloor(host,lot.shop),false);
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
