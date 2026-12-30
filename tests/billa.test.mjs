import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import {readFileSync,readdirSync} from 'node:fs';
register(new URL('./three-alias.mjs',import.meta.url));
const {landmarkOf,LandmarkBatch}=await import('../js/landmarks.js');
const {storeChain}=await import('../js/stores/chains.js');
const {siteOf,storeKey}=await import('../js/stores/site.js');
const {marketLayout}=await import('../js/stores/layout.js');
const {buildShellFx,fxNight}=await import('../js/stores/shellfx.js');
const {buildFixtures,pushOut}=await import('../js/stores/fixtures.js');
const {SPRAVEDLNOST,POPKOVICE}=await import('../js/stores/billa/plan.js');
const {letters,WIDTH}=await import('../js/stores/billa/letters.js');
const {buildingPlan}=await import('../js/interiors.js');
const {interiorPieces}=await import('../js/pieces.js');
const {stampShopTenants}=await import('../js/stores/shop-tenants.js');
const tile=key=>JSON.parse(readFileSync(new URL('../public/data/tiles/'+key+'.json',import.meta.url)));

function mapped(key,id) {
  const t=tile(key);
  const f=t.buildings.find(o=>o.n && storeKey(o)===id);
  return sample(t,f);
}
function sample(t,f) {
  const chain=storeChain(f);
  assert.equal(chain?.id,'billa');
  const near=([x,z])=>Math.hypot(x-f.o[0][0],z-f.o[0][1])<170;
  const cell={roads:t.roads.filter(r=>r.p.some(near)),paved:t.paved.filter(g=>g.o.some(near)),
    buildings:t.buildings.filter(b=>b.o.some(near))};
  return {f,cell,s:siteOf(f,chain,cell)};
}

test('BILLA ink ratio, upright stems and three open counters',()=>{
  assert.equal(WIDTH/100,3.34);
  assert.deepEqual(letters.map(g=>g.length),[3,1,1,1,2]);
  for(const glyph of letters)for(const [i,loop] of glyph.entries()) {
    const area=loop.reduce((a,[x,y],j)=>{
      const [u,v]=loop[(j+1)%loop.length];
      return a+x*v-y*u;
    },0);
    assert.ok(i===0?area>0:area<0);
  }
});

function mockCanvas() {
  const gradient=()=>({addColorStop(){}});
  const ctx=new Proxy({createLinearGradient:gradient,createRadialGradient:gradient,
    measureText:()=>({width:172})},{get:(t,k)=>t[k]??(()=>{})});
  return {createElement:()=>({getContext:()=>ctx})};
}

for(const [key,id] of [['0_0',SPRAVEDLNOST],['-1_0',POPKOVICE]]) {
  test('BILLA '+key+' front, threshold, fruit, checkout and unload',()=>{
    const {s,f,cell}=mapped(key,id);
    const marks=new Map(),batch=new LandmarkBatch();
    batch.add(landmarkOf(f),f,221,null,cell.roads,{cell,marks});
    const P=batch.geo().attributes.position;
    assert.ok(P.array.every(Number.isFinite));
    assert.ok(P.count/3<6000);
    for(const id of ['hours','band','offer'])assert.ok(marks.has('@billa/'+id),id);
    assert.equal(marks.has('@billa/welcome'),id===POPKOVICE);
    const L=marketLayout(s);
    assert.equal(L.tills.length,5);assert.equal(L.selfs.length,4);
    const saved=globalThis.document;
    try {
      globalThis.document=mockCanvas();
      const fx=buildShellFx(s,221),before=fx.group.children.length;
      const front=fx.boxes.filter(b=>b.leaf);
      assert.equal(front.length,2);
      fx.setDoor(1);
      assert.ok(Math.abs(front[1].leaf.position.x-front[0].leaf.position.x)>3);
      fx.breakPane(front[0]);assert.equal(front[0].leaf.children[0].visible,false);
      fx.repairPane(front[0]);assert.equal(front[0].leaf.children[0].visible,true);
      const full=buildFixtures(s,L,fx.group,fx.lighting);
      fx.lighting.furnish(full.colliders);
      const extras=fx.group.children.filter(m=>m.name.startsWith('BILLA'));
      assert.equal(extras.length,3);
      for(const m of extras)for(const att of Object.values(m.geometry.attributes))
        assert.ok(att.array.every(Number.isFinite),m.name);
      const block=(a,b)=>pushOut(full.colliders,L.room.r.u0+b,L.room.r.v1-a,.33);
      const c=L.lane.c, fruit=L.points.find(p=>p.cat==='produce' && p.b===c);
      assert.ok(fruit);
      for(let a=L.room.from(s.door.x,s.door.z)[0];a<fruit.a;a+=.1)assert.equal(block(a,c),null,'depth '+a);
      assert.ok(block(L.aTill1-.2,c+1.35));
      for(const t of [...L.tills.map(t=>t.pay),...L.selfs])assert.equal(block(t.a,t.b),null,t.kind);
      const glass=front[0].leaf.children[0].children[0].material;
      const day=glass.emissive.r;
      fxNight(1,true);assert.ok(glass.emissive.r<day);fxNight(0,true);
      full.dispose();assert.equal(fx.group.children.length,before);
      fx.dispose();
      console.log(key,'facade triangles',P.count/3,'detail triangles',extras.reduce((a,m)=>a+m.geometry.index.count/3,0));
    } finally {if(saved)globalThis.document=saved;else delete globalThis.document;}
  });
}

test('Grand keeps its mall layout and only signs a matching indoor Billa venue',()=>{
  const t=tile('0_-1'),f=t.buildings.find(o=>o.n==='Grand' && o.u==='mall');
  assert.equal(storeChain(f),null);
  const v=t.venues.find(v=>v.n==='Billa' && v.t==='supermarket' && v.p[0]===1459.3);
  assert.ok(v);
  Array.from(stampShopTenants([f],[{...v,t:'convenience'},{...v,p:[0,0]}]));
  assert.equal(f._billa,undefined);
  Array.from(stampShopTenants([f],[v]));
  const plan=buildingPlan(f,[],[],221);
  assert.deepEqual(plan.billa,v.p);assert.equal(plan.use,'mall');
  const labels=interiorPieces(plan).filter(p=>p.shopMark?.label==='@billa/band');
  assert.equal(labels.length,1);
  const p=labels[0];
  assert.deepEqual([p.x,p.z],v.p);
  assert.ok(p.y-p.hy>=plan.floors[0].y+2.42);
});

test('BILLA paid basket at the staffed checkout, local simulated wallet',async()=>{
  const {MarketShop}=await import('../js/stores/shopping.js');
  const {Cart,Bag}=await import('../js/stores/cart.js');
  const {priceAt}=await import('../js/stores/catalog.js');
  const {s}=mapped('0_0',SPRAVEDLNOST),L=marketLayout(s);
  let balance=250,panel;
  const cart=new Cart(),bag=new Bag(),show=v=>{panel=v;};
  const shop=new MarketShop({site:s,chain:s.chain,key:s.key},L,{
    hour:()=>12,toast(){},cart,bag,panel:{till:show,shelf:show,redraw(){}},
    wallet:{pay:n=>{balance-=n;return true;},money:()=>balance}
  });
  const use=p=>assert.ok(shop.use(p.x,p.z));
  use(L.points.find(p=>p.kind==='baskets'));
  assert.equal(cart.carrier,'basket');
  use(L.points.find(p=>p.cat==='produce' && p.b===L.lane.c));
  const {good,price}=panel.goods.find(g=>g.good.id==='jablka');
  assert.equal(price,priceAt('billa',good));panel.onTake(good,price);
  assert.equal(cart.count(),1);
  const t=L.tills[0].pay;
  use(t);shop.update(.7,t.x,t.z,true);
  assert.equal(panel.scanned(),1);assert.ok(panel.onPay());panel.onClose();
  // The till rounds the sum once, while shelf labels include haléře.
  assert.ok(price>0);assert.equal(balance,250-Math.round(price));
  assert.equal(bag.count(),1);assert.ok(cart.empty);
  shop.update(.15,...s.dw(0,.7),false);
  assert.equal(cart.carrier,null);
});

// Opt in for the expensive pass over the entire Czech map.
if(process.env.BILLA_ALL) test('all mapped standalone BILLA exteriors and fitted rooms',t=>{
  let total=0,max=0,minDepth=Infinity,narrowest=Infinity,worst=0;
  const saved=globalThis.document,blocked=[];
  t.after(()=>{if(saved)globalThis.document=saved;else delete globalThis.document;});
  globalThis.document=mockCanvas();
  const dir=new URL('../public/data/tiles/',import.meta.url);
  for(const name of readdirSync(dir)) {
    if(!/^-?\d+_-?\d+\.json$/.test(name))continue;
    const raw=readFileSync(new URL(name,dir),'utf8');
    if(!/billa/i.test(raw))continue;
    const t=JSON.parse(raw);
    for(const f of t.buildings) {
      if(!f.n || storeChain(f)?.id!=='billa')continue;
      const {cell,s}=sample(t,f);
      const marks=new Map(),batch=new LandmarkBatch();
      batch.add(landmarkOf(f),f,221,null,cell.roads,{cell,marks});
      const P=batch.geo().attributes.position;
      assert.ok(P.array.every(Number.isFinite),name);
      assert.ok(marks.has('@billa/band') && marks.has('@billa/hours'),name);
      const L=marketLayout(s);
      const shell=buildShellFx(s,221),full=buildFixtures(s,L,shell.group,shell.lighting);
      for(const m of shell.group.children.filter(m=>m.name.startsWith('BILLA')))
        for(const att of Object.values(m.geometry.attributes))assert.ok(att.array.every(Number.isFinite),name);
      const clear=(a,b)=>!pushOut(full.colliders,L.room.r.u0+b,L.room.r.v1-a,.33);
      const c=L.lane.c,fruit=L.points.find(p=>p.cat==='produce' && p.b===c);
      const checkout=[...L.tills.map(t=>t.pay),...L.selfs];
      if(!clear(fruit.a,c) || !checkout.some(p=>clear(p.a,p.b)))blocked.push([name,s.key,'fresh or checkout']);
      for(let a=0;a<fruit.a;a+=.1)if(!clear(a,c)) {
        blocked.push([name,s.key,'entry',a]);break;
      }
      full.dispose();shell.dispose();
      minDepth=Math.min(minDepth,L.room.D);narrowest=Math.min(narrowest,L.room.W);
      if(P.count/3>max) {max=P.count/3;worst=s.key;}
      ++total;
    }
  }
  console.log({total,max,worst,minDepth,narrowest});
  assert.deepEqual(blocked,[]);
  assert.ok(total>1);
});
