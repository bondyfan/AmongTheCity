import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import {readFile} from 'node:fs/promises';
import {loadCity,chunkKey} from '../js/geo.js';
import {buildingPlan, planToWorld} from '../js/interiors.js';
import {catalog} from '../js/premium/homes/catalog.js';
import {Bag} from '../js/stores/cart.js';
import {pantry} from '../js/premium/decor/pantry.js';
import {characterBag,readFreeBag} from '../js/free-bag.js';
import {withCargoKits} from '../js/hunting/cargo-kits.js';
import {withTrunkFinds} from '../js/hunting/trunk-finds.js';
import {makeSpace, fits, initialLayout, blocksExit, reconcile} from '../js/premium/decor/space.js';
import {readHome, guestLayout, visual} from '../js/premium/decor/model.js';

register(new URL('./three-alias.mjs',import.meta.url));
const {Scene}=await import('three');
const {BuildingModel}=await import('../js/destructible.js');
const {PanelHouse}=await import('../js/panel-house.js');
const {mountDecor,surfaces}=await import('../js/premium/decor/render.js');

function build(t,f,fi,tile) {
  const p=buildingPlan(f,tile?.roads ?? [],tile?.buildings ?? [],204);
  p.cells={atlas:null,pin:[0,0]};
  const model=new BuildingModel(new Scene(),f,p,{}, {shellOnly:true});
  model.addShell();
  model.ensureInterior();
  if(p.block) {
    model.house=new PanelHouse(model,new Map());
    model.house.show(fi,true);
  }
  t.after(()=>model.dispose());
  return model;
}
const block={_id:18,t:'panel',o:[[0,0],[23,0],[23,15],[0,15]],lv:6,h:19};
function apartment(t) {
  const model=build(t,block,1);
  const unit=model.house.floor.units.slice().sort((a,b)=>b.depth*b.span-a.depth*a.span)[0];
  const home={id:'studio',buildingId:18,flat:unit.door.id,floor:1,kind:'studio'};
  return {model,home,space:makeSpace(model,home,1)};
}

test('fixtures fit the real unit, leave the door free and reject overlap and player',t=>{
  const {space}=apartment(t);
  const layout=initialLayout(space);
  const {unit}=space;
  const details=JSON.stringify([unit.span,unit.depth,layout.items]);
  assert.ok(layout.items.some(i=>i.type==='bed'||i.type==='single'),details);
  assert.ok(layout.items.some(i=>i.type==='wardrobe'),details);
  assert.deepEqual(reconcile(space,layout),layout);
  assert.match(fits(space,{type:'lamp',u:unit.door.u,v:unit.door.v+unit.side*.6,r:0},[]),/dveře/);
  const a=layout.items[0];
  assert.ok(fits(space,a,[a]));
  assert.match(fits(space,a,[],-1,a),/stojíš/);
  assert.ok(reconcile(space,layout,a).items[0].stored);
  assert.ok(!layout.items[0].stored);
  assert.ok(fits(space,{...a,u:unit.u1},[]));
  assert.ok(fits(space,{...a,r:4},[]));
});

test('quarter turn swaps footprint and cannot seal a path',()=>{
  const area={u0:0,u1:6,v0:0,v1:2};
  const space={area,blocks:[],clear:[],unit:true,ceiling:2.5,doors:[{u:.5,v:1}]};
  const player={u:5,v:1}, item={u:3,v:1,r:0,type:'sofa'};
  assert.equal(fits(space,item,[]),'');
  assert.match(fits(space,{...item,r:1},[]),/mimo/);
  assert.ok(blocksExit(space,[], -1,player,item));
});

test('isolated profiles and floors, no writes over stale, corrupt or future data',()=>{
  const map=new Map(), storage=()=>({getItem:key=>map.get(key)??null,setItem:(key,v)=>map.set(key,v)});
  const open=(p='me',id='A')=>readHome(p,id,storage);
  const first=open(), old=open();
  const data={light:1,wall:0,floor:2,items:[{type:'lamp',r:1,u:0,v:0,stored:true}]};
  assert.ok(first.save(0,data));
  assert.ok(!old.save(0,{...data,wall:2}));
  assert.deepEqual(open().get(0),data);
  assert.equal(open().get(1),undefined);
  assert.equal(open('me','B').get(0),undefined);
  assert.equal(open('you').get(0),undefined);
  assert.equal(open(null),null);
  assert.ok(!first.save(0,{...data,items:[{type:'__proto__',u:0,v:0,r:0}]}));
  for (const raw of ['{','{"v":2,"floors":{}}']) {
    map.set([...map.keys()][0],raw);
    assert.equal(open(),null);
    assert.equal([...map.values()][0],raw);
  }
  assert.equal(readHome('me','A',()=>{throw Error('disabled')}),null);
});
test('guest payload is bounded and omits the album, inventory and storage',()=>{
  const home={id:'A'};
  const data={floor:0,wall:1,light:1,items:[{type:'portrait',r:0,u:1,v:2,photo:'secret'},
    {type:'kitchen',r:1,u:0,v:0,stored:true}]};
  const safe=visual(home,0,data);
  assert.deepEqual(safe.items,[{type:'portrait',r:0,u:1,v:2}]);
  assert.deepEqual(guestLayout({...safe,items:[data.items[0]]},home),safe);
  assert.equal(guestLayout(safe,{id:'B'}),null);
  assert.equal(guestLayout({...safe,fi:-1},home),null);
  assert.equal(guestLayout(safe,{...home,flat:'D',floor:1}),null);
  assert.equal(guestLayout({...safe,items:Array(37).fill(data.items[0])},home),null);
});

test('food moves in one bag write, survives checkpoints and rolls back on failure',()=>{
  let raw='{"voda":2,"tie-down-kit":1}',fail=false,writes=0;
  const store={getItem:()=>raw,setItem:(key,value)=>{writes++;if(fail) throw Error();raw=value;}};
  const bag=new Bag(store), home={id:'flat-2'};
  const shelf=pantry(bag,home,'cz:relaxed:id');
  assert.equal(shelf.transfer('tie-down-kit',true),false);
  assert.equal(shelf.transfer('voda',true),true);
  assert.equal(writes,1);
  assert.equal(bag.count(),2);
  assert.equal(pantry(bag,{id:'flat-3'},'cz:relaxed:id').transfer('voda',false),false);
  assert.equal(pantry(bag,home,'cz:realistic:id').transfer('voda',false),false);
  fail=true;
  assert.equal(shelf.transfer('voda',false),false);
  assert.equal(shelf.list()[0].stored,1);
  assert.equal(bag.items.get('voda'),1);
  raw=JSON.stringify(readFreeBag(JSON.parse(raw)));
  fail=false;
  const reopened=new Bag(store);
  assert.ok(pantry(reopened,home,'cz:relaxed:id').transfer('voda',false));
  assert.equal(reopened.items.get('voda'),2);
  assert.equal(reopened.pantry.size,0);
});

test('real character bag keeps the pantry with trunk records and rejects a stale write',t=>{
  const saved=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  const db=new Map();
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:key=>db.get(key)??null,setItem:(key,raw)=>db.set(key,raw),
  }});
  t.after(()=>{
    if(saved) Object.defineProperty(globalThis,'localStorage',saved);
    else delete globalThis.localStorage;
  });
  const key='atc-test-bag', profile='cz:relaxed:id', home=catalog[0];
  const create=()=>{
    const storage=characterBag(key,{voda:2,trunkFinds:['p:1'],tiedKits:1},false,()=>true);
    return new Bag(withCargoKits(withTrunkFinds(storage)),key);
  };
  const first=create(),stale=create();
  assert.ok(pantry(first,home,profile).transfer('voda',true));
  assert.ok(!pantry(stale,home,profile).transfer('voda',true));
  assert.equal(stale.count(),2);
  const snapshot=JSON.parse(db.get(key));
  assert.deepEqual(snapshot.trunkFinds,['p:1']);
  assert.equal(snapshot.tiedKits,1);
  assert.equal(snapshot.voda,1);
  const later=create();
  assert.ok(!pantry(later,catalog[1],profile).transfer('voda',false));
  assert.ok(!pantry(later,home,'cz:realistic:id').transfer('voda',false));
  assert.ok(pantry(later,home,profile).transfer('voda',false));
  assert.equal(create().count(),2);
});

test('real estate catalogue has usable floors, paintable walls and the Stavařov kit',async t=>{
  t.mock.method(globalThis,'fetch',async url=>new Response(await readFile(new URL('../public/'+url,import.meta.url))));
  const city=await loadCity('data/regions/cz/manifest.json');
  const hold=city.holdTiles(2300,-2200,1);
  t.after(()=>hold.release());
  await hold.ready;
  for(const home of catalog) await t.test(home.id,t=>{
    const f=city.buildings.find(b=>b._id===home.buildingId);
    const cell=city.chunkIndex.get(chunkKey(...f.o[0]));
    const m=build(t,f,home.floor,cell);
    const floors=home.flat?[home.floor]:m.plan.floors.map((_,i)=>i);
    for(const fi of floors) {
      const space=makeSpace(m,home,fi);
      assert.ok(space);
      const layout=initialLayout(space);
      const skins=surfaces(space,layout);
      assert.ok(skins.some(a=>a.style==='oak'));
      assert.ok(skins.some(a=>a.style==='plaster'));
      assert.deepEqual(reconcile(space,layout),layout);
      if(home.kind==='studio') {
        assert.equal(space.unit.door.num,home.number);
        assert.deepEqual(layout.items.map(i=>i.type),['bed','kitchen','wardrobe','sofa','table','lamp']);
      }
      const {area}=space;
      let candidate;
      for(let u=area.u0+.5;u<area.u1 && !candidate;u+=.25) {
        for(let v=area.v0+.5;v<area.v1;v+=.25) {
          const a={type:'lamp',u,v,r:0};
          if(!fits(space,a,layout.items)) {candidate=a;break;}
        }
      }
      assert.ok(candidate,'no available space on floor '+fi);
      const layer=mountDecor({},space,{...layout,items:[...layout.items,candidate]});
      const q=planToWorld(m.plan.fr,candidate.u,candidate.v,{});
      assert.ok(m.occupied(q.x,space.floor.y+1,q.z));
      layer.dispose();
      assert.equal(m.homeDecor,undefined);
    }
  });
});

test('the visited dwelling alone replaces its props and restores them on exit',t=>{
  const {model,space}=apartment(t);
  const old=model.house.static.length;
  const layout=initialLayout(space);
  const skins=surfaces(space,layout);
  assert.ok(skins.some(a=>a.style==='plaster'));
  assert.ok(skins.every(a=>a.hx>0 && a.hy>0 && a.hz>0 && Number.isFinite(a.x+a.y+a.z+a.col)));
  const renderer=mountDecor({},space,layout);
  assert.ok(model.house.static.length<old);
  assert.equal(model.homeDecor.solids.length,layout.items.length);
  assert.equal(model.homeDecor.brightness,1);
  const item=layout.items[0];
  const q=planToWorld(space.plan.fr,item.u,item.v,{});
  const y=space.floor.y;
  assert.ok(model.occupied(q.x,y+.35,q.z));
  assert.ok(model.pushOut(q,.38,y+.55,y+1.72));
  renderer.show({...layout,light:0,items:[]});
  assert.equal(model.homeDecor.brightness,0);
  assert.equal(model.homeDecor.solids.length,0);
  renderer.dispose();
  assert.equal(model.homeDecor,undefined);
  assert.equal(model.house.static.length,old);
  assert.equal(model.group.getObjectByName('domov'),undefined);
});
