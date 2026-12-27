import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeMap } from '../js/mapcodec.js';
import { stampShopTenants } from '../js/stores/shop-tenants.js';
import { buildingPlan, hasInterior } from '../js/interiors.js';
import { stampPartyWalls } from '../js/partywalls.js';
import { stampDistricts } from '../js/czech-districts.js';
import { fitBuilding } from '../js/building-proportions.js';
import { branchBuilding, ownFront, isAlza, fitBranch, tenantSize } from '../js/stores/alza/branch.js';
import { pickupLayout } from '../js/stores/alza/layout.js';
import { WALK } from '../js/config.js';
import { siteOf } from '../js/stores/site.js';

register(new URL('./three-alias.mjs',import.meta.url));
const T=await import('three');
const { facadeCells }=await import('../js/meshes.js');
const { BuildingModel }=await import('../js/destructible.js');
const { moveInUnit, tenantDoor, atTenant, scanTenants }=await import('../js/stores/alza/tenant.js');
const { streamPickup }=await import('../js/stores/alza/room.js');
const { landmarkOf }=await import('../js/landmarks.js');

test('shop name and point brand distinguish a pickup from a locker, food or office',()=>{
  for(const n of ['Alza','Alza.cz','Prodejna Alza.cz','ALZA.CZ Praha','Showroom Alza.cz','Alza - Hradec Králové'])
    assert.ok(isAlza({n},'electronics'),n);
  assert.ok(isAlza({b:'Alza.cz'},'appliance'));
  assert.ok(isAlza({brand:'Alza'},'electronics'));
  for(const n of ['AlzaBox','Alza Box','ALZA.CZ - Box','Alza.cz kavárna a bufet','Calzanatta','MŠ Balzacova'])
    assert.ok(!isAlza({n},'electronics'),n);
  for(const t of ['outpost','parcel_locker','fast_food','cafe','office'])
    assert.ok(!isAlza({n:'Alza',b:'Alza.cz'},t));
  assert.ok(!isAlza({n:'Alza.cz',t:'warehouse'}));
});

test('match points inside the correct outline only and preserve the other tenant',()=>{
  const f={n:'Herba',u:'pharmacy',o:[[0,0],[22,0],[22,20],[0,20]],i:[[[4,4],[12,4],[12,12],[4,12]]]};
  const vs=[[8,8],[32,5],[2,5]].map(p=>({p,t:'electronics',b:'Alza.cz'}));
  vs.push({p:[3,3],n:'Alza Box',t:'outpost'});
  Array.from(stampShopTenants([f],vs));
  assert.deepEqual(f._alza,[[2,5]]);
  assert.ok(!ownFront(f));
  assert.equal(f._shopName,undefined);
  const e={x:2,z:5,nx:0,nz:1,w:1.9,len:15};
  const sim={alzaTenant:{e:tenantDoor(e),y:4,points:[]}};
  assert.ok(!atTenant(sim,{pos:e,y:4}));
  assert.ok(!atTenant(sim,{pos:sim.alzaTenant.e,y:7}));
  assert.ok(atTenant(sim,{pos:sim.alzaTenant.e,y:4}));
});

test('clear a light well in the middle of a large shop and leave upper floors alone',()=>{
  const p={use:'shop',storeys:1,sH:3.8,ring:[[-9,0],[9,0],[9,-14],[-9,-14]],entrance:{x:0,z:0,nx:0,nz:1,w:2}};
  assert.equal(fitBranch(p).depth,13);
  assert.equal(fitBranch({...p,storeys:2}),undefined);
  assert.equal(fitBranch({...p,holes:[[[-1,-5],[1,-5],[1,-6],[-1,-6]]]}),undefined);
});

function route(l,visit) {
  const turn=l.split-.67;
  const approach=l.sideDoor?-4.08:-1.06;
  if(l.sideDoor) {
    visit(0,-l.sideDoor);
    visit(0,approach);
  } else visit(0,approach);
  visit(l.gate,approach);
  visit(l.gate,turn);
  const racks=l.items.filter(o=>o.type==='rack' && !o.section);
  for(let i=1;i<racks.length;i++) {
    const x=(racks[i-1].x+racks[i].x)/2;
    visit(x,turn);
    visit(x,-l.depth+.61);
    visit(x,turn);
  }
  if(l.sideDoor) {
    // Cross both breaks between the three banks and go behind bank C.
    const first=(racks[0].x+racks[1].x)/2,last=-first;
    visit(first,turn);
    for (const rack of l.items.filter(o=>o.type==='rack' && !o.row)) {
      const z=rack.z-rack.d/2-.72;
      visit(first,z);
      visit(last,z);
      visit(first,z);
    }
    visit(first,turn);
  }
  visit(l.gate,turn);
  visit(l.gate,approach);
  visit(0,approach);
  if(l.sideDoor) {
    visit(0,-l.sideDoor);
    visit(-l.edge-1.6,-l.sideDoor);
  }
}

test('small and large floor plans admit a player with a full collision radius into every aisle',()=>{
  for(const size of [tenantSize({len:9}),tenantSize({len:32}),{width:7.6,depth:9,door:2},{width:10.6,depth:13,door:2}]) {
    const l=pickupLayout(size), p={x:0,z:-.6};
    route(l,(x,z)=>{
      const dx=x-p.x,dz=z-p.z;
      const n=Math.max(1,Math.ceil(Math.hypot(dx,dz)/.07));
      for(let i=0;i<n;i++)moveInUnit(l,p,dx/n,dz/n);
      assert.ok(Math.hypot(x-p.x,z-p.z)<1e-6,JSON.stringify({size,p,x,z}));
    });
    for(let i=0;i<200;i++)moveInUnit(l,p,0,-.045);
    assert.ok(p.z>l.deskZ+.7);
    p.z=-1.5;
    for(let i=0;i<200;i++)moveInUnit(l,p,-.05,0);
    assert.ok(p.x>-l.edge+1);
  }
});

function testWalk(f,plan) {
  const doc=globalThis.document;
  globalThis.document={createElement:()=>({getContext:()=>null})};
  try {plan.cells=facadeCells(f);} finally {globalThis.document=doc;}
  const model=new BuildingModel(new T.Scene(),f,plan,null);
  try {
    model.addShell();
    const l=pickupLayout(plan.alza),e=plan.alza.frame??plan.entrance,y=plan.floors[0].y;
    const collides=(x,z)=>model.pushOut({x:e.x+e.nz*x+e.nx*z,z:e.z-e.nx*x+e.nz*z},WALK.radius,y+.4,y+1.77);
    let a=0,b=1;
    if(l.sideDoor) {a=-l.edge-1.6;b=-l.sideDoor;}
    route(l,(x,z)=>{
      const n=Math.ceil(Math.hypot(x-a,z-b)/.07);
      for(let i=0;i<=n;i++) {
        const u=a+(x-a)*i/n,v=b+(z-b)*i/n;
        assert.ok(!collides(u,v),'blocked '+plan.id+' at '+u+','+v);
      }
      a=x;b=z;
    });
    for(const o of l.items)assert.ok(collides(o.x,o.z),o.type);
    if(f._id===141566730) {
      assert.equal(plan.entrance.i,1);
      assert.ok(collides(-5.08,-20.75),'previous door closed');
      assert.ok(collides(-5.08,-1.1),'glass next to the car park');
      assert.ok(collides(-3.9,.2),'glass on the return');
      const racks=l.items.filter(i=>i.type==='rack');
      assert.equal(racks.length,15);
      const gross=l.width*(l.depth+l.split),ratio=gross/(10.6*9.5*.41);
      assert.ok(ratio>4.9 && ratio<5.1);
      // Exclude the two side walls, the rear wall, half the divider and the rack footprints.
      const clear=(l.width-.24)*(l.depth+l.split-.19)-racks.reduce((area,r)=>area+r.w*r.d,0);
      assert.ok(clear>140 && clear<150);
      streamPickup(model,e,.02);
      const {group}=model.pickup;
      assert.equal(group.parent,model.group);
      assert.ok(group.children.every(m=>m.geometry.attributes.position.count>0));
      model.damaged=true;
      streamPickup(model,e,.02);
      assert.equal(group.parent,model.group);
      model.pieces.find(p=>p.pickup).dead=true;
      streamPickup(model,e,.02);
      assert.equal(group.parent,null);
    }
  } finally {model.dispose();}
}

function testSharedDoor(f,plan) {
  const scene=new T.Scene(),recs=new Map();
  const sim={scene,world:{stores:{recs}},models:new Map()};
  const landmark=landmarkOf(f);
  let e=plan.entrance;
  if(landmark) {
    assert.ok(landmark.store);
    const site=siteOf(f,landmark.chain);
    recs.set(f._id,{site,base:0});
    e=site.door;
  } else sim.models.set(f._id,{plan});
  scanTenants(sim,e,[f]);
  const unit=sim.alzaTenant;
  assert.ok(unit?.mark,f.n);
  assert.equal(scene.children.length,1);
  const pos={x:unit.e.x+unit.e.nx*1.35,z:unit.e.z+unit.e.nz*1.35};
  assert.equal(atTenant(sim,{pos,y:unit.y}),unit);
  for(const [x,z] of f._alza||[]) {
    scanTenants(sim,{x,z},[f]);
    assert.equal(atTenant(sim,{pos:{x,z},y:unit.y})?.f,f);
  }
  scanTenants(sim,e,[]);
  assert.equal(scene.children.length,0);
}

test('Czech map branches, mixed tenancies and walkable street doors',t=>{
  const doc=globalThis.document;
  const ctx=new Proxy({measureText:()=>({width:280}),createLinearGradient:()=>({addColorStop(){}})},
    {get:(target,k)=>target[k]??(()=>{})});
  globalThis.document={createElement:()=>({getContext:()=>ctx})};
  t.after(()=>{globalThis.document=doc;});
  const root=new URL('../public/',import.meta.url);
  const manifest=JSON.parse(readFileSync(new URL('data/regions/cz/manifest.json',root)));
  // Tiles with a matching name or point in the CZ data, including near misses.
  const tiles=new Set(('0_-5 -20_-4 -19_-3 -18_-3 -21_-2 -20_-2 -23_-1 -21_-1 -20_-1 0_-1 -19_0 -9_0 '+
    '22_10 28_18 -11_-18 -19_-16 -26_-15 -13_-9 -21_-6 -44_-5 -25_-3 31_2 37_4 40_5 -36_6 -27_8 38_8 '+
    '20_13 -17_14 1_19 12_19 25_22 -20_24 16_29').split(' '));
  const direct=[],shared=[];
  for(const [slot,tile] of manifest.tiles.entries()){
    if(!tiles.has(tile.tx+'_'+tile.tz))continue;
    const {buildings,venues,roads}=decodeMap(gunzipSync(readFileSync(new URL(tile.f,root))));
    buildings.forEach((f,i)=>f._id=(slot+1)*1048576+i+1);
    Array.from(stampShopTenants(buildings,venues));
    const branches=buildings.filter(branchBuilding);
    if(!branches.length)continue;
    stampPartyWalls(buildings);
    Array.from(stampDistricts(buildings,roads));
    for(const f of branches) {
      fitBuilding(f);
      assert.ok(hasInterior(f),f.n);
      const plan=buildingPlan(f,roads,buildings);
      if(plan.alza) {
        direct.push(f._id);
        assert.equal(!!plan.alza.sideDoor,f._id===141566730);
        assert.equal(plan.floors.length,1);
        assert.equal(plan.sign.shop.logo,'alza');
        assert.equal(plan.floors[0].rooms.length,0);
        testWalk(f,plan);
      } else {
        shared.push(f._id);
        assert.ok(plan.entrance);
        testSharedDoor(f,plan);
        if(f._id===24118861)assert.equal(plan.floors.length,3);
        if(!ownFront(f))assert.notEqual(plan.sign?.shop?.logo,'alza');
      }
    }
  }
  t.diagnostic('direct '+direct.length+' '+direct.join(',')+', shared '+shared.length);
  for(const id of [141566730,91226149,91227360])assert.ok(direct.includes(id));
  for(const id of [24118861,155194562,62914621,3164602419])assert.ok(shared.includes(id));
  assert.equal(direct.length+shared.length,32);
});
