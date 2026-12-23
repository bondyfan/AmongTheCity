import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import './car-canvas.mjs';
import {chainById} from '../js/stores/chains.js';
import {eatLayout} from '../js/stores/eatlayout.js';
import {makeSite} from '../js/stores/site.js';
import {buildingPlan} from '../js/interiors.js';
import {Order} from '../js/stores/cart.js';

register(new URL('./three-alias.mjs',import.meta.url));
const T=await import('three');
const {buildFixtures,pushOut}=await import('../js/stores/fixtures.js');
const {buildShellFx,ceilAt}=await import('../js/stores/shellfx.js');
const {embeddedSite}=await import('../js/stores/mcdonalds/embedded.js');
const {graphics,tickets}=await import('../js/stores/mcdonalds/displays.js');
const {StoreWorld}=await import('../js/stores/world.js');
const {BuildingModel}=await import('../js/destructible.js');
const {contactFloor}=await import('../js/characters/ground-probe.js');
await import('../js/stores/eating.js');

const mc=chainById('mcdonalds');
const building=(w,d)=>({_id:102,n:mc.label,u:'fast_food',t:'residential',h:13.6,lv:4,o:[[0,0],[w,0],[w,d],[0,d]]});

test('one McDonald’s kit fits wide, narrow and shallow stores, including raised entrances',()=>{
  for(const [w,d,fall] of [[38,13.8,0],[8.1,17,0],[6,14.8,0],[36.6,6.6,0],[44,11,2],[8,17,3.65]]) {
    const site=makeSite({...building(w,d),_gfall:fall},mc,0);
    assert.ok(site.floor>fall*.8);
    assert.ok(ceilAt(site,0)-site.floor>=3.45);
    assert.ok(site.spots.canopy.y-site.floor>=2.54);
    const layout=eatLayout(site),fx=buildShellFx(site,203);
    const fit=buildFixtures(site,layout,fx.group,fx.lighting);
    assert.ok(layout.points.some(p=>p.kind==='kiosk'));
    assert.ok(layout.seats.length);
    for(const pt of [...layout.points,...layout.seats]){
      const [u,v]=site.local(pt.x,pt.z);
      assert.equal(pushOut(fit.colliders,u,v,.24),null,JSON.stringify([w,d,pt]));
    }
    const parts=fx.group.children.filter(m=>m.name.startsWith('McDonald'));
    assert.equal(parts.length,3);
    for(const m of parts) {
      m.geometry.computeBoundingBox();
      const bounds=m.geometry.boundingBox;
      assert.ok(bounds.min.y>=site.floor+.029);
      assert.ok(bounds.max.y<=ceilAt(site,0)+.002,JSON.stringify([w,d,m.name,bounds.max.y]));
      assert.ok(bounds.min.x>=-site.hu && bounds.max.x<=site.hu);
      assert.ok(bounds.min.z>=-site.hv && bounds.max.z<=site.hv);
      const shader={...T.ShaderLib.basic,uniforms:{}};
      m.material.onBeforeCompile(shader);
      assert.equal(shader.uniforms.indoorAtlas,fx.lighting.uniforms.indoorAtlas);
      assert.equal(shader.uniforms.shopPower,fx.lighting.uniforms.shopPower);
    }
    for(const box of fit.shotBoxes)assert.ok(box.hy>0 && box.y>203);
    let freed=0;
    for(const m of parts)m.geometry.addEventListener('dispose',()=>freed++);
    parts[2].material.map.addEventListener('dispose',()=>freed++);
    fit.dispose();
    assert.equal(freed,4);
    assert.ok(parts.every(m=>!m.parent));
    fx.dispose();
  }
});

test('the pickup screen is per restaurant and changes only for its own counter ticket',()=>{
  const a=tickets(),b=tickets(),o=new Order();
  assert.equal(graphics('cs').texture,graphics('cs').texture);
  assert.notEqual(graphics('cs').texture,graphics('fr').texture);
  assert.notEqual(a.texture,b.texture);
  const old=a.texture.version;
  o.place(0,51,7);
  a.show(o,9,0);
  assert.equal(a.texture.version,old);
  a.show(o,7,0);
  a.show(o,7,5);
  assert.equal(a.texture.version,old+1);
  a.show(o,7,o.readyAt);
  assert.equal(a.texture.version,old+2);
  o.state='tray';
  a.show(o,7,16);
  o.place(16,52,7,true);
  a.show(o,7,30);
  assert.equal(a.texture.version,old+3);
  assert.equal(b.texture.version,old);
  a.texture.dispose();b.texture.dispose();
});

test('a restaurant inside a city shell retains its building and has one operating counter',()=>{
  const f=building(18,38);
  f.i=[[[3,16],[3,22],[14,22],[14,16]]];
  f._ent={i:0,len:18,x:9,z:0,nx:0,nz:-1,t:.5,w:2};
  const plan=buildingPlan(f,[],[],200);
  const site=embeddedSite(f,plan);
  assert.ok(site);
  assert.equal(embeddedSite(f,{...plan,use:'flats'}),null);
  assert.equal(embeddedSite({...f,u:null,n:'Dům Ronalda McDonalda'},plan),null);
  assert.equal(embeddedSite({...f,n:'KFC'},plan),null);
  const model=new BuildingModel(new T.Scene(),f,{...plan,storeFittings:true},null,{shellOnly:true});
  model.restaurantSite=site;
  model.bb={minX:0,maxX:18,minZ:0,maxZ:38};
  model.ensureInterior();
  const sw=Object.assign(Object.create(StoreWorld.prototype),{
    recs:new Map(),list:[],enabled:true,d:{time:()=>0,hour:()=>13},order:new Order(),
    panel:{isOpen:false},world:{terrain:{}},scene:model.scene
  });
  sw.furnishRestaurant(model);
  sw.furnishRestaurant(model);
  assert.equal(sw.list.length,1);
  const rec=sw.list[0],{layout,shop}=rec.full;
  assert.equal(rec.fx.group.parent,model.group);
  assert.equal(shop.drive,null);
  assert.equal(sw.at(6,19),null);
  for(const p of layout.points) {
    assert.ok(p.z<16);
    assert.match(shop.hint(p.x,p.z,{}),/objednat/);
    assert.equal(sw.at(p.x,p.z),rec);
  }
  model.dispose();
  assert.equal(sw.list.length,0);
  assert.equal(sw.recs.size,0);
  assert.equal(rec.fx.group.parent,null);
});

test('a walking guest plants on the shop slab above the terrain',()=>{
  const world={interiors:{models:new Map()},stores:{floor:(x,z,max)=>max>=207.4?207.4:null}};
  assert.equal(contactFloor(world,5,8,207.39),207.4);
});

test('each menu item has its own image in the ordering panel, including meal and size variants',async()=>{
  const {menuOf}=await import('../js/stores/catalog.js');
  const {photo}=await import('../js/stores/mcdonalds/products.js');
  const food=menuOf('mcdonalds'),cells=new Set();
  for(const dish of food){
    const icon={classList:{add(){}},style:{}};
    photo(icon,dish.id);
    assert.ok(icon.style.backgroundImage,dish.id);
    cells.add(icon.style.backgroundImage+icon.style.backgroundPosition);
  }
  assert.equal(cells.size,food.length);
});
