import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import './car-canvas.mjs';
register(new URL('./three-alias.mjs',import.meta.url));

const T = await import('three');
const { Vehicles, VEHICLE_KINDS } = await import('../js/vehicles.js');
const { Garage } = await import('../js/garage.js');
const { sanitize } = await import('../js/savegame.js');
const wallet = await import('../js/wallet.js');
const { Bag } = await import('../js/stores/cart.js');
const { STRAP_ID, buyStrap, takeStrap, returnStrap, strapCount, strapPrice } = await import('../js/stores/tie-downs.js');
const { createTrunkGear, kitInCar, STRAP_CHANCE } = await import('../js/hunting/trunk-gear.js');
const { withTrunkFinds, findId } = await import('../js/hunting/trunk-finds.js');
const { withCargoKits, recoverKits, changeTie } = await import('../js/hunting/cargo-kits.js');
const { openTrunkView } = await import('../js/hunting/trunk-view.js');
const { RANGER_BED, RANGER_TUB_HALF_GAP } = await import('../js/ranger-bed.js');

function storage() {
  const values = new Map();
  return {
    values, writes:0, getItem:k=>values.get(k) ?? null,
    setItem(k,v) {
      if (this.fail) throw new Error('quota');
      this.writes++;
      values.set(k,v);
    },
  };
}

function candidate(kind, present=true, prefix='k') {
  for (let i=0; i<500; i++) {
    const cid=prefix+':'+(13225+i*570)+',-220';
    if (!!kitInCar({kind,cid}) === present) return cid;
  }
  assert.fail('missing candidate for '+kind);
}

function fixture(t, kind='octavia', present=true) {
  const store=storage();
  const bagFor=key=>new Bag(withCargoKits(withTrunkFinds(store)),key);
  const bag=bagFor('a:atc-bag-free');
  const scene=new T.Scene(), vehicles=new Vehicles(scene);
  const makeCar=()=>Object.assign(vehicles.add(kind,5,8,1.3,0x358977),
    {unlocked:true,cid:candidate(kind,present)});
  const car=makeCar(), notes=[];
  const ctx={world:{stores:{bag}},notify:note=>notes.push(note),cars:[car],player:{}};
  const gear=createTrunkGear();
  const view=openTrunkView(car);
  const show=()=>gear.update(ctx,car,view,true);
  const offer=()=>gear.offer(ctx,car,()=>true);
  const model=()=>car.mesh.getObjectByName('trunk-tie-down-kit');
  t.after(()=>{
    gear.dispose();
    view.dispose();
    for (const c of vehicles.cars) vehicles.remove(c);
  });
  return {ctx,car,notes,store,bagFor,bag,gear,makeCar,vehicles,show,offer,model,view};
}

test('model chances are actual percentages, independent of the current spot and lock',()=>{
  assert.equal(STRAP_CHANCE.octavia,30);
  assert.equal(STRAP_CHANCE.octaviaCombi,30);
  assert.equal(STRAP_CHANCE.van,50);
  assert.equal(STRAP_CHANCE.ranger,50);
  assert.equal(STRAP_CHANCE.roadster,0);
  assert.ok(STRAP_CHANCE.short4x4>STRAP_CHANCE.compactSUV && STRAP_CHANCE.fabia>STRAP_CHANCE.bmw);
  for (const [kind,chance] of Object.entries(STRAP_CHANCE)) {
    assert.ok(chance<=50);
    let count=0;
    for (let i=0; i<10000; i++) {
      const car={kind,parkIdx:i,x:i,z:2};
      const found=kitInCar(car);
      if (found) count++;
      assert.equal(kitInCar({...car,x:-300,z:400,unlocked:true}),found);
      assert.equal(kitInCar({kind,cid:'p:'+i}),found);
    }
    assert.ok(Math.abs(count/100-chance)<1.6,kind+' '+count);
  }
  for(const kind of VEHICLE_KINDS) assert.ok(kind in STRAP_CHANCE || ['truck','semi','bus','trolleybus'].includes(kind),kind);
  for(const kind of ['truck','semi','bus','trolleybus','roadster','unknown']) {
    assert.equal(kitInCar({kind,parkIdx:7}),null);
  }
  assert.equal(findId({kind:'van',x:30,z:67}),null);
  assert.equal(findId({kind:'van',cid:'t:1,3/55#g2'}),null);
  const car={kind:'van',cid:candidate('van')};
  for (const flag of ['service','armourModel','story','police','rescue','_show','home','spawnLife','_lorry'])
    assert.equal(kitInCar({...car,[flag]:true}),null,flag);
});

test('one visible physical set on the sprung body, no allocations per step, cleanup only on this car',t=>{
  const {gear,car,ctx,show,model,makeCar,view}=fixture(t);
  show();
  const mesh=model();
  assert.equal(mesh.parent,car.mesh.userData.body);
  const box=new T.Box3().setFromBufferAttribute(mesh.geometry.attributes.position);
  box.applyMatrix4(new T.Matrix4().compose(mesh.position,mesh.quaternion,mesh.scale));
  assert.ok(box.min.y>=view.spec.floor && box.max.z<view.spec.tail-.1 && box.max.x<view.spec.width);
  for (let i=0;i<120;i++) show();
  assert.equal(model(),mesh);
  const other=makeCar();
  gear.update(ctx,other,view,true);
  const second=other.mesh.getObjectByName(mesh.name);
  assert.equal(second.geometry,mesh.geometry);
  gear.remove(car);
  assert.equal(model(),undefined);
  assert.ok(second.parent);
  gear.dispose();
  assert.equal(second.parent,null);
  show();
  assert.equal(model(),undefined);
});

test('real boot, van and Ranger dimensions keep the kit clear of the sill and wheel tubs',t=>{
  for (const [kind,chance] of Object.entries(STRAP_CHANCE)) {
    if (!chance) continue;
    const {view,show,model,car}=fixture(t,kind);
    show();
    const mesh=model(), {width,floor,tail,front}=view.spec;
    assert.equal(car.kind,kind);
    mesh.updateMatrix();
    const box=new T.Box3().setFromBufferAttribute(mesh.geometry.attributes.position).applyMatrix4(mesh.matrix);
    assert.ok(box.min.x>0 && box.max.x<width,kind);
    assert.ok(box.min.y>=floor && box.min.z>front && box.max.z<tail-.1,kind);
    if(kind==='ranger') {
      assert.ok(box.max.x<RANGER_TUB_HALF_GAP);
      assert.ok(box.min.y>=RANGER_BED.floor && box.max.y<RANGER_BED.top);
    }
  }
});

test('an empty boot stays empty through motion, reopening and new objects from the streamer',t=>{
  const {ctx,gear,show,offer,model,car,view,makeCar}=fixture(t,'octaviaCombi',false);
  for (let i=0;i<6;i++) {
    car.x+=100;
    show();
    assert.equal(offer(),null);
    assert.equal(model(),undefined);
    gear.remove(car);
  }
  const other=makeCar();
  gear.update(ctx,other,view,true);
  assert.equal(gear.offer(ctx,other,()=>true),null);
});

test('a purchased kit and a found kit share one persisted stack, one write per pickup, no restock',t=>{
  const {ctx,car,store,bag,bagFor,gear,show,offer,model,view,makeCar,notes}=fixture(t);
  assert.ok(buyStrap(bag,{pay:n=>n===strapPrice()}));
  show();
  const pickup=offer();
  assert.match(pickup.label,/Vzít popruhy.*1/);
  const before=store.writes;
  assert.equal(pickup.run(),true);
  assert.equal(store.writes,before+1);
  assert.equal(strapCount(bag),2);
  assert.equal(pickup.run(),false);
  assert.equal(model(),undefined);
  assert.match(notes[0],/\+1.*2/);
  assert.deepEqual(bag.list().map(r=>[r.good.id,r.n]),[[STRAP_ID,2]]);
  assert.ok(takeStrap(bag));
  assert.equal(strapCount(bag),1);
  assert.ok(returnStrap(bag));
  assert.equal(bag.eat(STRAP_ID),null);
  bag.takeAll([{id:'rohlik',n:1}]);
  bag.eat('rohlik');
  show();
  assert.equal(offer(),null);
  gear.remove(car);
  const other=makeCar();
  ctx.world.stores.bag=bagFor(bag.key);
  assert.equal(strapCount(ctx.world.stores.bag),2);
  gear.update(ctx,other,view,true);
  assert.equal(gear.offer(ctx,other,()=>true),null);
  assert.equal(other.mesh.getObjectByName('trunk-tie-down-kit'),undefined);
  assert.deepEqual([...store.values.keys()],[bag.key]);
  for (const key of ['b:atc-bag-free','a:atc-bag']) {
    ctx.world.stores.bag=bagFor(key);
    show();
    assert.equal(strapCount(ctx.world.stores.bag),0);
    assert.ok(offer().run());
  }
  assert.equal(strapCount(bagFor(bag.key)),2);
});

test('full stack, rejected save and stale tab keep the original kit in place',t=>{
  const {bag,store,show,offer,model,notes,bagFor}=fixture(t);
  bag.items.set(STRAP_ID,99);
  bag.save();
  show();
  const mesh=model();
  assert.match(offer().label,/taška plná.*99/);
  assert.ok(offer().run());
  assert.equal(strapCount(bag),99);
  assert.equal(model(),mesh);
  assert.match(notes.at(-1),/zůstaly/);
  assert.ok(takeStrap(bag));
  store.fail=true;
  assert.ok(offer().run());
  assert.match(notes.at(-1),/nepodařilo uložit/);
  assert.equal(strapCount(bag),98);
  assert.equal(model(),mesh);
  store.fail=false;
  const stale=bagFor(bag.key);
  assert.ok(offer().run());
  assert.equal(strapCount(bag),99);
  assert.equal(model(),undefined);
  assert.equal(takeStrap(stale),false);
  assert.equal(strapCount(bagFor(bag.key)),99);
});

test('stale interactions cannot collect across lock, range, carrying, vehicle or profile changes',t=>{
  const {ctx,gear,bag,bagFor,car,show,offer,view,store}=fixture(t);
  let open=true;
  show();
  const pickup=gear.offer(ctx,car,()=>open);
  open=false;
  assert.equal(pickup.run(),false);
  assert.equal(gear.offer(ctx,car,()=>open),null);
  open=true;
  car.unlocked=false;
  car._lockDraw=.99;
  assert.equal(pickup.run(),false);
  assert.equal(offer(),null);
  car.unlocked=true;
  for (const [key,value] of Object.entries({ai:{},proxy:true,police:true,rescue:true,service:'funeral',
      _driverIn:true,seats:[1],damage:1,sinking:true,_parkKick:true,cid:'invalid'})) {
    const before=car[key];
    car[key]=value;
    assert.equal(pickup.run(),false,key);
    car[key]=before;
  }
  ctx.held={};
  assert.equal(pickup.run(),false);
  ctx.held=null;
  ctx.world.stores.bag=bagFor('b');
  assert.equal(pickup.run(),false);
  ctx.world.stores.bag=bag;
  const slot=bag.store;
  bag.store=null;
  assert.equal(pickup.run(),false);
  bag.store=slot;
  bag.key='b';
  assert.equal(pickup.run(),false);
  bag.key='a:atc-bag-free';
  gear.update(ctx,car,view,false);
  assert.equal(pickup.run(),false);
  show();
  const last=offer();
  gear.dispose();
  assert.equal(last.run(),false);
  assert.equal(store.writes,0);
});

test('a late fleet, loan respawn and private delivery have a position-independent identity',()=>{
  const late={kind:'octavia',parkOrigin:'p:38'};
  assert.equal(findId(late),findId({...late,parkIdx:38}));
  const loan={kind:'octavia',x:10,z:410,parkOrigin:'loan'};
  assert.equal(findId(loan),findId(sanitize({car:{...loan,x:-210}}).car));
  assert.equal(sanitize({car:{...loan,parkOrigin:'no-such-car'}}).car.parkOrigin,undefined);
  const delivery={kind:'van',owned:true,retail:true,_buySeed:88};
  assert.equal(findId({...delivery,x:1}),findId({...delivery,x:990}));
  assert.notEqual(findId(delivery),findId({...delivery,_buySeed:89}));
  assert.equal(findId({...delivery,retail:false}),null);
});

test('buying an untracked traffic car never rolls its price seed, even after save and reload',t=>{
  const {vehicles,car}=fixture(t,'van');
  delete car.cid;
  const host={vehicles,parked:[car],parkedFleet:[],game:{}};
  const garage=new Garage(host);
  assert.equal(findId(car),null);
  car.x=4000;
  wallet.setMoney(50000000);
  assert.ok(garage.buy(car));
  assert.ok(Number.isInteger(car._buySeed));
  assert.equal(findId(car),null);
  const reload=new Garage(host);
  reload.restore(sanitize({car:garage.snapshot()}).car,true);
  assert.equal(findId(reload.car),null);
});

test('replay never writes to the main bag and a covered kit does not block the load',t=>{
  const {ctx,store,show,offer,model}=fixture(t,'van');
  ctx.world.stores.bag=new Bag(withTrunkFinds(null));
  show();
  const {x,z}=model().position;
  ctx.manifest=()=>[{x,z,w:.6,d:1,space:{zone:'van'}}];
  show();
  assert.equal(offer(),null);
  assert.equal(model().visible,false);
  ctx.manifest=()=>[];
  show();
  assert.equal(model().visible,true);
  assert.ok(offer().run());
  assert.equal(strapCount(ctx.world.stores.bag),1);
  assert.equal(store.writes,0);
});

test('garage adoption, loss of public cid and saved-position restore keep both positive and negative draws',t=>{
  for (const prefix of ['k','l']) for (const present of [true,false]) {
    const {gear,vehicles,car,ctx,offer,show,bagFor,bag,view}=fixture(t,'octavia',present);
    car.cid=candidate('octavia',present,prefix);
    const id=findId(car);
    show();
    if (present) assert.ok(offer().run());
    else assert.equal(offer(),null);
    const host={vehicles,parked:[car],parkedFleet:[],game:{}};
    const garage=new Garage(host);
    wallet.setMoney(50000000);
    car.x=4000;
    assert.ok(garage.buy(car));
    delete car.cid;
    car.x=6300;
    const saved=sanitize({car:garage.snapshot()});
    const reload=new Garage(host);
    reload.restore(saved.car,true);
    assert.equal(reload.car.x,6300);
    assert.equal(findId(reload.car),id);
    assert.equal(!!kitInCar(reload.car),present);
    ctx.world.stores.bag=bagFor(bag.key);
    gear.update(ctx,reload.car,view,true);
    assert.equal(gear.offer(ctx,reload.car,()=>true),null);
    assert.equal(strapCount(ctx.world.stores.bag),present?1:0);
  }
});

test('the actual hatch checks range on pickup and lets a full bag unload at the edge or close',async t=>{
  const {createHuntTrunk}=await import('../js/hunting/trunk.js');
  const trunk=createHuntTrunk(),scene=new T.Scene(),fleet=new Vehicles(scene);
  const car=fleet.add('octaviaCombi',10,12,0,0x356094);
  Object.assign(car,{cid:candidate(car.kind),unlocked:true});
  const bag=new Bag(withTrunkFinds(storage()));
  const pos={x:car.x,z:car.z+car.len*.5+.7};
  const list=[];
  const ctx={dt:.1,player:{pos,grounded:true,y:car.y},world:{stores:{bag}},cars:[car],
    ready:()=>true,manifest:()=>list,notify:()=>{},game:{}};
  const offer=()=>trunk.offer(ctx);
  function step() { for(let i=0;i<10;i++) trunk.update(ctx); }
  t.after(()=>{trunk.dispose();fleet.remove(car);});
  assert.equal(offer().run(),true);
  step();
  const pickup=offer();
  assert.match(pickup.label,/Vzít popruhy/);
  pos.z+=4;
  assert.equal(pickup.run(),false);
  pos.z-=4;
  ctx.player.y+=3;
  assert.equal(pickup.run(),false);
  ctx.player.y-=3;
  car.unlocked=false;
  car._lockDraw=.999;
  assert.equal(pickup.run(),false);
  car.unlocked=true;
  bag.items.set(STRAP_ID,99);
  list.push({space:{zone:'boot'},x:-.4,z:1.55,w:.28,d:.42,animal:{species:'hare',root:new T.Group()}});
  step();
  assert.match(offer().label,/taška plná/);
  assert.equal(offer().run(),true);
  assert.equal(strapCount(bag),99);
  pos.x-=.55;
  assert.match(offer().label,/Vyložit úlovek/);
  assert.ok(offer().alt.run());
  assert.equal(pickup.run(),false);
  step();
  assert.equal(car.mesh.getObjectByName('trunk-tie-down-kit'),undefined);
  assert.match(offer().label,/Otevřít/);
});

test('one found kit can tie and release an actual roof load, including failure to return it to a full bag',async t=>{
  const {makeAnimal,poseAnimal,disposeAnimal}=await import('../js/wildlife/models.js');
  const {placement,roofSpace}=await import('../js/hunting/cargo-space.js');
  const {restoreCargo}=await import('../js/hunting/trunk-cargo.js');
  const {secure,releaseKit}=await import('../js/hunting/cargo-belts.js');
  const {show,offer,bag,car,bagFor}=fixture(t,'octaviaCombi');
  const root=makeAnimal('stag');
  t.after(()=>disposeAnimal(root));
  poseAnimal(root,{fall:1});
  const entry=placement({root,scale:1,species:'stag'},roofSpace(car),[]);
  assert.ok(entry);
  restoreCargo(car,entry);
  assert.equal(secure(entry,car,bag),false);
  show();
  assert.ok(offer().run());
  assert.equal(strapCount(bag),1);
  assert.ok(!entry.belts);
  assert.equal(secure(entry,car,bag),true);
  assert.equal(secure(entry,car,bag),false);
  assert.equal(strapCount(bagFor(bag.key)),0);
  assert.ok(car.mesh.getObjectByName('cargo-tie-downs'));
  bag.items.set(STRAP_ID,99);
  assert.equal(releaseKit(entry),false);
  assert.ok(entry.belts?.parent);
  bag.items.delete(STRAP_ID);
  assert.equal(releaseKit(entry),true);
  assert.equal(releaseKit(entry),false);
  assert.equal(strapCount(bagFor(bag.key)),1);
  assert.equal(car.mesh.getObjectByName('cargo-tie-downs'),undefined);
  show();
  assert.equal(offer(),null);
});

test('recovery of an interrupted tie keeps the pickup recorded in the same slot',t=>{
  const {ctx,show,offer,bag,bagFor,store}=fixture(t);
  show();
  assert.ok(offer().run());
  assert.ok(changeTie(bag,true));
  assert.equal(strapCount(bag),0);
  const resumed=bagFor(bag.key);
  recoverKits(resumed);
  recoverKits(resumed);
  assert.equal(strapCount(resumed),1);
  ctx.world.stores.bag=resumed;
  show();
  assert.equal(offer(),null);
  assert.equal(store.values.size,1);
  assert.equal(strapCount(bagFor(bag.key)),1);
});
