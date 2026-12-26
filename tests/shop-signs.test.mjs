import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeMap } from '../js/mapcodec.js';
import { stampShopTenants } from '../js/stores/shop-tenants.js';
import { buildingPlan, classify, signBrandOf } from '../js/interiors.js';
import { shellPieces } from '../js/pieces.js';
import { stampPartyWalls } from '../js/partywalls.js';
import { stampDistricts, OLD, ESTATE } from '../js/czech-districts.js';
import { shopBoards, shopChunk } from '../js/stores/shop-boards.js';
import { shopMark } from '../js/stores/shop-sign.js';
import { clothingPlaces } from '../js/stores/clothing.js';

register(new URL('./three-alias.mjs',import.meta.url));
const T=await import('three');
const { atlasStats, shopNight, mergeMarks }=await import('../js/wordmarkatlas.js');
const { brandMarkMat, sweepBrandMats, facadeCells }=await import('../js/meshes.js');
const { BuildingModel }=await import('../js/destructible.js');
const sample=(props={})=>({
  o:[[0,0],[12,0],[12,7],[0,7]], h:16.7, lv:5, t:'residential',
  _id:111, _cz:16*24+OLD, u:'bakery', ...props,
});
const sign=f=>signBrandOf(f,classify(f));

test('real names, exact brand matching and graphic-only unknown retail',()=>{
  const anonymous=sign(sample({u:undefined,t:'retail'}));
  assert.equal(anonymous.shop.title,'');
  assert.doesNotMatch(shopMark(anonymous).label,/obchod/i);
  assert.equal(sign(sample({n:'Obchod'})).shop.title,'Pekařství');
  assert.equal(sign(sample({u:'hardware'})).shop.title,'Železářství');
  assert.equal(sign(sample({u:'chemist'})).shop.title,'Drogerie');
  assert.equal(sign(sample({u:'optician'})).shop.symbol,'eyes');
  assert.equal(sign(sample({u:'pharmacy'})).shop.lit,true);
  assert.equal(sign(sample({n:'H&amp;M',u:'clothes'})).shop.logo,'hm');
  assert.equal(sign(sample({n:'HM servis',u:'car_repair'})).shop.logo,'');
  assert.equal(sign(sample({n:'Albert Einstein',u:'books'})).shop.logo,'');
  const text='Sázavské pekařství a cukrářství / Říčany';
  const old=sign(sample({n:text})), slab=sign(sample({n:text,_cz:16*24+ESTATE}));
  assert.equal(old.shop.title,text);
  assert.notEqual(shopMark(old).label,shopMark(slab).label);
  assert.equal(shopMark(old,true).label,shopMark(sign(sample({n:'Jiný název'})),true).label);
  for (const u of ['vacant','school','office','bank','hospital','parking','museum'])
    assert.equal(sign(sample({u})),null);
  assert.equal(sign(sample({_counter:true,n:'Autosalon'})).label,'Autosalon');
});

test('the display and two blade faces coincide with destructible boxes for both ring windings',()=>{
  for (const flip of [true,false]) {
    const f=sample();
    if (flip) f.o.reverse();
    const plan=buildingPlan(f,null,null,201.3);
    const near=shellPieces(plan).filter(p=>p.shopMark);
    assert.equal(near.length,2);
    const marks=new Map();
    shopChunk(plan,marks,()=>{});
    assert.equal(marks.size,2);
    for (const [i,p] of near.entries()) {
      assert.ok(p.weak && p.dress.length>=2);
      assert.ok(p.y-p.hy>plan.y0+2.7 && p.y-p.hy>plan.y0+plan.sH*.8);
      assert.ok(p.y+p.hy<plan.y0+plan.sH*1.2);
      const {pos,uv}=marks.get(p.shopMark.label);
      assert.equal(pos.length,i ? 36 : 18);
      for (let k=0;k<pos.length;k+=18) {
        const n=new T.Vector3(Math.sin(p.yaw),0,Math.cos(p.yaw)).multiplyScalar(k ? -1 : 1);
        const a=new T.Vector3().fromArray(pos,k), b=new T.Vector3().fromArray(pos,k+3);
        const c=new T.Vector3().fromArray(pos,k+6);
        const center=a.clone().lerp(c,.5).addScaledVector(n,-p.hz);
        assert.ok(center.distanceTo(new T.Vector3(p.x,p.y,p.z))<1e-8);
        assert.ok(b.clone().sub(a).cross(c.clone().sub(a)).dot(n)>0);
        assert.equal(uv[k/3*2],1);
      }
    }
    const e=plan.entrance, front=near[0];
    assert.ok(Math.abs((front.x-e.x)*e.nx+(front.z-e.z)*e.nz-front.hz)<1e-8);
  }
});

test('short, shared, low and boutique-occupied runs respect clearances',()=>{
  const p=buildingPlan(sample({o:[[0,0],[4,0],[4,3],[0,3]]}));
  assert.equal(shopBoards(p).length,1);
  assert.equal(shopBoards({...p,top:2.7,sH:2.4}).length,0);
  assert.equal(shopBoards({...p,rows:{party:[1,1,1,1]}}).length,0);
  const shop=clothingPlaces('cz').find(p=>p.x===-95289.9);
  assert.equal(shop.name,'H&M');
  const ring=p.ring.map(([x,z])=>[x+shop.x-2,z+shop.z]);
  assert.equal(shopBoards({...p,ring}).length,0);
});

test('raised doors, covered entrances and projecting balconies leave room for their fittings',()=>{
  const p=buildingPlan(sample());
  const panel={...p,storeys:5,use:'flats',rows:{...p.rows,balc:[1,1,1,1]}};
  assert.deepEqual(shopBoards(panel),[]);
  assert.ok(shopBoards({...panel,rows:{...panel.rows,balc:[1,0,0,1]}}).length);
  assert.deepEqual(shopBoards({...p,entryRise:1.6}),[]);
  const [mall]=shopBoards({...p,use:'mall',sH:3.6});
  assert.ok(mall.y+mall.hy+.044<3.65);
  const [restaurant]=shopBoards({...p,use:'restaurant',sH:3.6,storeys:1});
  assert.ok(restaurant.y-restaurant.hy-.03>3.12);
});

for (const facades of [false,true]) test('the shop atlas shares WebGPU images and frees a blade with its supports on damage, facades='+facades,t=>{
  const ctx=new Proxy({measureText:()=>({width:280}),createLinearGradient:()=>({addColorStop(){}})},
    {get:(target,k)=>target[k]??(()=>{})});
  const doc=globalThis.document, path=globalThis.Path2D;
  const before=atlasStats().pages, scene=new T.Scene(), f=sample();
  let model;
  t.after(()=>{
    model?.dispose();
    sweepBrandMats(new Set()); sweepBrandMats(new Set());
    shopNight(0);
    globalThis.document=doc; globalThis.Path2D=path;
    assert.equal(atlasStats().pages,before);
  });
  // Follow the game's facade setup, using the headless plaster fallback for the wall atlas.
  globalThis.document={createElement:()=>({getContext:()=>null})};
  const plan=buildingPlan(f);
  plan.cells=facadeCells(f);
  plan.facades=facades;
  globalThis.Path2D=class {};
  globalThis.document={createElement:()=>({getContext:()=>ctx})};
  model=new BuildingModel(scene,f,plan,null,{shellOnly:true});
  model.addShell();
  const [a,b]=model._words;
  assert.equal(a.material.map.sharedAtlas,b.material.map.sharedAtlas);
  assert.ok(a.material.map.sharedAtlas);
  assert.equal(a.material.emissiveMap,null);
  const light=brandMarkMat(shopMark(sign(sample({u:'pharmacy'}))));
  assert.notEqual(light.map.sharedAtlas,a.material.map.sharedAtlas);
  assert.equal(light.emissiveMap,light.map.sharedAtlas);
  shopNight(1);
  assert.ok(light.emissive.g>0 && a.material.emissive.g===0);
  shopNight(0);
  assert.equal(light.emissive.g,0);
  const marks=new Map(), group=new T.Group();
  shopChunk(model.plan,marks,()=>{});
  for (const {pos,uv,brand} of marks.values()) {
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
    g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    group.add(new T.Mesh(g,brandMarkMat(brand)));
  }
  mergeMarks(group);
  assert.equal(group.children.length,1);
  assert.equal(group.children[0].material.map,a.material.map.sharedAtlas);
  assert.equal(group.children[0].geometry.attributes.normal.count,18);
  const supports=facades ? model._shell : model._solid;
  const blade=model.pieces.filter(p=>p.shopMark)[1], count=supports.count;
  blade.dead=true; model._dirty=true; model.sync();
  assert.equal(a.count,1); assert.equal(b.count,0);
  assert.equal(supports.count,count-blade.dress.length);
});

test('duplicate surveys, ambiguous units and courtyards keep their provenance',()=>{
  const f=sample({n:'Palác A',i:[[[1,1],[1,3],[3,3],[3,1]]]});
  const inside={p:[4,3],n:'Pekárna A',t:'bakery'};
  const run=points=>{for(const _ of stampShopTenants([f],points)) {}};
  run([inside,inside,{...inside,p:[2,2],n:'Pekárna B'},{...inside,t:'books',n:'Knihy'}]);
  assert.equal(sign(f).shop.title,'Pekárna A');
  run([inside,{...inside,n:'Pekárna B'}]);
  assert.equal(sign(f).shop.title,'Pekařství');
  assert.equal(f.n,'Palác A');
});

test('Prague tile names survive through the building and point data paths',()=>{
  const {buildings,roads,venues}=decodeMap(gunzipSync(readFileSync(new URL('../public/data/regions/cz/tiles/-20_-2.atc',import.meta.url))));
  buildings.forEach((f,i)=>{f._id=i+1;});
  stampPartyWalls(buildings);
  for (const _ of stampDistricts(buildings,roads)) {}
  for (const _ of stampShopTenants(buildings,venues)) {}
  assert.equal(sign(buildings.find(f=>f.n==='Baťův palác')).shop.title,'Baťa');
  for (const [n,u] of [['Pekařství v Dušní','bakery'],['Knihy Dobrovský','books'],['Dr. Max','pharmacy'],['Rossmann','chemist']]) {
    const f=buildings.find(f=>f.n===n && f.u===u);
    const p=buildingPlan(f,roads,buildings);
    assert.equal(p.sign.shop.title,n);
    assert.ok(shopBoards(p).length,n);
    assert.ok(!p.rows.party?.[p.entrance.i] || shopBoards(p)[0].x!==p.entrance.x);
  }
  const hm=venues.filter(v=>v.n==='H&M' && v.t==='clothes');
  assert.ok(hm.length>=2);
  for (const [x,z] of [[-95289.9,-5671.6],[-95331.3,-6002.6]]) {
    assert.ok(clothingPlaces('cz').some(p=>p.name==='H&M' && p.x===x && p.z===z));
    assert.ok(hm.some(v=>Math.hypot(v.p[0]-x,v.p[1]-z)<12));
  }
});
