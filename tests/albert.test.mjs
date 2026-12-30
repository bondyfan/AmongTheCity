import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
register(new URL('./three-alias.mjs',import.meta.url));
const T=await import('three');
const { LandmarkBatch,landmarkOf,landmarkSolids,solidHas }=await import('../js/landmarks.js');
const { storeChain,chainById,isOpen }=await import('../js/stores/chains.js');
const { siteOf,inRing,makeSite }=await import('../js/stores/site.js');
const { stampShopTenants }=await import('../js/stores/shop-tenants.js');
const { marketLayout }=await import('../js/stores/layout.js');
const { priceAt,goodsOf }=await import('../js/stores/catalog.js');
const { buildingPlan }=await import('../js/interiors.js');
const { interiorPieces }=await import('../js/pieces.js');
const { buildFixtures,pushOut }=await import('../js/stores/fixtures.js');
const { storeLighting }=await import('../js/stores/lighting.js');
const { albertPrint }=await import('../js/stores/albert/print.js');
const { atlasMark,releaseMark,setWordmarkRenderer }=await import('../js/wordmarkatlas.js');
const { signBrand }=await import('../js/stores/signs.js');
const { tenantPanel }=await import('../js/stores/tenant.js');

const data=k=>JSON.parse(readFileSync(new URL('../public/data/tiles/'+k+'.json',import.meta.url)));
const west=data('-1_-1'),east=data('0_-1'), branches=new Map();
for(const t of [west,east])for(const f of t.buildings) {
  if(!/^albert\b/i.test(f.n) || storeChain(f)?.id!=='albert')continue;
  const near=([x,z])=>Math.hypot(x-f.o[0][0],z-f.o[0][1])<170;
  const cell={roads:t.roads.filter(r=>r.p.some(near)),paved:t.paved.filter(g=>g.o.some(near)),
    buildings:t.buildings.filter(b=>b.o.some(near))};
  const s=siteOf(f,storeChain(f),cell);
  if(s.chain.branch)branches.set(s.chain.branch,{f,cell,s});
}

test('Pardubice branches use their map outlines, format and regular opening hours',()=>{
  assert.equal(branches.size,3);
  for(const [id,kind,close] of [['dubina','market',21],['polabiny','market',20],['podebradska','hyper',22]]) {
    const {s,f}=branches.get(id);
    assert.equal(s.chain.kind,kind);
    assert.ok(isOpen(s.chain,7) && isOpen(s.chain,close-.01) && !isOpen(s.chain,close));
    assert.deepEqual(s.ring,f.o);
    assert.equal(s.segs.filter(e=>e.kind==='door').length,1);
    assert.ok(s.glassTop<s.hF-s.chain.arch.bandH);
    assert.ok(s.glassTop>(id==='podebradska'?5:3));
    const solids=landmarkSolids(f);
    const blocked=(u,v)=>solids.some(b=>b.bot<=.3 && solidHas(b,...s.dw(u,v)));
    for(let d=-1;d<=4;d+=.1)for(const u of [-1,0,1])assert.ok(!blocked(u,d));
    assert.ok(blocked(s.spots.totem.u,s.spots.totem.v));
    const bay=s.spots.bay;
    assert.ok(blocked((bay.u0+bay.u1)/2,1.3));
    assert.ok(!blocked((bay.u0+bay.u1)/2,bay.v1+.9));
    for(const seg of s.segs.filter(g=>g.kind==='glass')) {
      assert.ok(solids.some(b=>b.bot===0 && solidHas(b,(seg.a[0]+seg.b[0])/2,(seg.a[1]+seg.b[1])/2)));
    }
  }
});

test('same finite signed facade with only worker data and a pinned front',()=>{
  assert.equal(typeof document,'undefined');
  for(const {f,cell,s} of branches.values()) {
    const generate=(feature,cell)=>{
      const batch=new LandmarkBatch(),marks=new Map();
      batch.add(landmarkOf(feature),feature,220,null,cell?.roads,{cell,marks});
      const geo=batch.geo(),p=geo.attributes.position;
      assert.ok(p.count/3<6000);
      assert.ok(p.array.every(Number.isFinite));
      assert.ok(marks.has('@albert/portrait'));
      assert.ok(marks.has('@albert/open'+s.chain.hours[1]));
      assert.ok(marks.has(s.chain.kind==='hyper'?'@albert/hyper':'@albert/super'));
      for(const {pos,uv} of marks.values()) {
        assert.equal(pos.length*2,uv.length*3);
        assert.ok(pos.every(Number.isFinite));
      }
      geo.dispose();
      return {marks,positions:p.array};
    };
    const main=generate(f,cell);
    const worker=structuredClone(f);
    delete worker._area;
    assert.deepEqual(generate(worker),main);
  }
  assert.equal(chainById('albert').arch.hF,6.4);
});

test('Forum keeps its shared mall and a suspended mark at the exact mapped tenant',()=>{
  const v=west.venues.find(v=>v.n==='Albert Pardubice, OC');
  const f=west.buildings.find(b=>b.u==='mall' && inRing(b.o,...v.p));
  assert.equal(f.n,'Forum');
  const other={...structuredClone(f),i:[f.o]};
  const blank=structuredClone(f);
  for(const _ of stampShopTenants([f,other],[v])){}
  assert.equal(other._albert,undefined);
  assert.deepEqual(f._albert,v.p);
  assert.equal(storeChain(f),null);
  const plan=buildingPlan({...f,_id:7},[],[],220);
  const original=buildingPlan({...blank,_id:7},[],[],220);
  assert.equal(plan.use,'mall');
  assert.deepEqual(plan.floors[0].rooms,original.floors[0].rooms);
  const signs=interiorPieces(plan).filter(p=>p.shopMark?.label==='@albert/band');
  assert.equal(signs.length,1);
  assert.deepEqual([signs[0].x,signs[0].z],v.p);
  assert.ok(signs[0].y-signs[0].hy>plan.floors[0].y+2.35);
  let menu;
  const sw={d:{hour:()=>21.5},panel:{menu:opts=>{menu=opts;}}};
  assert.equal(tenantPanel(sw,v.n),true);
  assert.equal(menu.title,'ALBERT HYPERMARKET');
  assert.equal(menu.chainId,'albert');
  assert.equal(tenantPanel(sw,'Albert'),false);
  sw.d.hour=()=>22;
  assert.equal(tenantPanel(sw,v.n),false);
});

test('footprint area provides a fallback when the map lacks the store format',()=>{
  const {f}=branches.get('dubina'), small={...f,o:[[0,0],[40,0],[40,24],[0,24]]};
  const large={...f,o:[[0,0],[80,0],[80,56],[0,56]]};
  const chain=chainById('albert');
  assert.equal(makeSite(small,chain).chain.kind,'market');
  assert.equal(makeSite(large,chain).chain.kind,'hyper');
  assert.equal(makeSite({...small,u:'hypermarket'},chain).chain.kind,'hyper');
  assert.equal(storeChain({...small,t:'apartments'}),null);
});

test('late hypermarket signs invalidate the WebGPU page used by the supermarket',()=>{
  const ctx=new Proxy({},{get:(obj,key)=>obj[key]??(()=>{})});
  globalThis.document={createElement:()=>({getContext:()=>ctx})};
  const signs=[];
  setWordmarkRenderer({copyTextureToTexture(){}});
  try {
    let first=null,version=0;
    for(const variant of ['portrait','super','open21','hyper','open22','lobby']) {
      const brand=signBrand(chainById('albert'),variant);
      const mat=atlasMark(brand,brand.label);
      signs.push(mat);
      const page=mat.userData.mark.page;
      first??=page;
      assert.equal(page,first);
      assert.ok(page.tex.version>version);
      version=page.tex.version;
    }
  } finally {
    for(const mat of signs)releaseMark(mat);
    setWordmarkRenderer(null);
    delete globalThis.document;
  }
});

test('real fixture meshes leave the centre aisle clear, share prices and clean up',()=>{
  // Record typesetting calls without a browser. WebGPU photos use the actual canvas.
  const text=[];
  const ctx=new Proxy({fillText:t=>text.push(t),createRadialGradient:()=>({addColorStop(){}})},
    {get:(obj,key)=>obj[key]??(()=>{})});
  globalThis.document={createElement:()=>({getContext:()=>ctx})};
  try {
    const atlas=albertPrint();
    for(const cat of ['produce','bakery'])for(const good of goodsOf(cat)) {
      assert.ok(atlas.tiles[good.id]);
      assert.ok(text.includes(priceAt('albert',good).toFixed(2).replace('.',',')));
    }
    for(const {s} of branches.values()) {
      const l=marketLayout(s), group=new T.Group();
      const lighting=storeLighting(s,s.hF-.75,{value:1});
      const fit=buildFixtures(s,l,group,lighting);
      const stop=l.points.find(p=>p.cat==='produce' && p.b===l.lane.c);
      assert.ok(stop && l.selfs.length && l.tills.length);
      const testPoint=(a,b)=>assert.equal(pushOut(fit.colliders,l.room.r.u0+b,l.room.r.v1-a,.32),null);
      for(let a=1;a<stop.a;a+=.08)testPoint(a,l.lane.c);
      for(const p of l.selfs)testPoint(p.a,p.b);
      assert.ok(group.children.length<=13);
      const detail=group.children.filter(m=>!m.isInstancedMesh);
      assert.equal(detail.length,3);
      assert.ok(detail.some(m=>m.material.map===atlas.texture));
      assert.ok(detail.reduce((n,m)=>n+m.geometry.index.count/3,0)<75000);
      for(const m of group.children)assert.ok(m.geometry.attributes.position.array.every(Number.isFinite));
      lighting.setOpen(false);
      assert.ok(lighting.uniforms.shopPower.value<.5);
      fit.dispose();lighting.dispose();
      assert.equal(group.children.length,0);
    }
  } finally {delete globalThis.document;}
});
